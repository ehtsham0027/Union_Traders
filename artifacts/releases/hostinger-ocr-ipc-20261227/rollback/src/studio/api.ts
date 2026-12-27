import {useRef} from 'react';
export type {TemplateMetadata} from '../document-studio';
import type {TemplateLayout,TemplateMetadata,VersionMetadata} from '../document-studio';
export type TemplateDetail=TemplateMetadata&{layout:TemplateLayout;versions:VersionMetadata[]};
export type Asset={id:string;role:string;sha256:string;media_type:string;width:number;height:number;metadata_json?:string|null};
export type Assignment={documentKind:string;mode:'legacy'|'custom';revision:number;publishedVersionId:string|null};
export class StudioError extends Error{constructor(message:string,public status:number,public fields:Record<string,string>={}){super(message);}}
export const studioBase='/api/v1/business/document-studio/';
export async function studioFetch(path:string,body?:unknown,method='POST',key?:string){
  const response=await fetch(studioBase+path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},...(body===undefined?{}:{body:JSON.stringify(body)})});
  if(!response.ok){const failure=await response.json().catch(()=>({}));throw new StudioError(failure.error?.message||failure.error||'Studio request failed.',response.status,failure.error?.fields||failure.fields||{});}return response;
}
export async function studioRequest<T=unknown>(path:string,body?:unknown,method='POST',key?:string):Promise<T>{return (await studioFetch(path,body,method,key)).json();}
export function saveBlob(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}

export function useStudioWrite(){
  const attempt=useRef<{payload:string;key:string}|null>(null);
  return async function write<T>(path:string,body:unknown,method='POST'):Promise<T>{
    const payload=JSON.stringify({path,body,method});
    if(attempt.current?.payload!==payload)attempt.current={payload,key:crypto.randomUUID()};
    const result=await studioRequest<T>(path,body,method,attempt.current.key);
    attempt.current=null;return result;
  };
}
