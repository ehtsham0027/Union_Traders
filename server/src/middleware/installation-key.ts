import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env.js";

export function requireInstallationKey(req: Request, res: Response, next: NextFunction): void {
  const expected = env.INSTALLATION_SECRET;
  const supplied = req.header("X-Installation-Key") ?? "";

  if (!expected) {
    res.status(503).json({ error: "The server installation key has not been configured. Set INSTALLATION_SECRET on the server." });
    return;
  }

  const expectedBuffer = Buffer.from(expected, "utf8");
  const suppliedBuffer = Buffer.from(supplied, "utf8");
  const matches = expectedBuffer.length === suppliedBuffer.length && timingSafeEqual(expectedBuffer, suppliedBuffer);
  if (!matches) {
    res.status(401).json({ error: "The installation key is incorrect." });
    return;
  }
  next();
}
