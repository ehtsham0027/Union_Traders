import {billFinancials} from './payment-settlement.service.js';
import {moduleGrants,permitModule,recordModule} from './module-permissions.service.js';
import type { Knex } from "knex";
import { z } from "zod";
import { permit, WorkflowError, type Actor } from "./workflow-policy.service.js";

export const recordFilters = z.object({
  kind: z.enum(["bills", "invoices", "delivery-challans", "quotations", "purchase-orders", "customers", "products", "firms"]).optional(),
  firmId: z.string().max(36).optional(), productId: z.string().max(36).optional(), q: z.string().max(200).default(""), customer: z.string().max(255).optional(),
  status: z.string().max(40).optional(), from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  page: z.coerce.number().int().min(1).max(1000000).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(25),
  sort: z.enum(["id", "number", "name", "customer", "date", "amount", "status", "created_at", "deleted_at", "contact", "phone", "email", "price", "firm"]).default("created_at"), direction: z.enum(["asc", "desc"]).default("desc"),
  deleted: z.enum(["true", "false"]).default("false")
  , transaction: z.enum(['true','false']).default('false'), unconverted:z.enum(['true','false']).default('false'), availability: z.enum(['','po','quotation','complete','incomplete']).default('')
});
export async function queryRecords(db: Knex, actor: Actor, input: unknown) {
  const parsed = recordFilters.safeParse(input);
  if (!parsed.success) throw new WorkflowError(parsed.error.issues[0].message, 400, Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  const filters = parsed.data;
  if(filters.deleted==='true')await permitModule(db,actor,'recycle-bin');
  const modules=await moduleGrants(db,actor);
  if(filters.kind)await permitModule(db,actor,recordModule(filters.kind));
  const query = db("uts_business_records");
  if(actor.role!=='super_admin')query.whereIn('kind',['bills','invoices','delivery-challans','quotations','purchase-orders','customers','products','firms'].filter(k=>modules[recordModule(k)]?.includes('view')));
  if (filters.kind) query.where({ kind: filters.kind });
  else if(filters.transaction!=='true')query.whereNotIn('kind',['invoices','delivery-challans']);
  if(filters.transaction==='true') query.where({kind:'bills'});
  if(filters.unconverted==='true')query.where({kind:'quotations'}).whereNotExists(db('uts_transactions').select(db.raw('1')).whereRaw('source_quotation_id=uts_business_records.id'));
  if(filters.availability==='po') query.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data,'$.sourceExtractionId')) IS NOT NULL");
  if(filters.availability==='quotation') query.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data,'$.sourceQuotationId')) IS NOT NULL");
  if(['complete','incomplete'].includes(filters.availability)) query.whereRaw(`(SELECT COUNT(*) FROM uts_transaction_documents td JOIN uts_business_records dr ON dr.id=td.document_id AND dr.deleted_at IS NULL WHERE td.transaction_id=JSON_UNQUOTE(JSON_EXTRACT(uts_business_records.data,'$.transactionId'))) ${filters.availability==='complete'?'=':'<'} 3`);
  filters.deleted === "true" ? query.whereNotNull("deleted_at") : query.whereNull("deleted_at");
  const access = actor.role === "super_admin" ? null : await db("uts_user_firms").where({ user_id: actor.id });
  const ids = access?.filter(row => JSON.parse(row.permissions).includes("read")).map(row => row.firm_id) as string[] | undefined;
  const scoped = (builder: Knex.QueryBuilder, firmIds: string[]) => {
    builder.where(function () {
      this.where(function () { this.where({ kind: "firms" }).whereIn("id", firmIds); })
        .orWhereIn(db.raw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.firmId'))") as any, firmIds)
        .orWhere(function () {
          this.whereIn("kind", ["customers", "products"]).andWhere(function () {
            this.whereRaw("COALESCE(JSON_LENGTH(JSON_EXTRACT(data, '$.firmIds')), 0) = 0");
            for (const id of firmIds) this.orWhereRaw("JSON_CONTAINS(JSON_EXTRACT(data, '$.firmIds'), JSON_QUOTE(?))", [id]);
          });
        });
    });
  };
  if (ids) { if (!ids.length) query.whereRaw("1 = 0"); else scoped(query, ids); }
  if (filters.firmId) { await permit(db, actor, filters.firmId); scoped(query, [filters.firmId]); }
  if (filters.productId) query.whereRaw("JSON_CONTAINS(COALESCE(JSON_EXTRACT(data, '$.items'), JSON_ARRAY()), JSON_OBJECT('itemId', ?))", [filters.productId]);
  for (const [field, value] of [["status", filters.status], ["customer", filters.customer]] as const) if (value) query.whereRaw(`JSON_UNQUOTE(JSON_EXTRACT(data, '$.${field}')) = ?`, [value]);
  if (filters.from) query.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.date')) >= ?", [filters.from]);
  if (filters.to) query.whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.date')) <= ?", [filters.to]);
  if (filters.q) query.andWhere(function () {
    this.where("id", "like", `%${filters.q}%`);
    for (const key of ["name", "number", "customer", "po", "description", "transactionId", "firm", "items"]) this.orWhereRaw(`LOWER(JSON_UNQUOTE(JSON_EXTRACT(data, '$.${key}'))) LIKE LOWER(?)`, [`%${filters.q}%`]);
    this.orWhereRaw("EXISTS (SELECT 1 FROM uts_transaction_documents td JOIN uts_business_records linked ON linked.id=td.document_id WHERE td.transaction_id=JSON_UNQUOTE(JSON_EXTRACT(uts_business_records.data,'$.transactionId')) AND JSON_UNQUOTE(JSON_EXTRACT(linked.data,'$.number')) LIKE ?)",[`%${filters.q}%`]);
    this.orWhereRaw("EXISTS (SELECT 1 FROM uts_transactions tx JOIN uts_business_records qt ON qt.id=tx.source_quotation_id WHERE tx.id=JSON_UNQUOTE(JSON_EXTRACT(uts_business_records.data,'$.transactionId')) AND JSON_UNQUOTE(JSON_EXTRACT(qt.data,'$.number')) LIKE ?)",[`%${filters.q}%`]);
    this.orWhereRaw("EXISTS (SELECT 1 FROM uts_business_records f WHERE f.id=JSON_UNQUOTE(JSON_EXTRACT(uts_business_records.data,'$.firmId')) AND JSON_UNQUOTE(JSON_EXTRACT(f.data,'$.name')) LIKE ?)",[`%${filters.q}%`]);
  });
  const count = await query.clone().count({ count: "*" }).first();
  if (["id", "created_at", "deleted_at"].includes(filters.sort)) query.orderBy(filters.sort, filters.direction);
  else query.orderByRaw(["amount", "price"].includes(filters.sort) ? `CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.${filters.sort}')) AS DECIMAL(20,2)) ${filters.direction}` : `JSON_UNQUOTE(JSON_EXTRACT(data, '$.${filters.sort}')) ${filters.direction}`);
  query.orderBy("id", "asc");
  const rows = await query.limit(filters.pageSize).offset((filters.page - 1) * filters.pageSize);
  const records = rows.map(row => {
    const data = JSON.parse(row.data);
    delete data.openingBalance;delete data.openingBalanceDate;delete data.openingVersion;
    if (ids && data.prices) data.prices = Object.fromEntries(Object.entries(data.prices).filter(([id]) => ids.includes(id)));
    return { ...data, id: row.id, kind: row.kind, deleted: !!row.deleted_at, deletedAt: row.deleted_at };
  });
  for(const record of records) {
    const tx=record.transactionId ? await db('uts_transactions').where({id:record.transactionId}).first() : record.kind==='quotations' ? await db('uts_transactions').where({source_quotation_id:record.id}).first() : null;
    if(!tx) continue;
    if(record.kind!=="quotations")Object.assign(record,await billFinancials(db,tx));
    record.convertedTransactionId=tx.id;
    if(record.kind==='quotations')record.status='Converted';
    const links=await db('uts_transaction_documents as td').join('uts_business_records as br','br.id','td.document_id').where('td.transaction_id',tx.id).select('br.*');
    record.documents=links.filter(r=>modules[recordModule(r.kind)]?.includes('view')&&(!r.deleted_at||modules['recycle-bin']?.includes('view'))).map(row=>({...JSON.parse(row.data),id:row.id,kind:row.kind}));
    record.integrityIssue=links.filter(row=>!row.deleted_at).length!==3;
    if(tx.source_quotation_id&&modules.quotations?.includes('view')) {const quote=await db('uts_business_records').where({id:tx.source_quotation_id}).first(); if(quote&&(!quote.deleted_at||modules['recycle-bin']?.includes('view'))) record.documents.push({...JSON.parse(quote.data),id:quote.id,kind:quote.kind});}
    if(tx.source_extraction_id&&modules['purchase-orders']?.includes('view')) {const source=await db('uts_ocr_extractions').where({id:tx.source_extraction_id}).first(); if(source?.file_path) record.documents.push({id:source.id,kind:'purchase-orders',number:tx.po_number,fileName:source.file_name});}
  }
  return { records, total: Number(count?.count || 0), page: filters.page, pageSize: filters.pageSize };
}
