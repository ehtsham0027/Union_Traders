import { createHash } from 'node:crypto';
import type { Knex } from 'knex';
import { nextRecordId } from './record-id.service.js';
import { audit, WorkflowError, type Data, type Actor } from './workflow-policy.service.js';
import {syncRelationalMaster} from './relational-master.service.js';

const normalized = (value: unknown) => String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
export async function lockMasters(trx:Knex.Transaction){
  const identity=createHash('sha256').update('master-registration-lock').digest('hex');
  await trx('uts_master_identities').insert({identity,kind:'lock'}).onConflict('identity').merge({identity:trx.raw('identity')});
  await trx('uts_master_identities').where({identity}).forUpdate().first();
}
export async function assertMasterIdentity(trx:Knex.Transaction,kind:string,data:Data,id:string){
  await lockMasters(trx);
  const identity=createHash('sha256').update(kind+':'+normalized(data.name)).digest('hex');
  await trx('uts_master_identities').insert({identity,kind}).onConflict('identity').merge({identity:trx.raw('identity')});
  await trx('uts_master_identities').where({identity}).forUpdate().first();
  const rows=await trx('uts_business_records').where({kind}).whereNot({id}).whereNull('deleted_at').forUpdate();
  if(rows.some(row=>normalized(JSON.parse(row.data).name)===normalized(data.name)))throw new WorkflowError('An active directory record already uses this name.',409);
  await trx('uts_master_identities').where({identity}).update({record_id:id});
}
export async function registerMaster(trx: Knex.Transaction, kind: string, input: Data, actor: Actor, selectedId?: string | null) {
  await lockMasters(trx);
  const identity = createHash('sha256').update(kind + ':' + normalized(input.name)).digest('hex');
  await trx('uts_master_identities').insert({identity,kind}).onConflict('identity').merge({identity:trx.raw('identity')});
  await trx('uts_master_identities').where({identity}).forUpdate().first();
  const candidates = await trx('uts_business_records').where({kind}).whereNull('deleted_at').forUpdate();
  const matches = candidates.filter(row => normalized(JSON.parse(row.data).name) === normalized(input.name));
  if (!selectedId && matches.length > 1) throw new WorkflowError('This master name is ambiguous. Select an existing directory record by ID.',409);
  const row = selectedId ? candidates.find(r=>r.id===selectedId) : matches[0];
  if(selectedId && !row) throw new WorkflowError('Select an active directory record.');
  if(row) {
    const current=JSON.parse(row.data);
    for(const field of ['email','phone','taxNumber'])if(input[field]&&current[field]&&normalized(input[field])!==normalized(current[field]))throw new WorkflowError(`Existing ${kind==='customers'?'customer':'catalogue item'} has conflicting ${field}. Review the directory record.`,409);
    // Existing commercial master fields/prices are never silently overwritten.
    if(input.firmId && current.firmIds?.length && !current.firmIds.includes(input.firmId)) {
      current.firmIds.push(input.firmId);
      await trx('uts_business_records').where({id:row.id}).update({data:JSON.stringify(current)});
      await audit(trx,actor,'master.firm_associated',row.id,{firmId:input.firmId});
    }
    if(kind==='products' && input.firmId && current.prices?.[input.firmId] == null) {
      current.prices={...current.prices,[input.firmId]:Number(input.price)};
      await trx('uts_business_records').where({id:row.id}).update({data:JSON.stringify(current)});
    }
    await syncRelationalMaster(trx,row.id,kind,current);
    return row.id as string;
  }
  const id=await nextRecordId(trx,kind);
  const {firmId,...data}=input;
  const saved={...data,status:'Active',firmIds:firmId?[firmId]:(data.firmIds||[]),...(kind==='products'&&firmId?{prices:{[firmId]:Number(input.price)}}:{})};
  await trx('uts_business_records').insert({id,kind,data:JSON.stringify(saved)});
  await syncRelationalMaster(trx,id,kind,saved);
  await trx('uts_master_identities').where({identity}).update({record_id:id});
  await audit(trx,actor,'master.registered',id,{firmId,kind});
  return id;
}

export async function registerTransactionMasters(trx: Knex.Transaction, data: Data, actor: Actor) {
  data.customerId=await registerMaster(trx,'customers',{name:data.customer,firmId:data.firmId,registeredFromTransaction:true},actor,data.customerId);
  for(const item of data.items) item.itemId=await registerMaster(trx,'products',{name:item.description,price:Number(item.price),firmId:data.firmId},actor,item.itemId);
}
