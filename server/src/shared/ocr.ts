type Json = Record<string, any>;
export type ReviewItem = { description: string; quantity: string; price: string; tax: string; taxRate?:string; sourceAmount: string; itemId?:string|null };
const text = (value: unknown) => typeof value === "string" || typeof value === "number" ? String(value) : "";
export function numericText(value: unknown): string {
  const raw = text(value).trim().replace(/,/g, "");
  return /^\d+(\.\d+)?$/.test(raw) ? raw : "";
}
export function poDate(value: unknown): string {
  const raw = text(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) return raw.slice(0, 10);
  const match = raw.match(/(\d{1,2})\s+([A-Za-z]{3,9}),?\s+(\d{4})/);
  const reverse = raw.match(/([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/);
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const month = months.indexOf((match?.[2] || reverse?.[1] || "").slice(0, 3).toLowerCase());
  if (month < 0) return "";
  return `${match?.[3] || reverse?.[3]}-${String(month + 1).padStart(2, "0")}-${(match?.[1] || reverse?.[2] || "").padStart(2, "0")}`;
}
export function normalizeOcr(result: Json) {
  const documents: Json[] = result.document ? [result.document] : Array.isArray(result.pages) ? result.pages : [];
  const docs = documents.filter(doc => doc && typeof doc === "object");
  const metadata = Object.assign({}, ...docs.map(doc => doc.metadata || {}));
  const items: ReviewItem[] = docs.flatMap(doc => (Array.isArray(doc.rows) ? doc.rows : []).filter((row: unknown) => row && typeof row === "object").map((row: Json) => ({
    description: [text(row.item), text(row.description)].filter(Boolean).filter((value, index, values) => values.indexOf(value) === index).join(" — "),
    quantity: numericText(row.quantity), price: numericText(row.price), tax: numericText(row.tax), sourceAmount: numericText(row.amount),
    taxRate:numericText(text(row.tax_percent??row.tax_rate??row.taxRate).replace(/%\s*$/,'')),
  })));
  const issues = docs.flatMap(doc => [...(Array.isArray(doc.issues) ? doc.issues.map(text) : []), ...(doc.type !== "purchase_order" ? ["A section was not recognized as a purchase order. Verify the document type."] : [])]);
  const references = [...new Set(docs.map(doc => text(doc.metadata?.po_number)).filter(Boolean))];
  if (references.length > 1) issues.push("This PDF contains multiple PO numbers. Split it into one purchase order per upload before making a bill.");
  return { metadata, customer: text(metadata.customer || metadata.buyer || metadata.department), po: text(metadata.po_number), date: poDate(metadata.po_date), items, issues, multipleOrders: references.length > 1, documents: docs };
}
