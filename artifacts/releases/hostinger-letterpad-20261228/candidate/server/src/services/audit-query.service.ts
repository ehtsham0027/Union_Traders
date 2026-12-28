import type {Knex} from 'knex';
import {moduleGrants,recordModule} from './module-permissions.service.js';
import type {Actor} from './workflow-policy.service.js';

// Old events with unknown scope are administrator-only. Shared master snapshots
// are visible only when every represented firm's data is authorized.
export async function auditVisibility(db:Knex,actor:Actor){
  if(actor.role==='super_admin')return async(_row:Record<string,any>)=>true;
  const grants=await moduleGrants(db,actor);
  const allowed=new Set((await db('uts_user_firms').where({user_id:actor.id})).filter(r=>JSON.parse(r.permissions).includes('read')).map(r=>String(r.firm_id)));
  const parse=(value:any)=>{try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}};
  const receipts=new Map<string,any[]>();
  const visible=async(row:Record<string,any>)=>{
    if(row.module==='system-backups'||String(row.event_type).startsWith('database-backup.'))return false;
    const metadata=parse(row.metadata)??{};
    const module=recordModule(row.module??'');
    if(!grants[module]?.includes('view'))return false;
    const firms=new Set<string>(),bills=new Set<string>();let deletedSnapshot=false;
    const walk=(value:any,key='')=>{
      if(['before_values','after_values','selected_bills'].includes(key))value=parse(value);
      if(['selected_bills','selectedBills'].includes(key)&&Array.isArray(value))for(const id of value)if(typeof id==='string')bills.add(id);
      if(!value||typeof value!=='object')return;
      if(key==='billScopes'&&Array.isArray(value))for(const scope of value)if(typeof scope?.id==='string')bills.add(scope.id);
      for(const field of ['transaction_id','transactionId','billId'])if(typeof value[field]==='string')bills.add(value[field]);
      if(value.billDeletedAt)deletedSnapshot=true;
      if(typeof value.firmId==='string')firms.add(value.firmId);
      if(typeof value.firm_id==='string')firms.add(value.firm_id);
      if(Array.isArray(value.firmIds))for(const id of value.firmIds)firms.add(String(id));
      if(value.prices&&typeof value.prices==='object')for(const id of Object.keys(value.prices))firms.add(id);
      for(const [field,child] of Object.entries(value))walk(child,field);
    };
    walk(metadata);
    for(const field of ['before_values','after_values'])if(row[field])walk(row[field],field);
    if(module==='payments'){
      // Legacy minimal events can omit bill snapshots. Resolve their receipt's
      // retained scope as well, including selections removed by later edits.
      const id=String(row.entity_id||'');
      if(!receipts.has(id)){
        const receipt=await db('uts_receipts').where({id}).first();
        receipts.set(id,receipt?[receipt,...await db('uts_receipt_allocations').where({receipt_id:id}),...await db('uts_receipt_reversals').where({receipt_id:id})]:[]);
      }
      for(const state of receipts.get(id)!)walk(state);
      // Do not assume an orphaned historical payment event was unallocated.
      // Without a retained receipt or explicit bill scope it is administrator-only.
      if(!receipts.get(id)!.length&&!bills.size)return false;
      if((firms.size||bills.size)&&!grants.transactions?.includes('view'))return false;
      if(deletedSnapshot&&!grants['recycle-bin']?.includes('view'))return false;
      if(bills.size){
        // Current state matters even for payment.created snapshots taken before deletion.
        const current=await db('uts_transactions').whereIn('id',[...bills]).select('id','firm_id','deleted_at');
        if(current.length!==bills.size)return false;
        for(const bill of current){firms.add(String(bill.firm_id));if(bill.deleted_at&&!grants['recycle-bin']?.includes('view'))return false;}
      }
    }
    if(!firms.size)return ['customer-finance','advances','payments'].includes(module);
    return [...firms].every(id=>allowed.has(id));
  };
  return visible;
}

export async function auditEvents(db:Knex,actor:Actor,page:number){
  const query=db('uts_audit_events').orderBy('id','desc');
  if(actor.role==='super_admin')return query.limit(50).offset((page-1)*50);
  const visible=await auditVisibility(db,actor);
  const result:Record<string,any>[]=[];let seen=0,lastId:unknown;
  // Filter before pagination; use a bounded batch and keyset scan rather than
  // loading an unbounded audit log or allowing denied entries to consume pages.
  for(;;){
    const batch=await query.clone().modify(q=>{if(lastId!==undefined)q.where('id','<',lastId as string);}).limit(250);
    if(!batch.length)return result;
    for(const row of batch)if(await visible(row)&&seen++>=(page-1)*50){result.push(row);if(result.length===50)return result;}
    lastId=batch[batch.length-1].id;
  }
}
