import {inflateSync} from 'node:zlib';
import {PDFDocument,PDFDict,PDFName,PDFRawStream,PDFArray,PDFNumber,pushGraphicsState,popGraphicsState,rectangle,clip,endPath,concatTransformationMatrix,beginMarkedContent,endMarkedContent} from '@cantoo/pdf-lib';
import {canonicalSerialize,backgrounds,backgroundForPage,type Stationery,type TemplateLayout,type PrintContext} from '../shared/document-studio/index.js';
import {byteHash,decodeAsset} from './document-studio-storage.service.js';
import {WorkflowError} from './workflow-policy.service.js';

export const STATIONERY_LIMITS=Object.freeze({bytes:8*1024*1024,aggregateBytes:16*1024*1024,pages:20,objects:10000,streamBytes:16*1024*1024,decodedBytes:32*1024*1024,pixels:8_000_000,dimension:2000});
export type BackgroundMetadata={adapter:'cantoo-pdf-lib-2.11.1-v1';pages:{width:number;height:number;rotation:number}[]};
const fail=(message:string):never=>{throw new WorkflowError(message,422);};
const forbidden=new Set(['JS','JavaScript','AA','OpenAction','AcroForm','XFA','Annots','Launch','URI','GoToR','GoToE','SubmitForm','ImportData','RichMedia','EmbeddedFiles','EmbeddedFile','Filespec','EF','F','FFilter','FDecodeParms','PS','XObjectPS','Collection','Encrypt','ObjStm','Type3','PostScript']);
/** Passive vector artwork only. Runs inside the existing 192 MiB / 20s worker. */
export async function inspectBackground(bytes:Buffer,mediaType:string):Promise<BackgroundMetadata>{
  if(!bytes.length||bytes.length>STATIONERY_LIMITS.bytes)fail('Backgrounds must be at most 8 MiB.');
  if(mediaType!=='application/pdf'){const d=decodeAsset(bytes,mediaType);return {adapter:'cantoo-pdf-lib-2.11.1-v1',pages:[{...d,rotation:0}]};}
  if(bytes.subarray(0,5).toString()!=='%PDF-'||!bytes.subarray(-1024).toString().includes('%%EOF'))fail('Invalid PDF background envelope.');
  // Refuse object streams before parsing: this deliberately limits accepted PDFs,
  // preventing an unbounded compressed-object expansion in the third-party parser.
  const names=bytes.toString('latin1').replace(/#([0-9a-f]{2})/gi,(_,h)=>String.fromCharCode(parseInt(h,16)));
  if(/\/(?:ObjStm|Encrypt)\b/.test(names))fail('Encrypted and compressed-object PDFs are unsupported. Export passive PDF without object streams.');
  let doc;try{doc=await PDFDocument.load(bytes,{throwOnInvalidObject:true,updateMetadata:false});}catch{fail('Malformed or encrypted PDF background.');}
  if(doc!.isEncrypted||doc!.getPageCount()<1||doc!.getPageCount()>STATIONERY_LIMITS.pages)fail('Background PDF page limit exceeded.');
  const objects=doc!.context.enumerateIndirectObjects();if(objects.length>STATIONERY_LIMITS.objects)fail('Background object budget exceeded.');
  let decoded=0,pixels=0;const seen=new Set<unknown>();
  const scan=(v:unknown):void=>{
    if(seen.has(v))return;seen.add(v);
    if(v instanceof PDFName&&forbidden.has(v.decodeText()))fail('Active content, annotations and external resources are forbidden.');
    if(v instanceof PDFArray){for(const x of v.asArray())scan(x);}
    if(v instanceof PDFDict){
      const functionType=v.get(PDFName.of('FunctionType'));if(functionType instanceof PDFNumber&&functionType.asNumber()===4)fail('Executable PDF calculator functions are unsupported.');
      const type=v.get(PDFName.of('Type')),subtype=v.get(PDFName.of('Subtype'));
      if(type instanceof PDFName&&type.decodeText()==='Font'&&!(subtype instanceof PDFName&&subtype.decodeText()==='Type0')){
        const base=v.get(PDFName.of('BaseFont')),name=base instanceof PDFName?base.decodeText():'';
        const standard=subtype instanceof PDFName&&subtype.decodeText()==='Type1'&&['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique','Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic','Courier','Courier-Bold','Courier-Oblique','Courier-BoldOblique','Symbol','ZapfDingbats'].includes(name);
        const descriptor=doc!.context.lookup(v.get(PDFName.of('FontDescriptor')));
        if(!standard&&(!(descriptor instanceof PDFDict)||!['FontFile','FontFile2','FontFile3'].some(k=>doc!.context.lookup(descriptor.get(PDFName.of(k))) instanceof PDFRawStream)))fail('Nonstandard stationery fonts must be embedded.');
      }
    }
    if(v instanceof PDFDict)for(const [k,x] of v.entries()){if(k.decodeText()==='Annots'&&x instanceof PDFArray&&x.size()===0)continue;scan(k);scan(x);}
    if(v instanceof PDFRawStream){
      scan(v.dict);const filter=v.dict.get(PDFName.of('Filter'));
      const filters=filter instanceof PDFArray?filter.asArray():filter?[filter]:[];
      if(filters.length>1||filters.some(f=>!(f instanceof PDFName)||!['FlateDecode','DCTDecode'].includes(f.decodeText())))fail('Unsupported PDF stream filter.');
      const data=Buffer.from(v.contents);let length=data.length;
      if(filters.some(f=>f instanceof PDFName&&f.decodeText()==='FlateDecode')){try{length=inflateSync(data,{maxOutputLength:STATIONERY_LIMITS.streamBytes}).length;}catch{fail('Invalid or oversized decoded PDF stream.');}}
      decoded+=length;if(decoded>STATIONERY_LIMITS.decodedBytes)fail('Decoded PDF stream budget exceeded.');
      const subtype=v.dict.get(PDFName.of('Subtype'));
      if(subtype instanceof PDFName&&subtype.decodeText()==='Image'){
        const w=v.dict.get(PDFName.of('Width')),h=v.dict.get(PDFName.of('Height'));
        if(!(w instanceof PDFNumber)||!(h instanceof PDFNumber)||w.asNumber()<=0||h.asNumber()<=0||!Number.isInteger(w.asNumber())||!Number.isInteger(h.asNumber()))fail('Invalid background image dimensions.');
        if(filters.some(f=>f instanceof PDFName&&f.decodeText()==='DCTDecode')){const actual=decodeAsset(data,'image/jpeg');if(actual.width!==(w as PDFNumber).asNumber()||actual.height!==(h as PDFNumber).asNumber())fail('JPEG stream dimensions mismatch.');}
        pixels+=(w as PDFNumber).asNumber()*(h as PDFNumber).asNumber();if(pixels>STATIONERY_LIMITS.pixels)fail('Background image pixel budget exceeded.');
      }
    }
  };
  for(const [,object]of objects)scan(object);
  const pages=doc!.getPages().map(p=>{const b=p.getCropBox(),rotation=p.getRotation().angle;if(![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<1||b.height<1||b.width>2000||b.height>2000||rotation!==0)fail('Background page dimensions or inherent rotation unsupported. Normalize page rotation before upload.');return {width:b.width,height:b.height,rotation};});
  return {adapter:'cantoo-pdf-lib-2.11.1-v1',pages};
}
export async function composeStationery(dynamic:Buffer,layout:TemplateLayout,context:PrintContext,assets:Record<string,Uint8Array>){
  const s=layout.stationery!;if(!s||canonicalSerialize(s)!==canonicalSerialize(context.stationery))fail('Pinned stationery differs from the immutable layout.');
  let encoded=0;const sources=new Map<string,PDFDocument>();
  for(const b of backgrounds(s)){
    if(sources.has(b.assetId))continue;
    const dep=context.dependencies.find(d=>d.identity===b.assetId&&d.sha256===b.sha256&&d.role.startsWith('background-'));
    if(!dep)fail('Missing pinned background identity.');const bytes=Buffer.from(assets[b.assetId]??[]);
    if(byteHash(bytes)!==b.sha256)fail('Background integrity failure.');encoded+=bytes.length;if(encoded>STATIONERY_LIMITS.aggregateBytes)fail('Background aggregate byte limit exceeded.');
    const metadata=await inspectBackground(bytes,dep!.mediaType);let source:PDFDocument;
    if(dep!.mediaType==='application/pdf')source=await PDFDocument.load(bytes,{updateMetadata:false,throwOnInvalidObject:true});
    else{source=await PDFDocument.create();const image=dep!.mediaType==='image/png'?await source.embedPng(bytes):await source.embedJpg(bytes);source.addPage([image.width,image.height]).drawImage(image,{x:0,y:0,width:image.width,height:image.height});}
    await source.flush();
    if(metadata.pages.length!==source.getPageCount())fail('Background page metadata mismatch.');sources.set(b.assetId,source);
  }
  const input=await PDFDocument.load(dynamic,{updateMetadata:false}),output=await PDFDocument.create();
  const stamp=new Date(context.provenance.capturedAt);output.setCreationDate(stamp);output.setModificationDate(stamp);output.setProducer('Union Traders studio-pdfkit-v3 / cantoo-pdf-lib-2.11.1-v1');
  const embedded=new Map<string,Awaited<ReturnType<typeof output.embedPage>>>();
  for(const [i,dynamicPage]of input.getPages().entries()){
    const {width,height}=dynamicPage.getSize(),page=output.addPage([width,height]),b=backgroundForPage(s,i+1,input.getPageCount());
    const draw=async()=>{
      if(!b||!b.visible||s.mode==='preprinted')return;
      const source=sources.get(b.assetId)!;if(b.sourcePage>source.getPageCount())fail('Background source page is unavailable.');
      const key=JSON.stringify([b.assetId,b.sourcePage,b.crop]);let artwork=embedded.get(key);
      if(!artwork){const original=source.getPage(b.sourcePage-1),r=original.getCropBox(),c=b.crop;artwork=await output.embedPage(original,{left:r.x+c.x*r.width,bottom:r.y+(1-c.y-c.height)*r.height,right:r.x+(c.x+c.width)*r.width,top:r.y+(1-c.y)*r.height});embedded.set(key,artwork);}
      const box=b.box;if(box.x+box.width>width+.01||box.y+box.height>height+.01)fail('Background rectangle exceeds page bounds.');
      const rotated=b.rotation%180!==0,sw=rotated?artwork.height:artwork.width,sh=rotated?artwork.width:artwork.height;
      const ratio=b.fit==='cover'?Math.max(box.width/sw,box.height/sh):Math.min(box.width/sw,box.height/sh);
      const rw=(b.fit==='stretch'?box.width:sw*ratio)*b.scale,rh=(b.fit==='stretch'?box.height:sh*ratio)*b.scale;
      const x=box.x+(b.alignX==='left'?0:b.alignX==='right'?box.width-rw:(box.width-rw)/2),y=height-box.y-box.height+(b.alignY==='bottom'?0:b.alignY==='top'?box.height-rh:(box.height-rh)/2);
      page.pushOperators(pushGraphicsState(),beginMarkedContent('Artifact'),rectangle(box.x,height-box.y-box.height,box.width,box.height),clip(),endPath());
      const matrix=b.rotation===90?[0,1,-1,0,x+rw,y]:b.rotation===180?[-1,0,0,-1,x+rw,y+rh]:b.rotation===270?[0,-1,1,0,x,y+rh]:[1,0,0,1,x,y];
      page.pushOperators(concatTransformationMatrix(...matrix as [number,number,number,number,number,number]));
      page.drawPage(artwork,{x:0,y:0,width:rotated?rh:rw,height:rotated?rw:rh,opacity:b.opacity});page.pushOperators(endMarkedContent(),popGraphicsState());
    };
    if(b?.layer==='behind')await draw();const content=await output.embedPage(dynamicPage);page.drawPage(content,{x:0,y:0,width,height});if(b?.layer==='above')await draw();
  }
  return Buffer.from(await output.save({useObjectStreams:false,addDefaultPage:false}));
}
