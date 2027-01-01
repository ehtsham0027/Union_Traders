import {useEffect,useState} from 'react';
import {Download} from 'lucide-react';
import {Modal} from './Modal';
import {PdfViewer} from '../studio/PdfViewer';
import {businessRequest,documentPdfUrl,downloadDocuments,useWorkspace} from '../business';
import {businessPdfFilename,responsePdfFilename} from '../../server/src/shared/pdf-filename';
import type {RelatedDocument} from './DocumentPreview';
import '../pages/DocumentEditor.css';

const labels={bills:'Bill',invoices:'Invoice','delivery-challans':'Delivery Challan'} as const;
type Kind=keyof typeof labels;
type PreviewData={transaction:{firmId:string;firm:string;customer:string;billId:string};documents:RelatedDocument[]};

export function SavedTransactionPreview({transactionId,onClose,onToast}:{transactionId:string;onClose:()=>void;onToast:(message:string)=>void}){
 const {can}=useWorkspace(true);
 const [data,setData]=useState<PreviewData|null>(null),[kind,setKind]=useState<Kind>('bills');
 const [metadataError,setMetadataError]=useState(''),[pdfError,setPdfError]=useState('');
 const [metadataRevision,setMetadataRevision]=useState(0),[pdfRevision,setPdfRevision]=useState(0);
 const [pdf,setPdf]=useState<{documentId:string;blob:Blob;filename:string}|null>(null),[downloading,setDownloading]=useState(false);
 const [toolbar,setToolbar]=useState<HTMLDivElement|null>(null);
 useEffect(()=>{
  let live=true;setData(null);setMetadataError('');
  void businessRequest(`transactions/${encodeURIComponent(transactionId)}`,undefined,'GET').then((result:PreviewData)=>{
   if(!live)return;
   const first=(Object.keys(labels) as Kind[]).find(type=>result.documents.some(doc=>doc.kind===type&&!doc.deleted));
   if(!first)throw new Error('No active bill or invoice is available for this transaction.');
   setKind(first);setData(result);
  }).catch(error=>{if(live)setMetadataError(error.message);});
  return()=>{live=false;};
 },[transactionId,metadataRevision]);
 const doc=data?.documents.find(document=>document.kind===kind&&!document.deleted);
 useEffect(()=>{
  setPdf(null);setPdfError('');if(!doc)return;
  const controller=new AbortController();let live=true;
  void (async()=>{
   for(let attempt=0;attempt<8;attempt++){
    const response=await fetch(documentPdfUrl([doc.id]),{credentials:'same-origin',signal:controller.signal});
    if(response.status===202){
     await response.body?.cancel();
     if(attempt===7)throw new Error('PDF generation is still in progress. Retry the preview shortly.');
     const delay=Math.min(3,Math.max(1,Number(response.headers.get('Retry-After'))||2))*1000;
     await new Promise(resolve=>setTimeout(resolve,delay));if(!live)return;continue;
    }
    if(!response.ok||!response.headers.get('Content-Type')?.includes('application/pdf')){
     const result=await response.json().catch(()=>({}));
     throw new Error((typeof result.error==='string'?result.error:result.error?.message)||'The document PDF is unavailable.');
    }
    const blob=await response.blob();
    if(live)setPdf({documentId:doc.id,blob,filename:responsePdfFilename(response.headers.get('Content-Disposition'),businessPdfFilename(doc.kind,doc.number,data?.transaction.firm))});
    return;
   }
  })().catch(error=>{if(live&&error.name!=='AbortError')setPdfError(error.message);});
  return()=>{live=false;controller.abort();};
 },[doc?.id,pdfRevision]);
 const current=pdf?.documentId===doc?.id?pdf:null;
 const error=metadataError||pdfError;
 return <Modal open onClose={onClose} title={doc?`${labels[kind]} preview - ${doc.number||data?.transaction.billId}`:'Document preview'} subtitle={data?`${data.transaction.firm} / ${data.transaction.customer}`:undefined} size="xl" className="editor-preview-modal saved-transaction-preview" headerActions={<div className="editor-preview-header-controls"><div ref={setToolbar} className="editor-preview-viewer-controls"/><div className="editor-preview-tabs" role="group" aria-label="Preview document type">
  {(Object.keys(labels) as Kind[]).filter(type=>data?.documents.some(document=>document.kind===type&&!document.deleted)).map(type=><button key={type} aria-pressed={kind===type} onClick={()=>setKind(type)}>{labels[type]}</button>)}
  {current&&doc&&can('export',data?.transaction.firmId)&&<button className="btn btn-outline btn-sm" aria-label="Download PDF" title={current.filename} disabled={downloading} onClick={async()=>{setDownloading(true);try{await downloadDocuments([doc.id]);}catch(error){onToast((error as Error).message);}finally{setDownloading(false);}}}><Download size={15}/></button>}
 </div></div>}>
  {error?<div role="alert"><p>{error}</p><button className="btn btn-outline" onClick={()=>metadataError?setMetadataRevision(n=>n+1):setPdfRevision(n=>n+1)}>Retry preview</button></div>:current?<PdfViewer key={current.documentId} blob={current.blob} title={`${labels[kind]} saved preview`} filename={current.filename} allowNative={false} toolbarTarget={toolbar} showDownload={false}/>:<p role="status">Preparing {labels[kind].toLowerCase()} preview...</p>}
 </Modal>;
}
