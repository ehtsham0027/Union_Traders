import type { Knex } from "knex";

const prefixes: Record<string, string> = {
  transactions: "TXN", customers: "CUS", products: "PRD", firms: "FIR", bills: "BIL", invoices: "INV",
  "delivery-challans": "DC", quotations: "QT", "purchase-orders": "PO", extractions: "OCR",
};

export async function nextRecordId(trx: Knex.Transaction, kind: string): Promise<string> {
  const prefix = prefixes[kind];
  if (!prefix) throw new Error("Unsupported record kind.");
  const key = `id:${kind}`;
  // An upsert takes an exclusive row lock; INSERT IGNORE can deadlock when
  // concurrent requests upgrade shared locks before incrementing a sequence.
  await trx("uts_document_sequences").insert({ kind: key, last_number: 0 }).onConflict("kind").merge({ last_number: trx.raw("last_number") });
  const sequence = await trx("uts_document_sequences").where({ kind: key }).forUpdate().first();
  const next = sequence.last_number + 1;
  await trx("uts_document_sequences").where({ kind: key }).update({ last_number: next });
  return `${prefix}-${String(next).padStart(6, "0")}`;
}
