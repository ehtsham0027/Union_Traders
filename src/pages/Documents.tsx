import {displayJson,formatDate,formatDateTime} from '../../server/src/shared/date-display';
import {DateInput} from '../components/DateInput';
import { TransactionDetails } from '../components/TransactionDetails';
import { DocumentPreview, DocumentReferences, type RelatedDocument } from '../components/DocumentPreview';
import { useEffect, useRef, useState } from "react";
import { FileText, FileDown, Download, Eye, Pencil, Printer, MoreHorizontal, Plus, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { RecordSelect } from "../components/RecordSelect";
import { Modal } from "../components/Modal";
import { SearchableSelect } from "../components/SearchableSelect";
import { DataTable, IconAction, StatusPill, type TableColumn } from "../components/DataTable";
import { pageMeta } from "../data";
import { businessRequest, useSavedState, downloadDocuments, useWorkspace, useRecordList, exportRecords, type BusinessRecord } from "../business";
import type { DocumentRow, DocumentKind } from "../types";



export function DocumentsPage({ page, firm, onToast, transactionMode = false, command, onNewTransaction }: { page: DocumentKind; firm: string; onToast: (message: string) => void; transactionMode?: boolean; command?: number; onNewTransaction?:()=>void }) {
  const config = pageMeta[page];
  const { active, firms, formatAmount, dateFor, can: firmCan, capabilities, canModule } = useWorkspace(true);
  const money = (value: number) => formatAmount(value, firm);
  const [listPage, setListPage] = useSavedState(page+":page",1), [pageSize, setPageSize] = useSavedState(page+":size",25);
  const [sort, setSort] = useSavedState(page+":sort","created_at"), [direction, setDirection] = useSavedState<"asc" | "desc">(page+":direction","desc");
  const [customerFilter, setCustomerFilter] = useSavedState(page+":customer", ""), [hiddenColumns, setHiddenColumns] = useSavedState<string[]>(page+":columns",transactionMode?["status"]:[]);
  const [filterFirm,setFilterFirm]=useSavedState(page+":firm", "");
  const effectiveFirm=filterFirm==="All firms"?"":filterFirm||firm;
  const [availability,setAvailability]=useSavedState(page+':availability','');
  const [preview,setPreview]=useState<RelatedDocument|null>(null);
  const [transaction,setTransaction]=useState<string|null>(null),[detailsTab,setDetailsTab]=useState('Overview');
  const [linked, setLinked] = useState<BusinessRecord[]>([]);
  const [query, setQuery] = useSavedState(page+":query", "");
  const [product,setProduct]=useSavedState<{id:string;name:string}|null>(page+':product',null);
  const [status, setStatus] = useSavedState(page+":status","All statuses");
  const [view, setView] = useState<DocumentRow | null>(null);
  const [from, setFrom] = useSavedState(page+":from", "");
  const [to, setTo] = useSavedState(page+":to", "");
  const [showFilters, setShowFilters] = useState(false);
  const [history, setHistory] = useState<any[] | null>(null);
  const firmId = active.find(row => row.kind === "firms" && row.name === effectiveFirm)?.id || "";
  const { records, total, error: loadError, loading:listLoading, refresh } = useRecordList({ kind: page, transaction: String(transactionMode), availability, firmId, productId:product?.id||'', q: query, status: status === "All statuses" ? "" : status, from, to, customer: customerFilter, page: listPage, pageSize, sort, direction });
  const rows = records as DocumentRow[];
  const filterKey=JSON.stringify([firmId,query,status,from,to,customerFilter,availability,product?.id]);const previousFilters=useRef(filterKey);useEffect(()=>{if(previousFilters.current!==filterKey){setListPage(1);previousFilters.current=filterKey;}},[filterKey]);
  useEffect(()=>{const open=()=>{const params=new URLSearchParams(location.hash.split('?')[1]);if(transactionMode&&params.get('availability')==='po')setAvailability('po');if(transactionMode&&params.get('po'))setPreview({id:params.get('po')!,kind:'purchase-orders'});};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[transactionMode]);
  useEffect(()=>{const open=()=>{const params=new URLSearchParams(location.hash.split('?')[1]);if(page==='quotations'&&params.get('tab')==='quotations'&&params.get('record'))void businessRequest(`records/${params.get('record')}`,undefined,'GET').then(r=>setPreview(r.record)).catch(e=>onToast(e.message));};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[page]);
  const filtered = rows;

  const openView = async (row: DocumentRow) => { if(transactionMode && (row as BusinessRecord).transactionId){setDetailsTab("Overview");setTransaction((row as BusinessRecord).transactionId!);return;} setView(row); setLinked([]); try { setLinked((await businessRequest(`records/${row.id}`, undefined, "GET")).linkedDocuments || []); } catch(error) { onToast(error instanceof Error ? error.message : "Could not load linked documents."); } };

  const openNew=()=>{location.hash=`/transactions?editor=${page==='quotations'?'quotation':'transaction'}`;};
  const openEdit=(row:DocumentRow)=>{location.hash=`/transactions?editor=${page==='quotations'?'quotation':'transaction'}&id=${row.id}`;};
  const remove = async (row: DocumentRow) => {
    if (!window.confirm(`Move ${row.number} and its linked documents to the Recycle Bin?`)) return;
    try { await businessRequest(`records/${row.id}`, undefined, "DELETE"); onToast(`${row.number} moved to the Recycle Bin.`); }
    catch (error) { onToast(error instanceof Error ? error.message : "Could not delete document."); }
  };

  useEffect(()=>{if(command)openNew();},[command]);
  useEffect(()=>{const open=()=>{const params=new URLSearchParams(location.hash.split('?')[1]);const id=params.get('transaction');if(transactionMode&&id){setDetailsTab('Overview');setTransaction(id);}};open();window.addEventListener('hashchange',open);return()=>window.removeEventListener('hashchange',open);},[transactionMode]);
  const module=page==='quotations'?'quotations':'transactions';
  const can=(action:string,firmId?:string)=>canModule(module,['print','export','restore','ocr','read'].includes(action)?'view':action)&&firmCan(action,firmId);
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: transactionMode ? "Bill Number" : `${config.singular} No.`, render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Date" },
    { key: "firm", label: "Firm" },
    { key: "customer", label: "Customer" },
    { key: "po", label: "Purchase Order Reference" },
    ...(transactionMode ? [{key:"documents",label:"Associated Documents",sortable:false,render:(row:DocumentRow)=><><DocumentReferences documents={((row as any).documents||[]).filter((doc:RelatedDocument)=>doc.kind!=='purchase-orders')} onOpen={setPreview}/>{(row as any).integrityIssue&&<span className="form-error">Incomplete document set</span>}</>}] : []),
    { key: "amount", label: "Grand Total", render: (r) => <strong>{formatAmount(r.amount, (r as BusinessRecord).firm || firm)}</strong> },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status}/> },
  ];

  if(transactionMode)columns.splice(columns.findIndex(column=>column.key==='amount'),0,{key:'taxTotal',label:'Tax',sortable:false,render:row=><span>{formatAmount(Number((row as any).taxTotal||0),(row as BusinessRecord).firm||firm)}</span>});
  if(page==='quotations') columns.push({key:'convertedTransactionId',label:'Converted Transaction Reference',sortable:false,render:row=>(row as any).convertedTransactionId?<button className="text-link" onClick={()=>{setDetailsTab('Overview');setTransaction((row as any).convertedTransactionId);}}>{(row as any).convertedTransactionId}</button>:'?'});
  return <div className="page-stack">
    <div className="page-title-row"><div><p>{page === "bills" ? "One transaction, with its bill, invoice and delivery challan together." : config.description}</p></div>{["bills", "quotations"].includes(page) && canModule(module,"create") && (capabilities.superAdmin || Object.keys(capabilities.firms).some(id => can("create", id))) && <button className="btn btn-primary" onClick={openNew}><Plus size={17}/> New {transactionMode ? "Transaction" : config.singular}</button>}</div>
    {loadError && <div className="form-error" role="alert">{loadError}</div>}
    <div className="panel table-panel">
      <div className="table-toolbar">
        <div className="table-search"><Search size={16}/><input placeholder={transactionMode ? "Search any document reference, customer, firm or item?" : `Search ${config.singular.toLowerCase()}, customer or PO?`} value={query} onChange={(e) => setQuery(e.target.value)}/><kbd>⌘ F</kbd></div>
        <div className="toolbar-filters"><div className="filter-searchable product-filter"><RecordSelect label="Filter product / item" kind="products" firmId={firmId} value={product?.name||''} onChange={(_value,record)=>{setProduct(record?{id:record.id,name:record.name||record.id}:null);setListPage(1);}}/></div><div className="filter-searchable"><SearchableSelect label="Filter firm" value={filterFirm||firm||"All firms"} options={["All firms",...firms]} onChange={setFilterFirm}/></div><div className="filter-searchable"><RecordSelect label="Filter customer" kind="customers" firmId={firmId} value={customerFilter} onChange={setCustomerFilter}/></div><div className="filter-searchable"><SearchableSelect label="" value={status} options={["All statuses","Issued","Draft","Pending review","Converted","Needs review"]} onChange={setStatus} placeholder="All statuses"/></div><button className="icon-button toolbar-icon" title="Refresh list" onClick={() => void refresh()}><RefreshCw size={16}/></button><button className="icon-button toolbar-icon" title="More filters" onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={17}/></button><button className="icon-button toolbar-icon" title="Export" onClick={() => { void exportRecords(page, { firmId, q: query, transaction: String(transactionMode), availability, productId:product?.id||'', status: status === "All statuses" ? "" : status, customer: customerFilter, from, to }).catch(error => onToast(error.message)); }}><Download size={16}/></button></div>
      </div>
      {showFilters && <div className="form-grid">{transactionMode&&<SearchableSelect label="Document availability" value={availability} options={["","po","quotation","complete","incomplete"]} onChange={setAvailability} placeholder="All documents"/>}<fieldset><legend>Visible columns</legend>{columns.map(column => <label className="check-label" key={column.key}><input type="checkbox" checked={!hiddenColumns.includes(column.key)} onChange={e => setHiddenColumns(prev => e.target.checked ? prev.filter(key => key !== column.key) : [...prev, column.key])}/>{column.label}</label>)}</fieldset><div className="field"><label>From date</label><DateInput className="input" type="date" value={from} onChange={e => setFrom(e.target.value)}/></div><div className="field"><label>To date</label><DateInput className="input" type="date" value={to} onChange={e => setTo(e.target.value)}/></div></div>}
      <div className="table-context"><span>Showing <strong>{filtered.length}</strong> of <strong>{total}</strong> entries</span><span className="firm-context">Firm: <strong>{effectiveFirm || "All firms"}</strong></span></div>
      <DataTable loading={listLoading} actions={row=><>
        {transactionMode&&((row as any).documents||[]).filter((doc:RelatedDocument)=>doc.kind==='purchase-orders').map((doc:RelatedDocument)=><span className="row-actions" key={doc.id}>{can('print',(row as BusinessRecord).firmId)&&<IconAction title="View Purchase Order" onClick={()=>setPreview(doc)}><FileText size={15}/></IconAction>}{can('export',(row as BusinessRecord).firmId)&&<IconAction title="Download Purchase Order" onClick={()=>{const link=document.createElement('a');link.href=`/api/v1/business/purchase-orders/${doc.id}/file`;link.click();}}><FileDown size={15}/></IconAction>}</span>)}
        {transactionMode&&<><IconAction title="View Transaction" onClick={()=>void openView(row)}><Eye size={15}/></IconAction>{can('edit',(row as BusinessRecord).firmId)&&<IconAction title="Edit Transaction" onClick={()=>openEdit(row)}><Pencil size={15}/></IconAction>}{can('print',(row as BusinessRecord).firmId)&&<IconAction title="Print Documents" onClick={()=>{setDetailsTab('Documents');setTransaction((row as BusinessRecord).transactionId!);}}><Printer size={15}/></IconAction>}{can('export',(row as BusinessRecord).firmId)&&<IconAction title="Download Documents" onClick={()=>void downloadDocuments(((row as any).documents||[]).filter((d:RelatedDocument)=>['bills','invoices','delivery-challans'].includes(d.kind)).map((d:RelatedDocument)=>d.id)).catch(e=>onToast(e.message))}><Download size={15}/></IconAction>}<details className="row-more" onKeyDown={e=>{if(e.key==="Escape"){e.currentTarget.open=false;e.stopPropagation();}}}><summary aria-label="More Actions" title="More Actions"><MoreHorizontal size={16}/></summary><div><button onClick={()=>{setDetailsTab('History');setTransaction((row as BusinessRecord).transactionId!);}}>View transaction history</button><button onClick={()=>{setDetailsTab('History');setTransaction((row as BusinessRecord).transactionId!);}}>View document version history</button>{can('delete',(row as BusinessRecord).firmId)&&<button className="danger-text" onClick={()=>void remove(row)}>Move transaction to Recycle Bin</button>}</div></details></>}
        {!transactionMode&&<><IconAction title="Download PDF" onClick={()=>void downloadDocuments([row.id]).catch(e=>onToast(e.message))}><Download size={15}/></IconAction>{page==='quotations'&&!(row as any).convertedTransactionId&&<IconAction title="Convert quotation" onClick={()=>location.hash=`/transactions?editor=transaction&quotation=${row.id}`}><RefreshCw size={15}/></IconAction>}</>}
      </>} allowed={(row, action) => can(action, (row as BusinessRecord).firmId)} rows={filtered} columns={columns.filter(column => !hiddenColumns.includes(column.key))} pagination={{ page: listPage, pageSize, total, onChange: (page, size) => { setListPage(page); setPageSize(size); } }} sorting={{ key: sort, direction, onChange: (key, value) => { setSort(key); setDirection(value); setListPage(1); } }} onView={transactionMode?undefined:row => void openView(row)} onEdit={transactionMode?undefined:openEdit} onPrint={transactionMode?undefined:row => setPreview({...row,kind:page})} onDelete={transactionMode?undefined:remove}/>
    </div>

    <Modal open={!!view} onClose={() => setView(null)} title={`${config.singular} details`} subtitle="Saved document details." size="md" footer={<button className="btn btn-primary" onClick={() => setView(null)}>Close</button>}>
      {view && <div className="detail-list"><div><span>Document number</span><strong>{view.number}</strong></div><div><span>Customer</span><strong>{view.customer}</strong></div><div><span>Date</span><strong>{formatDate(view.date)}</strong></div><div><span>PO reference</span><strong>{view.po}</strong></div><div><span>Amount</span><strong>{money(view.amount)}</strong></div><div><span>Status</span><StatusPill value={view.status}/></div></div>}
      {view && (view as BusinessRecord).items?.map((item, index) => <div className="review-line" key={index}><span>{item.description}</span><span>{item.quantity} x {money(item.price)}</span><strong>{money(item.quantity * item.price + item.tax)} (tax {money(item.tax)})</strong></div>)}
      {view && <div className="modal-foot"><button className="btn btn-outline" onClick={() => setPreview({...view,kind:page})}>Preview document</button><button className="btn btn-outline" onClick={async () => { try { setHistory((await businessRequest(`records/${view.id}/versions`, undefined, "GET")).versions); } catch (error) { onToast(String(error)); } }}>Version history</button>{page === "quotations" && !(view as any).convertedTransactionId && <button className="btn btn-primary" onClick={() => location.hash=`/transactions?editor=transaction&quotation=${view.id}`}>Convert quotation</button>}</div>}
      {view && <div className="detail-list">{linked.filter(record => record.id !== view.id).map(record => <div key={record.id}><span>{pageMeta[record.kind].singular}</span><a href={`#/transactions?transaction=${(record as BusinessRecord).transactionId}`}>{record.number}</a></div>)}</div>}
    </Modal>
    <DocumentPreview document={preview} onClose={()=>setPreview(null)} onToast={onToast}/>
    <TransactionDetails id={transaction} initialTab={detailsTab} onClose={()=>setTransaction(null)} onToast={onToast}/>

    <Modal open={history !== null} onClose={() => setHistory(null)} title="Version history">{history?.map(row => <details key={row.id}><summary>Version {row.version} ? {row.action} ? {formatDateTime(row.created_at)}</summary><pre className="ocr-evidence">{displayJson(row.snapshot)}</pre></details>)}</Modal>
  </div>;
}
