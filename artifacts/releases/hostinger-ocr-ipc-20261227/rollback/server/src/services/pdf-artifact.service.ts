import {randomBytes} from 'node:crypto';
import {mkdir,open,link,unlink,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import type {Knex} from 'knex';
import {privateDataDirectory} from './database-config.service.js';
import {byteHash} from './document-studio-storage.service.js';
import {loadPrintContext} from './print-context.service.js';
import {renderPrintContext} from './print-dispatcher.service.js';
import {WorkflowError,audit,permit,type Actor} from './workflow-policy.service.js';
import {RENDER_LIMITS} from './studio-flow-renderer.service.js';

export const pdfKeyPattern=/^studio-pdfs\/[a-f0-9-]{36}\/[a-f0-9]{48}\.pdf$/;
export function artifactPath(key:string,root=privateDataDirectory()){if(!pdfKeyPattern.test(key))throw new WorkflowError('Invalid PDF storage identity.',422);return resolve(root,key);}
export async function readyArtifactBytes(row:{state:string;storage_key:string;pdf_sha256:string;byte_count:number}){
  if(row.state!=='ready')throw new WorkflowError('PDF is not ready.',409);
  let bytes:Buffer;try{bytes=await readFile(artifactPath(row.storage_key));}catch{throw new WorkflowError('Preserved PDF is missing. Restore the exact bytes from backup; it will not be regenerated.',409);}
  if(bytes.length!==row.byte_count||byteHash(bytes)!==row.pdf_sha256)throw new WorkflowError('Preserved PDF integrity failure. Restore exact bytes from verified backup.',409);
  return bytes;
}
/** Exclusive immutable promotion, deterministic per attempt; a crash leaves an
 * unreferenced attempt for reconciliation, never an overwritten ready artifact. */
export async function storeArtifact(snapshotId:string,token:string,bytes:Buffer){
  if(bytes.length>RENDER_LIMITS.bytes||bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-100).toString().includes('%%EOF'))throw new WorkflowError('Invalid PDF output.',422);
  const key=`studio-pdfs/${snapshotId}/${token}.pdf`,destination=artifactPath(key),temporary=destination+'.staging';
  await mkdir(resolve(destination,'..'),{recursive:true,mode:0o700});
  try{const file=await open(temporary,'wx',0o600);try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}await link(temporary,destination);}
  finally{await unlink(temporary).catch(()=>{});}
  const stored=await readFile(destination);if(stored.length!==bytes.length||byteHash(stored)!==byteHash(bytes))throw new WorkflowError('Stored PDF verification failed.',503);
  return {storage_key:key,pdf_sha256:byteHash(stored),byte_count:stored.length};
}
export async function claimArtifact(db:Knex,snapshotId:string,retry=false){
  return db.transaction(async trx=>{
    const row=await trx('uts_document_pdf_artifacts').where({snapshot_id:snapshotId}).forUpdate().first();if(!row)throw new WorkflowError('PDF artifact not found.',404);
    if(row.state==='ready')return {state:'ready' as const,row};
    if(row.state==='failed'&&!retry)return {state:'failed' as const,row};
    if(row.lease_token&&new Date(row.lease_expires_at).getTime()>Date.now())return {state:'pending' as const,row};
    const token=randomBytes(24).toString('hex'),update={state:'pending',attempt_count:row.attempt_count+1,lease_token:token,lease_expires_at:new Date(Date.now()+65000),error_code:null};
    await trx('uts_document_pdf_artifacts').where({id:row.id}).update(update);return {state:'claimed' as const,row:{...row,...update},token};
  });
}
export async function commitArtifact(db:Knex,id:string,token:string,stored:{storage_key:string;pdf_sha256:string;byte_count:number},pages:number){
  return db('uts_document_pdf_artifacts').where({id,state:'pending',lease_token:token}).where('lease_expires_at','>',new Date()).update({...stored,page_count:pages,state:'ready',ready_at:db.fn.now(),lease_token:null,lease_expires_at:null,error_code:null});
}
export async function materializeArtifact(db:Knex,snapshotId:string,actor:Actor,retry=false,purpose='print'){
  if(!['print','export'].includes(purpose))throw new WorkflowError('Invalid PDF action.',422);
  const fresh=await db('uts_users').where({id:actor.id,active:true}).first();if(!fresh)throw new WorkflowError('Please sign in again.',401);
  const snapshot=await db('uts_document_print_snapshots').where({id:snapshotId}).first();if(!snapshot)throw new WorkflowError('Print revision not found.',404);
  await permit(db,fresh,snapshot.owner_firm_id,purpose);
  const claim=await claimArtifact(db,snapshotId,retry);
  if(claim.state==='ready')return {state:'ready' as const,bytes:await readyArtifactBytes(claim.row),artifactId:claim.row.id};
  if(claim.state==='pending')return {state:'pending' as const,artifactId:claim.row.id};
  if(claim.state==='failed')return {state:'failed' as const,artifactId:claim.row.id,errorCode:claim.row.error_code};
  try{
    const context=await loadPrintContext(db,snapshotId);
    if(claim.row.engine_version!==context.rendering.rendererVersion)throw new WorkflowError('Pinned artifact engine metadata is incompatible. Restore the matching renderer support before retrying.',422);
    const result=await renderPrintContext(db,context);
    const stored=await storeArtifact(snapshotId,claim.token,result.bytes);
    const committed=await db.transaction(async trx=>{
      const changed=await commitArtifact(trx,claim.row.id,claim.token,stored,result.pages);
      if(changed)await audit(trx,actor,'studio.pdf_ready',snapshotId,{firmId:context.provenance.firmId,artifactId:claim.row.id,attempt:claim.row.attempt_count});return changed;
    });
    if(!committed)return {state:'pending' as const,artifactId:claim.row.id};
    return {state:'ready' as const,bytes:await readyArtifactBytes({...stored,state:'ready'}),artifactId:claim.row.id};
  }catch(error){
    const code=error instanceof WorkflowError&&error.status===503?'DEPENDENCY_UNAVAILABLE':'RENDER_FAILED';
    await db('uts_document_pdf_artifacts').where({id:claim.row.id,state:'pending',lease_token:claim.token}).update({state:'failed',lease_token:null,lease_expires_at:null,error_code:code});
    throw error instanceof WorkflowError?error:new WorkflowError('PDF generation failed. Retry this artifact after restoring compatible dependencies.',422);
  }
}
