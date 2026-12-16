import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import { request as httpRequest } from "node:http";
import { createHash } from "node:crypto";
import { test } from "node:test";
import mysql from "mysql2/promise";

test("administrator setup, authenticated profile, password changes and session revocation", async () => {
  const deliveries: string[] = [];
  let failDelivery = false;
  const smtp = createServer(socket => {
    socket.write('220 test SMTP ready\r\n'); let pending = '', message = '', data = false;
    socket.on('data', chunk => { pending += chunk.toString(); let newline;
      while ((newline = pending.indexOf('\r\n')) >= 0) {
        const line = pending.slice(0, newline); pending = pending.slice(newline + 2);
        if (data) { if (line === '.') { deliveries.push(message); message = ''; data = false; socket.write('250 queued\r\n'); } else message += line + '\r\n'; continue; }
        if (/^EHLO|^HELO/i.test(line)) socket.write('250-test.local\r\n250 SIZE 1000000\r\n');
        else if (failDelivery && /^MAIL FROM/i.test(line)) socket.write('550 sender rejected\r\n');
        else if (/^DATA/i.test(line)) { data = true; socket.write('354 send data\r\n'); }
        else if (/^QUIT/i.test(line)) { socket.end('221 bye\r\n'); }
        else socket.write('250 OK\r\n');
      }
    });
  });
  smtp.listen(0, '127.0.0.1'); await new Promise<void>(resolve => smtp.once('listening', resolve));
  const smtpAddress = smtp.address(); assert.ok(smtpAddress && typeof smtpAddress !== 'string');
  process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_PORT = String(smtpAddress.port); process.env.SMTP_SECURE = 'false'; process.env.SMTP_USER = ''; process.env.SMTP_PASSWORD = ''; process.env.SMTP_FROM = 'recovery@example.test'; process.env.APP_URL = 'http://application.example.test';
  const directory = await mkdtemp(join(tmpdir(), "uts-auth-test-"));
  const databaseName = `uts_auth_test_${randomBytes(6).toString("hex")}`;
  const credentials = {
    host: process.env.AUTH_TEST_MYSQL_HOST || "localhost",
    port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306),
    user: process.env.AUTH_TEST_MYSQL_USER || "root",
    password: process.env.AUTH_TEST_MYSQL_PASSWORD || "",
    database: databaseName,
  };
  process.env.NODE_ENV = "test";
  process.env.PRIVATE_DATA_DIR = directory;
  process.env.PUBLIC_WEB_ROOT = "";
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.INSTALLATION_SECRET = randomBytes(32).toString("hex");
  const admin = await mysql.createConnection({ ...credentials, database: undefined });
  let server: ReturnType<(typeof import("../src/app.js"))["app"]["listen"]> | undefined;
  let closeDatabase: (() => Promise<void>) | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const config = await import("../src/services/database-config.service.js");
    const database = await import("../src/database/knex.js");
    closeDatabase = database.closeDatabase;
    await config.saveDatabaseCredentials(credentials);
    await (await import("../src/services/installation.service.js")).migrateInstalledApplication();
    const { app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server!.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/v1/auth/`;
    const request = async (path: string, body?: unknown, cookie?: string, method = "POST", key?: string) => {
      const response = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(key ? { "X-Installation-Key": key } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
    };
    assert.equal((await request("status", undefined, undefined, "GET")).body.setupRequired, true);
    assert.equal((await request("me", undefined, undefined, "GET")).status, 401);
    const initial = { name: "Test Admin", email: "admin@example.test", password: "Original-Test-Password1" };
    assert.notEqual((await request("setup", initial)).status, 201, "setup requires the installation key");
    const setup = await request("setup", initial, undefined, "POST", process.env.INSTALLATION_SECRET);
    assert.equal(setup.status, 201);
    assert.match(setup.cookie!, /HttpOnly/i);
    assert.match(setup.cookie!, /SameSite=Strict/i);
    const firstCookie = setup.cookie!.split(";")[0];
    assert.equal((await request("status", undefined, undefined, "GET")).body.setupRequired, false);
    assert.equal((await request("setup", initial, undefined, "POST", process.env.INSTALLATION_SECRET)).status, 409);
    assert.equal((await request("login", { email: initial.email, password: "incorrect" })).status, 401);
    const login = await request("login", { email: initial.email, password: initial.password, remember: true });
    assert.equal(login.status, 200);
    assert.match(login.cookie!, /Max-Age=/i);
    const secondCookie = login.cookie!.split(";")[0];
    const updated = { name: "Updated Admin", email: "updated@example.test" };
    assert.equal((await request("profile", updated, undefined, "PATCH")).status, 401);
    assert.equal((await request("profile", updated, firstCookie, "PATCH")).status, 200);
    assert.equal((await request("me", undefined, firstCookie, "GET")).body.profile.name, updated.name);
    const nextPassword = "Changed-Test-Password2";
    assert.equal((await request("password", { currentPassword: "wrong", newPassword: nextPassword, confirmPassword: nextPassword }, firstCookie)).status, 400);
    assert.equal((await request("password", { currentPassword: initial.password, newPassword: nextPassword, confirmPassword: "different" }, firstCookie)).status, 400);
    assert.equal((await request("password", { currentPassword: initial.password, newPassword: "short", confirmPassword: "short" }, firstCookie)).status, 400);
    assert.equal((await request("password", { currentPassword: initial.password, newPassword: initial.password, confirmPassword: initial.password }, firstCookie)).status, 400);
    assert.equal((await request("password", { currentPassword: initial.password, newPassword: nextPassword, confirmPassword: nextPassword }, firstCookie)).status, 200);
    assert.equal((await request("me", undefined, firstCookie, "GET")).status, 401);
    assert.equal((await request("me", undefined, secondCookie, "GET")).status, 401);
    assert.equal((await request("login", { email: updated.email, password: initial.password })).status, 401);
    const newLogin = await request("login", { email: updated.email, password: nextPassword });
    assert.equal(newLogin.status, 200);
    const newCookie = newLogin.cookie!.split(";")[0];
    assert.equal((await request("logout", undefined, newCookie)).status, 200);
    assert.equal((await request("me", undefined, newCookie, "GET")).status, 401);
    const db = await database.getDatabase();
    const user = await db("uts_users").first();
    assert.ok(user.password_hash.startsWith("scrypt:"));
    assert.ok(!user.password_hash.includes(nextPassword));
    assert.equal((await request("login", { email: initial.email, password: nextPassword })).status, 401, "old email stops working after profile update");
    const sessionBeforeReset = await request('login', { email: updated.email, password: nextPassword }); assert.equal(sessionBeforeReset.status, 200);
    const cookieBeforeReset = sessionBeforeReset.cookie!.split(';')[0];
    const unknown = await request('forgot-password', { email: 'unknown@example.test' });
    assert.equal(await db('uts_password_resets').count({ total: '*' }).first().then(row => Number(row!.total)), 0);
    assert.equal(deliveries.length, 0, 'unknown accounts do not receive email');
    await db('uts_users').where({ email: updated.email }).update({ active: false });
    const inactive = await request('forgot-password', { email: updated.email });
    assert.equal(inactive.status, 403);
    assert.match(inactive.body.error.message, /account is inactive/);
    await db('uts_users').where({ email: updated.email }).update({ active: true });
    const known = await request('forgot-password', { email: updated.email });
    assert.equal(unknown.status, 400);
    assert.match(unknown.body.error.message, /This email is not registered/);
    assert.equal(unknown.body.error.fields.email, unknown.body.error.message);
    assert.equal(known.status, 202);
    assert.match(known.body.message, /reset email has been sent/);
    for (let i = 0; i < 100 && !deliveries.length; i++) await new Promise(resolve => setTimeout(resolve, 30));
    assert.equal(deliveries.length, 1);
    const decoded = deliveries[0].replace(/=\r\n/g, '').replace(/=([0-9A-F]{2})/g, (_, value) => String.fromCharCode(parseInt(value, 16)));
    const token = decoded.match(/token=([a-f0-9]{64})/)?.[1]; assert.ok(token);
    assert.equal(JSON.stringify(known.body).includes(token), false);
    const stored = await db('uts_password_resets').first(); assert.equal(stored.token_hash, createHash('sha256').update(token).digest('hex')); assert.notEqual(stored.token_hash, token);
    const resetDetails = { token, newPassword: 'Recovered-test-password-123', confirmPassword: 'Recovered-test-password-123' };
    assert.equal((await request('reset-password', { ...resetDetails, confirmPassword: 'wrong' })).status, 400);
    const resets = await Promise.all([request('reset-password', resetDetails), request('reset-password', resetDetails)]);
    assert.deepEqual(resets.map(result => result.status).sort(), [200, 400], 'reset links are single-use under concurrency');
    assert.equal((await request('me', undefined, cookieBeforeReset, 'GET')).status, 401, 'recovery revokes old sessions');
    assert.equal((await request('login', { email: updated.email, password: nextPassword })).status, 401);
    assert.equal((await request('login', { email: updated.email, password: resetDetails.newPassword })).status, 200);
    failDelivery = true;
    const failed = await request('forgot-password', { email: updated.email });
    assert.equal(failed.status, 502);
    assert.match(failed.body.error.message, /reset email could not be sent/);
    assert.equal(await db('uts_password_resets').count({ total: '*' }).first().then(row => Number(row!.total)), 0, 'failed delivery removes the reset token');
    failDelivery = false;
    const expiredToken = randomBytes(32).toString('hex');
    const resetUser = await db('uts_users').first();
    await db('uts_password_resets').insert({ token_hash: createHash('sha256').update(expiredToken).digest('hex'), user_id: resetUser.id, password_hash_at_request: resetUser.password_hash, expires_at: new Date(Date.now() - 60000) });
    assert.equal((await request('reset-password', { ...resetDetails, token: expiredToken })).status, 400);
    assert.equal((await request('local-inbox', undefined, undefined, 'GET')).status, 404, 'local inbox disabled outside development');
    const environment = (await import('../src/config/env.js')).env;
    environment.NODE_ENV = 'development'; environment.LOCAL_MAILBOX = 'true';
    try {
      const localRequest = await request('forgot-password', { email: updated.email }); assert.equal(localRequest.body.localMailbox, true);
      let inbox;
      for (let i = 0; i < 100; i++) { inbox = await request('local-inbox', undefined, undefined, 'GET'); if (inbox.body.messages.length) break; await new Promise(resolve => setTimeout(resolve, 20)); }
      assert.equal(inbox.status, 200); assert.equal(inbox.body.messages[0].to, updated.email);
      const forbiddenHost = await new Promise<number>((resolve, reject) => { const call = httpRequest(new URL(base + 'local-inbox'), { headers: { Host: 'external.example.test' } }, response => { response.resume(); resolve(response.statusCode!); }); call.on('error', reject); call.end(); }); assert.equal(forbiddenHost, 404);
    } finally { environment.NODE_ENV = 'test'; environment.LOCAL_MAILBOX = 'false'; }
    const auditTypes = (await db('uts_audit_events').select('event_type')).map(row => row.event_type);
    for (const action of ['auth.login_failed', 'auth.login_succeeded', 'auth.logout', 'auth.password_reset']) assert.ok(auditTypes.includes(action));

  } finally {
    await new Promise<void>(resolve => smtp.close(() => resolve()));
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    if (closeDatabase) await closeDatabase();
    // The identifier is generated above and never uses the application's database name.
    await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
