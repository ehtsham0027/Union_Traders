import {customValuesSchema} from '../shared/document-studio/fixed-design.js';
import { Decimal } from "decimal.js";
import { z } from "zod";
import type { Knex } from "knex";
import {sectionTotals} from '../shared/line-sections.js';

export class WorkflowError extends Error {
  constructor(message: string, public status = 400, public fields: Record<string, string> = {}) { super(message); }
}
export type Actor = { id: number; role: string; active: boolean | number; name: string; email: string };
export type Data = Record<string, any>;
export const validDate = (value: string) => { const date = new Date(value); return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value; };
const decimal = (places: number, maximum = "1000000000000") => z.union([z.number().finite(), z.string()]).transform(value => String(value)).refine(value => /^\d+(\.\d+)?$/.test(value) && new Decimal(value).decimalPlaces() <= places && new Decimal(value).lte(maximum), "Enter a non-negative decimal value within the allowed precision.");
export const lineSchema = z.object({
  customFields:customValuesSchema.optional(),
  description: z.string().trim().min(1).max(2000),
  quantity: decimal(6, "1000000000"), price: decimal(2), tax: decimal(2).optional(),
  itemId: z.string().max(36).nullable().optional(),
  taxRate: decimal(6, "100").nullable().optional(), taxOverrideReason: z.string().trim().max(500).optional(),
  taxInclusive: z.boolean().optional(),
  lineSection: z.enum(['items','works']).optional(),
});
export const transactionSchema = z.object({
  pricesIncludeTax:z.boolean().optional(),
  taxInclusiveSections:z.object({items:z.boolean(),works:z.boolean()}).optional(),
  customFields:customValuesSchema.optional(),
  internalNotes:z.string().max(4000).default(''),
  sourceExtractionId:z.string().max(36).nullable().optional(),
  documentNotes:z.record(z.string(),z.string().max(4000)).optional(),
  clientRequestId: z.string().regex(/^[a-zA-Z0-9-]{16,80}$/).optional(),
  customer: z.string().trim().min(1).max(255), customerId: z.string().max(36).nullable().optional(),
  firm: z.string().trim().min(1).max(255), firmId: z.string().max(36).optional(),
  po: z.string().trim().max(255).default(""), poDate: z.string().refine(validDate, "Enter a valid PO date.").nullable().optional(), date: z.string().refine(validDate, "Enter a valid date."),
  items: z.array(lineSchema).min(1).max(1000),
  remarks: z.string().max(4000).default(""), numberOverride: z.string().trim().max(180).optional(),
  version: z.number().int().min(1).optional(),
});
export function totals(items: Data[]) {
  let subtotal = new Decimal(0), taxTotal = new Decimal(0);
  const lines = items.map(item => {
    const amount = new Decimal(item.quantity).mul(item.price).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const calculated = item.taxRate == null ? new Decimal(item.tax || 0) : (item.taxInclusive ? amount.minus(amount.div(new Decimal(1).plus(new Decimal(item.taxRate).div(100))).toDecimalPlaces(2, Decimal.ROUND_HALF_UP)) : amount.mul(item.taxRate).div(100)).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
    const tax = new Decimal(item.tax ?? calculated);
    if (item.taxRate != null && !tax.eq(calculated) && !item.taxOverrideReason?.trim()) throw new WorkflowError("Give a reason when overriding the calculated tax amount.");
    const base = item.taxInclusive ? amount.minus(tax) : amount;
    if (base.isNegative()) throw new WorkflowError("GST cannot exceed the GST-inclusive line amount.");
    subtotal = subtotal.add(base); taxTotal = taxTotal.add(tax);
    return { ...item, quantity: new Decimal(item.quantity).toFixed(), price: new Decimal(item.price).toFixed(2), tax: tax.toFixed(2), taxRate: item.taxRate ?? null, lineTotal: base.add(tax).toFixed(2) };
  });
  const grandTotal = subtotal.add(taxTotal);
  if (grandTotal.isNegative() || grandTotal.gt("1000000000000")) throw new WorkflowError("The grand total must be between zero and the supported limit.");
  return { items: lines, subtotal: subtotal.toFixed(2), taxTotal: taxTotal.toFixed(2), amount: grandTotal.toFixed(2), sectionTotals:sectionTotals(lines) };
}
export function admin(actor: Actor) { if (actor.role !== "super_admin") throw new WorkflowError("Super Admin access is required.", 403); }
export async function permit(db: Knex | Knex.Transaction, actor: Actor, firmId: string, action = "read") {
  if (actor.role === "super_admin") return;
  const access = await db("uts_user_firms").where({ user_id: actor.id, firm_id: firmId }).first();
  const allowed: string[] = access ? JSON.parse(access.permissions) : [];
  if (!allowed.includes("read") || !allowed.includes(action)) throw new WorkflowError("You do not have permission for this firm or action.", 403);
}
export async function resolveFirm(db: Knex | Knex.Transaction, details: Data) {
  const rows = await db("uts_business_records").where({ kind: "firms" }).whereNull("deleted_at");
  const firm = rows.find(row => details.firmId ? row.id === details.firmId : JSON.parse(row.data).name === details.firm);
  if (!firm) throw new WorkflowError("Select an existing firm from the directory.");
  return firm;
}
export function auditSafe(value: any): any {
  if (value == null) return value;
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(auditSafe);
  if (typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key,item])=>[key, /password|token|secret|credential|smtp|cookie|encryption|logoDataUrl/i.test(key) ? '[REDACTED]' : auditSafe(item)]));
  return value;
}
export async function audit(db: Knex | Knex.Transaction, actor: Actor | null, action: string, reference: string, metadata: Data = {}) {
  await db("uts_audit_events").insert({ event_type: action, actor_type: actor ? "user" : "system", actor_reference: actor ? String(actor.id) : null, summary: `${action}: ${reference}`, metadata: JSON.stringify(auditSafe(metadata)), module: metadata.module || action.split('.')[0], entity: metadata.entity || action.split('.')[0], entity_id: reference.slice(0,120), action, before_values: metadata.before == null ? null : JSON.stringify(auditSafe(metadata.before)), after_values: metadata.after == null ? null : JSON.stringify(auditSafe(metadata.after)) });
}
