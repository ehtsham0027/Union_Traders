import { Router } from "express";
import { installationExists } from "../services/database-config.service.js";

const router = Router();

router.get("/health", async (_req, res) => {
  try {
    const installed = await installationExists();
    res.json({
      status: "ok",
      service: "union-traders-api",
      timestamp: new Date().toISOString(),
      installed,
    });
  } catch {
    res.status(500).json({ status: "error", service: "union-traders-api" });
  }
});

export default router;
