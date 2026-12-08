import express, { Router, type Request, type Response, type NextFunction } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { getDatabase } from "../database/knex.js";
import { findSession } from "./auth.routes.js";
import { extractPurchaseOrder, OcrError } from "../services/ocr.service.js";
import { env } from "../config/env.js";
import { nextRecordId } from "../services/record-id.service.js";
import { ensureBillDocuments, nextDocumentNumber } from "../services/document-set.service.js";

const router = Router();
const handle = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
  void fn(req, res).catch(error => {
    if (error instanceof OcrError) { res.status(error.status).json({ error: error.message }); return; }
    next(error);
  });
};
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  void findSession(req).then(session => {
    if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
    res.locals.userId = session.user.id;
    next();
  }).catch(next);
});

const kinds = ["bills", "invoices", "delivery-challans", "quotations", "purchase-orders", "customers", "products", "firms"] as const;
const kindSchema = z.enum(kinds);
const money = z.number().finite().min(0).max(1e12).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < .01, "Use at most two decimal places for currency.");
const quantity = z.number().finite().min(0).max(1e9).refine(value => Math.abs(value * 1e6 - Math.round(value * 1e6)) < .01, "Use at most six decimal places for quantities.");
const lineSchema = z.object({ description: z.string().trim().min(1).max(2000), unit: z.string().max(80).default(""), quantity, price: money, tax: money.default(0) });
const validDate = (value: string) => { const date = new Date(value); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value; };
const billSchema = z.object({ customer: z.string().trim().min(1).max(255), firm: z.string().trim().min(1).max(255), po: z.string().trim().min(1).max(255), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(validDate), items: z.array(lineSchema).min(1).max(1000), reviewed: z.literal(true) });
const recordSchema = z.object({
  name: z.string().trim().max(255).optional(), customer: z.string().trim().max(255).optional(), firm: z.string().max(255).optional(),
  contact: z.string().max(255).optional(), phone: z.string().max(80).optional(), email: z.string().max(254).optional(),
  unit: z.string().max(80).optional(), price: money.optional(), category: z.string().max(80).optional(),
  po: z.string().max(255).optional(), date: z.string().max(40).optional(), amount: money.optional(),
  items: z.array(lineSchema).max(1000).optional(), status: z.enum(["Draft", "Issued", "Pending review", "Converted", "Active", "Needs review"]).optional(),
});
const decodeRecord = (row: { id: string; kind: string; data: string; deleted_at?: unknown }) => ({ ...JSON.parse(row.data), id: row.id, kind: row.kind, deleted: !!row.deleted_at });
export const calculateBill = (items: z.infer<typeof lineSchema>[]) => {
  const subtotalCents = items.reduce((sum, item) => sum + (BigInt(Math.round(item.quantity * 1e6)) * BigInt(Math.round(item.price * 100)) + 500000n) / 1000000n, 0n);
  const taxCents = items.reduce((sum, item) => sum + BigInt(Math.round(item.tax * 100)), 0n);
  if (subtotalCents + taxCents > 100000000000000n) throw new OcrError("The document total exceeds the supported limit.", 400);
  return { subtotal: Number(subtotalCents) / 100, taxTotal: Number(taxCents) / 100, amount: Number(subtotalCents + taxCents) / 100 };
};

router.get("/workspace", handle(async (_req, res) => {
  const db = await getDatabase();
  const rows = await db("uts_business_records").orderBy("created_at", "desc");
  res.json({ records: rows.map(decodeRecord) });
}));

router.post("/records/:kind", handle(async (req, res) => {
  const kind = kindSchema.safeParse(req.params.kind);
  const parsed = recordSchema.safeParse(req.body);
  if (!kind.success || !parsed.success) { res.status(400).json({ error: "Check the record details." }); return; }
  const directory = ["customers", "products", "firms"].includes(kind.data);
  if (directory ? !parsed.data.name : (!parsed.data.customer || !parsed.data.firm || !parsed.data.date)) { res.status(400).json({ error: directory ? "Enter a name." : "Enter a customer, firm and date." }); return; }
  if (kind.data === "purchase-orders") { res.status(400).json({ error: "Create purchase orders through PDF extraction and review." }); return; }
  const db = await getDatabase();
  if (!directory && !validDate(parsed.data.date!)) { res.status(400).json({ error: "Enter a valid document date." }); return; }
  const record = await db.transaction(async trx => {
    const id = await nextRecordId(trx, kind.data);
    const data = { ...parsed.data, ...(directory ? {} : { number: await nextDocumentNumber(trx, kind.data), amount: parsed.data.amount ?? 0, po: parsed.data.po ?? "" }), status: directory ? "Active" : "Draft" };
    if (data.items?.length) Object.assign(data, calculateBill(data.items));
    await trx("uts_business_records").insert({ id, kind: kind.data, data: JSON.stringify(data) });
    if (kind.data === "bills") {
      const set = await ensureBillDocuments(trx, id, data);
      return { ...set.bill, id, kind: kind.data, linkedDocuments: set.linkedDocuments };
    }
    return { ...data, id, kind: kind.data };
  });
  res.status(201).json({ record });
}));

router.patch("/records/:id", handle(async (req, res) => {
  const parsed = recordSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Check the record details." }); return; }
  const db = await getDatabase();
  const row = await db("uts_business_records").where({ id: req.params.id }).whereNull("deleted_at").first();
  if (!row) { res.status(404).json({ error: "Record not found." }); return; }
  const data = { ...JSON.parse(row.data), ...parsed.data };
  const directory = ["customers", "products", "firms"].includes(row.kind);
  if (directory ? !data.name?.trim() : (!data.customer?.trim() || !data.firm?.trim() || !validDate(data.date || ""))) { res.status(400).json({ error: "Enter the required name or document customer, firm and date." }); return; }
  if (data.items?.length) Object.assign(data, calculateBill(data.items));
  await db("uts_business_records").where({ id: row.id }).update({ data: JSON.stringify(data), updated_at: db.fn.now() });
  res.json({ record: { ...data, id: row.id, kind: row.kind } });
}));

router.delete("/records/:id", handle(async (req, res) => {
  const db = await getDatabase();
  await db("uts_business_records").where({ id: req.params.id }).whereNull("deleted_at").update({ deleted_at: db.fn.now() });
  res.json({ success: true });
}));
router.post("/records/:id/restore", handle(async (req, res) => {
  await (await getDatabase())("uts_business_records").where({ id: req.params.id }).update({ deleted_at: null });
  res.json({ success: true });
}));

router.get("/ocr/status", handle(async (_req, res) => { res.json({ configured: !!env.OCR_API_TOKEN, provider: "BuildTrack OCR", maxFileSizeMB: 25 }); }));
const ocrLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many OCR requests. Please wait and try again." } });
router.post("/purchase-orders/extract", ocrLimiter, express.raw({ type: "application/pdf", limit: "25mb" }), handle(async (req, res) => {
  if (!Buffer.isBuffer(req.body)) { res.status(400).json({ error: "Upload a PDF using application/pdf." }); return; }
  let fileName: string;
  try { fileName = decodeURIComponent(String(req.headers["x-file-name"] || "purchase-order.pdf")).replace(/^.*[\\/]/, "").slice(0, 255); }
  catch { res.status(400).json({ error: "Invalid file name." }); return; }
  try {
    const result = await extractPurchaseOrder(req.body, fileName);
    const db = await getDatabase();
    const id = await db.transaction(async trx => {
      const id = await nextRecordId(trx, "extractions");
      await trx("uts_ocr_extractions").insert({ id, file_name: fileName, result: JSON.stringify(result), created_by: res.locals.userId });
      return id;
    });
    res.json({ id, fileName, result });
  } catch (error) {
    if (error instanceof OcrError) { res.status(error.status).json({ error: error.message }); return; }
    throw error;
  }
}));

router.post("/purchase-orders/:id/bill", handle(async (req, res) => {
  const parsed = billSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Review the customer, firm, PO reference, date and all item quantities/prices, then confirm verification." }); return; }
  const db = await getDatabase();
  try { calculateBill(parsed.data.items); } catch { res.status(400).json({ error: "The document total exceeds the supported limit." }); return; }
  const result = await db.transaction(async trx => {
    const extraction = await trx("uts_ocr_extractions").where({ id: req.params.id }).forUpdate().first();
    if (!extraction) return { status: 404, error: "Extraction not found." };
    if (extraction.bill_id) return { status: 409, error: "This extraction has already been converted to a bill." };
    const source = JSON.parse(extraction.result);
    const sections = source.document ? [source.document] : source.pages || [];
    const references = new Set(sections.map((section: { metadata?: { po_number?: string } }) => section.metadata?.po_number).filter(Boolean));
    if (references.size > 1) return { status: 400, error: "This PDF contains multiple purchase orders. Split it into one PO per upload before making a bill." };
    const id = await nextRecordId(trx, "bills");
    const { reviewed, ...details } = parsed.data;
    const data = { ...details, ...calculateBill(details.items), number: await nextDocumentNumber(trx, "bills"), status: "Draft", sourceExtractionId: extraction.id };
    await trx("uts_business_records").insert({ id, kind: "bills", data: JSON.stringify(data) });
    const set = await ensureBillDocuments(trx, id, data);
    await trx("uts_business_records").insert({ id: await nextRecordId(trx, "purchase-orders"), kind: "purchase-orders", data: JSON.stringify({ ...details, ...calculateBill(details.items), number: details.po, status: "Converted", billId: id, sourceExtractionId: extraction.id, fileName: extraction.file_name }) });
    await trx("uts_ocr_extractions").where({ id: extraction.id }).update({ bill_id: id });
    return { status: 201, record: { ...set.bill, id, kind: "bills" }, linkedDocuments: set.linkedDocuments };
  });
  res.status(result.status).json(result);
}));

export default router;
