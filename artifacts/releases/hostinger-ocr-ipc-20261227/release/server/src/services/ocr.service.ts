import { env } from "../config/env.js";
import { ocrAvailable, extractLocalOcr } from "./local-ocr.service.js";
import { OcrIpcError } from './ocr-ipc-protocol.js';

export class OcrError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export async function extractPurchaseOrder(pdf: Buffer, fileName: string): Promise<Record<string, unknown>> {
  if (!ocrAvailable() || !env.OCR_API_TOKEN) throw new OcrError(env.OCR_MODE === "local" ? "The local OCR engine is starting or unavailable. Please retry shortly, or enter the document manually." : "OCR is not configured. Set OCR_API_TOKEN on the server.", 503);
  if (!pdf.length || !pdf.subarray(0, 1024).includes(Buffer.from("%PDF-"))) throw new OcrError("Select a valid, non-empty PDF.", 400);
  if (pdf.length > 25 * 1024 * 1024) throw new OcrError("The PDF must be 25 MB or smaller.", 413);
  if (env.OCR_MODE === 'local' && env.OCR_LOCAL_TRANSPORT === 'stdio') {
    try { return await extractLocalOcr(pdf, fileName); }
    catch (error) {
      const status = error instanceof OcrIpcError ? error.status : 503;
      const messages: Record<number, string> = { 400: 'Select a valid, non-empty PDF.', 413: 'The PDF exceeds the OCR service size limit.',
        415: 'The OCR service does not support this file type.', 422: 'The OCR service could not read this PDF. Check the file or enter the document manually.',
        429: 'The OCR service is busy. Wait before retrying.', 503: 'The OCR service is temporarily unavailable.', 504: 'OCR processing timed out. Try a smaller PDF.' };
      throw new OcrError(messages[status] || 'The OCR service returned an invalid response.', status);
    }
  }
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), fileName);
  try {
    const response = await fetch(env.OCR_URL, {
      method: "POST", headers: { "X-OCR-Token": env.OCR_API_TOKEN, Accept: "application/json" },
      body: form, redirect: "error", signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) {
      const messages: Record<number, string> = { 401: "The OCR service rejected the server API token. Contact an administrator.", 403: "The OCR service denied access. Contact an administrator.", 413: "The PDF exceeds the OCR service size limit.", 415: "The OCR service does not support this file type.", 422: "The OCR service could not read this PDF. Check the file or enter the document manually.", 429: "The OCR service is busy. Wait before retrying.", 503: "The OCR service is temporarily unavailable.", 504: "OCR processing timed out. Try a smaller PDF." };
      throw new OcrError(messages[response.status] || "The OCR service could not process this PDF.", [413, 415, 422, 429, 503, 504].includes(response.status) ? response.status : 502);
    }
    const text = await response.text();
    if (text.length > 10 * 1024 * 1024) throw new OcrError("The OCR response was too large. Try a smaller PDF.");
    let result;
    try { result = JSON.parse(text); } catch { throw new OcrError("The OCR service returned an invalid response."); }
    if (!result || typeof result !== "object" || (!result.document && !Array.isArray(result.pages))) throw new OcrError("The OCR service did not return document or page data.");
    return result;
  } catch (error) {
    if (error instanceof OcrError) throw error;
    throw new OcrError("Could not reach the OCR service or processing timed out. Please try again.", (error as Error).name === "TimeoutError" ? 504 : 503);
  }
}
