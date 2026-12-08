import { createHash, randomBytes } from "node:crypto";
import { Router, type CookieOptions, type Request, type Response, type NextFunction } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { getDatabase } from "../database/knex.js";
import { installationExists } from "../services/database-config.service.js";
import { requireInstallationKey } from "../middleware/installation-key.js";
import { hashPassword, verifyPassword } from "../services/password.service.js";

const router = Router();
const cookieName = "uts_session";
const cookieOptions: CookieOptions = { httpOnly: true, sameSite: "strict", secure: env.NODE_ENV === "production", path: "/api" };
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const profileSchema = z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email().max(254).transform(value => value.toLowerCase()) });
const newPasswordSchema = z.string().min(8, "Use at least 8 characters for your new password.").max(256);
const passwordSchema = z.object({ currentPassword: z.string().min(1).max(256), newPassword: newPasswordSchema, confirmPassword: z.string().max(256) }).refine(value => value.newPassword === value.confirmPassword, "The new passwords do not match.");
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many attempts. Please wait and try again." } });

type User = { id: number; name: string; email: string; password_hash: string };
type Session = { user: User; tokenHash: string };
const publicProfile = (user: User) => ({ id: user.id, name: user.name, email: user.email });

export async function findSession(req: Request): Promise<Session | null> {
  const token = req.headers.cookie?.split(";").map(part => part.trim()).find(part => part.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  const db = await getDatabase();
  const tokenHash = hashToken(token);
  const session = await db("uts_sessions").where({ token_hash: tokenHash }).where("expires_at", ">", new Date()).first();
  if (!session) return null;
  const user = await db<User>("uts_users").where({ id: session.user_id }).first();
  return user ? { user, tokenHash } : null;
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

router.get("/status", handle(async (_req, res) => {
  const db = await getDatabase();
  const user = await db("uts_users").first("id");
  res.setHeader("Cache-Control", "no-store");
  res.json({ setupRequired: !user });
}));

router.post("/setup", limiter, requireInstallationKey, handle(async (req, res) => {
  const parsed = profileSchema.extend({ password: newPasswordSchema }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: parsed.error.issues[0].message }); return; }
  const db = await getDatabase();
  if (await db("uts_users").first("id")) { res.status(409).json({ error: "An administrator already exists. Please sign in." }); return; }
  const passwordHash = await hashPassword(parsed.data.password);
  try {
    // A fixed first ID also prevents two concurrent setup requests creating admins.
    await db("uts_users").insert({ id: 1, name: parsed.data.name, email: parsed.data.email, password_hash: passwordHash });
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") { res.status(409).json({ error: "An administrator already exists. Please sign in." }); return; }
    throw error;
  }
  await createSession(res, 1, passwordHash);
  res.status(201).json({ profile: { id: 1, name: parsed.data.name, email: parsed.data.email } });
}));

router.post("/login", limiter, handle(async (req, res) => {
  const parsed = z.object({ email: z.string().trim().email().max(254).transform(value => value.toLowerCase()), password: z.string().min(1).max(256), remember: z.boolean().default(false) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid email address and password." }); return; }
  const db = await getDatabase();
  const user = await db<User>("uts_users").where({ email: parsed.data.email }).first();
  // Run the same password derivation for unknown emails to avoid a timing shortcut.
  const valid = await verifyPassword(parsed.data.password, user?.password_hash || `scrypt:${"0".repeat(32)}:${"0".repeat(128)}`);
  if (!user || !valid) { res.status(401).json({ error: "Email address or password is incorrect." }); return; }
  const previous = await findSession(req);
  if (previous) await db("uts_sessions").where({ token_hash: previous.tokenHash }).delete();
  if (!(await createSession(res, user.id, user.password_hash, parsed.data.remember))) {
    res.status(401).json({ error: "Your password has changed. Please sign in again." }); return;
  }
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
  if (session) await (await getDatabase())("uts_sessions").where({ token_hash: session.tokenHash }).delete();
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true });
}));

router.patch("/profile", handle(async (req, res) => {
  const session = await findSession(req);
  if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Enter a valid name and email address." }); return; }
  const db = await getDatabase();
  try { await db("uts_users").where({ id: session.user.id }).update({ ...parsed.data, updated_at: db.fn.now() }); }
  catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") { res.status(409).json({ error: "This email address is already in use." }); return; }
    throw error;
  }
  res.json({ profile: { id: session.user.id, ...parsed.data } });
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
    return true;
  });
  if (!changed) { res.status(409).json({ error: "Your password has already changed. Please sign in again." }); return; }
  res.clearCookie(cookieName, cookieOptions);
  res.json({ success: true, message: "Password changed. Sign in with your new password." });
}));

export default router;
