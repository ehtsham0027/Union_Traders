import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mysql from "mysql2/promise";

test("administrator setup, authenticated profile, password changes and session revocation", async () => {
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
    const base = `http://127.0.0.1:${address.port}/api/auth/`;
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
  } finally {
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    if (closeDatabase) await closeDatabase();
    // The identifier is generated above and never uses the application's database name.
    await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
