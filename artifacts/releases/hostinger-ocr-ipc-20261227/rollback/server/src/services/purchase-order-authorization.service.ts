import type {Knex} from 'knex';
import {permit,WorkflowError,type Actor,type Data} from './workflow-policy.service.js';
import {permitModule,permitDeleted} from './module-permissions.service.js';

export async function authorizeRetainedSource(db:Knex|Knex.Transaction,source:Data,actor:Actor,action='read'){
 await permitModule(db,actor,'purchase-orders');
 if(source.firm_id)await permit(db,actor,source.firm_id,action);
 else if(actor.role!=='super_admin'&&source.created_by!==actor.id)throw new WorkflowError('Access denied.',403);
 const record=source.po_record_id?await db('uts_business_records').where({id:source.po_record_id}).first():null;
 if(record)await permitDeleted(db,actor,record);
}
