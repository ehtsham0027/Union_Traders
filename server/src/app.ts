import express from "express";
import cors from "cors";
import helmet from "helmet";
import { env } from "./config/env.js";
import healthRoutes from "./routes/health.routes.js";
import installationRoutes from "./routes/installation.routes.js";
import authRoutes from "./routes/auth.routes.js";
import businessRoutes from "./routes/business.routes.js";
import { apiContract } from "./middleware/api-contract.js";
import { fileURLToPath } from "node:url";
import { WorkflowError } from "./services/workflow-policy.service.js";

export const app = express();
const allowedOrigins = env.FRONTEND_ORIGIN.split(",").map((origin) => origin.trim()).filter(Boolean);

app.disable("x-powered-by");
app.use(apiContract);
app.use(helmet({
  // PDF previews use same-origin Blob URLs inside iframes. Keep Helmet's other
  // defaults (including object-src 'none') while permitting this frame transport.
  contentSecurityPolicy: env.NODE_ENV === "production" ? { directives: { frameSrc: ["'self'", "blob:"] } } : false,
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new WorkflowError("Origin is not allowed by the API.", 403));
  },
  credentials: true,
}));
app.use(express.json({ limit: "8mb" }));
app.use("/api/v1", healthRoutes);
app.use("/api/v1/installation", installationRoutes);
app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/business", businessRoutes);

if (env.SERVE_FRONTEND === "true") {
  const directory = fileURLToPath(new URL("../../dist/", import.meta.url));
  app.use(express.static(directory, { index: false }));
  app.get(/^(?!\/api(?:\/|$)).*/, (_req, res) => { res.sendFile("index.html", { root: directory }); });
}

app.use((_req, res) => {
  res.status(404).json({ error: "API route not found." });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  // Avoid logging request bodies, SQL strings or credentials.
  console.error("API request failed:", res.locals.requestId, error instanceof Error ? error.name : "UnknownError");
  if (res.headersSent) return;
  if (error instanceof WorkflowError) { res.status(error.status).json({ error: error.message, fields: error.fields }); return; }
  if ((error as { type?: string })?.type === "entity.parse.failed") { res.status(400).json({ error: "Send a valid JSON request." }); return; }
  if ((error as { type?: string })?.type === "entity.too.large") { res.status(413).json({ error: "The uploaded file is too large. Maximum PDF size is 25 MB." }); return; }
  res.status(500).json({ error: "An unexpected server error occurred." });
});
