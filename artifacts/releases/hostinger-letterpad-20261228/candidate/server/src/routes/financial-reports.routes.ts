import {Router,type Request,type Response,type NextFunction} from 'express';
import {getDatabase} from '../database/knex.js';
import {financialReport} from '../services/financial-report.service.js';
import {reportPdf,reportXlsx} from '../services/financial-report-export.service.js';
import {moduleGrants,permitModule,permitDirectory} from '../services/module-permissions.service.js';
import {readReceipt} from '../services/payment-settlement.service.js';
import {audit,WorkflowError} from '../services/workflow-policy.service.js';
const router=Router();
const handle=(fn:(req:Request,res:Response)=>Promise<void>)=>(req:Request,res:Response,next:NextFunction)=>{void fn(req,res).catch(e=>e instanceof WorkflowError?res.status(e.status).json({error:e.message}):next(e));};
router.use((_req,res,next)=>{res.setHeader('Cache-Control','no-store');void (async()=>{const db=await getDatabase();await permitModule(db,res.locals.actor,'reports');await permitModule(db,res.locals.actor,'customer-finance');})().then(()=>next()).catch(next);});
router.get('/options',handle(async(_req,res)=>{
 const db=await getDatabase(),actor=res.locals.actor;const data=await db.transaction(async trx=>{
  const grants=await moduleGrants(trx,actor);const firms=trx('uts_firms').select('id','name');if(actor.role!=='super_admin')firms.whereIn('id',trx('uts_user_firms').where({user_id:actor.id}).whereRaw("JSON_CONTAINS(permissions,JSON_QUOTE('read'))").select('firm_id'));
  return {customers:await trx('uts_customers').select('id','name').orderBy('name'),firms:grants.transactions?.includes('view')?await firms.orderBy('name'):[]};
 },{isolationLevel:'repeatable read'});res.json(data);
}));
router.get('/receipts/:id',handle(async(req,res)=>{const db=await getDatabase();const record=await db.transaction(trx=>readReceipt(trx,res.locals.actor,String(req.params.id)),{isolationLevel:'repeatable read'});res.json({record:{...record,reversals:record.reversals.map(r=>({id:r.id,reason:r.reason,created_at:r.created_at}))}});}));
router.get('/',handle(async(req,res)=>{const db=await getDatabase();res.json({report:await db.transaction(trx=>financialReport(trx,res.locals.actor,req.query),{isolationLevel:'repeatable read'})});}));
router.get('/export',handle(async(req,res)=>{
 const format=String(req.query.format||'');if(!['pdf','xlsx'].includes(format))throw new WorkflowError('Choose PDF or native Excel (.xlsx).');
 const {format:_,...filters}=req.query,db=await getDatabase(),actor=res.locals.actor;
 const report=await db.transaction(trx=>financialReport(trx,actor,filters,true),{isolationLevel:'repeatable read'});
 const bytes=format==='pdf'?await reportPdf(report):await reportXlsx(report);
 // Recheck live authorization after rendering; no download after revocation.
 const {reportAccess,reportFilters}=await import('../services/financial-report.service.js');const fresh=await db('uts_users').where({id:actor.id,active:true}).first();if(!fresh)throw new WorkflowError('Please sign in again.',401);await reportAccess(db,fresh,reportFilters.parse(filters),true);
 if(report.customer&&['address','phone','email'].some(key=>key in report.customer!)){
  await permitModule(db,fresh,'customers');const current=await db('uts_business_records').where({id:report.customer.id}).whereNull('deleted_at').first();if(!current)throw new WorkflowError('Customer details changed. Refresh the report.',409);await permitDirectory(db,fresh,'customers',current.id,JSON.parse(current.data));
 }
 await audit(db,actor,'financial-report.exported',report.type,{module:'reports',firmId:report.filters.firmId||undefined,filters:report.filters,format,rows:report.sections.reduce((n,s)=>n+s.rows.length,0)});
 res.setHeader('Cache-Control','no-store');res.attachment(`union-traders-${report.type}.${format}`).type(format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet').send(bytes);
}));
export default router;
