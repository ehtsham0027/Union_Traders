import {formatDate,formatDateTime} from '../../server/src/shared/date-display';
import {DateInput} from './DateInput';
import {useEffect,useMemo,useRef,useState} from 'react';
import {Decimal} from 'decimal.js';
import {Ban,Plus,Trash2} from 'lucide-react';
import {businessRequest,today,useWorkspace} from '../business';
import {DataTable,IconAction} from './DataTable';
import {Modal} from './Modal';
import {planPayment} from '../../server/src/shared/payment-allocation';

type Deduction={id:string;category:string;amount:string;remarks:string};
type Allocation={id:string;transaction_id:string;kind:string;amount:string;cancelled_at:string|null;deduction_id:string|null;reversal_id:string|null};
type Receipt={id:string;customerId:string;date:string;method:string;amount:string;chequeDetails:string;remarks:string;selectedBills:string[];deductions:Deduction[];allocations:Allocation[];version:number;state:string;unallocatedCash:string;restrictedBills:boolean;reversals:{id:string;reason:string;created_at:string;before_values:string;after_values:string}[];clientRequestId?:string};
type Bill={id:string;billId:string;date:string;firm:string;billTotal:string;outstandingAmount:string};

export function CustomerPayments({customerId,customerName,bills,billsReady,onChange,entryAction}:{customerId:string;customerName:string;bills:Bill[];billsReady:boolean;onChange:()=>void;entryAction?:{id:string;action:'edit'|'delete'}}){
 const {canModule,loading:accessLoading}=useWorkspace(true);
 const requested=useRef(false);
 const [rows,setRows]=useState<Receipt[]>([]),[form,setForm]=useState<Receipt|null>(null),[view,setView]=useState<Receipt|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const load=()=>businessRequest(`payments?customerId=${encodeURIComponent(customerId)}`,undefined,'GET').then(r=>setRows(r.records)).catch(e=>setError(e.message));
 useEffect(()=>{void load();window.addEventListener('business-records-changed',load);return()=>window.removeEventListener('business-records-changed',load);},[customerId]);
 const preview=useMemo(()=>{
  if(!form)return null;
  try{
   if(!/^\d+(\.\d{1,2})?$/.test(form.amount)||form.deductions.some(d=>!/^\d+(\.\d{1,2})?$/.test(d.amount)||new Decimal(d.amount).lte(0)))return {error:'Enter valid cash and positive deduction amounts.'};
   const selected=bills.filter(b=>form.selectedBills.includes(b.id)).map(b=>({...b,outstandingAmount:form.allocations.filter(a=>!a.cancelled_at&&a.transaction_id===b.id).reduce((s,a)=>s.add(a.amount),new Decimal(b.outstandingAmount)).toFixed(2)}));
   return {plan:planPayment(selected,form.amount,form.deductions)};
  }catch(e){return {error:(e as Error).message};}
 },[form,bills]);
 const save=async()=>{if(!form||busy)return;setBusy(true);setError('');try{const result=await businessRequest(form.id?`payments/${form.id}`:'payments',form,form.id?'PATCH':'POST');setForm(null);setView(result.record);onChange();}catch(e){setError((e as Error).message);}finally{setBusy(false);}};
 const edit=(r:Receipt)=>{
  setError('');
  const deductions=r.deductions.map(d=>({...d,amount:r.allocations.filter(a=>!a.cancelled_at&&a.deduction_id===d.id).reduce((sum,a)=>sum.add(a.amount),new Decimal(0)).toFixed(2)})).filter(d=>new Decimal(d.amount).gt(0));
  setForm({...r,selectedBills:r.selectedBills.filter(id=>bills.some(b=>b.id===id)),deductions});
 };
 const reverse=async(r:Receipt,dishonour=false)=>{
  if(busy||!window.confirm(dishonour?'Dishonour this cheque and reverse its entire settlement, including deductions?':'Reverse this receipt and all its allocations?'))return;
  setBusy(true);setError('');try{await businessRequest(`payments/${r.id}${dishonour?'/dishonour':''}`,{version:r.version},dishonour?'POST':'DELETE');setView(null);onChange();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 useEffect(()=>{
  if(!entryAction||accessLoading||requested.current)return;requested.current=true;
  void businessRequest(`payments/${encodeURIComponent(entryAction.id)}`,undefined,'GET').then(({record})=>{
   if(record.customerId!==customerId||record.state!=='Active'||record.restrictedBills)throw new Error('This receipt cannot be changed from this ledger.');
   if(entryAction.action==='edit'){if(!canModule('payments','edit'))throw new Error('Payments Edit permission is required.');edit(record);}
   else {if(!canModule('payments','delete'))throw new Error('Payments Delete permission is required.');void reverse(record);}
  }).catch(e=>setError(e.message));
 },[entryAction,accessLoading]);
 return <section><div hidden={!!entryAction}><div className="page-title-row"><h3>Payment Received &amp; Bill Adjustment</h3>{canModule('payments','create')&&<button className="btn btn-primary" onClick={()=>{setError('');setForm({id:'',customerId,date:today(),method:'Cash',amount:'0.00',chequeDetails:'',remarks:'',selectedBills:[],deductions:[],allocations:[],version:1,state:'Active',unallocatedCash:'0.00',restrictedBills:false,reversals:[],clientRequestId:crypto.randomUUID()});}}><Plus size={16}/>Receive payment / adjustment</button>}</div>{error&&!form&&<p className="form-error" role="alert">{error}</p>}
 <DataTable rows={rows} columns={[{key:'date',label:'Date'},{key:'method',label:'Method'},{key:'amount',label:'Money received (PKR)'},{key:'unallocatedCash',label:'Unallocated cash (PKR)'},{key:'state',label:'Status'}]} onView={setView} onEdit={edit} onDelete={r=>void reverse(r)} deleteTitle="Reverse payment" allowed={(r,a)=>!busy&&r.state==='Active'&&!r.restrictedBills&&(a!=='edit'||!r.selectedBills.length||billsReady)&&canModule('payments',a)} actions={r=>r.method==='Cheque'&&r.state==='Active'&&!r.restrictedBills&&canModule('payments','delete')&&<IconAction title="Dishonour cheque" danger onClick={()=>void reverse(r,true)}><Ban size={15}/></IconAction>}/>
 </div>{entryAction&&error&&!form&&<p className="form-error" role="alert">{error}</p>}
 <Modal open={!!form} size="xl" title={form?.id?'Edit payment / adjustment':'Payment Received & Bill Adjustment'} dismissible={!busy} onClose={()=>{if(window.confirm('Discard unsaved payment changes?'))setForm(null);}} footer={<button className="btn btn-primary" disabled={busy||!!preview?.error} onClick={()=>void save()}>{busy?'Saving…':'Save payment / adjustment'}</button>}>
 {form&&<form className="form-grid" onSubmit={e=>{e.preventDefault();void save();}}>{error&&<p className="form-error full-span" role="alert">{error}</p>}
 <p className="full-span">PKR · Save immediately updates balances.</p>
 {form.id&&<p className="full-span">This edit starts with active deduction amounts and available bills. Cancelled amounts and previous selections remain in history.</p>}
 <div className="field full-span"><label htmlFor="payment-customer">Customer</label><input id="payment-customer" className="input" readOnly value={`${customerName} (${customerId})`}/></div>
 <div className="field"><label htmlFor="payment-date">Payment date</label><DateInput id="payment-date" className="input" type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></div>
 <div className="field"><label htmlFor="payment-method">Payment method</label><select id="payment-method" className="input" value={form.method} onChange={e=>setForm({...form,method:e.target.value})}>{['Cash','Cheque','Bank','Other'].map(m=><option key={m}>{m}</option>)}</select></div>
 <div className="field"><label htmlFor="payment-amount">Actual money received (PKR)</label><input id="payment-amount" className="input" inputMode="decimal" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></div>
 {form.method==='Cheque'&&<div className="field"><label htmlFor="payment-cheque">Cheque details (optional)</label><input id="payment-cheque" className="input" maxLength={2000} value={form.chequeDetails} onChange={e=>setForm({...form,chequeDetails:e.target.value})}/></div>}
 <div className="field full-span"><label htmlFor="payment-remarks">Payment remarks</label><textarea id="payment-remarks" className="input" maxLength={4000} value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})}/></div>
 <fieldset className="full-span"><legend>Selected bills</legend><p>Select zero or more bills. Only selected bills receive allocations, oldest bill date first. Deductions apply before cash.</p>{!canModule('transactions')&&<p>Transactions View and firm Read are required to select bills. You can still record unallocated money.</p>}
 <div className="table-scroll"><table className="data-table"><thead><tr><th>Select</th><th>Bill / firm</th><th>Date</th><th>Original total</th><th>Current outstanding</th><th>After this save</th></tr></thead><tbody>{bills.filter(b=>new Decimal(b.outstandingAmount).gt(0)||form.selectedBills.includes(b.id)).map(b=><tr key={b.id}><td><input type="checkbox" aria-label={`Select bill ${b.billId}`} checked={form.selectedBills.includes(b.id)} onChange={e=>setForm({...form,selectedBills:e.target.checked?[...form.selectedBills,b.id]:form.selectedBills.filter(id=>id!==b.id)})}/></td><td>{b.billId} · {b.firm}</td><td>{formatDate(b.date)}</td><td>{b.billTotal}</td><td>{b.outstandingAmount}</td><td>{preview?.plan?.bills.find(row=>row.id===b.id)?.resultingOutstanding||'—'}</td></tr>)}</tbody></table></div></fieldset>
 <fieldset className="full-span"><legend>Deductions</legend>{form.deductions.map((d,index)=><div className="form-grid" key={d.id}><div className="field"><label htmlFor={`deduction-category-${d.id}`}>Deduction {index+1} category</label><input id={`deduction-category-${d.id}`} className="input" required maxLength={120} value={d.category} onChange={e=>setForm({...form,deductions:form.deductions.map(row=>row.id===d.id?{...row,category:e.target.value}:row)})}/></div><div className="field"><label htmlFor={`deduction-amount-${d.id}`}>Deduction {index+1} amount</label><input id={`deduction-amount-${d.id}`} className="input" inputMode="decimal" required value={d.amount} onChange={e=>setForm({...form,deductions:form.deductions.map(row=>row.id===d.id?{...row,amount:e.target.value}:row)})}/></div><div className="field"><label htmlFor={`deduction-remarks-${d.id}`}>Deduction {index+1} remarks</label><input id={`deduction-remarks-${d.id}`} className="input" maxLength={2000} value={d.remarks} onChange={e=>setForm({...form,deductions:form.deductions.map(row=>row.id===d.id?{...row,remarks:e.target.value}:row)})}/></div><IconAction title={`Remove deduction ${index+1}`} onClick={()=>setForm({...form,deductions:form.deductions.filter(row=>row.id!==d.id)})}><Trash2 size={15}/></IconAction></div>)}<button type="button" className="btn btn-outline" onClick={()=>setForm({...form,deductions:[...form.deductions,{id:crypto.randomUUID(),category:'',amount:'',remarks:''}]})}>Add deduction</button></fieldset>
 {preview?.error?<p className="form-error full-span" role="alert">{preview.error}</p>:<p className="full-span">Unallocated actual cash after Save: PKR {preview?.plan?.unallocatedCash||'0.00'}. Final allocations are validated against current balances when saved.</p>}</form>}
 </Modal>
 <Modal open={!!view} size="xl" title="Payment and adjustment history" onClose={()=>setView(null)}>{view&&<><div className="detail-list">{[['Receipt',view.id],['Date',formatDate(view.date)],['Method',view.method],['Actual money received',view.amount],['Unallocated cash',view.unallocatedCash],['Status',view.state],['Cheque details',view.chequeDetails],['Remarks',view.remarks]].map(([label,value])=><div key={label}><span>{label}</span><strong>{value||'—'}</strong></div>)}</div>{view.restrictedBills&&<p>Bill details outside your permissions are withheld.</p>}<h3>Deductions</h3>{view.deductions.map(d=><p key={d.id}>{d.category} · PKR {d.amount} · {d.remarks}</p>)}<h3>Allocation history</h3><div className="table-scroll"><table className="data-table"><thead><tr><th>Bill</th><th>Kind</th><th>Category / remarks</th><th>PKR</th><th>State</th><th>Reversal link</th></tr></thead><tbody>{view.allocations.map(a=><tr key={a.id}><td>{bills.find(b=>b.id===a.transaction_id)?.billId||a.transaction_id}</td><td>{a.kind}</td><td>{a.kind==='Deduction'?(()=>{const all=[...view.deductions,...view.reversals.flatMap(r=>JSON.parse(r.before_values).deductions||[])];const d=all.find((d:Deduction)=>d.id===a.deduction_id);return d?`${d.category}${d.remarks?' / '+d.remarks:''}`:'Deduction';})():'-'}</td><td>{a.amount}</td><td>{a.cancelled_at?'Cancelled':'Active'}</td><td>{a.reversal_id||'—'}</td></tr>)}</tbody></table></div><h3>Reversals and reconciliation</h3>{view.reversals.map(r=>{const before=JSON.parse(r.before_values),previous=before.receipt;return <details key={r.id}><summary>{r.reason} / {formatDateTime(r.created_at)} / {r.id}</summary>{previous&&<p>Previous receipt: {formatDate(String(previous.entry_date).slice(0,10))} / {previous.method} / PKR {previous.amount}</p>}{(before.deductions||[]).filter((d:{receipt_version:number})=>d.receipt_version===previous?.revision).map((d:Deduction)=><p key={d.id}>{d.category} / PKR {d.amount} / {d.remarks}</p>)}</details>;})}</>}</Modal>
 </section>;
}
