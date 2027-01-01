import {formatDate} from '../../server/src/shared/date-display';
import {DateInput} from '../components/DateInput';
import { TransactionDetails } from "../components/TransactionDetails";
import { DocumentPreview } from "../components/DocumentPreview";
import { useEffect, useRef, useState } from "react";
import { CloudUpload, Download, Eye, RefreshCw, FileText, FileUp, LoaderCircle, Search, Sparkles } from "lucide-react";
import { DataTable, IconAction, StatusPill, type TableColumn } from "../components/DataTable";
import { SearchableSelect } from "../components/SearchableSelect";
import { RecordSelect } from "../components/RecordSelect";
import { businessRequest, uploadPurchaseOrder, useSavedState, useWorkspace} from "../business";
import { normalizeOcr } from "../ocr";

type Extraction = { id: string; fileName: string; result: Record<string, any> };


export function PurchaseOrders({ firm, onToast, uploadCommand }: { firm: string; onToast: (message: string) => void; uploadCommand?:number }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { active, firms, formatAmount } = useWorkspace(true);
  const [file, setFile] = useState<File | null>(null);
  const [query, setQuery] = useSavedState("po:query", "");
  const [product, setProduct] = useSavedState<{id:string;name:string} | null>('po:product',null);
  const [listPage,setListPage]=useSavedState('po:page',1),[pageSize,setPageSize]=useSavedState('po:size',25),[sort,setSort]=useSavedState('po:sort','createdAt'),[direction,setDirection]=useSavedState<'asc'|'desc'>('po:direction','desc');
  const [status,setStatus]=useSavedState('po:status',''),[from,setFrom]=useSavedState('po:from',''),[to,setTo]=useSavedState('po:to',''),[listTotal,setListTotal]=useState(0),[loading,setLoading]=useState(true);
  const firmId=active.find(r=>r.kind==='firms'&&r.name===firm)?.id||'';
  const listKey=new URLSearchParams({q:query,page:String(listPage),pageSize:String(pageSize),sort,direction,status,firmId,...(product?{productId:product.id}:{}),...(from?{from}:{}),...(to?{to}:{})}).toString();
  const [transaction,setTransaction]=useState<string|null>(null),[preview,setPreview]=useState<any>(null);
  const [revision,setRevision]=useState(0);
  useEffect(()=>{if(uploadCommand){document.querySelector(".upload-panel")?.scrollIntoView({behavior:"smooth"});inputRef.current?.click();}},[uploadCommand]);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [savedExtractions, setSavedExtractions] = useState<(Extraction & { billId?: string; firmId?:string; state?:string; error?:string })[]>([]);
  useEffect(()=>{let live=true;setLoading(true);const timer=setTimeout(()=>{void businessRequest(`purchase-orders/extractions?${listKey}`,undefined,'GET').then(result=>{if(live){setSavedExtractions(result.extractions);setListTotal(result.total);setError('');}}).catch(e=>{if(live){setError(e.message);setSavedExtractions([]);setListTotal(0);}}).finally(()=>{if(live)setLoading(false);});},150);return()=>{live=false;clearTimeout(timer);};},[listKey,revision]);
  useEffect(()=>{const changed=()=>setRevision(v=>v+1);window.addEventListener("business-records-changed",changed);return()=>window.removeEventListener("business-records-changed",changed);},[]);
  const handleFile = (selected?: File) => {
    if (!selected || processing) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") || selected.size <= 0 || selected.size > 25 * 1024 * 1024) { setError("Choose a non-empty PDF no larger than 25 MB."); return; }
    setFile(selected); setError("");
  };
  const extract = async () => {
    if (!file || processing) return;
    setProcessing(true); setError("");
    try {
      const result=await uploadPurchaseOrder(file,active.find(row=>row.kind==='firms'&&row.name===firm)?.id||'');
      if(result.state==='Converted'){onToast('This PDF already belongs to a transaction.');setFile(null);return;}
      setRevision(v=>v+1);
      location.hash=`/transactions?editor=transaction&source=${result.id}`;
    } catch(error) { setError(error instanceof Error ? error.message : "Extraction failed."); }
    finally { setProcessing(false); setRevision(v=>v+1); }
  };
  const resume=(row:Extraction)=>{location.hash=`/transactions?editor=transaction&source=${row.id}`;};
  const sources=savedExtractions;
  useEffect(()=>{const open=()=>{const params=new URLSearchParams(location.hash.split('?')[1]);if(params.get('tab')==='purchase-orders'&&params.get('record'))setPreview({id:params.get('record'),kind:'purchase-orders'});};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[]);
  const sourceColumns:TableColumn<any>[]=[{key:'po',label:'Purchase Order Number',render:row=>(row as any).poNumber||'Awaiting review'},{key:'date',label:'Date',render:row=>formatDate((row as any).date)||'Not set'},{key:'firm',label:'Firm',render:row=>active.find(f=>f.id===row.firmId)?.name||'Unassigned'},{key:'customer',label:'Customer',render:row=>(row as any).customer||'Not set'},{key:'fileName',label:'Original File',render:row=><button className="text-link" onClick={()=>setPreview({id:row.id,kind:'purchase-orders',number:normalizeOcr(row.result).po})}>{row.fileName}</button>},{key:'state',label:'OCR Status',render:row=><><StatusPill value={row.state||'Review Required'}/>{row.error&&<small className="form-error">{row.error}</small>}</>},{key:'amount',label:'Grand Total',render:row=>(row as any).amount==null?'Review required':formatAmount(Number((row as any).amount),active.find(f=>f.id===row.firmId)?.name||'')},{key:'billId',label:'Associated Transaction',render:row=>row.billId?<button className="text-link" onClick={async()=>{try{const result=await businessRequest(`records/${row.billId}`,undefined,'GET');setTransaction(result.record.transactionId);}catch(e){setError((e as Error).message);}}}>{row.billId}</button>:'Not linked'}];
  return <div className="page-stack">
    <div className="page-title-row"><div><p>Upload a PDF, then review and complete it in the transaction editor.</p></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    {!firms.length && <div className="form-note">Add your business under Firms before creating a bill. You can test PDF extraction now.</div>}
    <div className="panel upload-panel"><div className="panel-heading"><div><h2>Upload purchase order</h2><p>BuildTrack OCR - PDF files up to 25 MB. Processing can take up to 3 minutes.</p></div></div>
      <div className={`dropzone ${file ? "has-file" : ""}`} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); handleFile(event.dataTransfer.files[0]); }}>
        {file ? <><div className="drop-icon success"><FileText size={25}/></div><strong>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(2)} MB</span><button className="text-link" disabled={processing} onClick={() => { setFile(null); if (inputRef.current) inputRef.current.value = ""; }}>Remove file</button></> : <><div className="drop-icon"><CloudUpload size={28}/></div><strong>Drag and drop your PO here</strong><span>or browse files from your device</span><button className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}><FileUp size={15}/> Choose PDF</button></>}
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" disabled={processing} hidden onChange={event => handleFile(event.target.files?.[0])}/>
      </div>
      <div className="upload-footer"><div><strong>Review before saving</strong><span>OCR results are retained for review. No bill is created until you confirm.</span></div><button className="btn btn-primary" disabled={!file || processing} onClick={extract}>{processing ? <LoaderCircle className="spin" size={16}/> : <Sparkles size={16}/>} {processing ? "Extracting PDF..." : "Extract purchase order"}</button></div>
    </div>
    <div className="panel table-panel"><div className="table-toolbar"><div className="table-search"><Search size={16}/><input value={query} onChange={e=>{setQuery(e.target.value);setListPage(1);}} placeholder="Search PO, customer or file?"/></div><button className="icon-button" title="Refresh purchase orders" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={16}/></button></div><div className="form-grid report-filters"><RecordSelect label="Product / item" kind="products" firmId={firmId} value={product?.name||''} onChange={(_value,record)=>{setProduct(record?{id:record.id,name:record.name||record.id}:null);setListPage(1);}}/><SearchableSelect label="OCR status" value={status||'All statuses'} options={['All statuses','Uploaded','Processing','Review Required','Failed','Converted']} onChange={value=>{setStatus(value==='All statuses'?'':value);setListPage(1);}}/><div className="field"><label>PO date from</label><DateInput className="input" type="date" value={from} onChange={e=>{setFrom(e.target.value);setListPage(1);}}/></div><div className="field"><label>PO date to</label><DateInput className="input" type="date" value={to} onChange={e=>{setTo(e.target.value);setListPage(1);}}/></div></div><DataTable loading={loading} rows={sources} columns={sourceColumns} pagination={{page:listPage,pageSize,total:listTotal,onChange:(page,size)=>{setListPage(page);setPageSize(size);}}} sorting={{key:sort,direction,onChange:(key,dir)=>{setSort(key);setDirection(dir);setListPage(1);}}} actions={row=><><IconAction title="View original PDF" onClick={()=>setPreview({id:row.id,kind:'purchase-orders',number:normalizeOcr(row.result).po})}><Eye size={15}/></IconAction><IconAction title="Download original PDF" onClick={()=>window.open(`/api/v1/business/purchase-orders/${row.id}/file`,'_blank','noopener')}><Download size={15}/></IconAction>{!row.billId&&<IconAction title="Review" onClick={()=>resume(row)}><FileText size={15}/></IconAction>}{!row.billId&&['Failed','Uploaded','Processing'].includes(row.state||'')&&<IconAction title="Retry OCR processing" onClick={async()=>{setProcessing(true);try{const result=await businessRequest(`purchase-orders/${row.id}/retry`);resume({...row,...result});}catch(e){setError((e as Error).message);}finally{setProcessing(false);setRevision(v=>v+1);}}}><RefreshCw size={15}/></IconAction>}</>}/></div>
    <DocumentPreview document={preview} onClose={()=>setPreview(null)} onToast={onToast}/><TransactionDetails id={transaction} onClose={()=>setTransaction(null)} onToast={onToast}/>

  </div>;
}
