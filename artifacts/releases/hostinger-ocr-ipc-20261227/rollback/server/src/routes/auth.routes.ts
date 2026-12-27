import { createHash, randomBytes } from "node:crypto";
import { Router, type CookieOptions, type Request, type Response, type NextFunction } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { getDatabase } from "../database/knex.js";
import { installationExists } from "../services/database-config.service.js";
import { requireInstallationKey } from "../middleware/installation-key.js";
import { audit } from "../services/workflow-policy.service.js";
import { recoveryConfigured, sendRecoveryEmail } from "../services/recovery-mail.service.js";
import { localMailboxEnabled, localMessages } from "../services/local-mailbox.service.js";
import { hashPassword, verifyPassword } from "../services/password.service.js";

const router = Router();
const cookieName = "uts_session";
const cookieOptions: CookieOptions = { httpOnly: true, sameSite: "strict", secure: env.NODE_ENV === "production", path: "/api" };
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const profileSchema = z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email().max(254).transform(value => value.toLowerCase()) });
const newPasswordSchema = z.string().min(8, "Use at least 8 characters for your new password.").max(256);
const passwordSchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: newPasswordSchema, confirmPassword: z.string().max(256) }).refine(value => value.newPassword === value.confirmPassword, "The new passwords do not match.");
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please wait and try again." } });

type User = { id: number; name: string; email: string; password_hash: string; role: string; active: boolean };
type Session = { user: User; tokenHash: string };
const publicProfile = (user: User) => ({ id: user.id, name: user.name, email: user.email, role: user.role });

export async function findSession(req: Request): Promise<Session | null> {
  const token = req.headers.cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = await getDatabase();
  const tokenHash = hashToken(token);
  const session = await db("uts_sessions").where({ token_hash: tokenHash }).where("expires_at", ">", new Date()).first();
  if (!session) return null;
  const user = await db<User>("uts_users").where({ id: session.user_id }).first();
  return user?.active ? { user, tokenHash } : null;
}

async function createSession(res: Response, userId: number, expectedPasswordHash: string, remember = false): Promise<boolean> {
  const token = randomBytes(32).toString("hex");
  const lifetime = (remember ? 30 * 24 : 12) * 60 * 60 * 1000;
  const db = await getDatabase();
  await db("uts_sessions").where("expires_at", "<=", new Date()).delete();
  const created = await db.transaction(async trx => {
    const user = await trx("uts_users").where({ id: userId }).forUpdate().first("password_hash");
    if (!user || user.password_hash !== expectedPasswordHash) return false;
    await trx("uts_sessions").insert({ token_hash: hashToken(token), user_id: userId, expires_at: new Date(Date.now() + lifetime) });
    return true;
  });
  if (!created) return false;
  res.cookie(cookieName, token, { ...cookieOptions, ...(remember ? { maxAge: lifetime } : {}) });
  return true;
}

// Forward asynchronous failures to the application's sanitized error handler.
const handle = (action: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => { void action(req, res).catch(next); };

router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  void installationExists().then(installed => {
    if (!installed) { res.status(503).json({ error: "Complete database installation first." }); return; }
    next();
  }).catch(next);
});

router.get("/local-inbox", handle(async (req, res) => {
  const address = req.socket.remoteAddress || "";
  const localAddress = ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(address);
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || "");
  if (!localMailboxEnabled() || !localAddress || !localHost) { res.status(404).json({ error: "Route not found." }); return; }
  res.json({ messages: await localMessages(), developmentOnly: true });
}));
router.get("/status", handle(async (_req, res) => {
  const db = await getDatabase();
  const user = await db("uts_users").first("id");
  res.setHeader("Cache-Control", "no-store");
  res.json({ setupRequired: !user, recoveryConfigured: recoveryConfigured(), localMailbox: localMailboxEnabled() });
}));

router.post("/setup", limiter, requireInstallationKey, handle(async (req, res) => {
  const parsed = profileSchema.extend({ password: newPasswordSchema }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0].message }); return; }
  const db = await getDatabase();
  if (await db("uts_users").first("id")) { res.status(409).json({ error: "An administrator already exists. Please sign in." }); return; }
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    // A fixed first ID also prevents two concurrent setup requests creating admins.
    await db("uts_users").insert({ id: 1, name: parsed.data.name, email: parsed.data.email, password_hash: passwordHash, role: "super_admin", active: true });
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") { res.status(409).json({ error: "An administrator already exists. Please sign in." }); return; }
    throw error;
  }
  await audit(db, { id: 1, name: parsed.data.name, email: parsed.data.email, role: "super_admin", active: true }, "auth.administrator_created", "1");
  await createSession(res, 1, passwordHash);
  res.status(201).json({ profile: { id: 1, name: parsed.data.name, email: parsed.data.email, role: "super_admin" } });
}));

const recoveryLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many recovery attempts. Please wait before retrying." } });
router.post("/forgot-password", recoveryLimiter, handle(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254).transform(value => value.toLowerCase()) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid email address.", fields: { email: "Enter a valid email address." } }); return; }
  const db = await getDatabase();
  const account = await db<User>("uts_users").where({ email: parsed.data.email }).first("id", "active");
  const unregistered = "This email is not registered. Enter the email address for your Union Traders account.";
  if (!account) { res.status(400).json({ error: unregistered, fields: { email: unregistered } }); return; }
  if (!account.active) { res.status(403).json({ error: "Your account is inactive. Contact your Super Admin." }); return; }
  if (!recoveryConfigured()) { res.status(503).json({ error: "Email recovery is unavailable. Contact your Super Admin to reset your password." }); return; }
  const token = randomBytes(32).toString("hex");
  const user = await db.transaction(async trx => {
    const user = await trx<User>("uts_users").where({ email: parsed.data.email, active: true }).forUpdate().first();
    await trx("uts_password_resets").where("expires_at", "<=", new Date()).delete();
    if (!user) return null;
    await trx("uts_password_resets").where({ user_id: user.id }).delete();
    await trx("uts_password_resets").insert({ token_hash: hashToken(token), user_id: user.id, password_hash_at_request: user.password_hash, expires_at: new Date(Date.now() + 30 * 60 * 1000) });
    await audit(trx, user, "auth.recovery_requested", String(user.id));
    return user;
  });
  if (!user) { res.status(400).json({ error: unregistered, fields: { email: unregistered } }); return; }
  try {
    await sendRecoveryEmail(user.email, token);
  } catch {
    await db("uts_password_resets").where({ token_hash: hashToken(token) }).delete();
    await audit(db, user, "auth.recovery_delivery_failed", String(user.id));
    res.status(502).json({ error: "The reset email could not be sent. Please try again or contact your Super Admin." });
    return;
  }
  await audit(db, user, "auth.recovery_delivered", String(user.id));
  res.status(202).json({ message: localMailboxEnabled() ? "Your reset link is ready in the local email inbox." : "Your password reset email has been sent. Check your inbox and spam folder.", localMailbox: localMailboxEnabled() });
}));
router.post("/reset-password", recoveryLimiter, handle(async (req, res) => {
  const parsed = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), newPassword: newPasswordSchema, confirmPassword: z.string().max(256) }).refine(value => value.newPassword === value.confirmPassword, "The new passwords do not match.").safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0].message }); return; }
  const db = await getDatabase(), password_hash = await hashPassword(parsed.data.newPassword);
  const changed = await db.transaction(async trx => {
    const tokenHash = hashToken(parsed.data.token);
    // Lock the user first everywhere (password change, reset, administration)
    // so simultaneous changes cannot accept a token against an old password.
    const reference = await trx("uts_password_resets").where({ token_hash: tokenHash }).first();
    if (!reference) return false;
    const user = await trx<User>("uts_users").where({ id: reference.user_id, active: true }).forUpdate().first();
    const reset = await trx("uts_password_resets").where({ token_hash: tokenHash }).where("expires_at", ">", new Date()).forUpdate().first();
    if (!user || !reset || user.password_hash !== reset.password_hash_at_request) return false;
    await trx("uts_users").where({ id: user.id }).update({ password_hash, updated_at: trx.fn.now() });
    await trx("uts_password_resets").where({ user_id: user.id }).delete();
    await trx("uts_sessions").where({ user_id: user.id }).delete();
    await audit(trx, user, "auth.password_reset", String(user.id));
    return true;
  });
  if (!changed) { res.status(400).json({ error: "This reset link is invalid or expired. Request a new link." }); return; }
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true, message: "Password reset. Sign in with your new password." });
}));

router.post("/login", limiter, handle(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254).transform(value => value.toLowerCase()), password: z.string().min(1).max(256), remember: z.boolean().default(false) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid email address and password." }); return; }
  const db = await getDatabase();
  const user = await db<User>("uts_users").where({ email: parsed.data.email }).first();
  // Run the same password derivation for unknown emails to avoid a timing shortcut.
  const valid = await verifyPassword(parsed.data.password, user?.password_hash || `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`);
  if (!user || !user.active || !valid) { await audit(db, null, "auth.login_failed", "Sign-in", { emailFingerprint: hashToken(parsed.data.email) }); res.status(401).json({ error: "Email address or password is incorrect." }); return; }
  const previous = await findSession(req);
  if (previous) await db("uts_sessions").where({ token_hash: previous.tokenHash }).delete();
  if (!(await createSession(res, user.id, user.password_hash, parsed.data.remember))) {
    res.status(401).json({ error: "Your password has changed. Please sign in again." }); return;
  }
  await audit(db, user, "auth.login_succeeded", String(user.id));
  res.json({ profile: publicProfile(user) });
}));

router.get("/me", handle(async (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const session = await findSession(req);
  if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
  res.json({ profile: publicProfile(session.user) });
}));

router.post("/logout", handle(async (req, res) => {
  const session = await findSession(req);
  if (session) {
    const db = await getDatabase();
    await db.transaction(async trx => { await trx("uts_sessions").where({ token_hash: session.tokenHash }).delete(); await audit(trx, session.user, "auth.logout", String(session.user.id)); });
  }
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true });
}));

router.patch("/profile", handle(async (req, res) => {
  const session = await findSession(req);
  if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid name and email address." }); return; }
  const db = await getDatabase();
  try { await db.transaction(async trx=>{
    const before=await trx('uts_users').where({id:session.user.id}).forUpdate().first();
    await trx('uts_users').where({id:session.user.id}).update({...parsed.data,updated_at:trx.fn.now()});
    await trx('uts_password_resets').where({user_id:session.user.id}).delete();
    await audit(trx,session.user,'auth.profile_updated',String(session.user.id),{module:'users',entity:'user',before:{name:before.name,email:before.email},after:parsed.data});
  }); }
  catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") { res.status(409).json({ error: "This email address is already in use." }); return; }
    throw error;
  }

  res.json({ profile: { id: session.user.id, ...parsed.data, role: session.user.role } });
}));

router.post("/password", limiter, handle(async (req, res) => {
  const session = await findSession(req);
  if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
  const parsed = passwordSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0].message }); return; }
  if (!(await verifyPassword(parsed.data.currentPassword, session.user.password_hash))) {
    res.status(400).json({ error: "Your current password is incorrect." }); return;
  }
  if (parsed.data.currentPassword === parsed.data.newPassword) {
    res.status(400).json({ error: "Choose a different new password." }); return;
  }
  const passwordHash = await hashPassword(parsed.data.newPassword);
  const db = await getDatabase();
  const changed = await db.transaction(async trx => {
    // Compare the old hash too, so simultaneous password changes cannot overwrite each other.
    const updated = await trx("uts_users").where({ id: session.user.id, password_hash: session.user.password_hash }).update({ password_hash: passwordHash, updated_at: trx.fn.now() });
    if (!updated) return false;
    await trx("uts_sessions").where({ user_id: session.user.id }).delete();
    await trx("uts_password_resets").where({ user_id: session.user.id }).delete();
    await audit(trx, session.user, "auth.password_changed", String(session.user.id));
    return true;
  });
  if (!changed) { res.status(409).json({ error: "Your password has already changed. Please sign in again." }); return; }
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true, message: "Password changed. Sign in with your new password." });
}));

export default router;
