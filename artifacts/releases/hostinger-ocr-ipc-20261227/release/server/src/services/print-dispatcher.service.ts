import type { Knex } from 'knex';
import { checkedContext,builtinHash,fontHash } from './print-context.service.js';
import { hashTemplate } from './document-studio-hash.service.js';
import { readAssetBytes,byteHash } from './document-studio-storage.service.js';
import { runPdfWorker } from './studio-render-runner.service.js';
import { WorkflowError } from './workflow-policy.service.js';
import type { PrintContext } from '../shared/document-studio/index.js';
import {RENDER_LIMITS} from './studio-flow-renderer.service.js';

export async function renderPrintContext(db:Knex|Knex.Transaction,input:PrintContext,transientImages:Record<string,Uint8Array>={}){
  const c=checkedContext(input),images:Record<string,Uint8Array>={};
  let imageBytes=0,fontBytes=0,backgroundBytes=0;
  for(const dep of c.dependencies){
    if(dep.role==='builtin-font'){if(fontHash(dep.identity)!==dep.sha256)throw new WorkflowError('Pinned font engine is unavailable. Restore compatible support.',422);continue;}
    const transient=transientImages[dep.identity];
    if(transient){imageBytes+=transient.length;if(imageBytes>RENDER_LIMITS.imageBytes)throw new WorkflowError('Combined image bytes exceed 8 MiB.',422);if(byteHash(Buffer.from(transient))!==dep.sha256)throw new WorkflowError('Preview dependency integrity failure.',422);images[dep.identity]=transient;continue;}
    const asset=await db('uts_document_template_assets').where({id:dep.identity,owner_firm_id:c.provenance.firmId,sha256:dep.sha256,media_type:dep.mediaType,role:dep.role}).first();
    if(!asset)throw new WorkflowError('Pinned image is unavailable. Restore its exact identity and bytes.',422);
    if(dep.role.startsWith('background-')){backgroundBytes+=asset.byte_count;if(backgroundBytes>16*1024*1024)throw new WorkflowError('Background dependency budget exceeded.',422);}else if(dep.role==='font'){fontBytes+=asset.byte_count;if(fontBytes>6*1024*1024)throw new WorkflowError('Font dependency budget exceeded.',422);}else imageBytes+=asset.byte_count;if(imageBytes>RENDER_LIMITS.imageBytes)throw new WorkflowError('Combined image bytes exceed 8 MiB.',422);
    images[dep.identity]=await readAssetBytes(asset);
  }
  if(c.rendering.mode==='custom'){
    const r=c.rendering,version=await db('uts_document_template_versions').where({id:r.publishedVersionId,owner_firm_id:c.provenance.firmId,document_kind:c.document.kind,validation_state:'render-validated'}).first();
    if(!version||version.sha256!==r.templateHash||version.ordinal!==r.publishedVersionOrdinal||version.schema_version!==r.templateSchemaVersion||version.renderer_compatibility!==r.rendererVersion)throw new WorkflowError('Pinned custom template version or renderer is unavailable.',422);
    const layout=JSON.parse(version.canonical_json).content;if(hashTemplate(layout).sha256!==version.sha256)throw new WorkflowError('Pinned template integrity failure.',409);
    return runPdfWorker({type:'custom',layout,context:c,images});
  }
  const r=c.rendering;if(r.layoutHash!==builtinHash(r.builtinLayoutId,r.rendererVersion))throw new WorkflowError('Pinned built-in renderer is incompatible. Restore its matching version.',422);
  const firm={...c.firm,logoDataUrl:c.firm.logo?`data:${c.dependencies.find(d=>d.identity===c.firm.logo!.assetId)!.mediaType};base64,${Buffer.from(images[c.firm.logo.assetId]).toString('base64')}`:undefined};
  const data={number:c.document.number,date:c.document.date,status:c.document.status,customer:c.customer.name,po:c.purchaseOrder.number,poDate:c.purchaseOrder.date,documentRemarks:c.document.remarks,items:c.items.map(item=>({description:item.description,quantity:item.quantity,price:item.unitPrice,tax:item.taxAmount,taxRate:item.taxRate,lineTotal:item.lineTotal})),subtotal:c.totals.subtotal,taxTotal:c.totals.tax,amount:c.totals.grandTotal};
  return runPdfWorker({type:'builtin',correctedGeometry:r.rendererVersion==='legacy-pdfkit-v2',documents:[{kind:c.document.kind,data,firm,settings:{currency:c.format.currency,decimalPlaces:c.format.moneyPlaces,templates:{[c.document.kind]:r.legacySettings}}}]});
}
