import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  FRONTEND_ORIGIN: z.string().default("http://localhost:5173"),
  INSTALLATION_SECRET: z.preprocess((value) => value === "" ? undefined : value, z.string().min(32).optional()),
  APP_ENCRYPTION_KEY: z.preprocess((value) => value === "" ? undefined : value, z.string().regex(/^[a-fA-F0-9]{64}$/).optional()),
  PRIVATE_DATA_DIR: z.string().default("./private-data"),
  PUBLIC_WEB_ROOT: z.string().optional(),
  OCR_MODE: z.enum(["local", "external"]).default("local"),
  OCR_LOCAL_TRANSPORT: z.enum(["http", "stdio"]).default("http"),
  OCR_PYTHON: z.string().optional(),
  TESSERACT_CMD: z.string().optional(),
  OCR_URL: z.string().url().default("http://127.0.0.1:8001/ocr"),
  OCR_API_TOKEN: z.string().optional(),
  APP_URL: z.preprocess(value => value === "" ? undefined : value, z.string().url().optional()),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.enum(["true", "false"]).default("false"),
  SMTP_USER: z.string().optional(), SMTP_PASSWORD: z.string().optional(),
  SMTP_FROM: z.preprocess(value => value === "" ? undefined : value, z.string().email().optional()),
  SERVE_FRONTEND: z.enum(["true", "false"]).default("false"),
  LOCAL_MAILBOX: z.enum(["true", "false"]).default("false"),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  throw new Error("Invalid server environment configuration. Check server/.env against server/.env.example.");
}

export const env = parsed.data;
