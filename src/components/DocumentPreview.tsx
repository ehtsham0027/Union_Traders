import { useEffect,useState } from 'react';
import { Download,Printer } from 'lucide-react';
import { Modal } from './Modal';
import { businessRequest,documentPdfUrl,downloadDocuments,useWorkspace } from '../business';
export type RelatedDocument={id:string;kind:string;number?:string;fileName?:string;documentRemarks?:string;remarks?:string;deleted?:boolean};
export const documentLabel:Record<string,string>={bills:'Bill',invoices:'Invoice','delivery-challans':'Delivery Challan',quotations:'Quotation','purchase-orders':'Purchase Order'};
export const documentShort:Record<string,string>={bills:'B',invoices:'INV','delivery-challans':'DC',quotations:'QT','purchase-orders':'PO'};
export function DocumentPreview({document:doc,onClose,onToast}:{document:RelatedDocument|null;onClose:()=>void;onToast:(m:string)=>void}){
  const [remarks,setRemarks]=useState(''),[number,setNumber]=useState(''),[edit,setEdit]=useState(false),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const {capabilities}=useWorkspace(true);
  useEffect(()=>{setRemarks(doc?.documentRemarks??doc?.remarks??'');setNumber(doc?.number||'');setEdit(false);},[doc?.id]);
  if(!doc)return null;
  const po=doc.kind==='purchase-orders',url=po?`/api/v1/business/purchase-orders/${doc.id}/file?inline=true`:documentPdfUrl([doc.id]);
  const download=()=>{if(po){const a=window.document.createElement('a');a.href=`/api/v1/business/purchase-orders/${doc.id}/file`;a.click();}else void downloadDocuments([doc.id]).catch(e=>onToast(e.message));};
  return <Modal open onClose={()=>{if(!edit||window.confirm('Discard document presentation changes?'))onClose();}} title={`${documentLabel[doc.kind]} ${doc.number||''}`} subtitle={po?'Original retained purchase order PDF':'Firm-specific document preview'} size="xl" footer={<><button className="btn btn-outline" onClick={()=>window.open(url,'_blank','noopener,noreferrer')}><Printer size={15}/> Print document</button><button className="btn btn-primary" onClick={download}><Download size={15}/> Download PDF</button></>}>
    {!po&&capabilities.superAdmin&&<><button className="btn btn-outline btn-sm" onClick={()=>setEdit(!edit)}>Document number & remarks</button>{edit&&<div className="form-grid"><div className="field"><label>Document number</label><input aria-label="Document number" className="input" value={number} onChange={e=>setNumber(e.target.value)}/></div><div className="field"><label>Document-specific remarks</label><textarea aria-label="Document-specific remarks" className="input" value={remarks} onChange={e=>setRemarks(e.target.value)}/></div><button className="btn btn-primary" disabled={busy} onClick={async()=>{setBusy(true);try{await businessRequest(`records/${doc.id}/presentation`,{number,remarks},'PATCH');setEdit(false);setRevision(v=>v+1);onToast('Document presentation updated.');}catch(e){onToast((e as Error).message);}finally{setBusy(false);}}}>Save document settings</button></div>}</>}
    <iframe key={`${doc.id}:${revision}`} title={`${documentLabel[doc.kind]} preview`} src={url} className="document-preview-frame"/>
  </Modal>;
}
export function DocumentReferences({documents,onOpen}:{documents:RelatedDocument[];onOpen:(doc:RelatedDocument)=>void}){
  return <div className="document-references">{documents.filter(d=>!d.deleted).map(doc=><button key={doc.id} className={`document-chip doc-${doc.kind}`} title={`${documentLabel[doc.kind]} ${doc.number||doc.fileName||''}`} aria-label={`View ${documentLabel[doc.kind]} ${doc.number||''}`} onClick={()=>onOpen(doc)}>{documentShort[doc.kind]}<span>{doc.number}</span></button>)}</div>;
}
