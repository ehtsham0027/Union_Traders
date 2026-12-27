import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdir, open, link, unlink, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { inflateSync } from 'node:zlib';
import { privateDataDirectory } from './database-config.service.js';
import { WorkflowError } from './workflow-policy.service.js';

export const assetKeyPattern=/^studio-assets\/[a-f0-9]{48}\.(png|jpg|ttf|pdf)$/;
export const byteHash=(bytes:Buffer|string)=>createHash('sha256').update(bytes).digest('hex');
export function assetPath(key:string,root=privateDataDirectory()) {
  if(!assetKeyPattern.test(key)) throw new WorkflowError('Invalid asset storage identity.',422);
  return resolve(root,key);
}
export function decodeAsset(bytes:Buffer,mediaType:string) {
  if(!bytes.length||bytes.length>2*1024*1024)throw new WorkflowError('Images must be at most 2 MiB.',413);
  try {
    let image:{width:number;height:number;data:Buffer|Uint8Array};
    if(mediaType==='image/png') {
      if(bytes.length<33||!bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))||bytes.toString('ascii',12,16)!=='IHDR')throw new Error();
      const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
      if(!w||!h||w>4096||h>4096||w*h>4_000_000)throw new Error();
      const compressed:Buffer[]=[];let offset=8,headers=0,ended=false;
      while(offset<bytes.length){
        if(offset+12>bytes.length)throw new Error();const size=bytes.readUInt32BE(offset),type=bytes.toString('ascii',offset+4,offset+8);
        if(offset+12+size>bytes.length)throw new Error();
        if(type==='IHDR'&&(++headers!==1||offset!==8||size!==13))throw new Error();
        if(type==='IDAT')compressed.push(bytes.subarray(offset+8,offset+8+size));
        offset+=size+12;if(type==='IEND'){if(size||offset!==bytes.length)throw new Error();ended=true;break;}
      }
      if(!ended||headers!==1||!compressed.length)throw new Error();
      // Bound inflation before pngjs, including its interlaced-image decoding path.
      inflateSync(Buffer.concat(compressed),{maxOutputLength:8*w*h+14*(w+h)+100});
      image=PNG.sync.read(bytes,{checkCRC:true});
    } else if(mediaType==='image/jpeg') {
      if(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217)throw new Error();
      image=jpeg.decode(bytes,{useTArray:true,tolerantDecoding:false,maxResolutionInMP:4,maxMemoryUsageInMB:64});
    } else throw new WorkflowError('Only PNG and JPEG images are supported.',415);
    if(!image.width||!image.height||image.width>4096||image.height>4096||image.width*image.height>4_000_000||image.data.length!==image.width*image.height*4)throw new Error();
    return {width:image.width,height:image.height};
  } catch(error) {if(error instanceof WorkflowError)throw error;throw new WorkflowError('Invalid, corrupt or oversized decoded image.',422);}
}
export async function writeAsset(bytes:Buffer,mediaType:string,fontMetadata?:Record<string,unknown>) {
  if(['font/ttf','application/pdf'].includes(mediaType)&&!fontMetadata)throw new WorkflowError('Font inspection is required.',422);
  const metadata=fontMetadata;
  const dimensions=mediaType==='font/ttf'?{width:0,height:0}:mediaType==='application/pdf'?{width:Math.ceil((metadata!.pages as {width:number}[])[0].width),height:Math.ceil((metadata!.pages as {height:number}[])[0].height)}:decodeAsset(bytes,mediaType);
  const storage_key=`studio-assets/${randomBytes(24).toString('hex')}.${mediaType==='application/pdf'?'pdf':mediaType==='font/ttf'?'ttf':mediaType==='image/png'?'png':'jpg'}`;
  const directory=resolve(privateDataDirectory(),'studio-assets'); await mkdir(directory,{recursive:true,mode:0o700});
  const temporary=resolve(directory,`.staging-${randomUUID()}`),destination=assetPath(storage_key);
  try {
    const file=await open(temporary,'wx',0o600);
    try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}
    // Hard-link promotion is exclusive; unlike rename it cannot overwrite bytes.
    await link(temporary,destination);
  }finally{await unlink(temporary).catch(()=>{});}
  return {storage_key,media_type:mediaType,byte_count:bytes.length,sha256:byteHash(bytes),...dimensions,...(metadata?{metadata_json:JSON.stringify(metadata)}:{})};
}
export async function readAssetBytes(asset:{storage_key:string;sha256:string;byte_count:number}) {
  let bytes:Buffer;try{bytes=await readFile(assetPath(asset.storage_key));}catch{throw new WorkflowError('Asset bytes are unavailable. Restore the exact asset from backup.',503);}
  if(bytes.length!==asset.byte_count||byteHash(bytes)!==asset.sha256)throw new WorkflowError('Asset integrity check failed. Restore the exact asset from backup.',503);
  return bytes;
}
