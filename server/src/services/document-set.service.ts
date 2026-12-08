import type { Knex } from "knex";
import { nextRecordId } from "./record-id.service.js";

const prefixes: Record<string, string> = { bills: "BIL", invoices: "INV", "delivery-challans": "DC", quotations: "QT" };

export async function nextDocumentNumber(trx: Knex.Transaction, kind: string): Promise<string> {
  await trx("uts_document_sequences").insert({ kind, last_number: 0 }).onConflict("kind").merge({ last_number: trx.raw("last_number") });
  const sequence = await trx("uts_document_sequences").where({ kind }).forUpdate().first();
  const next = sequence.last_number + 1;
  await trx("uts_document_sequences").where({ kind }).update({ last_number: next });
  return `${prefixes[kind]}-${String(next).padStart(6, "0")}`;
}

// The caller holds the bill row lock (or has just inserted the bill) in trx.
export async function ensureBillDocuments(trx: Knex.Transaction, billId: string, bill: Record<string, unknown>) {
  const linkedDocuments: { id: string; kind: string; number: string }[] = [];
  const links: Record<string, string> = { billId };
  for (const [kind, field] of [["invoices", "invoiceId"], ["delivery-challans", "deliveryChallanId"]]) {
    let existing = typeof bill[field] === "string" ? await trx("uts_business_records").where({ id: bill[field], kind }).first() : undefined;
    if (!existing) existing = await trx("uts_business_records").where({ kind }).whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.billId')) = ?", [billId]).first();
    const id = existing?.id || await nextRecordId(trx, kind);
    const number = existing ? JSON.parse(existing.data).number : await nextDocumentNumber(trx, kind);
    links[field] = id;
    linkedDocuments.push({ id, kind, number });
    if (!existing) {
      const { number: billNumber, invoiceId, deliveryChallanId, ...details } = bill;
      await trx("uts_business_records").insert({ id, kind, data: JSON.stringify({ ...details, billId, number, status: "Draft" }) });
    }
  }
  const updatedBill = { ...bill, ...links };
  await trx("uts_business_records").where({ id: billId }).update({ data: JSON.stringify(updatedBill) });
  return { bill: updatedBill, linkedDocuments };
}

export async function completeExistingBillDocuments(database: Knex): Promise<void> {
  const bills = await database("uts_business_records").where({ kind: "bills" }).whereNull("deleted_at").select("id").orderBy("id");
  for (const bill of bills) {
    await database.transaction(async trx => {
      const row = await trx("uts_business_records").where({ id: bill.id, kind: "bills" }).whereNull("deleted_at").forUpdate().first();
      if (row) await ensureBillDocuments(trx, row.id, JSON.parse(row.data));
    });
  }
}
