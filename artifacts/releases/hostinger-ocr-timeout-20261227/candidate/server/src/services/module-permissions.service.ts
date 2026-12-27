import type {Knex} from 'knex';
import {WorkflowError,permit,type Actor} from './workflow-policy.service.js';
export const moduleNames=['dashboard','transactions','quotations','purchase-orders','customers','customer-finance','advances','payments','products','firms','reports','settings','recycle-bin','document-studio','audit','users','backup','restore'] as const;
export async function moduleGrants(db:Knex|Knex.Transaction,actor:Actor):Promise<Record<string,string[]>> {
  if(actor.role==='super_admin')return Object.fromEntries(moduleNames.map(m=>[m,['view','create','edit','delete']]));
  return Object.fromEntries((await db('uts_user_modules').where({user_id:actor.id})).map(r=>[r.module,JSON.parse(r.permissions)]));
}
export async function permitModule(db:Knex|Knex.Transaction,actor:Actor,module:string,action='view') {
  if(actor.role==='super_admin')return;
  const grants=await moduleGrants(db,actor);
  if(!grants[module]?.includes('view')||!grants[module]?.includes(action))throw new WorkflowError(`You do not have ${action} permission for ${module}.`,403);
}
export const recordModule=(kind:string)=>['bills','invoices','delivery-challans'].includes(kind)?'transactions':kind;
export async function permitDirectory(db:Knex|Knex.Transaction,actor:Actor,kind:string,id:string,data:Record<string,any>,action='view') {
  await permitModule(db,actor,kind,action==='restore'?'delete':action);
  if(actor.role==='super_admin')return;
  if(!['customers','products','firms'].includes(kind))throw new WorkflowError('Super Admin access is required for unassigned records.',403);
  const assignments=await db('uts_user_firms').where({user_id:actor.id});
  const readable=new Set(assignments.filter(r=>JSON.parse(r.permissions).includes('read')).map(r=>r.firm_id));
  if(!readable.size||(kind==='firms'?!readable.has(id):data.firmIds?.length&&!data.firmIds.some((firmId:string)=>readable.has(firmId))))throw new WorkflowError('This directory record is outside your assigned firms.',403);
  if(action!=='view'){
    // A shared master changes for every associated firm. Unassigned masters are shared globally.
    const scope=Array.from(new Set<string>([...(data.firmIds||[]),...Object.keys(data.prices||{})]));
    const firms=kind==='firms'?[id]:data.firmIds?.length?scope:[...scope,...(await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at')).map(r=>r.id)];
    for(const firmId of [...new Set<string>(firms)].sort())await permit(db,actor,firmId,action);
  }
}

export async function permitDeleted(db:Knex|Knex.Transaction,actor:Actor,row:{deleted_at?:unknown}){
  if(row.deleted_at)await permitModule(db,actor,'recycle-bin');
}
