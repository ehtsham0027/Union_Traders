import {permitModule,recordModule} from './module-permissions.service.js';
import type {Knex} from 'knex';
import {customValuesSchema,resolveCustomFields,customSnapshotSchema,type TemplateLayout,type PrintContext,type PrintKind} from '../shared/document-studio/index.js';
import {permit,WorkflowError,type Actor,type Data} from './workflow-policy.service.js';

export function captureCustomFields(layout:TemplateLayout,firmValues:unknown,documentValues:unknown,itemValues:unknown[],previousFirm?:PrintContext['customFields']){
  if(layout.schemaVersion<2)return undefined;
  const fields=layout.design!.fields;
  const parse=(input:unknown,scope:'firm'|'document'|'item')=>{const parsed=customValuesSchema.safeParse(input??{});if(!parsed.success)throw new WorkflowError('Invalid custom field values.',422);return Object.fromEntries(Object.entries(parsed.data).filter(([key])=>fields.some(f=>f.id===key&&f.scope===scope)));};
  // A transaction may use different definitions for its three pinned layouts.
  // Only the selected template's definitions enter each immutable context.
  const result={firm:previousFirm?.firm??parse(firmValues,'firm'),document:parse(documentValues,'document'),items:itemValues.map(v=>parse(v,'item'))};
  try{resolveCustomFields(layout.design!,result);for(let i=0;i<result.items.length;i++)resolveCustomFields(layout.design!,result,i);}catch(e){throw new WorkflowError((e as Error).message,422);}
  return customSnapshotSchema.parse(result);
}
export async function customFieldDefinitions(db:Knex,actor:Actor,firmId:string,kind:PrintKind,documentId?:string){
  await permitModule(db,actor,recordModule(kind));await permit(db,actor,firmId);
  let versionId:string|undefined;
  if(documentId){const record=await db('uts_business_records').where({id:documentId}).whereNull('deleted_at').first();if(!record||JSON.parse(record.data).firmId!==firmId)throw new WorkflowError('Document not found.',404);await permitModule(db,actor,recordModule(record.kind));let selectedId=documentId;if(record.kind!==kind){const transactionId=JSON.parse(record.data).transactionId;if(!transactionId)return {fields:[]};const linked=await db('uts_business_records').where({kind}).whereNull('deleted_at').whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.transactionId')) = ?",[transactionId]).first();if(!linked||JSON.parse(linked.data).firmId!==firmId)return {fields:[]};selectedId=linked.id;}const head=await db('uts_document_print_heads').where({document_id:selectedId}).first();if(head){const snapshot=await db('uts_document_print_snapshots').where({id:head.latest_snapshot_id}).first();versionId=snapshot?.template_version_id;}else return {fields:[]};}
  else versionId=(await db('uts_document_template_assignments').where({owner_firm_id:firmId,document_kind:kind,mode:'custom'}).first())?.version_id;
  const version=versionId?await db('uts_document_template_versions').where({id:versionId,owner_firm_id:firmId,document_kind:kind,validation_state:'render-validated'}).first():null;
  const layout:TemplateLayout|undefined=version?JSON.parse(version.canonical_json).content:undefined;
  return {fields:layout?.design?.fields??[]};
}
