import { app } from "./app.js";
import { env } from "./config/env.js";
import { migrateInstalledApplication } from "./services/installation.service.js";
import { startLocalOcr, stopLocalOcr } from "./services/local-ocr.service.js";

await migrateInstalledApplication();
startLocalOcr();

const server = app.listen(env.PORT, env.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1", () => {
  console.log(`Union Traders API listening on port ${env.PORT} (${env.NODE_ENV})`);
});

const shutdown = (signal: string) => {
  console.log(`${signal} received. Closing API server.`);
  void stopLocalOcr();
  server.close(async () => { await stopLocalOcr(); process.exit(0); });
  setTimeout(() => process.exit(1), 10000).unref();
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
