import { env } from "../config/env.js";

export class OcrError extends Error {
  constructor(message: string, public status = 502) { super(message); }
}

export async function extractPurchaseOrder(pdf: Buffer, fileName: string): Promise<Record<string, unknown>> {
  if (!env.OCR_API_TOKEN) throw new OcrError("OCR is not configured. Set OCR_API_TOKEN on the server.", 503);
  if (!pdf.length || !pdf.subarray(0, 1024).includes(Buffer.from("%PDF-"))) throw new OcrError("Select a valid, non-empty PDF.", 400);
  if (pdf.length > 25 * 1024 * 1024) throw new OcrError("The PDF must be 25 MB or smaller.", 413);
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(pdf)], { type: "application/pdf" }), fileName);
  try {
    const response = await fetch(env.OCR_URL, {
      method: "POST", headers: { "X-OCR-Token": env.OCR_API_TOKEN, Accept: "application/json" },
      body: form, redirect: "error", signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw new OcrError(response.status === 401 || response.status === 403 ? "The OCR service rejected the server's API token." : `The OCR service returned HTTP ${response.status}. Please try again.`);
    const text = await response.text();
    if (text.length > 10 * 1024 * 1024) throw new OcrError("The OCR response was too large. Try a smaller PDF.");
    let result;
    try { result = JSON.parse(text); } catch { throw new OcrError("The OCR service returned an invalid response."); }
    if (!result || typeof result !== "object" || (!result.document && !Array.isArray(result.pages))) throw new OcrError("The OCR service did not return document or page data.");
    return result;
  } catch (error) {
    if (error instanceof OcrError) throw error;
    throw new OcrError("Could not reach the OCR service or processing timed out. Please try again.");
  }
}
