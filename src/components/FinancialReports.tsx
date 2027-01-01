import {SavedTransactionPreview} from './SavedTransactionPreview';
import {ReceiptBillTable} from './ReceiptBillTable';
import {BillAdjustments} from './BillAdjustments';
import {formatDate,formatDateTime} from '../../server/src/shared/date-display';
import {DateInput} from './DateInput';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Download,RefreshCw,Pencil,Trash2,Eye,SlidersHorizontal} from 'lucide-react';
import {businessRequest,useWorkspace} from '../business';
import {Decimal} from 'decimal.js';
import {CustomerPayments} from './CustomerPayments';
import {SearchableSelect} from './SearchableSelect';
import {DataTable,IconAction} from './DataTable';
import {Modal} from './Modal';
import {TransactionDetails} from './TransactionDetails';
import type {FinancialReport,FinancialReportType,FinancialReportPagination,FinancialReportSectionKey,ReportRow,ReportSection} from '../../server/src/shared/financial-reports';

const names:Record<FinancialReportType,string>={account:'Customer Account Ledger',settlement:'Bill Settlement Ledger',statement:'Customer Statement',outstanding:'Outstanding Bills',summary:'Financial Summary'};
const labels:Record<string,string>={openingBalance:'Signed opening',advances:'Active advances',actualMoneyReceived:'Actual receipts',cashAllocated:'Allocated cash',unallocatedCash:'Unallocated cash',deductionsAllocated:'Allocated deductions',accountBalance:'Customer Account Balance (CAB)',outstandingBills:'Outstanding Bills Balance (OBB)',billAmount:'Bill amount',cash:'Cash allocated',deductions:'Deductions',outstanding:'Outstanding',increase:'Increase',decrease:'Decrease'};
export function FinancialReports({onToast,ledgerCustomerId,ledgerAdvanceHistory,ledgerBalanceCard,ledgerAccountActions}:{onToast:(message:string)=>void;ledgerCustomerId?:string;ledgerAdvanceHistory?:ReactNode;ledgerBalanceCard?:ReactNode;ledgerAccountActions?:{allowed:(row:ReportRow,action:'edit'|'delete')=>boolean;run:(row:ReportRow,action:'edit'|'delete')=>void}}){
 const {canModule}=useWorkspace(true);
 const [paymentAction,setPaymentAction]=useState<{id:string;action:'edit'|'delete';key:number;bills:any[]}|null>(null);
 const [actionBusy,setActionBusy]=useState(false);
 const [ledgerTab,setLedgerTab]=useState('account');
 const [adjusting,setAdjusting]=useState(false);
 const [previewTransaction,setPreviewTransaction]=useState<string|null>(null);
 const tabList=useRef<HTMLDivElement>(null);
 const initial=new URLSearchParams(location.hash.split('?')[1]||'');
 const [type,setType]=useState<FinancialReportType>((!ledgerCustomerId&&(initial.get('type')||'') in names?initial.get('type'):'statement') as FinancialReportType),[customerId,setCustomerId]=useState(ledgerCustomerId||initial.get('customerId')||''),[firmId,setFirmId]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
 const [pagination,setPagination]=useState<FinancialReportPagination>({}),[revision,setRevision]=useState(0),[options,setOptions]=useState<{customers:{id:string;name:string}[];firms:{id:string;name:string}[]}>({customers:[],firms:[]});
 const [report,setReport]=useState<FinancialReport|null>(null),[error,setError]=useState(''),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[receipt,setReceipt]=useState<any>(null),[transaction,setTransaction]=useState<string|null>(null);
 useEffect(()=>{if(ledgerCustomerId)return;let live=true;businessRequest('reports/financial/options',undefined,'GET').then(data=>{if(live)setOptions(data);}).catch(e=>{if(live)setError(e.message);});return()=>{live=false;};},[ledgerCustomerId]);
 useEffect(()=>{if(!ledgerCustomerId)return;const changed=()=>setRevision(n=>n+1);window.addEventListener('business-records-changed',changed);return()=>window.removeEventListener('business-records-changed',changed);},[ledgerCustomerId]);
 const params=()=>new URLSearchParams({type,customerId,firmId,from,to,pagination:JSON.stringify(pagination)});
 useEffect(()=>{
  let live=true;setReport(null);setError('');if((type==='account'||type==='statement')&&!customerId){setLoading(false);return;}
  setLoading(true);const query=params();if(ledgerCustomerId)query.set('receiptView','bills');businessRequest(`reports/financial?${query}`,undefined,'GET').then(data=>{if(live)setReport(data.report);}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};
 },[type,customerId,firmId,from,to,pagination,revision]);
 const download=async(format:'pdf'|'xlsx')=>{if(busy)return;setBusy(true);try{const query=params();query.set('format',format);const response=await fetch(`/api/v1/business/reports/financial/export?${query}`,{credentials:'same-origin'});if(!response.ok){const result=await response.json();throw new Error(typeof result.error==='string'?result.error:result.error?.message||'Export failed.');}const url=URL.createObjectURL(await response.blob());const link=document.createElement('a');link.href=url;link.download=`union-traders-${type}.${format}`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){onToast((e as Error).message);}finally{setBusy(false);}};
 const view=async(section:string,row:ReportRow)=>{if(ledgerCustomerId&&(section==='bills'||section==='receipts'&&row.transactionId)){setPreviewTransaction(String(section==='bills'?row.id:row.transactionId));return;}if(section==='bills'){setTransaction(String(row.id));return;}const id=section==='allocations'||row.receiptId?row.receiptId:row.id;try{setReceipt((await businessRequest(`reports/financial/receipts/${encodeURIComponent(String(id))}`,undefined,'GET')).record);}catch(e){onToast((e as Error).message);}};
 const change=(scope:'all'|'dates'|'firm'='all')=>setPagination(current=>Object.fromEntries(Object.entries(current).map(([key,value])=>[key,scope==='dates'&&key==='customers'||scope==='firm'&&!['bills','categories','allocations'].includes(key)?value:{...value,page:1}])));
 const sourceAction=async(row:ReportRow,action:'edit'|'delete')=>{
  if(row.kind!=='Actual receipt'){ledgerAccountActions?.run(row,action);return;}
  if(actionBusy)return;setActionBusy(true);
  try{const result=canModule('transactions')?await businessRequest(`customer-finance/${ledgerCustomerId}/bills`,undefined,'GET'):{bills:[]};setPaymentAction({id:row.id,action,key:Date.now(),bills:result.bills});}catch(e){onToast((e as Error).message);}finally{setActionBusy(false);}
 };
 const accountActions=(row:ReportRow)=>{
  const receiptRow=row.kind==='Actual receipt';
  const permitted=(action:'edit'|'delete')=>receiptRow?canModule('payments',action):!!ledgerAccountActions?.allowed(row,action);
  return <>{receiptRow&&<IconAction title="View receipt" onClick={()=>void view('receipts',row)}><Eye size={17}/></IconAction>}{permitted('edit')&&<IconAction title={row.kind==='Signed opening'?'Edit opening balance':'Edit entry'} onClick={()=>void sourceAction(row,'edit')}><Pencil size={17}/></IconAction>}{permitted('delete')&&<IconAction title={row.kind==='Signed opening'?'Clear opening balance':receiptRow?'Reverse receipt':'Delete entry'} danger onClick={()=>void sourceAction(row,'delete')}><Trash2 size={17}/></IconAction>}</>;
 };
 const moneyCell=(value:unknown)=>new Decimal(String(value??0)).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
 const renderSection=(section:ReportSection)=>ledgerCustomerId&&section.key==='receipts'?<ReceiptBillTable key={section.key} section={section} onView={row=>void view('receipts',row)} onPage={(page,pageSize)=>setPagination(current=>({...current,receipts:{page,pageSize}}))}/>:<section className="panel table-panel" key={section.key} aria-label={ledgerCustomerId?(section.key==='account'?'Account ledger':section.key==='bills'?'Pending bills':undefined):undefined}>{!(ledgerCustomerId&&section.key==='bills')&&<div className={ledgerCustomerId?"ledger-section-header":"settings-content"}>{(!ledgerCustomerId||section.key!=='account')&&<><h3>{section.title}</h3><p>{section.note}</p></>}{Object.keys(section.totals).length>0&&<div className={ledgerCustomerId?"ledger-section-totals":"detail-list"}>{Object.entries(section.totals).map(([key,value])=><div key={key}><span>{labels[key]||key}</span><strong>{value}</strong></div>)}</div>}</div>}<DataTable emptyMessage={ledgerCustomerId&&section.key==='bills'?'No pending bills for adjustment.':undefined} rows={section.rows} columns={section.columns.map(c=>({key:c.key,label:c.money?`${c.label} (PKR)`:c.label,sortable:false,...ledgerCustomerId&&c.money?{className:'ledger-money',render:(row:ReportRow)=><span className={c.key==='increase'?'ledger-increase':c.key==='decrease'?'ledger-decrease':undefined}>{moneyCell(row[c.key])}</span>}:{} }))} pagination={{page:section.page,pageSize:section.pageSize,total:section.total,onChange:(p,s)=>setPagination(current=>({...current,[section.key as FinancialReportSectionKey]:{page:p,pageSize:s}}))}} actions={ledgerCustomerId&&section.key==='account'?accountActions:undefined} onView={['bills','receipts','allocations'].includes(section.key)?row=>void view(section.key,row):undefined}/></section>;
 const drillThrough=<>{previewTransaction&&<SavedTransactionPreview key={previewTransaction} transactionId={previewTransaction} onClose={()=>setPreviewTransaction(null)} onToast={onToast}/>}{paymentAction&&<CustomerPayments key={paymentAction.key} customerId={ledgerCustomerId!} customerName={report?.customer?.name||''} bills={paymentAction.bills} billsReady entryAction={paymentAction} onChange={()=>{setPaymentAction(null);}}/>} <TransactionDetails id={transaction} onClose={()=>setTransaction(null)} onToast={onToast}/>
 <Modal open={!!receipt} title="Authorized receipt details" onClose={()=>setReceipt(null)}>{receipt&&<><div className="detail-list">{[['Receipt',receipt.id],['Date',formatDate(receipt.date)],['Method',receipt.method],['Current state',receipt.state],['Actual amount',receipt.amount],['Unallocated cash',receipt.unallocatedCash]].map(([label,value])=><div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>{receipt.restrictedBills&&<p>Some bill history is outside your permissions.</p>}<h3>Authorized reversals and reconciliations</h3>{receipt.reversals.map((r:any)=><p key={r.id}>{r.reason} · {formatDateTime(r.created_at)}</p>)}</>}</Modal></>;
 if(ledgerCustomerId){
  const tabs=[{id:'account',label:'Ledger'},{id:'advances',label:'Advances'},{id:'receipts',label:'Receipts'},{id:'settlements',label:'Pending bills'}];
  const selectedKeys=ledgerTab==='account'?['account']:ledgerTab==='receipts'?['receipts']:ledgerTab==='settlements'?['bills']:[];
  const selected=report?.sections.filter(section=>selectedKeys.includes(section.key))||[];
  return <div className="ledger-detail-tabs">
   <div className="ledger-summary-row"><div className="ledger-balance-cards">{ledgerBalanceCard}<section className="panel customer-ledger-balance ledger-unsettled-balance" aria-label="Unsettled bills total"><span>Unsettled bills (PKR)</span><strong>{report?.summary.outstandingBills!==undefined?moneyCell(report.summary.outstandingBills):loading?'Loading...':'Unavailable'}</strong></section></div>{ledgerTab!=='advances'&&(<div className="panel ledger-report-toolbar"><div className="ledger-date-filters"><div className="field"><label htmlFor="ledger-from">From date</label><DateInput id="ledger-from" className="input" type="date" value={from} onChange={e=>{setFrom(e.target.value);change('dates');}}/></div><div className="field"><label htmlFor="ledger-to">To date</label><DateInput id="ledger-to" className="input" type="date" value={to} onChange={e=>{setTo(e.target.value);change('dates');}}/></div></div><div className="ledger-export-actions"><button className="icon-button" title="Refresh financial report" aria-label="Refresh financial report" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/></button>{report?.canExport&&<><button className="btn btn-outline" disabled={busy||loading} onClick={()=>void download('pdf')}><Download size={15}/>PDF</button><button className="btn btn-outline" disabled={busy||loading} onClick={()=>void download('xlsx')}><Download size={15}/>Excel</button></>}</div></div>)}</div>
   <div className="panel ledger-tab-toolbar"><div className="workspace-tabs ledger-tabs" role="tablist" aria-label="Customer ledger sections" ref={tabList}>{tabs.map((tab,index)=><button key={tab.id} id={`ledger-tab-${tab.id}`} type="button" role="tab" aria-controls="ledger-tab-panel" aria-selected={ledgerTab===tab.id} tabIndex={ledgerTab===tab.id?0:-1} onClick={()=>setLedgerTab(tab.id)} onKeyDown={event=>{let next=index;if(event.key==='ArrowRight')next=(index+1)%tabs.length;else if(event.key==='ArrowLeft')next=(index+tabs.length-1)%tabs.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=tabs.length-1;else return;event.preventDefault();setLedgerTab(tabs[next].id);tabList.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();}}>{tab.label}</button>)}</div>{canModule('payments','create')&&canModule('transactions')&&canModule('customer-finance')&&<button className="btn btn-primary ledger-adjust-button" onClick={()=>setAdjusting(true)}><SlidersHorizontal size={16}/>Adjust bills</button>}</div>
   <div id="ledger-tab-panel" role="tabpanel" aria-labelledby={`ledger-tab-${ledgerTab}`} className="page-stack">
    {ledgerTab==='advances'?ledgerAdvanceHistory:<>

     {error&&<p className="form-error" role="alert">{error}</p>}{loading&&<p role="status">Loading customer details...</p>}
     {report&&<>
      {selected.length?selected.map(renderSection):<p className="muted">No details available for this section with your current permissions.</p>}
     </>}
    </>}
   </div>
   {adjusting&&<BillAdjustments customerId={ledgerCustomerId} customerName={report?.customer?.name||''} onClose={()=>setAdjusting(false)} onSaved={onToast}/>}
   {drillThrough}
  </div>;
 }
 return <div className="page-stack"><div className="panel settings-content"><div className="form-grid financial-report-filters">
  {!ledgerCustomerId&&<SearchableSelect label="Financial report" value={names[type]} options={Object.values(names)} onChange={value=>{const next=(Object.keys(names) as FinancialReportType[]).find(k=>names[k]===value)!;setType(next);if(next==='account')setFirmId('');change();}}/>}
  {!ledgerCustomerId&&<SearchableSelect label="Report customer" value={options.customers.find(c=>c.id===customerId)?`${options.customers.find(c=>c.id===customerId)!.name} (${customerId})`:'All customers'} options={['All customers',...options.customers.map(c=>`${c.name} (${c.id})`)]} onChange={value=>{setCustomerId(options.customers.find(c=>`${c.name} (${c.id})`===value)?.id||'');change();}}/>}
  {!ledgerCustomerId&&type!=='account'&&<SearchableSelect label="Report firm" value={options.firms.find(f=>f.id===firmId)?`${options.firms.find(f=>f.id===firmId)!.name} (${firmId})`:'All firms / authorized details'} options={['All firms / authorized details',...options.firms.map(f=>`${f.name} (${f.id})`)]} onChange={value=>{setFirmId(options.firms.find(f=>`${f.name} (${f.id})`===value)?.id||'');change('firm');}}/>}
  <div className="field"><label htmlFor="financial-from">From business date</label><DateInput id="financial-from" className="input" type="date" value={from} onChange={e=>{setFrom(e.target.value);change('dates');}}/></div>
  <div className="field"><label htmlFor="financial-to">To business date</label><DateInput id="financial-to" className="input" type="date" value={to} onChange={e=>{setTo(e.target.value);change('dates');}}/></div>
 </div><p>On-demand current records in PKR. Date filters are not historical as-of balances. Outstanding bills have no age cutoff.</p><div className="table-toolbar"><button className="icon-button" title="Refresh financial report" aria-label="Refresh financial report" onClick={()=>setRevision(n=>n+1)}><RefreshCw size={16}/></button>{report?.canExport&&<><button className="btn btn-outline" disabled={busy||loading} onClick={()=>void download('pdf')}><Download size={15}/>Download PDF</button><button className="btn btn-outline" disabled={busy||loading} onClick={()=>void download('xlsx')}><Download size={15}/>Download Excel</button></>}</div></div>
 {error&&<p className="form-error" role="alert">{error}</p>}{loading&&<p>Loading financial report...</p>}{!customerId&&(type==='account'||type==='statement')&&<p>Select a customer to generate this report.</p>}
 {report&&<><div className="panel settings-content"><h3>{report.title}</h3><p>{report.customer?.name||'All customers'} · {report.scope}</p>{report.customer?.address&&<p>{report.customer.address}</p>}<p>{report.summaryLabel}</p><div className="detail-list">{Object.entries(report.summary).map(([key,value])=><div key={key}><span>{labels[key]||key}</span><strong>{value}</strong></div>)}</div>{report.notes.map(note=><p key={note}>{note}</p>)}</div>
 {report.sections.map(renderSection)}</>}
 {drillThrough}
 </div>;
}
