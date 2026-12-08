import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import healthRoutes from "./routes/health.routes.js";
import installationRoutes from "./routes/installation.routes.js";

export const app = express();
const allowedOrigins = env.FRONTEND_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: env.NODE_ENV === "production" ? undefined : false,
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed by the API."));
  },
  credentials: true,
}));
app.use(express.json({ limit: "100kb" }));
app.use("/api", healthRoutes);
app.use("/api/installation", installationRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Avoid logging request bodies, SQL strings or credentials.
  console.error("API request failed:", error instanceof Error ? error.name : "UnknownError");
  if (res.headersSent) return;
  res.status(500).json({ error: "An unexpected server error occurred." });
});
