import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { env } from "../config/env.js";
import { requireInstallationKey } from "../middleware/installation-key.js";
import { installationExists } from "../services/database-config.service.js";
import { installApplication, testDatabaseConnection } from "../services/installation.service.js";

const router = Router();
const installerLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many installation attempts. Wait a little and try again." },
});

const credentialsSchema = z.object({
  host: z.string().trim().min(1).max(255),
  port: z.coerce.number().int().min(1).max(65535).default(3306),
  database: z.string().trim().min(1).max(64),
  user: z.string().trim().min(1).max(128),
  password: z.string().max(1024),
});

router.get("/status", async (_req, res) => {
  try {
    const installed = await installationExists();
    res.json({ installed, setupRequired: !installed });
  } catch {
    res.status(500).json({ error: "Unable to read the installation state. Check the server's private data directory." });
  }
});

router.post("/test-connection", installerLimiter, requireInstallationKey, async (req, res) => {
  try {
    if (await installationExists()) {
      res.status(409).json({ error: "The application is already installed. Database testing is disabled in the first-run installer." });
      return;
    }
  } catch {
    res.status(500).json({ error: "Unable to read the installation state. Check the server's private data directory." });
    return;
  }
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Check the database host, port, name, username and password.", issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })) });
    return;
  }

  try {
    await testDatabaseConnection(parsed.data);
    res.json({ success: true, message: "Database connection successful. No credentials have been saved." });
  } catch (error) {
    // Use fixed messages instead of exposing database driver errors or credentials.
    const code = (error as { code?: string } | null)?.code;
    const messages: Record<string, string> = {
      ER_BAD_DB_ERROR: "The database does not exist. Create it in MySQL or MariaDB, then test the connection again.",
      ER_ACCESS_DENIED_ERROR: "MySQL rejected the username or password. Leave the password blank only if this database user has no password.",
      ER_DBACCESS_DENIED_ERROR: "This database user does not have permission to access the selected database. Grant access, then try again.",
      ECONNREFUSED: "Cannot reach MySQL at the specified host and port. Check that MySQL is running and the port is correct.",
      ENOTFOUND: "The database host could not be found. Check the hostname and try again.",
      ETIMEDOUT: "The database connection timed out. Check the host, port and network access.",
    };
    res.status(422).json({ error: (code && messages[code]) || "Connection failed. Verify the database host, port, name, username, password and user privileges." });
  }
});

router.post("/install", installerLimiter, requireInstallationKey, async (req, res) => {
  const parsed = credentialsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Check the database host, port, name, username and password.", issues: parsed.error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message })) });
    return;
  }

  if (!env.APP_ENCRYPTION_KEY) {
    res.status(503).json({ error: "APP_ENCRYPTION_KEY is not configured on the server." });
    return;
  }

  try {
    const result = await installApplication(parsed.data);
    res.status(201).json({ success: true, message: "Union Traders Business Suite database foundation installed successfully.", appliedMigrations: result.appliedMigrations });
  } catch (error) {
    if (error instanceof Error && error.message === "APPLICATION_ALREADY_INSTALLED") {
      res.status(409).json({ error: "The application is already installed. The first-run installer is locked." });
      return;
    }
    if (error instanceof Error && error.message === "INSTALLATION_IN_PROGRESS") {
      res.status(409).json({ error: "Another installation attempt is already in progress. Wait for it to finish before trying again." });
      return;
    }
    // Do not send database driver errors or credentials to the browser.
    res.status(422).json({ error: "Installation could not be completed. Confirm the database privileges and ensure no conflicting uts_ application tables already exist." });
  }
});

export default router;
