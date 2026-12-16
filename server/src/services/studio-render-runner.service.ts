import { Worker } from 'node:worker_threads';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { RENDER_LIMITS } from './studio-flow-renderer.service.js';
import { WorkflowError } from './workflow-policy.service.js';

let active=0;
const waiting:{resolve:()=>void;reject:(error:Error)=>void;timer:ReturnType<typeof setTimeout>}[]=[];
async function acquireSlot(){
  if(active<RENDER_LIMITS.concurrency){active++;return;}
  if(waiting.length>=RENDER_LIMITS.queue)throw new WorkflowError('The bounded PDF render queue is full. Retry shortly.',503);
  await new Promise<void>((resolve,reject)=>{
    const entry={resolve,reject,timer:setTimeout(()=>{const index=waiting.indexOf(entry);if(index>=0)waiting.splice(index,1);reject(new WorkflowError('PDF admission wait exceeded its budget. Retry shortly.',503));},RENDER_LIMITS.waitMilliseconds)};waiting.push(entry);
  });
}
function releaseSlot(){const next=waiting.shift();if(next){clearTimeout(next.timer);next.resolve();}else active--;}
export type RenderResult={bytes:Buffer;pages:number;metadata?:Record<string,unknown>;bounds?:{blockId:string;x:number;y:number;width:number;height:number;type:string}[][]};
export async function runPdfWorker(task:Record<string,unknown>):Promise<RenderResult>{
  await acquireSlot();
  try{return await new Promise<RenderResult>((resolve,reject)=>{
    const js=new URL('./studio-render-worker.js',import.meta.url),file=existsSync(js)?js:new URL('./studio-render-worker.ts',import.meta.url);
    // Development uses tsx's explicit API; emitted production loads plain JS.
    const source=file.pathname.endsWith('.ts')?`import('tsx/esm/api').then(({tsImport})=>tsImport(${JSON.stringify(file.href)},${JSON.stringify(import.meta.url)})).catch(()=>process.exit(1))`:`import(${JSON.stringify(file.href)}).catch(()=>process.exit(1))`;
    const worker=new Worker(source,{eval:true,workerData:task,resourceLimits:{maxOldGenerationSizeMb:192,maxYoungGenerationSizeMb:32},name:'bounded-pdf-request'});
    let settled=false;
    const finish=(error?:Error,result?:RenderResult)=>{if(settled)return;settled=true;clearTimeout(timer);void worker.terminate();if(error)reject(error);else resolve(result!);};
    const timer=setTimeout(()=>finish(new WorkflowError('PDF rendering exceeded its time budget. Simplify the layout or document.',422)),RENDER_LIMITS.milliseconds);
    worker.once('message',result=>result.success?finish(undefined,{...result,bytes:Buffer.from(result.bytes)}):finish(new WorkflowError('PDF rendering failed. Correct the indicated layout or restore its pinned dependencies.',result.status,result.fields)));
    worker.once('error',()=>finish(new WorkflowError('PDF renderer resource failure. Retry or reduce document size.',503)));
    worker.once('exit',code=>{if(!settled)finish(new WorkflowError(`PDF renderer stopped before producing verified output. Retry.`,503));});
  });}finally{releaseSlot();}
}
