import type {Knex} from 'knex';
import type {PrintContext} from '../shared/document-studio/index.js';
import {commercialGridOptionsSchema} from '../shared/commercial-grid.js';
import {editorDefaults} from './editor-defaults.service.js';
import type {Actor} from './workflow-policy.service.js';
import {WorkflowError} from './workflow-policy.service.js';
import {runPdfWorker} from './studio-render-runner.service.js';
import {Decimal} from 'decimal.js';
import {lineSection} from '../shared/line-sections.js';
import type {Data} from './workflow-policy.service.js';

/** Normal output preference, like physical letter-pad copies. Never alters a
 * retained context/artifact, original or explicitly selected history revision. */
export async function commercialGridCopy(db:Knex,actor:Actor,context:PrintContext,source:{transactionId?:string;previewBillNumber?:string;allowTentativeBill?:boolean;rows?:Data[]}={}){
 if(!['bills','invoices','delivery-challans'].includes(context.document.kind))return null;
 const row=await db('uts_firm_settings').where({firm_id:context.provenance.firmId}).first();
 const settings=JSON.parse(row?.data||'{}'),template=settings.templates?.[context.document.kind];
 if(!template?.documentLayout||template.documentLayout==='assigned')return null;
 if(!['bordered-v1','reference-v1','umer-v1','ak-sections-v1','four-star-v1'].includes(template.documentLayout))throw new WorkflowError('Invalid document format. Review the firm settings.',422);
 if(template.documentLayout==='reference-v1'&&!['bills','invoices'].includes(context.document.kind))throw new WorkflowError('Reference format supports Bills and Invoices only.',422);
 const sectionedTaxes=template.documentLayout==='ak-sections-v1';
 if(sectionedTaxes&&!['bills','invoices'].includes(context.document.kind))throw new WorkflowError('Split tax format supports Bills and Invoices only.',422);
 const umerSections=template.documentLayout==='umer-v1'&&context.document.kind==='bills';
 const fourStarSections=template.documentLayout==='four-star-v1';
 if(fourStarSections&&context.document.kind!=='bills')throw new WorkflowError('Four Star split format supports Bills only.',422);
 let lineMeta;
 if(sectionedTaxes||umerSections||fourStarSections){
  let rows=source.rows;
  if(context.provenance.recordSnapshotId&&context.provenance.documentId){
   const version=await db('uts_record_versions').where({id:context.provenance.recordSnapshotId,record_id:context.provenance.documentId}).first();
   if(!version)throw new WorkflowError('The saved row classifications are unavailable.',422);
   rows=JSON.parse(version.snapshot).items;
  }
  if(rows){
   const same=(a:unknown,b:string)=>a!=null&&new Decimal(String(a)).eq(b);
   if(rows.length!==context.items.length||rows.some((row,index)=>{const item=context.items[index];return row.description!==item.description||!same(row.quantity,item.quantity)||!same(row.price,item.unitPrice)||!same(row.tax,item.taxAmount)||!same(row.lineTotal,item.lineTotal);}))throw new WorkflowError('Saved row classifications differ from their print revision.',422);
   lineMeta=rows.map(row=>({section:lineSection(row),taxInclusive:row.taxInclusive===true}));
  }
 }
 const preprinted=template.printMedium==='preprinted';
 if(template.printMedium&& !['designed','preprinted'].includes(template.printMedium))throw new WorkflowError('Invalid print paper setting.',422);
 let billNumber:string|null=null;
 if(context.document.kind==='invoices'){
  if(source.transactionId){
   const bill=await db('uts_transaction_documents as d').join('uts_business_records as r','r.id','d.document_id')
    .where({'d.transaction_id':source.transactionId,'d.kind':'bills','r.kind':'bills'}).whereNull('r.deleted_at').select('r.data').first();
   const data=bill?JSON.parse(bill.data):null;
   if(!data||data.firmId!==context.provenance.firmId)throw new WorkflowError('The linked Bill is unavailable. Restore the linked transaction before printing.',409);
   billNumber=data.number;
  }else if(source.allowTentativeBill){
   const settings=source.previewBillNumber?null:await editorDefaults(db,actor,context.provenance.firmId,'bills');
   billNumber=source.previewBillNumber||settings?.numbering.find(r=>r.kind==='bills')?.nextNumber||null;
  }
 }
 const options=commercialGridOptionsSchema.safeParse({version:1,preprinted,billNumber,tableRows:settings.tableRows,sectionedTaxes,umerSections,fourStarSections,lineMeta,headerStyle:template.documentLayout==='umer-v1'?'umer':template.documentLayout==='reference-v1'||sectionedTaxes?'reference':'bordered',
  margins:preprinted?(template.letterpadMargins??{}):{top:15,bottom:15,left:15,right:15}});
 if(!options.success)throw new WorkflowError('Invalid bordered document options. Review firm print settings.',422);
 return {...await runPdfWorker({type:'commercial-grid',context,options:options.data}),printLayout:template.documentLayout as 'bordered-v1'|'reference-v1'|'umer-v1'|'ak-sections-v1'|'four-star-v1',printMedium:preprinted?'preprinted' as const:'designed' as const};
}
