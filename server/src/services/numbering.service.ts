import type { Knex } from "knex";
import { WorkflowError, type Actor, admin, audit } from "./workflow-policy.service.js";

export const documentPrefixes: Record<string, string> = { bills: "BIL-", invoices: "INV-", "delivery-challans": "DC-", quotations: "QT-" };
export async function previewNumber(db:Knex|Knex.Transaction,firmId:string,kind:string,settings:any,timezone='Asia/Karachi'){
 const year=Number(new Intl.DateTimeFormat('en',{timeZone:timezone,year:'numeric'}).format(new Date()));
 let next=settings.annual_reset&&settings.sequence_year!==year?1:Number(settings.next_number);
 for(;;){const number=`${settings.prefix}${String(next).padStart(settings.padding,'0')}${settings.suffix}`;if(!await db('uts_document_numbers').where({firm_id:firmId,kind,number}).first())return number;next++;}
}
export async function allocateNumber(trx: Knex.Transaction, firmId: string, kind: string, documentId: string, override?: string, actor?: Actor) {
  const prefix = documentPrefixes[kind];
  if (!prefix) throw new WorkflowError("Unsupported document type.");
  await trx("uts_numbering_settings").insert({ firm_id: firmId, kind, prefix, next_number: 1 }).onConflict(["firm_id", "kind"]).merge({ next_number: trx.raw("next_number") });
  const settings = await trx("uts_numbering_settings").where({ firm_id: firmId, kind }).forUpdate().first();
  if (override) { if (!actor) throw new WorkflowError("Number override requires an authenticated administrator.", 403); admin(actor); }
  const preferences = await trx("uts_firm_settings").where({ firm_id: firmId }).first();
  const timezone = preferences ? JSON.parse(preferences.data).timezone || "Asia/Karachi" : "Asia/Karachi";
  const year = Number(new Intl.DateTimeFormat("en", { timeZone: timezone, year: "numeric" }).format(new Date()));
  let next = settings.annual_reset && settings.sequence_year !== year ? 1 : Number(settings.next_number);
  let number = override || "";
  if (!override) {
    // A reset cannot reuse a number that has already been allocated.
    for (;;) {
      number = `${settings.prefix}${String(next).padStart(settings.padding, "0")}${settings.suffix}`;
      next++;
      if (!(await trx("uts_document_numbers").where({ firm_id: firmId, kind, number }).first())) break;
    }
  }
  if (await trx("uts_document_numbers").where({ firm_id: firmId, kind, number }).first()) throw new WorkflowError("This document number is already used in the selected firm.", 409, {numberOverride:"This number is already used in the selected firm."});
  await trx("uts_document_numbers").insert({ document_id: documentId, firm_id: firmId, kind, number });
  await trx("uts_numbering_settings").where({ firm_id: firmId, kind }).update({ next_number: next, sequence_year: year });
  if (override) await audit(trx, actor!, "number.overridden", documentId, { number });
  return number;
}
