import type {Knex} from 'knex';
import {permit,WorkflowError,type Actor,type Data} from './workflow-policy.service.js';
export async function validateEditorSource(db:Knex|Knex.Transaction,data:Data,actor:Actor,consume=false){
 if(!data.sourceExtractionId)return;
 const query=db('uts_ocr_extractions').where({id:data.sourceExtractionId});if(consume)query.forUpdate();
 const source=await query.first();if(!source)throw new WorkflowError('Attached purchase order not found.',404);
 if(source.firm_id)await permit(db,actor,source.firm_id);else if(actor.role!=='super_admin'&&source.created_by!==actor.id)throw new WorkflowError('Access denied.',403);
 if(source.firm_id&&source.firm_id!==data.firmId)throw new WorkflowError('The attached PO belongs to a different firm.');
 if(consume){if(source.bill_id)throw new WorkflowError('This PO already belongs to a transaction.',409);
 const raw=JSON.parse(source.result);const refs=new Set((raw.document?[raw.document]:raw.pages||[]).map((p:Data)=>p.metadata?.po_number).filter(Boolean));if(refs.size>1)throw new WorkflowError('Split a PDF containing several purchase orders before conversion.');}
}
