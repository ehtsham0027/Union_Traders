import {renderCommercialGrid} from './commercial-grid-pdf.service.js';
import {inspectBackground,composeStationery} from './studio-stationery.service.js';
import {byteHash} from './document-studio-storage.service.js';
import {FONT_LIMITS,inspectFont} from './studio-font.service.js';
import { parentPort,workerData } from 'node:worker_threads';
import { PDFDocument } from '@cantoo/pdf-lib';
import { renderStudioFlow,RENDER_LIMITS,supported } from './studio-flow-renderer.service.js';
import { renderPdf } from './pdf.service.js';
import {decodeAsset} from './document-studio-storage.service.js';
import {WorkflowError} from './workflow-policy.service.js';
import {renderFinancialReport} from './financial-report-pdf.service.js';
import { renderLetterpad } from './letterpad-pdf.service.js';

try {
  if(workerData.type==='background-inspect'){const metadata=await inspectBackground(Buffer.from(workerData.bytes),workerData.mediaType);parentPort!.postMessage({success:true,bytes:Buffer.from('background'),pages:0,metadata});}else if(workerData.type==='font-inspect'){const metadata=inspectFont(Buffer.from(workerData.bytes));parentPort!.postMessage({success:true,bytes:Buffer.from('font'),pages:0,metadata});}else{
  let result;
  if(workerData.type==='custom'){
    let pixels=0,encodedBytes=0,fontBytes=0,fontCount=0,backgroundBytes=0;
    for(const dep of workerData.context.dependencies)if(dep.role.startsWith('background-')){const bytes=Buffer.from(workerData.images[dep.identity]??[]);backgroundBytes+=bytes.length;if(bytes.length>8*1024*1024||backgroundBytes>16*1024*1024||byteHash(bytes)!==dep.sha256)throw new WorkflowError('Background byte budget or integrity failure.',422);}
    for(const dep of workerData.context.dependencies)if(dep.role==='font'){const bytes=Buffer.from(workerData.images[dep.identity]??[]);fontBytes+=bytes.length;fontCount++;if(fontBytes>FONT_LIMITS.aggregateBytes||fontCount>FONT_LIMITS.perTemplate||byteHash(bytes)!==dep.sha256)throw new WorkflowError('Font budget or integrity failure.',422);inspectFont(bytes);}
    for(const dep of workerData.context.dependencies)if(dep.role!=='builtin-font'&&dep.role!=='font'&&!dep.role.startsWith('background-')){
      const bytes=Buffer.from(workerData.images[dep.identity]);encodedBytes+=bytes.length;if(encodedBytes>RENDER_LIMITS.imageBytes)throw new WorkflowError('Combined image bytes exceed 8 MiB.',422,{[dep.identity]:'Reduce image dependencies.'});
      const decoded=decodeAsset(bytes,dep.mediaType);pixels+=decoded.width*decoded.height;if(pixels>RENDER_LIMITS.imagePixels)throw new WorkflowError('Combined decoded images exceed 8 megapixels.',422,{[dep.identity]:'Reduce decoded image dimensions.'});
    }
    result=await renderStudioFlow(workerData.layout,workerData.context,workerData.images);
    if(workerData.layout.schemaVersion===3)result.bytes=await composeStationery(result.bytes,workerData.layout,workerData.context,workerData.images);
  }
  else if(workerData.type==='builtin'){
    let characters=0;
    const inspect=(value:unknown)=>{if(typeof value==='string'){supported(value,'builtin-layout');characters+=value.length;if(characters>RENDER_LIMITS.characters)throw new Error('Character budget.');}else if(Array.isArray(value))value.forEach(inspect);else if(value&&typeof value==='object')Object.values(value).forEach(inspect);};inspect(workerData.documents);
    for(const document of workerData.documents)if(document.firm.logoDataUrl){const [prefix,data]=document.firm.logoDataUrl.split(',');decodeAsset(Buffer.from(data,'base64'),prefix.includes('png')?'image/png':'image/jpeg');}
    result={bytes:await renderPdf(workerData.documents,workerData.correctedGeometry===true)};
  }
  else if(workerData.type==='commercial-grid')result={bytes:await renderCommercialGrid(workerData.context,workerData.options)};
  else if(workerData.type==='letterpad')result={bytes:await renderLetterpad(workerData.context,workerData.margins)};
  else if(workerData.type==='financial-report')result={bytes:await renderFinancialReport(workerData.report)};
  else if(workerData.type==='compose'){
    const combined=await PDFDocument.create();
    for(const data of workerData.members){const source=await PDFDocument.load(data,{throwOnInvalidObject:true});if(source.isEncrypted)throw new Error('Encrypted member.');for(const page of await combined.copyPages(source,source.getPageIndices())){combined.addPage(page);if(combined.getPageCount()>RENDER_LIMITS.pages)throw new Error('Page limit.');}}
    result={bytes:Buffer.from(await combined.save({useObjectStreams:false}))};
  }else if(workerData.type==='verify')result={bytes:Buffer.from(workerData.bytes)};
  else throw new Error('Unknown render operation.');
  if(result.bytes.length>RENDER_LIMITS.bytes||result.bytes.subarray(0,5).toString()!=='%PDF-'||!result.bytes.subarray(-100).toString().includes('%%EOF'))throw new Error('Invalid PDF envelope.');
  const parsed=await PDFDocument.load(result.bytes,{throwOnInvalidObject:true});
  const pages=parsed.getPageCount();if(!pages||pages>RENDER_LIMITS.pages||parsed.isEncrypted)throw new Error('PDF page limit or integrity failure.');
  parentPort!.postMessage({success:true,...result,pages});
  }
}catch(error){
  const e=error as {fields?:Record<string,string>;status?:number};
  parentPort!.postMessage({success:false,fields:e.fields??{},status:e.status??422});
}
