import {PdfViewer} from '../studio/PdfViewer';
import {DateInput} from '../components/DateInput';
import {responsePdfFilename} from '../../server/src/shared/pdf-filename';
import './DocumentEditor.css';
import {registerNavigationGuard} from '../navigation';
import {useEffect,useRef,useState} from 'react';
import {ArrowLeft,Check,ChevronRight,CloudUpload,Download,Eye,FileText,HelpCircle,LoaderCircle,Plus,RefreshCw,Save,Trash2,Upload} from 'lucide-react';
import {businessRequest,useWorkspace,today,type BusinessRecord} from '../business';
import {SearchableSelect} from '../components/SearchableSelect';
import {RecordSelect} from '../components/RecordSelect';
import {Modal} from '../components/Modal';
import {EditorLineItems} from '../components/EditorLineItems';
import {EditorMasterModal} from '../components/EditorMasterModal';
import {normalizeOcr} from '../ocr';
import {CustomDocumentFields,useCustomDocumentFields} from '../studio/CustomDocumentFields';
import {editorPayload,emptyLine,withCalculatedTax,prepareOcrLine,lineSection,sectionTaxMode,withSectionTaxMode,markManual,mergeOcr,type EditorData,type EditorLine} from '../editor-model';

type Attachment={temporary?:boolean;expiresAt?:string;firmId?:string;id:string;fileName:string;size?:number;state:string;billId?:string;result?:Record<string,any>;review?:Record<string,any>};
const labels:Record<string,string>={bills:'Bill',invoices:'Invoice','delivery-challans':'Delivery Challan',quotations:'Quotation'};
export function DocumentEditor({firm,kind,id,quotationId,extractionId,onToast,onExit}:{firm:string;kind:'transaction'|'quotation';id?:string;quotationId?:string;extractionId?:string;onToast:(m:string)=>void;onExit:()=>void}){
 const {active,firms,formatAmount,dateFor,capabilities,canModule,can,loading:workspaceLoading}=useWorkspace(true);
 const [data,setData]=useState<EditorData>({firm,firmId:'',customer:'',customerId:null,date:today(),po:'',poDate:'',remarks:'',internalNotes:'',items:[],documentNotes:{},ocrReview:{date:{manual:false}}});
 const {fields:customFieldDefinitions,error:customFieldsError}=useCustomDocumentFields({firmId:data.firmId,documentId:id,quotation:kind==='quotation'});
 const dueDateField=customFieldDefinitions.find(f=>f.id==='dueDate'&&f.scope==='document'&&f.type==='date');
 const [dirty,setDirty]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(!!id||!!quotationId||!!extractionId),[error,setError]=useState(''),[fields,setFields]=useState<Record<string,string>>({});
 const [attachment,setAttachment]=useState<Attachment|null>(null),[uploading,setUploading]=useState(false),[progress,setProgress]=useState(0),[processing,setProcessing]=useState(false);
 const [ocrRows,setOcrRows]=useState<string[]>([]),[issues,setIssues]=useState<string[]>([]);
 const [calculation,setCalculation]=useState<any>(null),[calcError,setCalcError]=useState(''),[calculating,setCalculating]=useState(false);
 const [previewKind,setPreviewKind]=useState(kind==='quotation'?'quotations':'bills'),[previewUrl,setPreviewUrl]=useState(''),[previewError,setPreviewError]=useState(''),[fullPreview,setFullPreview]=useState(false),[help,setHelp]=useState(false),[reviewSave,setReviewSave]=useState(false);
 const [master,setMaster]=useState<'customers'|'products'|null>(null),[masterLine,setMasterLine]=useState(''),[version,setVersion]=useState<number|undefined>(),[number,setNumber]=useState(''),[settings,setSettings]=useState<any>(null);
 const [numberEdit,setNumberEdit]=useState<{firmId:string;value:string}|null>(null);
 const [previewLayout,setPreviewLayout]=useState<'assigned'|'bordered-v1'|'reference-v1'|'umer-v1'|'ak-sections-v1'|'four-star-v1'>('assigned');
 const [previewFileName,setPreviewFileName]=useState('document.pdf');
 const [previewBlob,setPreviewBlob]=useState<Blob|null>(null);
 const [previewToolbar,setPreviewToolbar]=useState<HTMLDivElement|null>(null);
 const [previewRevision,setPreviewRevision]=useState(0),[previewMedium,setPreviewMedium]=useState<'designed'|'preprinted'>('designed');
 const [partyErrors,setPartyErrors]=useState<{firm?:string;customer?:string}>({});
 const [dragging,setDragging]=useState(false);
 const intakeBusy=useRef(false);
 const requestId=useRef(crypto.randomUUID()),snapshot=useRef(data),fileInput=useRef<HTMLInputElement>(null),successful=useRef(false),latestHash=useRef(location.hash);
 snapshot.current=data;
 const latestAttachment=useRef(attachment);latestAttachment.current=attachment;
 const discardAttachment=(source:Attachment|null)=>{if(source?.temporary)void fetch(`/api/v1/business/editor/sources/${source.id}`,{method:'DELETE',credentials:'same-origin',keepalive:true}).catch(()=>{});};
 useEffect(()=>()=>{discardAttachment(latestAttachment.current);},[]);
 const numberKind=kind==='quotation'?'quotations':'bills';
 const numberSequence=settings?.numbering?.find((sequence:any)=>sequence.kind===numberKind);
 const suggestedNumber=data.firmId&&numberSequence?(numberSequence.nextNumber||`${numberSequence.prefix}${String(numberSequence.next_number).padStart(numberSequence.padding,'0')}${numberSequence.suffix}`):'';
 const editedNumber=numberEdit?.firmId===data.firmId?numberEdit.value:null;
 const displayedNumber=id?number:editedNumber??suggestedNumber;
 const numberOverride=!id&&editedNumber!==null&&editedNumber.trim()!==suggestedNumber?editedNumber.trim():undefined;
 const money=(value:number)=>formatAmount(value,data.firm).replace(/^PKR /,'Rs. ');
 const change=(next:EditorData)=>{setData(next);setDirty(true);};
 const field=(path:string,value:string)=>{
   let next=markManual(snapshot.current,path,value);
   if(path.startsWith('items.')){const [,lineId,key]=path.split('.');next.items=next.items.map(item=>{if(item.id!==lineId)return item;let row={...item};if(key==='description')row.itemId=null;if(['quantity','price','taxRate'].includes(key)&&row.taxRate&&!row.taxOverrideReason){row=withCalculatedTax(row);next.ocrReview[`items.${lineId}.tax`]={...next.ocrReview[`items.${lineId}.tax`],manual:true};}return row;});}
   change(next);
 };
 useEffect(()=>{if(!id&&!quotationId&&!extractionId&&!attachment&&!data.firmId&&firms.length){const selected=active.find(f=>f.kind==='firms'&&f.name===(firm||firms[0]));if(selected)setData(prev=>({...prev,firm:selected.name!,firmId:selected.id,date:dateFor(selected.name!)}));}},[firms.join('|'),firm,id,quotationId,extractionId]);
 useEffect(()=>{if(!data.firmId){setSettings(null);return;}setSettings(null);let live=true;void businessRequest(`editor/defaults/${data.firmId}?kind=${numberKind}`,undefined,'GET').then(r=>{if(live)setSettings(r.settings);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[data.firmId,numberKind,previewRevision]);
 useEffect(()=>{const refresh=()=>setPreviewRevision(value=>value+1),visible=()=>{if(document.visibilityState==='visible')refresh();};window.addEventListener('focus',refresh);window.addEventListener('business-records-changed',refresh);document.addEventListener('visibilitychange',visible);return()=>{window.removeEventListener('focus',refresh);window.removeEventListener('business-records-changed',refresh);document.removeEventListener('visibilitychange',visible);};},[]);
 useEffect(()=>{
  if(!settings||id||quotationId)return;
  setData(prev=>{let changed=false;const items=prev.items.map(item=>{
   if(item.taxRate!==''||prev.ocrReview[`items.${item.id}.taxRate`]?.manual||prev.ocrReview[`items.${item.id}.tax`])return item;
   changed=true;return withCalculatedTax({...item,taxRate:lineSection(item)==='works'?'16':'18'});
  });return changed?{...prev,items}:prev;});
 },[settings,id,quotationId]);
 const applyOcr=async(source:Attachment,current=snapshot.current,restoreReview=false,rowIds=ocrRows)=>{
  const normalized=normalizeOcr(source.result||{});setIssues(normalized.issues);
  const key=(value:unknown)=>typeof value==='string'?value.trim().replace(/\s+/g,' ').toLocaleLowerCase():'';
  const metadata=normalized.metadata;
  const supplierNames=[metadata.supplier,metadata.vendor,metadata.firm,metadata.supplier_name,metadata.vendor_name].map(value=>typeof value==='object'&&value?value.name:value).filter(value=>key(value));
  const firmOptions=((await businessRequest('workspace?context=true',undefined,'GET')).records as BusinessRecord[]).filter(f=>f.kind==='firms'&&!f.deleted);
  const detectedFirm=firmOptions.find(f=>supplierNames.some(name=>key(name)===key(f.name)));
  const customers=normalized.customer?(await businessRequest(`records?${new URLSearchParams({kind:'customers',q:normalized.customer,pageSize:'100',sort:'name',direction:'asc',...(detectedFirm?{firmId:detectedFirm.id}:{})})}`,undefined,'GET')).records as BusinessRecord[]:[];
  if(!restoreReview)current=snapshot.current;
  const detectedCustomer=customers.find(c=>key(c.name)===key(normalized.customer));
  const proposed:Record<string,string>={po:normalized.po,poDate:normalized.date,date:normalized.date};
  const result=mergeOcr(current,source.id,proposed,normalized.items.map(row=>prepareOcrLine(row)),rowIds);
  const preserveFirm=!!rowIds.length&&current.ocrReview.firm?.manual;
  const preserveCustomer=!!current.ocrReview.customer?.manual;
  if(!id&&!quotationId&&!preserveFirm){result.data.firm=detectedFirm?.name||'';result.data.firmId=detectedFirm?.id||'';result.data.ocrReview.firm={manual:false,originalValue:detectedFirm?.name||'',extractionId:source.id};}
  if(!preserveCustomer){result.data.customer=detectedCustomer?.name||'';result.data.customerId=detectedCustomer?.id||null;result.data.ocrReview.customer={manual:false,originalValue:normalized.customer,extractionId:source.id};}
  setPartyErrors({
    ...(!preserveFirm&&!detectedFirm?{firm:supplierNames.length?`No saved firm matches OCR supplier "${supplierNames[0]}". Select the correct firm.`:'OCR did not identify a supplier firm. Select the correct firm.'}:{}),
    ...(!detectedCustomer?{customer:normalized.customer?`No saved customer matches OCR customer "${normalized.customer}". Select or add the correct customer.`:'OCR did not identify a customer. Select or add the correct customer.'}:preserveCustomer&&key(current.customer)!==key(normalized.customer)?{customer:`Selected customer differs from OCR customer "${normalized.customer}". Select the correct customer.`}:{})
  });
  setOcrRows(result.rowIds);if(restoreReview&&source.review){
    const draft=source.review;
    for(const key of ['customer','po','date'] as const)if(draft[key]!=null)result.data=markManual(result.data,key,String(draft[key]));
    if(draft.date)result.data=markManual(result.data,'poDate',String(draft.date));
    if(Array.isArray(draft.items)){
      result.data.items=draft.items.map((row:any,index:number)=>({...emptyLine(),...prepareOcrLine(row),id:result.rowIds[index]||crypto.randomUUID()})).map((row:EditorLine)=>sectionTaxMode(current,lineSection(row))==null?row:withSectionTaxMode(current,{...row,taxOverrideReason:''}));
      for(const item of result.data.items)for(const key of ['description','quantity','price','tax'] as const)result.data=markManual(result.data,`items.${item.id}.${key}`,String(item[key]??''));
    }
    result.conflicts=[];
  }
  change(result.data);
 };
 useEffect(()=>{
  if(workspaceLoading)return;
  let live=true;
  const load=async()=>{if(!id&&!quotationId&&!extractionId)return;setLoading(true);try{
    let record:any=null;if(id||quotationId){const response=await businessRequest(`records/${id||quotationId}`,undefined,'GET');record=response.record;record.documentNotes={...record.documentNotes};for(const doc of response.linkedDocuments||[])if(doc.documentRemarks!=null)record.documentNotes[doc.kind]=doc.documentRemarks;if(record.kind==='quotations'&&record.documentRemarks!=null)record.documentNotes.quotations=record.documentRemarks;}
    if(!live)return;
    if(record){const items=(record.items||[]).map((item:any)=>({...emptyLine(),...item,quantity:String(item.quantity),price:String(item.price),tax:String(item.tax),taxRate:item.taxRate==null?'':String(item.taxRate),taxOverrideReason:item.taxOverrideReason||'',id:crypto.randomUUID()}));
      const ocrReview:EditorData['ocrReview']={};
      const loaded={taxInclusiveSections:record.taxInclusiveSections,pricesIncludeTax:record.pricesIncludeTax,firm:record.firm,firmId:record.firmId,customer:record.customer,customerId:record.customerId||null,date:record.date,po:record.po||'',poDate:record.poDate||'',remarks:record.remarks||'',internalNotes:record.internalNotes||'',items,documentNotes:record.documentNotes||{},customFields:record.customFields,ocrReview};
      setData(loaded);snapshot.current=loaded;setVersion(id?record.version:undefined);setNumber(id?record.number:'');
    }
    const sourceId=extractionId||record?.sourceExtractionId;
    if(sourceId&&!(id&&kind==='transaction'&&!canModule('purchase-orders'))){const source=(await businessRequest(`editor/sources/${sourceId}`,undefined,'GET')).source;
      if(live){setAttachment(source);if(extractionId&&!record){let current=snapshot.current;if(source.firmId){const savedFirm=(await businessRequest(`records/${source.firmId}`,undefined,'GET')).record;current={...current,firmId:savedFirm.id,firm:savedFirm.name};}else if(!current.firmId){const context=active.find(f=>f.kind==='firms'&&f.name===(firm||firms[0]))||(await businessRequest('workspace?context=true',undefined,'GET')).records.find((f:BusinessRecord)=>f.kind==='firms');if(context)current={...current,firmId:context.id,firm:context.name};}await applyOcr(source,current,true);}}}

  }catch(e){if(live)setError((e as Error).message);}finally{if(live)setLoading(false);}};
  void load();return()=>{live=false;};
 },[id,quotationId,extractionId,workspaceLoading]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty&&!successful.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warn);
  const unregister=registerNavigationGuard(()=>{if(dirty&&!successful.current&&location.hash!==latestHash.current&&!window.confirm('Leave the editor and discard unsaved changes?')){history.replaceState(null,'',latestHash.current);return false;}latestHash.current=location.hash;return true;});
  return()=>{window.removeEventListener('beforeunload',warn);unregister();};
 },[dirty]);
 const payload=()=>({...editorPayload(snapshot.current,attachment?.id),...(id&&kind==='transaction'&&!canModule('purchase-orders')?{sourceExtractionId:undefined}:{}),...(numberOverride?{numberOverride}:{})});
 const calculationKey=JSON.stringify({items:data.items});
 useEffect(()=>{let live=true;setCalculating(true);setCalcError('');const timer=setTimeout(()=>{const body=editorPayload(data);void businessRequest('editor/calculate',{items:body.items},'POST').then(r=>{if(live)setCalculation(r);}).catch(e=>{if(live){setCalculation(null);setCalcError(e.message);}}).finally(()=>{if(live)setCalculating(false);});},200);return()=>{live=false;clearTimeout(timer);};},[calculationKey]);
 const previewKey=JSON.stringify([data,attachment?.id,previewKind,settings,displayedNumber,previewRevision]);
 useEffect(()=>{let live=true;const controller=new AbortController();let url='';setPreviewError('Preparing PDF preview…');setPreviewUrl('');
  const timer=setTimeout(()=>{if(!data.firmId||!data.customer.trim()||!data.items.length){setPreviewUrl('');setPreviewError('Choose a firm, customer and at least one line to preview.');return;}
    const {numberOverride:override,...input}=payload();
    const previewInput={...input,...(numberKind==='bills'&&previewKind==='invoices'?{previewBillNumber:displayedNumber||undefined}:{}),...(previewKind===numberKind?{numberOverride:override,previewNumber:displayedNumber||undefined}:{})};
    void fetch(`/api/v1/business/editor/preview?kind=${previewKind}${id?'&documentId='+encodeURIComponent(id):''}`,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(previewInput),signal:controller.signal,cache:'no-store'}).then(async response=>{if(!response.ok){const failure=await response.json();throw new Error((typeof failure.error==='string'?failure.error:failure.error?.message)||'Preview unavailable.');}if(live){setPreviewLayout(response.headers.get('X-Document-Layout')==='four-star-v1'?'four-star-v1':response.headers.get('X-Document-Layout')==='ak-sections-v1'?'ak-sections-v1':response.headers.get('X-Document-Layout')==='umer-v1'?'umer-v1':response.headers.get('X-Document-Layout')==='reference-v1'?'reference-v1':response.headers.get('X-Document-Layout')==='bordered-v1'?'bordered-v1':'assigned');setPreviewMedium(response.headers.get('X-Print-Medium')==='preprinted'?'preprinted':'designed');setPreviewFileName(responsePdfFilename(response.headers.get('Content-Disposition')));}return response.blob();}).then(blob=>{if(live){url=URL.createObjectURL(blob);setPreviewBlob(blob);setPreviewUrl(url);}}).catch(e=>{if(live&&e.name!=='AbortError'){setPreviewUrl('');setPreviewError(e.message);}});
  },650);return()=>{live=false;clearTimeout(timer);controller.abort();if(url)URL.revokeObjectURL(url);};
 },[previewKey]);
 const upload=async(file?:File)=>{
  if(!file||uploading||processing||intakeBusy.current)return;if(id){setError('A saved transaction retains its original attachment.');return;}
  if(!data.firmId&&!capabilities.superAdmin){setError('Choose a firm before attaching a PO.');return;}
  if(!file.name.toLowerCase().endsWith('.pdf')||!file.size||file.size>25*1024*1024){setError('Choose a non-empty PDF no larger than 25 MB.');return;}
  if(attachment&&!window.confirm('Replace the attached PO? Existing editor values will be preserved.'))return;
  intakeBusy.current=true;setUploading(true);setProgress(0);setError('');
  try{const source=await new Promise<Attachment>((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST','/api/v1/business/editor/upload');xhr.setRequestHeader('Content-Type','application/pdf');xhr.setRequestHeader('X-File-Name',encodeURIComponent(file.name));if(!capabilities.superAdmin)xhr.setRequestHeader('X-Firm-Id',data.firmId);xhr.timeout=60000;xhr.upload.onprogress=e=>{if(e.lengthComputable)setProgress(Math.round(e.loaded/e.total*100));};xhr.onload=()=>{let result:any;try{result=JSON.parse(xhr.responseText);}catch{reject(new Error('Upload response was invalid.'));return;}xhr.status>=200&&xhr.status<300?resolve(result):reject(new Error((typeof result.error==='string'?result.error:result.error?.message)||'Upload failed.'));};xhr.onerror=()=>reject(new Error('Upload connection failed. Continue manually or retry.'));xhr.ontimeout=()=>reject(new Error('Upload timed out. Continue manually or retry.'));xhr.send(file);});
    if(source.billId)throw new Error('This file is already attached to a saved transaction.');const retained={...source,size:file.size};if(attachment?.id!==source.id)discardAttachment(attachment);setAttachment(retained);setOcrRows([]);setDirty(true);setIssues([]);setUploading(false);await runOcr(retained,[]);
  }catch(e){setError((e as Error).message);}finally{intakeBusy.current=false;setUploading(false);if(fileInput.current)fileInput.current.value='';}
 };
 const runOcr=async(source:Attachment|null=attachment,rowIds=ocrRows)=>{if(!source||processing)return;setProcessing(true);setError('');setAttachment({...source,state:'Processing'});
  try{const result=await businessRequest(`purchase-orders/${source.id}/retry`);const updated={...source,...result};setAttachment(updated);await applyOcr(updated,snapshot.current,false,rowIds);}
  catch(e){setAttachment({...source,state:'Failed'});setError(`${(e as Error).message} Your editor values are preserved; you can finish manually.`);}finally{setProcessing(false);}
 };
 const chooseFirm=(name:string)=>{
  const row=active.find(r=>r.kind==='firms'&&r.name===name);if(!row)return;if((id||quotationId)&&data.firmId!==row.id){setError('Saved transactions and quotation conversions retain their firm.');return;}
  if(data.firmId&&row.id!==data.firmId&&data.items.length&&!window.confirm('Change firm? Existing line prices will be preserved. Select each catalogue item again to apply the new firm price.'))return;
  if(attachment?.firmId&&attachment.firmId!==row.id){setError('Remove the attached PO before changing its firm.');return;}
  setPartyErrors(prev=>({...prev,firm:undefined}));if(data.firmId!==row.id)setSettings(null);change({...markManual(data,'firm',name),firmId:row.id,customerId:null});
 };
 const save=async()=>{
  if(busy||uploading||processing)return;setError('');setFields({});if(!data.firmId||!data.customer.trim()){setPartyErrors(prev=>({...prev,...(!data.firmId?{firm:prev.firm||'Select a firm.'}:{}),...(!data.customer.trim()?{customer:prev.customer||'Select or add a customer.'}:{})}));setReviewSave(false);return;}
  if(!id&&editedNumber!==null&&!editedNumber.trim()){setFields({numberOverride:'Enter a document number.'});setReviewSave(false);return;}
  setBusy(true);try{
    const body={...payload(),version,clientRequestId:requestId.current};
    let result:any;
    if(quotationId)result=await businessRequest(`quotations/${quotationId}/convert`,body);
    else result=await businessRequest(id?`records/${id}`:`records/${kind==='quotation'?'quotations':'bills'}`,body,id?'PATCH':'POST');
    successful.current=true;setDirty(false);onToast(`${kind==='quotation'?'Quotation':'Transaction with Bill, Invoice and Delivery Challan'} ${id?'updated':'saved'}.`);onExit();
  }catch(e){setError((e as Error).message);setFields((e as any).fields||{});}finally{setBusy(false);}
 };
 const cancel=()=>{if(!dirty||window.confirm('Discard unsaved editor changes?')){successful.current=true;onExit();}};
 const detailsField=(key: keyof EditorData,label:string,type='text')=><div className="field"><label htmlFor={`editor-${key}`}>{label}</label><DateInput id={`editor-${key}`} className="input" type={type} value={String(data[key]||'')} onChange={e=>field(key,e.target.value)}/>{fields[key]&&<small className="form-error">{fields[key]}</small>}</div>;
 if(loading||workspaceLoading)return <div className="panel editor-loading"><LoaderCircle className="spin"/> Loading editorâ€¦</div>;
 return <div className="document-editor">
  {error&&<div className="form-error editor-error" role="alert">{error}</div>}
  <section className="panel editor-header">
  <div className="editor-intake-row editor-intake-unified">
    <section className={`editor-upload ${dragging?'is-dragging':''}`} aria-label="PDF attachment" aria-disabled={!!id||uploading||processing} onDragOver={e=>{e.preventDefault();e.dataTransfer.dropEffect=id||uploading||processing?'none':'copy';}} onDragEnter={e=>{e.preventDefault();if(!id&&!uploading&&!processing)setDragging(true);}} onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragging(false);}} onDrop={e=>{e.preventDefault();setDragging(false);void upload(e.dataTransfer.files[0]);}}>
      <input type="file" accept="application/pdf,.pdf" hidden ref={fileInput} onChange={e=>void upload(e.target.files?.[0])}/>
      <button type="button" className="pdf-drop-control" title={attachment?`${attachment.fileName} - ${attachment.state}${attachment.size?` - ${(attachment.size/1024).toFixed(1)} KB`:''}. Drop or select a PDF to replace.`:'PDF up to 25 MB - OCR starts automatically'} aria-label={attachment?'Replace PDF':'Select PDF'} disabled={!!id||uploading||processing} onClick={()=>fileInput.current?.click()}><CloudUpload size={23}/><span><strong>{attachment?attachment.fileName:'Drop a PDF here or select PDF'}</strong></span></button>
      {(uploading||processing)&&<span className="editor-pdf-status" role="status">{uploading?<>Uploading {progress}% <progress max="100" value={progress}/></>:<><LoaderCircle className="spin" size={15}/>Reading PDF?</>}</span>}
      {attachment&&!uploading&&!processing&&<button className="btn btn-outline btn-sm editor-ocr-retry" aria-label={attachment.state==='Failed'?'Retry OCR':'Re-run OCR'} title={attachment.state==='Failed'?'Retry OCR':'Re-run OCR'} disabled={!!attachment.billId} onClick={()=>void runOcr()}><RefreshCw size={15}/></button>}
      {issues.length>0&&<details className="editor-ocr-issues"><summary>OCR review notes ({issues.length})</summary>{issues.map((issue,i)=><p key={i}>{issue}</p>)}</details>}
    </section>
    <section className="panel editor-card editor-details"><div className={`form-grid${dueDateField?" has-due-date":""}`}><SearchableSelect label="Firm" error={partyErrors.firm||fields.firm||fields.firmId} value={data.firm} options={id||quotationId?[data.firm]:firms} onChange={chooseFirm} required/><RecordSelect label="Customer" error={partyErrors.customer||fields.customer} labelAction={capabilities.superAdmin?<button type="button" className="text-link customer-add-action" onClick={()=>setMaster('customers')}>+ Add new customer</button>:undefined} kind="customers" firmId={data.firmId} value={data.customer} allowCustom required onChange={(value,record)=>{setPartyErrors(prev=>({...prev,customer:undefined}));const next=markManual(data,'customer',value);change({...next,customerId:record?.id||null});}}/>{detailsField('date','Transaction Date','date')}{dueDateField&&<div className="field editor-due-date"><label htmlFor="editor-due-date">{dueDateField.label}{dueDateField.required?' *':''}</label><DateInput id="editor-due-date" className="input" type="date" required={dueDateField.required} value={String(data.customFields?.dueDate??dueDateField.default??'')} onChange={e=>change({...data,customFields:{...data.customFields,dueDate:e.target.value||null}})}/></div>}</div></section>
    <div className="editor-po-fields"><div className="field"><label htmlFor="editor-document-number">{kind==='quotation'?'Quotation Number':'Bill Number'}</label><input id="editor-document-number" className="input" value={displayedNumber} maxLength={180} placeholder={data.firmId?'Loading next number...':'Select a firm first'} disabled={!data.firmId||!settings} readOnly={!!id||!capabilities.superAdmin} aria-invalid={!!fields.numberOverride} aria-describedby={fields.numberOverride?'editor-number-error':undefined} title={id?'Saved document number':capabilities.superAdmin?'Next available number; editable before saving. Reserved on save.':'Next available number; allocated on save.'} onChange={e=>{setNumberEdit({firmId:data.firmId,value:e.target.value});setDirty(true);setFields(prev=>({...prev,numberOverride:''}));}}/>{fields.numberOverride&&<small id="editor-number-error" className="form-error" role="alert">{fields.numberOverride}</small>}</div>{detailsField('po','PO Number')}{detailsField('poDate','PO Date','date')}{kind==='transaction'&&!id&&<RecordSelect label="Convert quotation (optional)" kind="quotations" firmId={data.firmId} unconverted value={quotationId?`Selected quotation ${quotationId}`:''} onChange={(_value,record)=>{if(record&&window.confirm('Load this quotation for conversion? Current unsaved editor entries will be discarded.')){successful.current=true;location.hash=`/transactions?editor=transaction&quotation=${record.id}`;}}}/>}</div>
  </div>
    {attachment?.temporary&&<p className="editor-note">The PDF will be retained when you save this document. Unsaved uploads expire after two hours or a server restart.</p>}
    {attachment&&<details className="editor-file-options"><summary>Original PDF - file options</summary>    <section className="editor-attachment-details">{attachment?<><div className="attached-file"><FileText size={24}/><div><strong>{attachment.fileName}</strong><small>{attachment.temporary?'Temporary PDF (saved with document)':'PDF'} Â· {attachment.state}{attachment.size?` Â· ${(attachment.size/1024).toFixed(1)} KB`:''}</small></div></div><div className="editor-attachment-links"><a href={`/api/v1/business/purchase-orders/${attachment.id}/file?inline=true`} target="_blank" rel="noreferrer">Preview original</a><a href={`/api/v1/business/purchase-orders/${attachment.id}/file`}>Download</a><button className="text-link" disabled={!!id||uploading||processing} onClick={()=>{if(window.confirm('Remove the attachment? Extracted editor values will remain.')){discardAttachment(attachment);setAttachment(null);setPartyErrors({});setDirty(true);setOcrRows([]);setData(prev=>({...prev,ocrReview:Object.fromEntries(Object.entries(prev.ocrReview).map(([path,s])=>[path,{...s,extractionId:null}]))}));}}}>Remove</button></div></>:<p className="editor-note">No PO attached. Manual entry is available at any time.</p>}</section>
</details>}
  </section>
  <div className="editor-layout"><div className="editor-main">
    <section className="panel editor-card"><EditorLineItems data={data} onChange={change} onField={field} onAddMaster={line=>{setMasterLine(line);setMaster('products');}} money={money} calculated={calculation} defaultTaxRate="18" defaultsLoading={!!data.firmId&&!settings}/></section>
    <section className="panel editor-card"><EditorLineItems section="works" data={data} onChange={change} onField={field} onAddMaster={line=>{setMasterLine(line);setMaster('products');}} money={money} calculated={calculation} defaultTaxRate="16" defaultsLoading={!!data.firmId&&!settings}/></section>
  </div><aside className="editor-summary">

    <section className="panel editor-summary-card"><div className="editor-card-title"><h2>{kind==='quotation'?'Quotation':'Transaction'} Summary</h2></div>{(['items','works'] as const).map(section=><div className="editor-section-summary" key={section} aria-label={`${section==='items'?'Items':'Works'} totals`}><h3>{section==='items'?'Items':'Labor / Works'}</h3>{[[section==='items'?'Items total':'Works total','total'],[section==='items'?'GST':'PST','tax'],[section==='items'?'Items subtotal':'Works subtotal','subtotal']].map(([label,key])=><div className={`summary-row ${key==='subtotal'?'section-subtotal':''}`} key={key}><span>{label}</span><strong>{money(Number(calculation?.sectionTotals?.[section]?.[key]||0))}</strong></div>)}</div>)}<div className="editor-grand-total"><span>Grand Total</span><strong aria-live="polite">{calculation?money(Number(calculation.amount)):'Check amounts'}</strong></div><small className="editor-note editor-calculation-status" role="status">{calculating?'Calculating...':calcError||''}</small></section>
    <section className="panel editor-summary-card editor-remarks-card"><div className="editor-card-title"><h2>Remarks</h2></div><div className="field"><label>General remarks</label><textarea aria-label="General remarks" className="input" rows={2} value={data.remarks} onChange={e=>field('remarks',e.target.value)}/></div><details className="editor-advanced-notes"><summary>Document-specific & internal notes</summary><div className="field"><label>Internal notes (excluded from documents)</label><textarea aria-label="Internal notes" className="input" rows={3} value={data.internalNotes} onChange={e=>field('internalNotes',e.target.value)}/></div>{(kind==='quotation'?['quotations']:['bills','invoices','delivery-challans']).map(type=><div className="field" key={type}><label>{labels[type]}-specific remarks</label><textarea aria-label={`${labels[type]} remarks`} className="input" value={data.documentNotes[type]||''} onChange={e=>field(`documentNotes.${type}`,e.target.value)}/></div>)}</details></section>

    <section className="panel editor-summary-card"><h2>Documents {id?'in this record':'to Be Generated'}</h2>{(kind==='quotation'?['quotations']:['bills','invoices','delivery-challans']).map(type=>{const seq=settings?.numbering?.find((s:any)=>s.kind===type);return <div className="generated-document" key={type}><FileText size={17}/><div><strong>{labels[type]}</strong><small>{type===numberKind&&displayedNumber?`${displayedNumber}${id?'':' ? assigned on save'}`:seq?.nextNumber?`${seq.nextNumber} ? assigned on save`:seq?`${seq.prefix}${String(seq.next_number).padStart(seq.padding,'0')}${seq.suffix} Â· assigned on save`:'Number assigned on saving'}</small></div><Check size={15}/></div>;})}<p className="editor-note">Previewing reserves no numbers. Final numbers are allocated atomically on save.</p></section>
  </aside></div>
  <CustomDocumentFields fields={customFieldDefinitions.filter(f=>!dueDateField||f.id!==dueDateField.id)} error={customFieldsError} data={data} onChange={change}/><footer className="editor-action-bar"><button className="btn btn-outline" disabled={busy} onClick={cancel}>Cancel</button><span className="editor-save-note">{busy?'Saving securelyâ€¦':dirty?'Unsaved changes':'Ready to save'}</span>{kind==='quotation'&&<button className="btn btn-outline" disabled={busy||!data.items.length} onClick={()=>{setReviewSave(true);}}>Save as Draft</button>}<button className="btn btn-outline" disabled={!previewUrl||busy} onClick={()=>{setPreviewRevision(value=>value+1);setFullPreview(true);}}><Eye size={15}/>Preview</button><button className="btn btn-primary" disabled={busy||uploading||processing||calculating||!canModule(kind==='quotation'?'quotations':'transactions',id?'edit':'create')||!can(id?'edit':'create',data.firmId)} onClick={()=>{setReviewSave(true);}}>{busy?<LoaderCircle className="spin" size={16}/>:<Save size={16}/>}Save {kind==='quotation'?'Quotation':'Transaction'}</button></footer>
  <EditorMasterModal kind={master} firmId={data.firmId} onClose={()=>setMaster(null)} onCreated={record=>{if(master==='customers'){setPartyErrors(prev=>({...prev,customer:undefined}));change({...markManual(data,'customer',record.name!),customerId:record.id});}else change({...data,items:data.items.map(row=>row.id===masterLine?withCalculatedTax({...row,description:record.name!,itemId:record.id,price:String(record.prices?.[data.firmId]??record.price??0)}):row)});setMaster(null);}}/>
  <Modal className="editor-preview-modal" open={fullPreview} onClose={()=>setFullPreview(false)} title={`${labels[previewKind]} preview - unsaved`} subtitle={`${data.firm}: ${previewLayout==='four-star-v1'?`Four Star goods/GST and works/PST Bill on ${previewMedium==='preprinted'?'preprinted letter pad':'plain paper'}. No document numbers are consumed.`:previewLayout==='ak-sections-v1'?`A.K. ${previewKind==='bills'?'separate Items/GST and Labor/PST Bill':'GST-only Invoice'} on ${previewMedium==='preprinted'?'preprinted letter pad':'plain paper'}. No document numbers are consumed.`:previewLayout==='umer-v1'?`Monochrome boxed ${labels[previewKind]} on ${previewMedium==='preprinted'?'preprinted letter pad':'plain paper'}. No document numbers are consumed.`:previewLayout==='reference-v1'?`Seller / Buyer ${previewKind==='bills'?'Bill':'Sale Invoice'} on ${previewMedium==='preprinted'?'preprinted letter pad (top firm header omitted)':'plain paper'}. No document numbers are consumed.`:previewLayout==='bordered-v1'?`Bordered ${previewKind==='invoices'?'sales-tax summary':previewKind==='delivery-challans'?'Delivery Challan':'itemized Bill'} on ${previewMedium==='preprinted'?'preprinted letter pad':'plain paper'}. No document numbers are consumed.`:previewMedium==='preprinted'?"Letter-pad preview: details only. No document numbers are consumed.":"Full-design preview using this firm's assigned template. No document numbers are consumed."}`} size="xl" headerActions={<div className="editor-preview-header-controls"><div ref={setPreviewToolbar} className="editor-preview-viewer-controls"/><div className="editor-preview-tabs" role="group" aria-label="Preview document type">{(kind==='quotation'?['quotations']:['bills','invoices','delivery-challans']).map(type=><button aria-pressed={previewKind===type} key={type} onClick={()=>setPreviewKind(type)}>{labels[type]}</button>)}{previewUrl&&<a className="btn btn-outline btn-sm" href={previewUrl} download={previewFileName} aria-label="Download preview PDF" title={previewFileName}><Download size={15}/></a>}</div></div>}>{previewUrl&&previewBlob?<PdfViewer blob={previewBlob} title={`${labels[previewKind]} live preview`} filename={previewFileName} allowNative={false} toolbarTarget={previewToolbar} showDownload={false}/>:<p>{previewError}</p>}</Modal>
  <Modal open={reviewSave} onClose={()=>{if(!busy)setReviewSave(false);}} title={`Confirm ${kind==='quotation'?'Quotation':'Transaction'}`} subtitle={kind==='quotation'?'Only a quotation will be created.':'One canonical transaction and its Bill, Invoice and Delivery Challan will be saved together.'} footer={<><button className="btn btn-outline" disabled={busy} onClick={()=>setReviewSave(false)}>Continue editing</button><button className="btn btn-primary" disabled={busy||processing||uploading||!calculation||calculating} onClick={()=>void save()}>{busy?'Savingâ€¦':'Confirm save'}</button></>}><div className="detail-list"><div><span>Firm / Customer</span><strong>{data.firm} / {data.customer}</strong></div><div><span>Lines</span><strong>{data.items.length}</strong></div><div><span>Grand total</span><strong>{calculation?money(Number(calculation.amount)):'Check item values'}</strong></div></div><p>{kind==='quotation'?'You can reopen and edit the saved quotation.':'The transaction and its linked documents will be saved together.'}</p>{error&&<div className="form-error" role="alert">{error}</div>}</Modal>
  <Modal open={help} onClose={()=>setHelp(false)} title="Working in the document editor"><p>Enter details, add products or services, and review the document details. A PO can be attached at any stage. OCR fills the form automatically; manually edited values are preserved. Check the extracted details before confirming save.</p><p>Attached PDFs are temporary until you save a transaction or quotation. Unsaved uploads expire after two hours or a server restart.</p><p>Preview uses the selected firm's actual settings. Saving a transaction creates the linked Bill, Invoice and Delivery Challan. Saving a quotation creates only the quotation.</p></Modal>
 </div>;
}
