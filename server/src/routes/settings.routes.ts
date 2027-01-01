import {auditEvents} from '../services/audit-query.service.js';
import {moduleNames,moduleGrants} from '../services/module-permissions.service.js';
import { Router, type Request, type Response, type NextFunction } from "express";
import { z } from "zod";
import { getDatabase } from "../database/knex.js";
import { admin, audit, permit, WorkflowError } from "../services/workflow-policy.service.js";
import { documentPrefixes, previewNumber } from "../services/numbering.service.js";
import { hashPassword } from "../services/password.service.js";
import {commercialTableRowsSchema} from '../shared/commercial-grid.js';
import { letterpadMarginsSchema } from '../shared/letterpad.js';
const router = Router();
const handle = (fn: (req: Request, res: Response) => Promise<void>) => (req: Request, res: Response, next: NextFunction) => { void fn(req, res).catch(error => error instanceof WorkflowError ? res.status(error.status).json({ error: error.message, fields: error.fields }) : next(error)); };
const template = z.object({
  documentLayout:z.enum(['assigned','bordered-v1','reference-v1','umer-v1','ak-sections-v1','four-star-v1']).optional(),
  printMedium: z.enum(['designed', 'preprinted']).default('designed'),
  letterpadMargins: letterpadMarginsSchema.optional(),
  layout: z.enum(["standard", "compact", "letterhead"]).default("standard"),
  fontFamily: z.enum(["Helvetica", "Times-Roman", "Courier"]).optional(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  showPrice: z.boolean().default(false), showTax: z.boolean().default(false),
  showTotals: z.boolean().default(false), showPo: z.boolean().default(true),
  showQuantity:z.boolean().default(true),header:z.string().max(2000).default(''),
  showRemarks: z.boolean().default(true), showReceivedBy: z.boolean().default(false),
  showAuthorizedBy: z.boolean().default(false),
  receivedByLabel: z.string().trim().min(1).max(120).default("Received by"),
  authorizedByLabel: z.string().trim().min(1).max(120).default("Authorized by"),
  footer: z.string().max(4000).default("")
});
const schema = z.object({ tableRows:commercialTableRowsSchema.optional(), defaultTaxRate:z.number().finite().min(0).max(100).refine(value=>Number(value.toFixed(6))===value,"Use at most six decimal places.").default(0), accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#c58b24"), fontFamily: z.enum(["Helvetica", "Times-Roman", "Courier"]).default("Helvetica"), currency: z.literal("PKR").default("PKR"), decimalPlaces: z.number().int().min(0).max(2).default(2), timezone: z.string().max(80).refine(value => { try { new Intl.DateTimeFormat("en", { timeZone: value }); return true; } catch { return false; } }).default("Asia/Karachi"), templates: z.partialRecord(z.enum(["bills", "invoices", "delivery-challans", "quotations"]), template).default({}), numbering: z.array(z.object({ kind: z.enum(["bills", "invoices", "delivery-challans", "quotations"]), prefix: z.string().max(60), suffix: z.string().max(60).default(""), padding: z.number().int().min(1).max(12), next_number: z.number().int().min(1).max(999999999999), annual_reset: z.boolean().default(false) })).length(4).refine(rows => new Set(rows.map(row => row.kind)).size === 4) });
router.get("/settings/:firmId", handle(async (req, res) => {
  const db = await getDatabase(), firmId = String(req.params.firmId);
  await permit(db, res.locals.actor, firmId);
  if (!await db("uts_business_records").where({ id: firmId, kind: "firms" }).whereNull("deleted_at").first()) throw new WorkflowError("Firm not found.", 404);
  const saved = await db("uts_firm_settings").where({ firm_id: firmId }).first();
  const sequences = await db("uts_numbering_settings").where({ firm_id: firmId });
  const preferences={defaultTaxRate:0,currency:'PKR',decimalPlaces:2,timezone:'Asia/Karachi',templates:{},...(saved?JSON.parse(saved.data):{})};
  const numbering=await Promise.all(Object.entries(documentPrefixes).map(async([kind,prefix])=>{
   const row=sequences.find(item=>item.kind===kind);
   const sequence=row?{...row,next_number:Number(row.next_number),annual_reset:!!row.annual_reset}:{kind,prefix,suffix:'',padding:6,next_number:1,annual_reset:false};
   return {...sequence,nextNumber:await previewNumber(db,firmId,kind,sequence,preferences.timezone)};
  }));
  res.json({settings:{...preferences,numbering}});
}));
router.put("/settings/:firmId", handle(async (req, res) => {
  admin(res.locals.actor);
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) throw new WorkflowError(parsed.error.issues[0].message, 400, Object.fromEntries(parsed.error.issues.map(issue => [issue.path.join("."), issue.message])));
  const firmId = String(req.params.firmId), db = await getDatabase();
  await db.transaction(async trx => {
    if (!await trx("uts_business_records").where({ id: firmId, kind: "firms" }).whereNull("deleted_at").forUpdate().first()) throw new WorkflowError("Firm not found.", 404);
    const before=await trx("uts_firm_settings").where({firm_id:firmId}).first();
    const beforeNumbering=await trx("uts_numbering_settings").where({firm_id:firmId}).orderBy("kind").forUpdate();
    const { numbering, ...data } = parsed.data;
    await trx("uts_firm_settings").insert({ firm_id: firmId, data: JSON.stringify(data) }).onConflict("firm_id").merge({ data: JSON.stringify(data) });
    for (const sequence of numbering) { const previous = await trx("uts_numbering_settings").where({ firm_id: firmId, kind: sequence.kind }).forUpdate().first(); if (previous && sequence.next_number < Number(previous.next_number)) await audit(trx, res.locals.actor, "number.sequence_reset", firmId, { firmId, kind: sequence.kind, previous: Number(previous.next_number), next: sequence.next_number }); const sequence_year = Number(new Intl.DateTimeFormat("en", { timeZone: data.timezone, year: "numeric" }).format(new Date())); await trx("uts_numbering_settings").insert({ firm_id: firmId, ...sequence, sequence_year }).onConflict(["firm_id", "kind"]).merge({ ...sequence, sequence_year }); }
    await audit(trx, res.locals.actor, "settings.updated", firmId, { module:"settings",firmId,before:{...(before?JSON.parse(before.data):{}),numbering:beforeNumbering},after:{...data,numbering:await trx("uts_numbering_settings").where({firm_id:firmId}).orderBy("kind")} });
  });
  res.json({ success: true });
}));
const permissions = z.array(z.enum(["read", "create", "edit", "delete", "restore", "print", "export", "ocr"])).max(8);
const userSchema = z.object({ name: z.string().trim().min(1).max(120), email: z.string().trim().email().max(254).transform(value => value.toLowerCase()), role: z.enum(["super_admin", "employee"]), active: z.boolean(), password: z.string().min(8).max(256).optional(), firms: z.array(z.object({ firmId: z.string().max(36), permissions })).max(100), modules: z.partialRecord(z.enum(moduleNames),z.array(z.enum(["view","create","edit","delete"])).max(4)).optional() });
router.get("/audit", handle(async(req,res)=>{const db=await getDatabase();const {permitModule}=await import("../services/module-permissions.service.js");await permitModule(db,res.locals.actor,"audit");const page=Math.max(1,Math.min(1000000,Number(req.query.page)||1));res.json({events:await auditEvents(db,res.locals.actor,page)});}));
router.get("/activity", handle(async (_req, res) => {
  const db = await getDatabase(), actor = res.locals.actor;
  // Use the same source-module, firm and deleted-record boundary as full audit.
  const rows = await auditEvents(db,actor,1);
  res.json({ events: rows.map(({ id, summary, created_at }) => ({ id, summary, created_at })) });
}));
router.get("/users", handle(async (_req, res) => {
  admin(res.locals.actor);
  const db = await getDatabase();
  const users = await db("uts_users").select("id", "name", "email", "role", "active"), assignments = await db("uts_user_firms"), awaitModules=await db("uts_user_modules");
  res.json({ users: users.map(user => ({ ...user, active: !!user.active, modules: Object.fromEntries((awaitModules.filter(row=>row.user_id===user.id)).map(row=>[row.module,JSON.parse(row.permissions)])), firms: assignments.filter(row => row.user_id === user.id).map(row => ({ firmId: row.firm_id, permissions: JSON.parse(row.permissions) })) })) });
}));
router.post("/users", handle(async (req, res) => {
  admin(res.locals.actor);
  const parsed = userSchema.safeParse(req.body);
  if (!parsed.success || !parsed.data.password) throw new WorkflowError("Enter a name, valid email, password of at least 8 characters, and firm permissions.");
  const { password, firms, modules, ...data } = parsed.data;
  const password_hash = await hashPassword(password);
  const db = await getDatabase();
  await db.transaction(async trx => {
    if (await trx("uts_users").where({ email: data.email }).first()) throw new WorkflowError("This email address is already in use.", 409);
    const [id] = await trx("uts_users").insert({ ...data, password_hash });
    for (const assignment of firms) {
      if (!await trx("uts_business_records").where({ id: assignment.firmId, kind: "firms" }).whereNull("deleted_at").first()) throw new WorkflowError("Select an active firm.");
      await trx("uts_user_firms").insert({ user_id: id, firm_id: assignment.firmId, permissions: JSON.stringify(assignment.permissions) });
    }
    await saveModules(trx,id,modules,firms);
    await audit(trx, res.locals.actor, "user.created", String(id),{module:"users",before:null,after:{...data,firms,modules:await moduleGrants(trx,{...data,id})}});
  });
  res.status(201).json({ success: true });
}));
router.put("/users/:id", handle(async (req, res) => {
  admin(res.locals.actor);
  const parsed = userSchema.safeParse(req.body), id = Number(req.params.id);
  if (!parsed.success || !Number.isSafeInteger(id)) throw new WorkflowError("Check the user details.");
  const { password, firms, modules, ...data } = parsed.data;
  const password_hash = password ? await hashPassword(password) : undefined;
  await (await getDatabase()).transaction(async trx => {
    // Serialize admin changes so concurrent requests cannot disable the last administrator.
    const admins = await trx("uts_users").where({ role: "super_admin", active: true }).forUpdate();
    if (admins.length === 1 && admins[0].id === id && (!data.active || data.role !== "super_admin")) throw new WorkflowError("Keep at least one active Super Admin.");
    const before=await trx("uts_users").where({id}).first();if(!before)throw new WorkflowError("User not found.",404);
    const beforeModules=await moduleGrants(trx,before);const beforeFirms=await trx("uts_user_firms").where({user_id:id});
    if (await trx("uts_users").where({ email: data.email }).whereNot({ id }).first()) throw new WorkflowError("This email address is already in use.", 409);
    await trx("uts_users").where({ id }).update({ ...data, ...(password_hash ? { password_hash } : {}), updated_at: trx.fn.now() });
    await trx("uts_user_firms").where({ user_id: id }).delete();
    for (const assignment of firms) {
      if (!await trx("uts_business_records").where({ id: assignment.firmId, kind: "firms" }).whereNull("deleted_at").first()) throw new WorkflowError("Select an active firm.");
      await trx("uts_user_firms").insert({ user_id: id, firm_id: assignment.firmId, permissions: JSON.stringify(assignment.permissions) });
    }
    await trx("uts_sessions").where({ user_id: id }).delete();
    await trx("uts_password_resets").where({ user_id: id }).delete();
    if(modules!==undefined)await saveModules(trx,id,modules,firms);
    await audit(trx, res.locals.actor, "user.updated", String(id),{module:"users",before:{...before,modules:beforeModules,firms:beforeFirms},after:{...data,firms,modules:await moduleGrants(trx,{...data,id}),passwordChanged:!!password}});
  });
  res.json({ success: true });
}));
async function saveModules(trx:import('knex').Knex.Transaction,id:number,modules:Record<string,string[]>|undefined,firms:{firmId:string;permissions:string[]}[]) {
  // Older API clients retain firm-scoped behavior; new global/sensitive modules remain denied.
  const oldActions=new Set(firms.flatMap(f=>f.permissions));
  const defaults=Object.fromEntries(['dashboard','transactions','quotations','purchase-orders','customers','products','firms','reports','settings','recycle-bin','document-studio'].map(m=>[m,oldActions.has('read')?['view',...(['transactions','quotations','purchase-orders'].includes(m)?['create','edit','delete'].filter(a=>oldActions.has(a)):[])]:[]]));
  await trx('uts_user_modules').where({user_id:id}).delete();
  for(const [module,actions] of Object.entries(modules??defaults))if(actions.length)await trx('uts_user_modules').insert({user_id:id,module,permissions:JSON.stringify(Array.from(new Set(actions.includes('view')?actions:[])))});
}
export default router;
