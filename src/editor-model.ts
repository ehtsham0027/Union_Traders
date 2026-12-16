import type {CustomField} from './document-studio';
import {Decimal} from 'decimal.js';
export type Evidence={manual:boolean;originalValue?:string|null;extractionId?:string|null};
export type EditorLine={customFields?:Record<string,string|number|boolean|null>;id:string;description:string;quantity:string;price:string;tax:string;taxRate:string;taxOverrideReason:string;itemId:string|null};
export type EditorData={customFields?:Record<string,string|number|boolean|null>;firm:string;firmId:string;customer:string;customerId:string|null;date:string;po:string;poDate:string;remarks:string;internalNotes:string;items:EditorLine[];documentNotes:Record<string,string>;ocrReview:Record<string,Evidence>};
export type Conflict={path:string;label:string;current:string;incoming:string};
export function emptyLine(taxRate=''):EditorLine{return {id:crypto.randomUUID(),description:'',quantity:'1',price:'0',tax:'0',taxRate,taxOverrideReason:'',itemId:null};}
export function setPath(data:EditorData,path:string,value:string):EditorData{
 const next={...data,items:data.items.map(i=>({...i})),documentNotes:{...data.documentNotes}};
 if(path.startsWith('items.')){const [,id,key]=path.split('.');const item=next.items.find(i=>i.id===id);if(item)Object.assign(item,{[key]:value});}
 else if(path.startsWith('documentNotes.'))next.documentNotes[path.split('.')[1]]=value;
 else Object.assign(next,{[path]:value});
 return next;
}
export function markManual(data:EditorData,path:string,value:string):EditorData{
 const previous=data.ocrReview[path];const next=setPath(data,path,value);
 next.ocrReview={...data.ocrReview,[path]:{...previous,manual:true}};
 if(path==='customer')next.customerId=null;
 return next;
}
export function mergeOcr(data:EditorData,extractionId:string,fields:Record<string,string>,rows:Partial<EditorLine>[],originalRowIds:string[]=[]){
 let next={...data,items:data.items.map(i=>({...i})),ocrReview:{...data.ocrReview}};const conflicts:Conflict[]=[];const rowIds:string[]=[];
 const propose=(path:string,label:string,current:string,incoming:string)=>{
   if(!incoming)return;
   const evidence=next.ocrReview[path],manual=evidence?.manual||(!evidence&&!!current);
   if(manual){if(current!==incoming)conflicts.push({path,label,current,incoming});else next.ocrReview={...next.ocrReview,[path]:{...evidence,manual:true,originalValue:evidence?.originalValue??incoming,extractionId}};return;}
   next=setPath(next,path,incoming);next.ocrReview={...next.ocrReview,[path]:{manual:false,originalValue:incoming,extractionId}};
 };
 for(const [key,value] of Object.entries(fields))propose(key,key,String((next as any)[key]||''),value);
 rows.forEach((row,index)=>{
   let id=originalRowIds[index];let item=next.items.find(i=>i.id===id);
   if(id&&!item&&next.ocrReview[`items.${id}.removed`]){rowIds.push(id);return;}
   if(!item){item={...emptyLine(),quantity:'',price:'',tax:'',itemId:row.itemId||null};id=item.id;next.items=[...next.items,item];}
   rowIds.push(id);
   for(const key of ['description','quantity','price','tax'] as const)propose(`items.${id}.${key}`,`Line ${index+1} ${key}`,String(item[key]),String(row[key]??''));
 });
 return {data:next,conflicts,rowIds};
}
export function acceptConflict(data:EditorData,conflict:Conflict,extractionId:string){
 const next=setPath(data,conflict.path,conflict.incoming);
 next.ocrReview={...data.ocrReview,[conflict.path]:{manual:false,originalValue:conflict.incoming,extractionId}};return next;
}
export function editorPayload(data:EditorData,sourceExtractionId?:string){
 const {ocrReview,...values}=data;
 return {...values,poDate:data.po?data.poDate||data.date:null,sourceExtractionId:sourceExtractionId||null,
  items:data.items.map(({id,taxRate,tax,taxOverrideReason,...row})=>({...row,tax,taxRate:taxRate||null,taxOverrideReason})),
 };
}

export function withCalculatedTax(line:EditorLine):EditorLine {
 if(!line.taxRate||line.taxOverrideReason)return line;
 if(![line.quantity||'0',line.price||'0',line.taxRate].every(value=>/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)))return line;
 const base=new Decimal(line.quantity||0).mul(line.price||0).toDecimalPlaces(2,Decimal.ROUND_HALF_UP);
 return {...line,tax:base.mul(line.taxRate).div(100).toDecimalPlaces(2,Decimal.ROUND_HALF_UP).toFixed(2)};
}

export function extractedTaxRate(line:EditorLine):string {
 const base=new Decimal(line.quantity||0).mul(line.price||0).toDecimalPlaces(2,Decimal.ROUND_HALF_UP);
 if(base.isZero())return Number(line.tax)===0?'0':'';
 const rate=new Decimal(line.tax||0).div(base).mul(100).toDecimalPlaces(6,Decimal.ROUND_HALF_UP);
 return rate.gte(0)&&rate.lte(100)?rate.toFixed():'';
}
