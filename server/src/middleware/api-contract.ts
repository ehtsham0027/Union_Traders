import { randomBytes } from "node:crypto";
import type { RequestHandler } from "express";

const codes: Record<number, string> = { 400: "VALIDATION_ERROR", 401: "UNAUTHENTICATED", 403: "FORBIDDEN", 404: "NOT_FOUND", 409: "CONFLICT", 413: "PAYLOAD_TOO_LARGE", 415: "UNSUPPORTED_MEDIA_TYPE", 422: "UNPROCESSABLE_DOCUMENT", 429: "RATE_LIMITED", 503: "SERVICE_UNAVAILABLE", 504: "UPSTREAM_TIMEOUT" };
export const apiContract: RequestHandler = (req, res, next) => {
  const requestId = randomBytes(12).toString("hex");
  res.locals.requestId = requestId;
  res.setHeader("X-Request-ID", requestId);
  const json = res.json.bind(res);
  res.json = ((body: any) => {
    if (res.statusCode >= 400 && body?.error) {
      const message = typeof body.error === "string" ? body.error : body.error.message;
      const details = { code: body.code || codes[res.statusCode] || "INTERNAL_ERROR", message, fields: body.fields || body.error.fields || {}, request_id: requestId };
      body = { error: details };
    }
    return json(body);
  }) as typeof res.json;
  next();
};
