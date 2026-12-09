import nodemailer from "nodemailer";
import { env } from "../config/env.js";
import { localMailboxEnabled, saveLocalEmail } from "./local-mailbox.service.js";

export function recoveryConfigured() { return !!(env.APP_URL && (localMailboxEnabled() || env.SMTP_HOST && env.SMTP_FROM && (env.NODE_ENV !== "production" || env.APP_URL.startsWith("https://")))); }
export async function sendRecoveryEmail(email: string, token: string) {
  if (!recoveryConfigured()) throw new Error("Password recovery delivery is not configured.");
  const url = new URL(env.APP_URL!);
  url.hash = `/reset-password?token=${encodeURIComponent(token)}`;
  const subject = "Reset your Business Suite password";
  const text = `A password reset was requested for your Business Suite account.\n\nOpen this link within 30 minutes:\n${url.toString()}\n\nIf you did not request this, ignore this email. Your password has not changed.`;
  if (localMailboxEnabled()) { await saveLocalEmail(email, subject, text); return; }
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE === "true",
    requireTLS: env.NODE_ENV === "production" && env.SMTP_SECURE !== "true",
    ...(env.SMTP_USER ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
    connectionTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  try { await transport.sendMail({ from: env.SMTP_FROM, to: email, subject, text }); }
  finally { transport.close(); }
}
