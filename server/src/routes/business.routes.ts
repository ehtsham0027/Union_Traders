import {normalizeCommissionRate} from '../shared/bill-adjustment.js';
import {dashboard} from '../services/dashboard.service.js';
import {formatDate} from '../shared/date-display.js';
import {moduleGrants,permitModule,recordModule,permitDirectory,permitDeleted} from '../services/module-permissions.service.js';
import {saveOpening} from '../services/customer-finance.service.js';
import financeRouter from './customer-finance.routes.js';
import financialReportsRouter from './financial-reports.routes.js';
import databaseBackupsRouter from './database-backups.routes.js';
import {temporaryPurchaseOrder,retainTemporaryPurchaseOrder,reviewTemporaryPurchaseOrder} from '../services/temporary-purchase-order.service.js';
import {createHash} from "node:crypto";
import {validateEditorSource,authorizeRetainedSource} from "../services/editor-metadata.service.js";
import {registerTransactionMasters} from "../services/master-registration.service.js";
import {queryExtractions} from "../services/ocr-query.service.js";
import { intakePdf, processExtraction, syncPurchaseOrder } from '../services/ocr-intake.service.js';
import { registerMaster,assertMasterIdentity,lockMasters } from '../services/master-registration.service.js';
import { unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { privateDataDirectory } from "../services/database-config.service.js";
import express, { Router, type Request, type Response, type NextFunction } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { getDatabase } from "../database/knex.js";
import { findSession } from "./auth.routes.js";
import { OcrError } from "../services/ocr.service.js";
import { ocrAvailable } from "../services/local-ocr.service.js";
import { env } from "../config/env.js";
import { nextRecordId } from "../services/record-id.service.js";
import { allocateNumber } from "../services/numbering.service.js";

import { createTransaction, updateTransaction, changeDeletion, snapshot, documentKinds } from "../services/transaction.service.js";
import { WorkflowError, admin, audit, permit, resolveFirm, totals, transactionSchema, lineSchema as transactionLineSchema, type Actor } from "../services/workflow-policy.service.js";
import { workspaceSummary } from "../services/summary.service.js";
import { queryRecords } from "../services/record-query.service.js";
import settingsRouter from "./settings.routes.js";
import transactionWorkspaceRouter from './transaction-workspace.routes.js';
import documentStudioRouter from './document-studio.routes.js';
import {lockPrintFirm} from '../services/print-context.service.js';

const router = Router();
const handle = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => {
  void fn(req, res).catch(error => {
    if (error instanceof OcrError || error instanceof WorkflowError) { res.status(error.status).json({ error: error.message, ...(error instanceof WorkflowError ? { fields: error.fields } : {}) }); return; }
    next(error);
  });
};
router.use((req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  void findSession(req).then(session => {
    if (!session) { res.status(401).json({ error: "Please sign in again." }); return; }
    res.locals.userId = session.user.id;
    res.locals.actor = session.user;
    next();
  }).catch(next);
});

// Module gates complement, and never replace, existing firm authorization.
router.use((req,res,next)=>{void (async()=>{
 const db=await getDatabase(),path=req.path,actor=res.locals.actor;
 let module='',action=req.method==='GET'?'view':req.method==='DELETE'?'delete':req.method==='PATCH'||req.method==='PUT'?'edit':'create';
 if(path.startsWith('/workspace'))return;
 if(path.startsWith('/editor/defaults')||path.startsWith('/editor/custom-fields'))return; // Narrow projections authorize inside their handlers.
 if(path.startsWith('/customer-finance')||(path.startsWith('/customers/')&&path.endsWith('/finance')))module='customer-finance';
 else if(path.startsWith('/advances'))module='advances';
 else if(path.startsWith('/activity')||path.startsWith('/audit'))module='audit';
 else if(path.startsWith('/users'))module='users';
 else if(path.startsWith('/settings'))module='settings';
 else if(path.startsWith('/document-studio'))module='document-studio';
 else if(path.startsWith('/records')||path.startsWith('/export')){
   const parts=path.split('/');let kind=String(req.query.kind||'');
   if(parts[2]){if(req.method==='POST'&&parts.length===3)kind=parts[2];else {const row=await db('uts_business_records').where({id:parts[2]}).first();kind=row?.kind||'';if(req.method==='GET'&&row)await permitDeleted(db,actor,row);}}
   if(req.query.deleted==='true'||parts[3]==='restore'||parts[3]==='permanent')await permitModule(db,actor,'recycle-bin',req.method==='GET'?'view':'delete');
   if(!kind)return;
   module=recordModule(kind);if(parts[3]==='restore')action='delete';
 } else if(path.startsWith('/quotations'))module='quotations';
 else if(path.startsWith('/purchase-orders'))module='purchase-orders';
 else if(path==='/documents/pdf')return; // Each selected document is checked inside the handler.
 else if(path.startsWith('/editor')){module=req.query.kind==='quotations'?'quotations':'transactions';if(path.includes('/preview')||path.includes('/calculate')){action='view';if(path.includes('/calculate')){const grants=await moduleGrants(db,actor);if(grants.transactions?.includes('view')||grants.quotations?.includes('view'))return;}}}
 else if(path.startsWith('/transactions'))module='transactions';
 if(module)await permitModule(db,actor,module,action);
 })().then(()=>next()).catch(error=>error instanceof WorkflowError?res.status(error.status).json({error:error.message}):next(error));
});
router.use(financeRouter);
router.use('/reports/financial',financialReportsRouter);
router.use('/database-backups',databaseBackupsRouter);
router.use(settingsRouter);
router.use(transactionWorkspaceRouter);
router.use('/document-studio',documentStudioRouter);

const kinds = ["bills", "invoices", "delivery-challans", "quotations", "purchase-orders", "customers", "products", "firms"] as const;
const kindSchema = z.enum(kinds);
const money = z.number().finite().min(0).max(1e12).refine(value => Math.abs(value * 100 - Math.round(value * 100)) < .01, "Use at most two decimal places for currency.");
const validDate = (value:string)=>{const date=new Date(value);return !Number.isNaN(date.getTime())&&date.toISOString().slice(0,10)===value;};
const billSchema=transactionSchema.extend({po:z.string().trim().min(1).max(255)});
const recordSchema = z.object({
  name: z.string().trim().max(255).optional(), customer: z.string().trim().max(255).optional(), firm: z.string().max(255).optional(),
  contact: z.string().max(255).optional(), phone: z.string().max(80).optional(), email: z.string().max(254).optional(),
  firmIds: z.array(z.string().max(36)).max(100).optional(), prices: z.record(z.string().max(36), money).optional(),
  logoDataUrl: z.string().max(90000).regex(/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$|^$/).optional(),
  address: z.string().max(2000).optional(), taxNumber: z.string().max(120).optional(), gstNumber: z.string().max(120).optional(),
  commissionRate: z.union([z.string().max(30),z.number().finite()]).transform(String).refine(value=>{try{normalizeCommissionRate(value);return true;}catch{return false;}},'Commission must be between 0 and 100%, with at most four decimal places.').transform(normalizeCommissionRate).optional(),
  price: money.optional(),
  po: z.string().max(255).optional(), date: z.string().max(40).optional(), amount: money.optional(),
  items: z.array(transactionLineSchema).max(1000).optional(), status: z.enum(["Draft", "Issued", "Pending review", "Converted", "Active", "Needs review"]).optional(),
});
const decodeRecord = (row: { id: string; kind: string; data: string; deleted_at?: unknown }) => ({ ...JSON.parse(row.data), id: row.id, kind: row.kind, deleted: !!row.deleted_at });

router.get("/records", handle(async (req, res) => { res.json(await queryRecords(await getDatabase(), res.locals.actor, req.query)); }));

router.get('/dashboard',handle(async(req,res)=>{
 const db=await getDatabase();
 res.json({dashboard:await db.transaction(trx=>dashboard(trx,res.locals.actor,req.query),{isolationLevel:'repeatable read'})});
}));

router.get("/workspace", handle(async (req, res) => {
  const db = await getDatabase();
  const modules = await moduleGrants(db,res.locals.actor);
  const base = db("uts_business_records");
  if(req.query.deleted==='true'){await permitModule(db,res.locals.actor,'recycle-bin');base.whereNotNull("deleted_at");}else if(!modules['recycle-bin']?.includes('view'))base.whereNull("deleted_at");
  if (req.query.context === "true" || req.query.summary === "true") base.where({ kind: "firms" }).whereNull("deleted_at");
  let rows = await base.orderBy("created_at", "desc");
  const actor = res.locals.actor as Actor;
  const access = actor.role === "super_admin" ? null : await db("uts_user_firms").where({ user_id: actor.id });
  const permitted = new Set(access?.filter(row => JSON.parse(row.permissions).includes("read")).map(row => row.firm_id));
  if (access && !permitted.size) rows = [];
  if(req.query.summary==='true'&&!modules.dashboard?.includes('view')&&!modules.reports?.includes('view'))throw new WorkflowError('Dashboard or Reports View is required.',403);
  const summary = req.query.summary === "true" ? await workspaceSummary(db, actor) : null;
  if (summary) rows = [...rows, ...summary.recent];
  const settings = await db("uts_firm_settings");
  res.json({ metrics: (summary?.metrics || []).filter((row:any)=>modules[recordModule(row.kind)]?.includes("view")), capabilities: actor.role === "super_admin" ? { superAdmin: true, firms: {}, modules } : { superAdmin: false, modules, firms: Object.fromEntries(access!.map(row => [row.firm_id, JSON.parse(row.permissions)])) }, preferences: Object.fromEntries(settings.filter(row => !access || permitted.has(row.firm_id)).map(row => [row.firm_id, (({currency,decimalPlaces,timezone})=>({currency,decimalPlaces,timezone}))(JSON.parse(row.data))])), records: rows.map(decodeRecord).filter(row=>row.kind==='firms'||modules[recordModule(row.kind)]?.includes('view')).map(row=>{delete row.openingBalance;delete row.openingBalanceDate;delete row.openingVersion;return row;}).map(row => access && row.prices ? { ...row, prices: Object.fromEntries(Object.entries(row.prices).filter(([id]) => permitted.has(id))) } : row).filter(row => !access || (row.kind === "firms" ? permitted.has(row.id) : row.firmId ? permitted.has(row.firmId) : ["customers", "products"].includes(row.kind) && (!row.firmIds?.length || row.firmIds.some((id: string) => permitted.has(id))))) });
}));

router.get("/export", handle(async (req, res) => {
  const kind = kindSchema.safeParse(req.query.kind);
  if (!kind.success) throw new WorkflowError("Choose a record type.");
  const db = await getDatabase(), actor = res.locals.actor;
  const firmId = typeof req.query.firmId === "string" ? req.query.firmId : "";
  if (firmId) await permit(db, actor, firmId, "export");
  else if (actor.role !== "super_admin") throw new WorkflowError("Select a firm to export.", 403);
  const records=[];
  for(let page=1;;page++){
    const batch=await queryRecords(db,actor,{...req.query,kind:kind.data,page,pageSize:100});records.push(...batch.records);if(records.length>=batch.total||!batch.records.length)break;
  }
  for (const row of records) if (row.firmId) await permit(db, actor, row.firmId, "export");
  const fields = ["customers", "products", "firms"].includes(kind.data) ? ["id", "name", "contact", "phone", "email", "price", "status"] : ["number", "date", "firm", "customer", "po", "amount", "status"];
  const cell = (value: unknown) => { let text = String(value ?? ""); if (/^[=+\-@\t\r]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; };
  const csv = [fields.map(cell).join(","), ...records.map(row => fields.map(key => cell(key==='date'?formatDate(row[key]):row[key])).join(","))].join("\r\n");
  await audit(db, actor, "records.exported", kind.data, { firmId: firmId || null, count: records.length });
  res.attachment(`${kind.data}.csv`).type("text/csv").send("\uFEFF" + csv);
}));

router.post("/records/:kind", handle(async (req, res) => {
  const kind = kindSchema.safeParse(req.params.kind);
  if (kind.success && ["invoices", "delivery-challans"].includes(kind.data)) throw new WorkflowError("Create a bill to generate its linked invoice and delivery challan.");
  if (kind.success && kind.data === "bills") {
    const result = await (await getDatabase()).transaction(trx => createTransaction(trx, req.body, res.locals.actor));
    res.status(201).json(result); return;
  }
  const parsed = recordSchema.safeParse(req.body);
  if (!kind.success || !parsed.success) { res.status(400).json({ error: "Check the record details." }); return; }
  const directory = ["customers", "products", "firms"].includes(kind.data);
  if (directory ? !parsed.data.name : (!parsed.data.customer || !parsed.data.firm || !parsed.data.date)) { res.status(400).json({ error: directory ? "Enter a name." : "Enter a customer, firm and date." }); return; }
  if (kind.data === "purchase-orders") { res.status(400).json({ error: "Create purchase orders through PDF extraction and review." }); return; }
  if (directory) {await permitModule(await getDatabase(),res.locals.actor,kind.data,"create");if(kind.data==="firms")admin(res.locals.actor);}
  const db = await getDatabase();
  if (!directory && !validDate(parsed.data.date!)) { res.status(400).json({ error: "Enter a valid document date." }); return; }
  const record = await db.transaction(async trx => {
    if(kind.data==='quotations'){const owner=await resolveFirm(trx,req.body);await lockPrintFirm(trx,res.locals.actor,owner.id,'create');}
    if(['customers','products','firms'].includes(kind.data)){
      const id=await registerMaster(trx,kind.data,parsed.data,res.locals.actor,undefined,true);
      const registered=await trx('uts_business_records').where({id}).first();await permitDirectory(trx,res.locals.actor,kind.data,id,JSON.parse(registered.data),'create');
      if(kind.data==='customers'&&(req.body.openingBalance!==undefined||req.body.openingBalanceDate!==undefined)){await permitModule(trx,res.locals.actor,'customer-finance','edit');await saveOpening(trx,id,req.body,res.locals.actor);}
      const saved=await trx('uts_business_records').where({id}).first();
      return {...JSON.parse(saved.data),id,kind:kind.data};
    }
    let quotationRequest:string|null=null;
    if(kind.data==='quotations'&&req.body.clientRequestId){
      const key=transactionSchema.shape.clientRequestId.parse(req.body.clientRequestId);quotationRequest=createHash('sha256').update(`${res.locals.actor.id}:${key}`).digest('hex');const hash=createHash('sha256').update(JSON.stringify(req.body)).digest('hex');
      await trx('uts_quotation_requests').insert({id:quotationRequest,request_hash:hash}).onConflict('id').merge({id:trx.raw('id')});const request=await trx('uts_quotation_requests').where({id:quotationRequest}).forUpdate().first();
      if(request.request_hash!==hash)throw new WorkflowError('This save key was used with different quotation details.',409);
      if(request.record_id){const saved=await trx('uts_business_records').where({id:request.record_id}).whereNull('deleted_at').forUpdate().first();if(!saved)throw new WorkflowError('This quotation was saved and subsequently removed.',409);const savedData=JSON.parse(saved.data);await permit(trx,res.locals.actor,savedData.firmId,'create');return {...savedData,id:saved.id,kind:saved.kind};}
    }
    const id = await nextRecordId(trx, kind.data);
    let data: Record<string, any> = { ...parsed.data, status: directory ? "Active" : "Draft" };
    if (!directory) {
      const validated = transactionSchema.safeParse(req.body);
      if (!validated.success) throw new WorkflowError(validated.error.issues[0].message);
      const firm = await resolveFirm(trx, validated.data);
      await permit(trx, res.locals.actor, firm.id, "create");
      data = { ...validated.data, ...totals(validated.data.items), firmId: firm.id, status: "Draft", version: 1 };
      await validateEditorSource(trx,data,res.locals.actor);await registerTransactionMasters(trx,data,res.locals.actor);await retainTemporaryPurchaseOrder(trx,data,res.locals.actor);
      data.documentRemarks=data.documentNotes?.quotations;
    }
    await trx("uts_business_records").insert({ id, kind: kind.data, data: JSON.stringify(data) });
    if (!directory) {
      data.number = await allocateNumber(trx, data.firmId, kind.data, id, req.body.numberOverride, res.locals.actor);
      await trx("uts_business_records").where({ id }).update({ data: JSON.stringify(data) });
    }
    await snapshot(trx, id, data, res.locals.actor, "created");
    await audit(trx, res.locals.actor, "record.created", id);
    if(quotationRequest)await trx("uts_quotation_requests").where({id:quotationRequest}).update({record_id:id});
    return { ...data, id, kind: kind.data };
  });
  res.status(201).json({ record });
}));

router.patch("/records/:id", handle(async (req, res) => {
  const db = await getDatabase();
  const record = await db.transaction(async trx => {
    let row = await trx("uts_business_records").where({ id: req.params.id }).whereNull("deleted_at").first();
    if(row&&['customers','products','firms'].includes(row.kind)){await lockMasters(trx);row=await trx('uts_business_records').where({id:row.id}).whereNull('deleted_at').forUpdate().first();}
    if (!row) throw new WorkflowError("Record not found.", 404);
    if (documentKinds.includes(row.kind)) return updateTransaction(trx, row.id, req.body, res.locals.actor);
    if (row.kind === "quotations") {
      const old = JSON.parse(row.data), firm = await resolveFirm(trx, old);
      await lockPrintFirm(trx,res.locals.actor,firm.id,'edit');
      const locked=await trx('uts_business_records').where({id:row.id}).forUpdate().first();
      if(locked.data!==row.data)throw new WorkflowError('Quotation changed. Reload before saving.',409);
      await permit(trx, res.locals.actor, firm.id, "edit");
      const parsed = transactionSchema.safeParse({ ...old, ...req.body });
      if (!parsed.success) throw new WorkflowError(parsed.error.issues[0].message);
      if (parsed.data.firm !== old.firm || (parsed.data.firmId && parsed.data.firmId !== firm.id)) throw new WorkflowError("The firm of a saved quotation cannot be changed.");
      if (req.body.version != null && req.body.version !== old.version) throw new WorkflowError("Quotation changed. Refresh before saving.", 409);
      const data = { ...old, ...parsed.data, ...totals(parsed.data.items), version: (old.version || 1) + 1 };
      await validateEditorSource(trx,data,res.locals.actor);await registerTransactionMasters(trx,data,res.locals.actor);await retainTemporaryPurchaseOrder(trx,data,res.locals.actor);data.documentRemarks=data.documentNotes?.quotations??old.documentRemarks;
      await trx("uts_business_records").where({ id: row.id }).update({ data: JSON.stringify(data), updated_at: trx.fn.now() });
      await snapshot(trx, row.id, data, res.locals.actor, "updated");
      await audit(trx, res.locals.actor, "quotation.updated", row.id, { firmId: firm.id });
      return { ...data, id: row.id, kind: row.kind };
    }
    await permitDirectory(trx,res.locals.actor,row.kind,row.id,JSON.parse(row.data),'edit');
    const parsed = recordSchema.safeParse(req.body);
    if (!parsed.success) throw new WorkflowError("Check the record details.");
    const oldData=JSON.parse(row.data);
    if(req.body.version!==undefined&&req.body.version!==(oldData.version||1))throw new WorkflowError('Directory record changed. Reload before saving.',409);
    const data = { ...oldData, ...parsed.data };
    await permitDirectory(trx,res.locals.actor,row.kind,row.id,data,'edit');
    if(row.kind==='customers'&&(req.body.openingBalance!==undefined||req.body.openingBalanceDate!==undefined)){await permitModule(trx,res.locals.actor,'customer-finance','edit');await saveOpening(trx,row.id,req.body,res.locals.actor);}
    if (["firms", "customers", "products"].includes(row.kind) && !data.name?.trim()) throw new WorkflowError("Enter a name.");
    if(['firms','customers','products'].includes(row.kind))await assertMasterIdentity(trx,row.kind,data,row.id);
    data.version = (data.version || 1) + 1;
    await trx("uts_business_records").where({ id: row.id }).update({ data: JSON.stringify(data), updated_at: trx.fn.now() });
    await snapshot(trx, row.id, data, res.locals.actor, "updated");
    await audit(trx, res.locals.actor, "record.updated", row.id,{module:row.kind,entity:row.kind,before:oldData,after:data});
    return { ...data, id: row.id, kind: row.kind };
  });
  res.json({ record });
}));
router.delete("/records/:id", handle(async (req, res) => {
  await (await getDatabase()).transaction(trx => changeDeletion(trx, String(req.params.id), res.locals.actor, false));
  res.json({ success: true });
}));
router.post("/records/:id/restore", handle(async (req, res) => {
  await (await getDatabase()).transaction(trx => changeDeletion(trx, String(req.params.id), res.locals.actor, true));
  res.json({ success: true });
}));
router.delete("/records/:id/permanent", handle(async (req, res) => {
  admin(res.locals.actor);
  const db = await getDatabase();
  let filePath: string | null = null;
  await db.transaction(async trx => {
    const row = await trx("uts_business_records").where({ id: req.params.id }).first();
    if (!row || !row.deleted_at) throw new WorkflowError("Only records in the Recycle Bin can be permanently deleted.", 409);
    const data = JSON.parse(row.data);
    if(row.kind==='customers'&&(await trx('uts_customer_openings').where({customer_id:row.id}).first()||await trx('uts_advances').where({customer_id:row.id}).first()||await trx('uts_receipts').where({customer_id:row.id}).first()))throw new WorkflowError('Customers with financial history must be retained.',409);
    if(await trx('uts_document_print_heads').where({document_id:row.id}).first())throw new WorkflowError('This document has retained print history and cannot be permanently deleted. Restore it from the Recycle Bin.',409);
    const link = await trx("uts_transaction_documents").where({ document_id: row.id }).first();
    const priorCanonical=link?await trx("uts_transactions").where({id:link.transaction_id}).forUpdate().first():null;
    const priorLines=link?await trx("uts_transaction_lines").where({transaction_id:link.transaction_id}).orderBy('position'):[];
    let ids = [row.id];
    if (link) {
      if(await trx('uts_receipt_allocations').where({transaction_id:link.transaction_id}).first())throw new WorkflowError('This bill has settlement history and must be retained.',409);
      if(await trx('uts_document_print_heads').whereIn('document_id',trx('uts_transaction_documents').where({transaction_id:link.transaction_id}).select('document_id')).first())throw new WorkflowError('The linked documents have retained print history and cannot be permanently deleted. Restore the linked set.',409);
      const transaction = await trx("uts_transactions").where({ id: link.transaction_id }).forUpdate().first();
      if (!transaction.deleted_at) throw new WorkflowError("This transaction was restored. Refresh before deleting.", 409);
      ids = (await trx("uts_transaction_documents").where({ transaction_id: link.transaction_id })).map(item => item.document_id);
      await trx("uts_transaction_lines").where({ transaction_id: link.transaction_id }).delete();
      // Retain only uniqueness tombstones, so purging cannot permit another
      // transaction against an already processed PO or quotation.
      await trx("uts_transactions").where({ id: transaction.id }).update({ data: JSON.stringify({ purged: true }), subtotal: 0, tax_total: 0, grand_total: 0 });
      if (transaction.source_extraction_id) {
        const extraction = await trx("uts_ocr_extractions").where({ id: transaction.source_extraction_id }).first();
        filePath = extraction?.file_path || null;
        await trx("uts_ocr_extractions").where({ id: transaction.source_extraction_id }).update({ result: JSON.stringify({ purged: true }), file_path: null });
        const orders = await trx("uts_business_records").where({ kind: "purchase-orders" });
        ids.push(...orders.filter(item => JSON.parse(item.data).sourceExtractionId === transaction.source_extraction_id).map(item => item.id));
      }
    }
    if (["firms", "customers", "products"].includes(row.kind)) {
      if(row.kind==='firms') {
        await trx('uts_business_records').where({id:row.id}).forUpdate().first();
        for(const table of ['uts_document_templates','uts_document_template_assets','uts_document_template_assignments'])
          if(await trx(table).where({owner_firm_id:row.id}).first())throw new WorkflowError('This firm owns Studio templates, assets or assignments and must be retained. Restore the firm to access its library.',409);
      }
      const referenced = await trx("uts_transactions").where(row.kind === "firms" ? { firm_id: row.id } : row.kind === "customers" ? { customer_id: row.id } : { id: "" }).first();
      if (referenced) throw new WorkflowError("This directory record is referenced by saved transactions and must be retained.", 409);
      if(row.kind==='products'&&(await trx('uts_transaction_lines').where({item_id:row.id}).first()||await trx('uts_quotation_lines').where({item_id:row.id}).first()))throw new WorkflowError('This catalogue item is referenced by saved documents.',409);
      if(row.kind==='customers'&&await trx('uts_quotations').where({customer_id:row.id}).first())throw new WorkflowError('This customer is referenced by saved quotations.',409);
    }
    if(row.kind==='quotations'&&await trx('uts_transactions').where({source_quotation_id:row.id}).first())throw new WorkflowError('This quotation is a source of a transaction. It can remain in the Recycle Bin, but cannot be purged.',409);
    const purgedRecords=await trx("uts_business_records").whereIn("id",ids).orderBy('id');
    const purgedVersions=await trx("uts_record_versions").whereIn("record_id",ids).orderBy('id');
    await trx("uts_record_versions").whereIn("record_id", ids).delete();
    await trx("uts_business_records").whereIn("id", ids).delete();
    await audit(trx, res.locals.actor, "record.permanently_deleted", row.id, { module:recordModule(row.kind),firmId:data.firmId,affectedIds:ids,before:{canonical:priorCanonical,lines:priorLines,records:purgedRecords.map(r=>({...r,data:JSON.parse(r.data)})),versions:purgedVersions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)}))},after:{purgedIds:ids} });
  });
  if (filePath) await unlink(resolve(privateDataDirectory(), filePath)).catch(() => undefined);
  res.json({ success: true });
}));
router.get("/records/:id", handle(async (req, res) => {
  const db = await getDatabase();
  const row = await db("uts_business_records").where({ id: req.params.id }).whereNull("deleted_at").first();
  if (!row) throw new WorkflowError("Record not found.", 404);
  const data = JSON.parse(row.data);
  if (data.firmId) await permit(db, res.locals.actor, data.firmId); else await permitDirectory(db,res.locals.actor,row.kind,row.id,data);
  let linkedDocuments: unknown[] = [];
  if (data.transactionId) {
    const links = await db("uts_transaction_documents").where({ transaction_id: data.transactionId });
    linkedDocuments = (await db("uts_business_records").whereIn("id", links.map(link => link.document_id))).map(decodeRecord);
  }
  res.json({ record: decodeRecord(row), linkedDocuments });
}));
router.get("/records/:id/versions", handle(async (req, res) => {
  const db = await getDatabase();
  const row = await db("uts_business_records").where({ id: req.params.id }).first();
  if (!row) throw new WorkflowError("Record not found.", 404);
  const data = JSON.parse(row.data);
  if (data.firmId) await permit(db, res.locals.actor, data.firmId); else await permitDirectory(db,res.locals.actor,row.kind,row.id,data);
  const versions = await db("uts_record_versions").where({ record_id: row.id }).orderBy("id", "desc");
  res.json({ versions: versions.map(version => ({ ...version, snapshot: JSON.parse(version.snapshot) })) });
}));
router.post("/quotations/:id/convert", handle(async (req, res) => {
  const result = await (await getDatabase()).transaction(async trx => {
    const candidate=await trx('uts_business_records').where({id:req.params.id,kind:'quotations'}).first();
    if(!candidate)throw new WorkflowError('Quotation not found.',404);
    await lockPrintFirm(trx,res.locals.actor,JSON.parse(candidate.data).firmId,'create');
    const row = await trx("uts_business_records").where({ id: req.params.id, kind: "quotations" }).whereNull("deleted_at").forUpdate().first();
    if (!row) throw new WorkflowError("Quotation not found.", 404);
    const original = JSON.parse(row.data);
    const firm = await resolveFirm(trx, original);
    await permit(trx, res.locals.actor, firm.id, "read");
    let extraction;
    if (req.body.sourceExtractionId) {
      extraction = await temporaryPurchaseOrder(trx,String(req.body.sourceExtractionId),res.locals.actor)??await trx("uts_ocr_extractions").where({ id: req.body.sourceExtractionId }).forUpdate().first();
      if (!extraction) throw new WorkflowError("Extraction not found.", 404);
      if (extraction.firm_id) await permit(trx, res.locals.actor, extraction.firm_id, "create");
      else if (res.locals.actor.role !== "super_admin" && extraction.created_by !== res.locals.userId) throw new WorkflowError("Access denied.", 403);
      if (extraction.firm_id && extraction.firm_id !== firm.id) throw new WorkflowError("The quotation and PO must belong to the same firm.");
      const source = JSON.parse(extraction.result);
      const sections = source.document ? [source.document] : source.pages || [];
      if (new Set(sections.map((section: any) => section.metadata?.po_number).filter(Boolean)).size > 1) throw new WorkflowError("Split the PDF into one PO per upload before conversion.");
    }
    const result = await createTransaction(trx, { ...original, ...req.body, clientRequestId:req.body.clientRequestId, firmId: firm.id, firm: original.firm }, res.locals.actor, { sourceQuotationId: row.id, ...(extraction ? { sourceExtractionId: extraction.id } : {}) });
    if (extraction) {
      const data = result.record;
      await trx("uts_ocr_extractions").where({ id: extraction.id }).update({ bill_id: data.id, firm_id: data.firmId, state: "Converted",po_number:data.po,po_date:data.poDate,customer:data.customer,estimated_total:data.amount });
      await trx("uts_business_records").where({id:extraction.po_record_id}).update({data:JSON.stringify({firmId:data.firmId,firm:data.firm,customer:data.customer,number:data.po,po:data.po,date:data.poDate,items:data.items,subtotal:data.subtotal,taxTotal:data.taxTotal,amount:data.amount,billId:data.id,sourceExtractionId:extraction.id,sourceTransactionId:data.transactionId,status:"Converted",fileName:extraction.file_name})});
    }
    return result;
  });
  res.status(201).json(result);
}));

router.get("/ocr/status", handle(async (_req, res) => { res.json({ configured: ocrAvailable(), provider: "BuildTrack OCR", maxFileSizeMB: 25 }); }));
const ocrLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false, message: { error: "Too many OCR requests. Please wait and try again." } });
router.post("/purchase-orders/extract", ocrLimiter, express.raw({ type: "application/pdf", limit: "25mb" }), handle(async (req, res) => {
  if (!Buffer.isBuffer(req.body)) { res.status(400).json({ error: "Upload a PDF using application/pdf." }); return; }
  let fileName: string;
  try { fileName = decodeURIComponent(String(req.headers["x-file-name"] || "purchase-order.pdf")).replace(/^.*[\\/]/, "").slice(0, 255); }
  catch { res.status(400).json({ error: "Invalid file name." }); return; }
  if (!fileName.toLowerCase().endsWith(".pdf")) throw new WorkflowError("Select a PDF file.", 415);
  res.json(await intakePdf(await getDatabase(),req.body,fileName,res.locals.actor,String(req.headers['x-firm-id']||'')));
}));

router.get('/purchase-orders/extractions',handle(async(req,res)=>{res.json(await queryExtractions(await getDatabase(),res.locals.actor,req.query));}));router.post("/purchase-orders/:id/retry", ocrLimiter, handle(async (req,res)=>{res.json(await processExtraction(await getDatabase(),String(req.params.id),res.locals.actor,true));}));
router.patch('/purchase-orders/:id/review',handle(async(req,res)=>{
  const schema=z.object({customer:z.string().max(255),firm:z.string().max(255),po:z.string().max(255),date:z.string().max(40),items:z.array(z.object({description:z.string().max(2000),quantity:z.string().max(40),price:z.string().max(40),tax:z.string().max(40),sourceAmount:z.string().max(40).optional(),itemId:z.string().max(36).nullable().optional()})).max(1000)});
  const parsed=schema.safeParse(req.body);if(!parsed.success)throw new WorkflowError('Check the saved review fields.');
  if(await reviewTemporaryPurchaseOrder(await getDatabase(),String(req.params.id),res.locals.actor,parsed.data)){res.json({saved:true,temporary:true});return;}
  await (await getDatabase()).transaction(async trx=>{const row=await trx('uts_ocr_extractions').where({id:req.params.id}).forUpdate().first();if(!row)throw new WorkflowError('Purchase order not found.',404);if(row.firm_id)await permit(trx,res.locals.actor,row.firm_id,'edit');else if(res.locals.actor.role!=='super_admin'&&row.created_by!==res.locals.userId)throw new WorkflowError('Access denied.',403);if(row.bill_id||row.state!=='Review Required')throw new WorkflowError('Only unfinished OCR reviews can be saved.',409);await trx('uts_ocr_extractions').where({id:row.id}).update({review_data:JSON.stringify(parsed.data)});await syncPurchaseOrder(trx,row.id);await audit(trx,res.locals.actor,'ocr.review_saved',row.id,{module:'purchase-orders',firmId:row.firm_id,before:row.review_data?JSON.parse(row.review_data):null,after:parsed.data});});res.json({saved:true});
}));
router.get("/purchase-orders/:id/file", handle(async (req, res) => {
  const db = await getDatabase();
  const temporary=await temporaryPurchaseOrder(db,String(req.params.id),res.locals.actor,req.query.inline==='true'?'print':'export');
  if(temporary){res.type('application/pdf');res.setHeader('Cache-Control','no-store');res.setHeader('Content-Disposition',`${req.query.inline==='true'?'inline':'attachment'}; filename="purchase-order.pdf"`);res.send(temporary.pdf);return;}
  const row = await db("uts_ocr_extractions").where({ id: req.params.id }).first();
  if (!row) throw new WorkflowError("Extraction not found.", 404);
  await authorizeRetainedSource(db,row,res.locals.actor,req.query.inline === "true" ? "print" : "export");
  if (!row.file_path) throw new WorkflowError("The original PDF was not retained by the earlier application version. Upload it again to retain a copy.", 404);
  res.type("application/pdf"); if(req.query.inline!=="true")res.attachment(row.file_name); res.sendFile(resolve(privateDataDirectory(), row.file_path));
}));

router.post("/purchase-orders/:id/bill", handle(async (req, res) => {
  const parsed = billSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Review the customer, firm, PO reference, date and all item quantities/prices, then confirm verification." }); return; }
  const db = await getDatabase();
  const result = await db.transaction(async trx => {
    const targetFirm = await resolveFirm(trx, req.body);await lockPrintFirm(trx,res.locals.actor,targetFirm.id,'create');
    const extraction = await temporaryPurchaseOrder(trx,String(req.params.id),res.locals.actor)??await trx("uts_ocr_extractions").where({ id: req.params.id }).forUpdate().first();
    if (!extraction) return { status: 404, error: "Extraction not found." };
    if (extraction.firm_id) await permit(trx, res.locals.actor, extraction.firm_id, "create");
    else if (res.locals.actor.role !== "super_admin" && extraction.created_by !== res.locals.userId) throw new WorkflowError("Access denied.", 403);
    if(!extraction.bill_id&&extraction.state!=="Review Required") throw new WorkflowError("Complete OCR processing before conversion.",409);
    const source = JSON.parse(extraction.result);
    const sections = source.document ? [source.document] : source.pages || [];
    const references = new Set(sections.map((section: { metadata?: { po_number?: string } }) => section.metadata?.po_number).filter(Boolean));
    if (references.size > 1) return { status: 400, error: "This PDF contains multiple purchase orders. Split it into one PO per upload before making a bill." };
    const details = parsed.data;
    if (extraction.firm_id && extraction.firm_id !== targetFirm.id) throw new WorkflowError("Use the firm selected when this PDF was uploaded.");
    const set = await createTransaction(trx, req.body, res.locals.actor, { sourceExtractionId: extraction.id });
    const id = set.record.id;
    await trx("uts_ocr_extractions").where({ id: extraction.id }).update({ firm_id: set.record.firmId });
    await trx("uts_business_records").where({id:extraction.po_record_id}).update({data:JSON.stringify({firmId:set.record.firmId,firm:set.record.firm,customer:set.record.customer,number:set.record.po,po:set.record.po,date:set.record.poDate,items:set.record.items,subtotal:set.record.subtotal,taxTotal:set.record.taxTotal,amount:set.record.amount,billId:set.record.id,sourceExtractionId:extraction.id,sourceTransactionId:set.record.transactionId,status:"Converted",fileName:extraction.file_name})});
    await trx("uts_ocr_extractions").where({ id: extraction.id }).update({ bill_id: id, state: "Converted",po_number:set.record.po,po_date:set.record.poDate,customer:set.record.customer,estimated_total:set.record.amount });
    return { status: 201, record: set.record, linkedDocuments: set.linkedDocuments };
  });
  res.status(result.status).json(result);
}));

export default router;
