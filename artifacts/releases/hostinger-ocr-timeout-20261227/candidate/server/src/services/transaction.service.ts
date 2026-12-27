import {lockSettlements,reconcileBill,billFinancials} from './payment-settlement.service.js';
import {billSettlement} from './customer-finance.service.js';
import {permitModule,recordModule,permitDirectory} from './module-permissions.service.js';
import type { Knex } from "knex";
import { createHash } from "node:crypto";
import { purchaseOrderIdentity } from "./po-identity.service.js";
import { nextRecordId } from "./record-id.service.js";
import { allocateNumber } from "./numbering.service.js";
import { registerTransactionMasters } from "./master-registration.service.js";
import { syncRelationalMaster } from './relational-master.service.js';
import {validateEditorSource} from './editor-metadata.service.js';
import {retainTemporaryPurchaseOrder} from './temporary-purchase-order.service.js';
import { captureDocumentPrint,lockPrintFirm } from './print-context.service.js';
import {kindSchema} from '../shared/document-studio/primitives.js';
import { audit, permit, resolveFirm, totals, transactionSchema, WorkflowError, type Actor, type Data } from "./workflow-policy.service.js";

export const documentKinds = ["bills", "invoices", "delivery-challans"];
export async function snapshot(trx: Knex.Transaction, id: string, data: Data, actor: Actor | null, action: string) {
  const record=await trx('uts_business_records').where({id}).first();
  if(record && ['firms','customers','products','quotations'].includes(record.kind)) await syncRelationalMaster(trx,id,record.kind,data);
  await trx('uts_business_records').where({id}).forUpdate().first();
  const latest=await trx('uts_record_versions').where({record_id:id}).orderBy('version','desc').forUpdate().first();
  await audit(trx,actor,`record.snapshot_${action}`,id,{module:recordModule(record?.kind||'records'),entity:record?.kind||'record',firmId:data.firmId,before:latest?JSON.parse(latest.snapshot):null,after:data});
  const [recordSnapshotId]=await trx("uts_record_versions").insert({ record_id: id, transaction_id: data.transactionId || null, version: Number(latest?.version||0)+1, snapshot: JSON.stringify(data), actor_id: actor?.id || null, action });
  const kind=kindSchema.safeParse(record?.kind);
  if(kind.success&&actor)await captureDocumentPrint(trx,id,kind.data,data,actor,action,String(recordSnapshotId));
}
async function saveLines(trx: Knex.Transaction, id: string, items: Data[]) {
  await trx("uts_transaction_lines").where({ transaction_id: id }).delete();
  if (items.length) await trx("uts_transaction_lines").insert(items.map((item, position) => ({ transaction_id: id, position, item_id: item.itemId || null, description: item.description, quantity: item.quantity, unit_price: item.price, tax_rate: item.taxRate ?? null, tax_amount: item.tax || 0, line_total: item.lineTotal })));
}
async function validated(trx: Knex.Transaction, input: Data, actor: Actor, action: string) {
  const parsed = transactionSchema.safeParse(input);
  if (!parsed.success) throw new WorkflowError(parsed.error.issues[0].message, 400, Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  const firm = await resolveFirm(trx, parsed.data);
  const settings=await trx('uts_firm_settings').where({firm_id:firm.id}).first();
  if(settings&&JSON.parse(settings.data).currency&&JSON.parse(settings.data).currency!=='PKR')throw new WorkflowError('Customer accounting uses PKR. Set this firm currency to PKR before saving a bill.');
  await permit(trx, actor, firm.id, action);
  const customers = await trx("uts_business_records").where({ kind: "customers" }).whereNull("deleted_at");
  const matches = customers.filter(row => parsed.data.customerId ? row.id === parsed.data.customerId : JSON.parse(row.data).name === parsed.data.customer);
  if (matches.length > 1) throw new WorkflowError("Select a customer by its directory ID; this name is ambiguous.");
  const customer = matches[0];
  if (customer) parsed.data.customerId = customer.id;
  if (parsed.data.customerId && !customer) throw new WorkflowError("Select an active customer.");
  if (customer) {
    const associations = JSON.parse(customer.data).firmIds;
    if (associations?.length && !associations.includes(firm.id) && !JSON.parse(customer.data).registeredFromTransaction) throw new WorkflowError("This customer is not associated with the selected firm.");
  }
  for (const item of parsed.data.items) if (item.itemId) {
    const product = await trx("uts_business_records").where({ id: item.itemId, kind: "products" }).whereNull("deleted_at").first();
    if (!product) throw new WorkflowError("Select an active catalogue item.");
  }
  const { numberOverride, clientRequestId, ...details } = parsed.data;
  return { ...details, firmId: firm.id, firm: JSON.parse(firm.data).name, ...totals(details.items) };
}
export async function createTransaction(trx: Knex.Transaction, input: Data, actor: Actor, source: Data = {}) {
  await permitModule(trx,actor,'transactions','create');
  const checked=transactionSchema.safeParse(input);
  if(!checked.success)throw new WorkflowError(checked.error.issues[0].message,400,Object.fromEntries(checked.error.issues.map(i=>[i.path.join('.'),i.message])));
  if(!checked.data.clientRequestId)throw new WorkflowError('A save request ID is required.',400);
  const owner=await resolveFirm(trx,input);await lockPrintFirm(trx,actor,owner.id,'create');
  const details = await validated(trx, input, actor, "create");
  if((source.sourceExtractionId||input.sourceExtractionId)&&!details.po)throw new WorkflowError('Enter the PO reference before converting an attached purchase order.');
  let requestKey: string | null = null;
  if (input.clientRequestId) {
    requestKey = createHash("sha256").update(`${actor.id}:${input.clientRequestId}`).digest("hex");
    const requestHash = createHash("sha256").update(JSON.stringify({ input, source })).digest("hex");
    await trx("uts_creation_requests").insert({ id: requestKey, request_hash: requestHash, actor_id: actor.id }).onConflict("id").merge({ id: trx.raw("id") });
    const request = await trx("uts_creation_requests").where({ id: requestKey }).forUpdate().first();
    if (request.request_hash !== requestHash) throw new WorkflowError("This save request was already used with different details. Start a new transaction.", 409);
    if (request.completed) {
      const bill = request.bill_id ? await trx("uts_business_records").where({ id: request.bill_id }).whereNull("deleted_at").forUpdate().first() : null;
      if (!bill) throw new WorkflowError("This request was already completed, and its documents were subsequently removed.", 409);
      const data = JSON.parse(bill.data);
      const linked = await trx("uts_business_records").whereIn("id", [data.invoiceId, data.deliveryChallanId]).orderBy('id').forUpdate();
      return { record: { ...data, id: bill.id, kind: bill.kind }, linkedDocuments: linked.map(row => ({ ...JSON.parse(row.data), id: row.id, kind: row.kind })) };
    }
  }
  const extractionId=source.sourceExtractionId||input.sourceExtractionId;
  if(extractionId){await validateEditorSource(trx,{...details,sourceExtractionId:extractionId},actor,true);source={...source,sourceExtractionId:extractionId};}
  await registerTransactionMasters(trx,details,actor);
  await retainTemporaryPurchaseOrder(trx,{...details,sourceExtractionId:extractionId},actor);
  const po = purchaseOrderIdentity(details);
  details.poDate = po.poDate;
  if (po.identity && await trx("uts_transactions").where({ po_identity: po.identity }).first()) throw new WorkflowError("This PO number and PO date have already been processed.", 409);
  const transactionId = await nextRecordId(trx, "transactions");
  const ids: Record<string, string> = {};
  for (const kind of documentKinds) ids[kind] = await nextRecordId(trx, kind);
  const data: Data = { ...details, ...source, transactionId, version: 1, status: "Issued", billId: ids.bills, invoiceId: ids.invoices, deliveryChallanId: ids["delivery-challans"] };
  try {
    await trx("uts_transactions").insert({ id: transactionId, firm_id: details.firmId, customer_id: details.customerId || null, source_extraction_id: source.sourceExtractionId || null, source_quotation_id: source.sourceQuotationId || null, po_identity: po.identity, po_number: po.poNumber, po_date: po.poDate, data: JSON.stringify(data), subtotal: details.subtotal, tax_total: details.taxTotal, grand_total: details.amount });
  } catch (error) {
    if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new WorkflowError("This PO or quotation has already been processed.", 409);
    throw error;
  }
  const records: Data[] = [];
  // Canonical DECIMAL lines exist before the atomic print capture comparison.
  await saveLines(trx, transactionId, details.items);
  for (const kind of documentKinds) {
    const id = ids[kind];
    await trx("uts_business_records").insert({ id, kind, data: "{}" });
    const number = await allocateNumber(trx, details.firmId, kind, id, kind === "bills" ? input.numberOverride : undefined, actor);
    const document = { ...data, number,documentRemarks:details.documentNotes?.[kind] };
    await trx("uts_business_records").where({ id }).update({ data: JSON.stringify(document) });
    await trx("uts_transaction_documents").insert({ transaction_id: transactionId, document_id: id, kind });
    await snapshot(trx, id, document, actor, "created");
    records.push({ ...document, id, kind });
  }
  await trx('uts_transactions').where({id:transactionId}).update({internal_notes:details.internalNotes||''});
  if(extractionId){const extraction=await trx('uts_ocr_extractions').where({id:extractionId}).first();await trx('uts_ocr_extractions').where({id:extractionId}).update({bill_id:ids.bills,firm_id:details.firmId,state:'Converted',po_number:details.po,po_date:details.poDate,customer:details.customer,estimated_total:details.amount});await trx('uts_business_records').where({id:extraction.po_record_id}).update({data:JSON.stringify({firmId:details.firmId,firm:details.firm,customer:details.customer,number:details.po,po:details.po,date:details.poDate,amount:details.amount,items:details.items,billId:ids.bills,sourceExtractionId:extractionId,sourceTransactionId:transactionId,status:'Converted',fileName:extraction.file_name})});}
  await audit(trx, actor, "transaction.created", transactionId, {module:"transactions",entity:"transaction",firmId:details.firmId,before:null,after:{...data,...billSettlement(details.amount)},financialEffect:{accountDelta:"0.00",outstandingDelta:details.amount}});
  if (requestKey) await trx("uts_creation_requests").where({ id: requestKey }).update({ bill_id: ids.bills, completed: true });
  return { record: records[0], linkedDocuments: records.slice(1) };
}
export async function updateTransaction(trx: Knex.Transaction, id: string, input: Data, actor: Actor) {
  await permitModule(trx,actor,'transactions','edit');
  const link = await trx("uts_transaction_documents").where({ document_id: id }).first();
  if (!link) throw new WorkflowError("Data integrity issue: this document has no canonical transaction.", 409);
  const initial=await trx('uts_transactions').where({id:link.transaction_id}).first();if(!initial)throw new WorkflowError('Transaction not found.',404);
  await lockPrintFirm(trx,actor,initial.firm_id,'edit');
  await lockSettlements(trx);
  const row = await trx("uts_transactions").where({ id: link.transaction_id }).whereNull("deleted_at").forUpdate().first();
  if (!row) throw new WorkflowError("Transaction not found.", 404);
  const previousFinancials=await billFinancials(trx,row,true);
  const old = JSON.parse(row.data);
  await permit(trx, actor, row.firm_id, "edit");
  if (!Number.isInteger(input.version) || input.version !== row.version) throw new WorkflowError("This transaction changed or its version is missing. Refresh before saving.", 409);
  const details = await validated(trx, { ...old, ...input }, actor, "edit");
  if((input.sourceExtractionId||null)!==(old.sourceExtractionId||null)&&input.sourceExtractionId!==undefined)throw new WorkflowError('The original PO association of a saved transaction cannot be replaced.');
  if (details.firmId !== row.firm_id) throw new WorkflowError("The firm of a saved transaction cannot be changed.");
  await registerTransactionMasters(trx,details,actor);
  const po = purchaseOrderIdentity(details);
  const data = { ...old, ...details, poDate: po.poDate, version: row.version + 1 };
  if (po.identity && await trx("uts_transactions").where({ po_identity: po.identity }).whereNot({ id: row.id }).first()) throw new WorkflowError("This PO number and PO date have already been processed.", 409);
  try {
    await trx("uts_transactions").where({ id: row.id }).update({ data: JSON.stringify(data), customer_id: details.customerId || null, po_identity: po.identity, po_number: po.poNumber, po_date: po.poDate, subtotal: details.subtotal, tax_total: details.taxTotal, grand_total: details.amount, version: data.version, updated_at: trx.fn.now() });
  } catch (error) { if ((error as { code?: string }).code === "ER_DUP_ENTRY") throw new WorkflowError("This PO number and PO date have already been processed.", 409); throw error; }
  await reconcileBill(trx,actor,row,details.customerId===row.customer_id?details.amount:'0.00',details.customerId===row.customer_id?'bill-reduced':'bill-customer-changed');
  await saveLines(trx, row.id, details.items);
  const links = await trx("uts_transaction_documents").where({ transaction_id: row.id }).orderBy('document_id');
  let result: Data = {};
  for (const document of links) {
    const record = await trx("uts_business_records").where({ id: document.document_id }).first();
    const current = JSON.parse(record.data);
    const updated = { ...current, ...data, documentRemarks: details.documentNotes?.[document.kind]??current.documentRemarks, number: current.number, status: current.status };
    await trx("uts_business_records").where({ id: record.id }).update({ data: JSON.stringify(updated), updated_at: trx.fn.now() });
    await snapshot(trx, record.id, updated, actor, "updated");
    if (record.id === id) result = { ...updated, id, kind: record.kind };
  }
  await audit(trx, actor, "transaction.updated", row.id, {module:"transactions",entity:"transaction",firmId:row.firm_id,before:{...old,...previousFinancials},after:{...data,...await billFinancials(trx,{...row,grand_total:details.amount},true)},financialEffect:{accountDelta:"0.00",previousOutstanding:previousFinancials.outstandingAmount,outstanding:(await billFinancials(trx,{...row,grand_total:details.amount},true)).outstandingAmount}});
  await trx('uts_transactions').where({id:row.id}).update({internal_notes:details.internalNotes||''});
  return result;
}
export async function changeDeletion(trx: Knex.Transaction, id: string, actor: Actor, restore: boolean) {
  const row = await trx("uts_business_records").where({ id }).first();
  if (!row) throw new WorkflowError("Record not found.", 404);
  const data = JSON.parse(row.data);
  const action = restore ? "restore" : "delete";
  await permitModule(trx,actor,recordModule(row.kind),"delete");
  if (data.firmId) await lockPrintFirm(trx, actor, data.firmId, action);
  else await permitDirectory(trx,actor,row.kind,row.id,data,action);

  const link = await trx("uts_transaction_documents").where({ document_id: id }).first();
  if(!restore && row.kind==='purchase-orders' && data.sourceExtractionId && await trx('uts_transactions').where({source_extraction_id:data.sourceExtractionId}).first()) throw new WorkflowError('This purchase order is referenced by a transaction and must be retained.',409);
  if (!restore && row.kind === "firms") {
    const transactions = await trx("uts_transactions").where({ firm_id: id }).first();
    const extraction = await trx("uts_ocr_extractions").where({ firm_id: id }).first();
    const numbered = await trx("uts_document_numbers").where({ firm_id: id }).first();
    const preserved=await trx('uts_document_print_heads').where({owner_firm_id:id}).first();
    if (transactions || extraction || numbered||preserved) throw new WorkflowError("This firm has saved documents or PDFs and must be retained.", 409);
  }
  const deleted_at = restore ? null : trx.fn.now();
  let ids = [id];
  if (link) {
    await lockSettlements(trx);
    const canonical=await trx("uts_transactions").where({ id: link.transaction_id }).forUpdate().first();
    const previousFinancials=await billFinancials(trx,canonical,true);
    if(!restore)await reconcileBill(trx,actor,canonical,'0.00','bill-deleted');
    await audit(trx,actor,restore?"transaction.restored":"transaction.deleted",canonical.id,{module:"transactions",entity:"transaction",firmId:canonical.firm_id,before:{...JSON.parse(canonical.data),...previousFinancials},after:{...JSON.parse(canonical.data),...await billFinancials(trx,{...canonical,deleted_at:restore?null:true},true)},financialEffect:{accountDelta:"0.00"}});
    ids = (await trx("uts_transaction_documents").where({ transaction_id: link.transaction_id }).orderBy('document_id')).map(item => item.document_id);
    await trx("uts_transactions").where({ id: link.transaction_id }).update({ deleted_at });
  }
  await trx("uts_business_records").whereIn("id", ids).update({ deleted_at, updated_at: trx.fn.now() });
  for (const recordId of ids) await snapshot(trx, recordId, JSON.parse((await trx("uts_business_records").where({ id: recordId }).first()).data), actor, restore ? "restored" : "deleted");
  await audit(trx, actor, `record.${restore ? "restored" : "deleted"}`, id, {module:recordModule(row.kind),entity:row.kind,firmId:data.firmId,affectedIds:ids,before:{...data,deleted:!!row.deleted_at},after:{...data,deleted:!restore}});
}
