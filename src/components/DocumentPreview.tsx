import {PrintHistory} from '../studio/PrintHistory';
import '../studio/studio.css';
import { useEffect,useState } from 'react';
import { Download,Printer } from 'lucide-react';
import { Modal } from './Modal';
import { businessRequest,documentPdfUrl,downloadDocuments,useWorkspace } from '../business';
export type RelatedDocument={id:string;kind:string;number?:string;fileName?:string;documentRemarks?:string;remarks?:string;deleted?:boolean};
export const documentLabel:Record<string,string>={bills:'Bill',invoices:'Invoice','delivery-challans':'Delivery Challan',quotations:'Quotation','purchase-orders':'Purchase Order'};
export const documentShort:Record<string,string>={bills:'B',invoices:'INV','delivery-challans':'DC',quotations:'QT','purchase-orders':'PO'};
export function DocumentPreview({document:doc,onClose,onToast}:{document:RelatedDocument|null;onClose:()=>void;onToast:(m:string)=>void}){
  const [remarks,setRemarks]=useState(''),[number,setNumber]=useState(''),[edit,setEdit]=useState(false),[busy,setBusy]=useState(false),[revision,setRevision]=useState(0);
  const [pdfUrl,setPdfUrl]=useState(''),[pdfError,setPdfError]=useState('');
  const {capabilities,can,active}=useWorkspace();
  const [showHistory,setShowHistory]=useState(false);const owner=active.find(r=>r.id===doc?.id)?.firmId;
  useEffect(()=>{if(!doc)return;const refresh=()=>setRevision(value=>value+1),visible=()=>{if(document.visibilityState==='visible')refresh();};window.addEventListener('focus',refresh);window.addEventListener('business-records-changed',refresh);document.addEventListener('visibilitychange',visible);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('business-records-changed',refresh);document.removeEventListener('visibilitychange',visible);};},[doc?.id]);
  useEffect(()=>{setRemarks(doc?.documentRemarks??doc?.remarks??'');setNumber(doc?.number||'');setEdit(false);setShowHistory(false);},[doc?.id]);
  useEffect(()=>{
    setPdfUrl('');setPdfError('');if(!doc||doc.kind==='purchase-orders')return;
    const controller=new AbortController();let live=true;
    const load=async()=>{
      for(let attempt=0;attempt<5;attempt++){
        const response=await fetch(documentPdfUrl([doc.id]),{credentials:'same-origin',signal:controller.signal});
        if(response.status===202){await new Promise<void>(resolve=>setTimeout(resolve,1000));if(!live)return;continue;}
        if(!response.ok||!response.headers.get('Content-Type')?.includes('application/pdf')){const failure=await response.json().catch(()=>({}));throw new Error(failure.error?.message||'PDF preview is unavailable.');}
        await response.body?.cancel();if(live)setPdfUrl(documentPdfUrl([doc.id])+'&previewRevision='+revision);return;
      }throw new Error('PDF generation is still in progress. Retry the preview shortly.');
    };
    void load().catch(error=>{if(live&&error.name!=='AbortError')setPdfError(error.message);});
    return()=>{live=false;controller.abort();};
  },[doc?.id,revision]);
  if(!doc)return null;
  const po=doc.kind==='purchase-orders',url=po?`/api/v1/business/purchase-orders/${doc.id}/file?inline=true`:documentPdfUrl([doc.id]);
  const download=()=>{if(po){const a=window.document.createElement('a');a.href=`/api/v1/business/purchase-orders/${doc.id}/file`;a.click();}else void downloadDocuments([doc.id]).catch(e=>onToast(e.message));};
  return <Modal open onClose={()=>{if(!edit||window.confirm('Discard document presentation changes?'))onClose();}} title={`${documentLabel[doc.kind]} ${doc.number||''}`} subtitle={po?'Original retained purchase order PDF':'Firm-specific document preview'} size="xl" footer={<><button className="btn btn-outline" onClick={()=>window.open(url,'_blank','noopener,noreferrer')}><Printer size={15}/> Print document</button><button className="btn btn-primary" onClick={download}><Download size={15}/> Download PDF</button></>}>
    {!po&&capabilities.superAdmin&&<><button className="btn btn-outline btn-sm" onClick={()=>setEdit(!edit)}>Document number & remarks</button>{edit&&<div className="form-grid"><div className="field"><label>Document number</label><input aria-label="Document number" className="input" value={number} onChange={e=>setNumber(e.target.value)}/></div><div className="field"><label>Document-specific remarks</label><textarea aria-label="Document-specific remarks" className="input" value={remarks} onChange={e=>setRemarks(e.target.value)}/></div><button className="btn btn-primary" disabled={busy} onClick={async()=>{setBusy(true);try{await businessRequest(`records/${doc.id}/presentation`,{number,remarks},'PATCH');setEdit(false);setRevision(v=>v+1);onToast('Document presentation updated.');}catch(e){onToast((e as Error).message);}finally{setBusy(false);}}}>Save document settings</button></div>}</>}
    {!po&&<><button className="btn btn-outline btn-sm" onClick={()=>setShowHistory(v=>!v)}>Original / latest / print history</button>{showHistory&&<PrintHistory documentId={doc.id} superAdmin={capabilities.superAdmin} canPrint={can("print",owner)} canExport={can("export",owner)}/>}</>}
    {po?<iframe title={`${documentLabel[doc.kind]} preview`} src={url} className="document-preview-frame"/>:pdfUrl?<iframe title={`${documentLabel[doc.kind]} preview`} src={pdfUrl} className="document-preview-frame"/>:pdfError?<div role="alert"><p>{pdfError}</p><button className="btn btn-outline" disabled={busy} onClick={async()=>{setBusy(true);try{await businessRequest(`document-studio/documents/${doc.id}/materialize`,{retry:true,purpose:'print'});setRevision(v=>v+1);}catch(error){onToast((error as Error).message);}finally{setBusy(false);}}}>Retry PDF preview</button></div>:<p role="status">Preparing document PDF…</p>}
  </Modal>;
}
export function DocumentReferences({documents,onOpen}:{documents:RelatedDocument[];onOpen:(doc:RelatedDocument)=>void}){
  return <div className="document-references">{documents.filter(d=>!d.deleted).map(doc=><button key={doc.id} className={`document-chip doc-${doc.kind}`} title={`${documentLabel[doc.kind]} ${doc.number||doc.fileName||''}`} aria-label={`View ${documentLabel[doc.kind]} ${doc.number||''}`} onClick={()=>onOpen(doc)}>{documentShort[doc.kind]}<span>{doc.number}</span></button>)}</div>;
}
