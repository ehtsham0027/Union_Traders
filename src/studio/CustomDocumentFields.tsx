import {DateInput} from '../components/DateInput';
import {useEffect,useState} from 'react';
import type {CustomField} from '../document-studio';
import type {EditorData} from '../editor-model';
import {businessRequest} from '../business';

type Value=string|number|boolean|null;
export function CustomValueInput({field,value,onChange}:{field:CustomField;value:Value|undefined;onChange:(v:Value)=>void}){
  const v=value===undefined?field.default:value;
  return <label>{field.label}{field.required?' *':''}{field.type==='boolean'?<select aria-label={field.label} value={v===null?'':String(v)} onChange={e=>onChange(e.target.value===''?null:e.target.value==='true')}><option value="">Choose…</option><option value="true">Yes</option><option value="false">No</option></select>:field.type==='choice'?<select aria-label={field.label} value={String(v??'')} onChange={e=>onChange(e.target.value||null)}><option value="">Choose…</option>{field.choices.map(c=><option key={c}>{c}</option>)}</select>:<DateInput aria-label={field.label} dir="auto" type={field.type==='number'?'number':field.type==='date'?'date':'text'} maxLength={4000} required={field.required} value={String(v??'')} onChange={e=>onChange(e.target.value===''?null:field.type==='number'?Number(e.target.value):e.target.value)}/>}</label>;
}
export function useCustomDocumentFields({firmId,documentId,quotation}:{firmId:string;documentId?:string;quotation:boolean}){
  const [fields,setFields]=useState<CustomField[]>([]),[error,setError]=useState('');
  useEffect(()=>{let live=true;if(!firmId){setFields([]);return;}const kinds=quotation?['quotations']:['bills','invoices','delivery-challans'];void Promise.all(kinds.map(documentKind=>businessRequest(`editor/custom-fields?${new URLSearchParams({firmId,documentKind,...(documentId?{documentId}:{})})}`,undefined,'GET'))).then(results=>{if(!live)return;const map=new Map<string,CustomField>();for(const result of results)for(const f of result.fields)if(f.scope==='document'||f.scope==='item'){const previous=map.get(f.id);if(previous&&JSON.stringify(previous)!==JSON.stringify(f))throw new Error(`Custom field ${f.id} has conflicting definitions across linked documents.`);map.set(f.id,f);}setFields([...map.values()]);setError('');}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[firmId,quotation,documentId]);
  return {fields,error};
}
export function CustomDocumentFields({fields,error,data,onChange}:{fields:CustomField[];error:string;data:EditorData;onChange:(next:EditorData)=>void}){
  if(!fields.length&&!error)return null;
  return <section className="panel editor-summary-card"><h2>Custom document fields</h2>{error&&<p role="alert">{error}</p>}{fields.filter(f=>f.scope==='document').map(f=><CustomValueInput key={f.id} field={f} value={data.customFields?.[f.id]} onChange={v=>onChange({...data,customFields:{...data.customFields,[f.id]:v}})}/>)}{fields.some(f=>f.scope==='item')&&data.items.map((item,index)=><fieldset key={item.id}><legend>Item {index+1} · {item.description.slice(0,40)}</legend>{fields.filter(f=>f.scope==='item').map(f=><CustomValueInput key={f.id} field={f} value={item.customFields?.[f.id]} onChange={v=>onChange({...data,items:data.items.map(i=>i.id===item.id?{...i,customFields:{...i.customFields,[f.id]:v}}:i)})}/>)}</fieldset>)}</section>;
}
