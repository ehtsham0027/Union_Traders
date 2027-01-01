import {Fragment,useEffect,useMemo,useState} from 'react';
import {Decimal} from 'decimal.js';
import {businessRequest,today} from '../business';
import {calculateSectionedBillAdjustment,type AdjustmentBill} from '../../server/src/shared/bill-adjustment';
import {Modal} from './Modal';
import {DateInput} from './DateInput';
import {formatDate} from '../../server/src/shared/date-display';

type Selected=AdjustmentBill&{commissionRate:string};
const money=(value:string)=>new Decimal(value).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
const columns=[['amountWithoutGst','Without GST/PST'],['gst','GST / PST'],['gross','Gross'],['gstDeduction','GST / PST adjustment'],['incomeTax','Income tax'],['commissionRate','Commission %'],['commission','Commission'],['net','Net to settle']] as const;
const billValues=(bill:AdjustmentBill,rate:string)=>{const result=calculateSectionedBillAdjustment(bill.sections,rate);return {...result.totals,commissionRate:rate,gstDeduction:result.totals.gst,rows:result.rows};};
export function BillAdjustments({customerId,customerName,onClose,onSaved}:{customerId:string;customerName:string;onClose:()=>void;onSaved:(message:string)=>void}){
 const [bills,setBills]=useState<AdjustmentBill[]>([]),[total,setTotal]=useState(0),[page,setPage]=useState(1),[loading,setLoading]=useState(true),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [selected,setSelected]=useState<Record<string,Selected>>({}),[rates,setRates]=useState<Record<string,string>>({}),[defaultRate,setDefaultRate]=useState<string|null>(null);
 const [date,setDate]=useState(today()),[method,setMethod]=useState('Cash'),[chequeDetails,setChequeDetails]=useState(''),[remarks,setRemarks]=useState('');
 const [requestId]=useState(()=>crypto.randomUUID());
 useEffect(()=>{let live=true;setLoading(true);setError('');businessRequest(`customer-finance/${encodeURIComponent(customerId)}/bill-adjustments?page=${page}&pageSize=25`,undefined,'GET').then(r=>{if(live){setBills(r.bills);setTotal(r.total);setDefaultRate(current=>current??r.defaultCommissionRate??'0');}}).catch(e=>{if(live)setError(e.message);}).finally(()=>{if(live)setLoading(false);});return()=>{live=false;};},[customerId,page]);
 const preview=useMemo(()=>{
  try{const rows=Object.values(selected).map(b=>billValues(b,b.commissionRate));return {totals:Object.fromEntries(columns.filter(([key])=>key!=='commissionRate').map(([key])=>[key,rows.reduce((sum,row)=>sum.add(row[key]),new Decimal(0)).toFixed(2)])),error:''};}catch(e){return {totals:null,error:(e as Error).message};}
 },[selected]);
 const rateFor=(bill:AdjustmentBill)=>rates[bill.id]??defaultRate??'0';
 const toggleBill=(bill:AdjustmentBill,checked?:boolean)=>{
  if(busy||bill.partlySettled)return;
  setSelected(current=>{const next={...current},include=checked??!current[bill.id];if(!include)delete next[bill.id];else if(Object.keys(current).length<50)next[bill.id]={...bill,commissionRate:rateFor(bill)};return next;});
 };
 const save=async()=>{
  if(busy||loading||preview.error||!Object.keys(selected).length)return;
  setBusy(true);setError('');
  try{const result=await businessRequest('payments/bill-adjustments',{customerId,date,method,chequeDetails,remarks,clientRequestId:requestId,bills:Object.values(selected).map(({id,version,amountWithoutGst,gst,gross,commissionRate,sections})=>({id,version,amountWithoutGst,gst,gross,commissionRate,sections}))});onSaved(`${result.receipts.length} bill settlement(s) saved.`);onClose();}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 return <Modal open size="xl" className="bill-adjustments-modal" title="Adjust bills" subtitle={customerName} dismissible={!busy} onClose={onClose} footer={<><span className="muted">{Object.keys(selected).length} selected · Net PKR {preview.totals?money(preview.totals.net):'—'}</span><button className="btn btn-outline" disabled={busy} onClick={onClose}>Cancel</button><button className="btn btn-primary" disabled={busy||loading||!!preview.error||!Object.keys(selected).length} onClick={()=>void save()}>{busy?'Saving...':'Save settlement'}</button></>}>
  <div className={`form-grid bill-adjustment-fields${method==='Cheque'?' has-cheque':''}`}><div className="field"><label htmlFor="adjustment-date">Settlement date</label><DateInput id="adjustment-date" className="input" type="date" value={date} disabled={busy} onChange={e=>setDate(e.target.value)}/></div><div className="field"><label htmlFor="adjustment-method">Payment method</label><select id="adjustment-method" className="input" value={method} disabled={busy} onChange={e=>setMethod(e.target.value)}>{['Cash','Bank','Cheque','Other'].map(m=><option key={m}>{m}</option>)}</select></div>{method==='Cheque'&&<div className="field"><label htmlFor="adjustment-cheque">Cheque details</label><input id="adjustment-cheque" className="input" maxLength={2000} value={chequeDetails} disabled={busy} onChange={e=>setChequeDetails(e.target.value)}/></div>}<div className="field"><label htmlFor="adjustment-remarks">Remarks</label><input id="adjustment-remarks" className="input" maxLength={4000} value={remarks} disabled={busy} onChange={e=>setRemarks(e.target.value)}/></div></div>
  {(error||preview.error)&&<p className="form-error" role="alert">{error||preview.error}</p>}
  <div className="table-scroll"><table className="data-table bill-adjustment-table"><caption>Bills (PKR)</caption><colgroup><col style={{width:64}}/><col style={{width:'20%'}}/><col style={{width:100}}/>{columns.map(([key])=><col key={key}/>)}</colgroup><thead><tr><th>Select</th><th>Bill no. / date</th><th>Section</th>{columns.map(([key,label])=><th key={key}>{label}</th>)}</tr></thead><tbody>{loading?<tr><td colSpan={11}>Loading bills...</td></tr>:bills.length?bills.map(b=>{
   let values:ReturnType<typeof billValues>|undefined;try{values=billValues(b,rateFor(b));}catch{/* Selected invalid rates are reported above. */}
   const disabled=busy||b.partlySettled||!selected[b.id]&&Object.keys(selected).length>=50;
   const count=b.sections.length;
   return <Fragment key={b.id}>{b.sections.map((part,index)=>{
    const row=values?.rows[index],works=part.section==='works';
    return <tr key={part.section} data-bill-id={b.id} data-section={part.section} className={`bill-adjustment-row${selected[b.id]?' is-selected':''}${disabled?' is-disabled':''}`} aria-selected={!!selected[b.id]} tabIndex={disabled?-1:0} onClick={event=>{if(!(event.target as HTMLElement).closest('input,button,select,textarea,a,label'))toggleBill(b);}} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key===' '||event.key==='Enter')){event.preventDefault();toggleBill(b);}}}>
    {index===0&&<><td rowSpan={count}><input type="checkbox" aria-label={`Select bill ${b.billNo}`} checked={!!selected[b.id]} disabled={disabled} onChange={e=>toggleBill(b,e.target.checked)}/></td>
    <td rowSpan={count}><div className="bill-adjustment-identity"><strong>{b.billNo}</strong><span>{formatDate(b.date)}</span></div><small>{b.firm}</small>{b.partlySettled&&<small>Partly settled: use the existing payment editor. Outstanding {money(b.outstanding)}.</small>}</td></>}
    <td><strong>{works?'Works / Labor':'Items'}</strong><small>{works?'PST':'GST'}</small></td>
    {columns.map(([key])=>key==='commissionRate'?(index===0&&<td key={key} rowSpan={count} className="bill-adjustment-number"><input className="input" aria-label={`Commission percent for ${b.billNo}`} inputMode="decimal" maxLength={30} value={rateFor(b)} disabled={busy||b.partlySettled} onChange={e=>{const value=e.target.value;setRates(current=>({...current,[b.id]:value}));setSelected(current=>current[b.id]?{...current,[b.id]:{...current[b.id],commissionRate:value}}:current);}}/></td>):<td key={key} className="bill-adjustment-number">{row?money(key==='gstDeduction'?row.gst:row[key]):'\u2014'}{key==='incomeTax'&&<small>{part.incomeTaxRate}%</small>}</td>)}
   </tr>;
   })}</Fragment>;
  }):<tr><td colSpan={11}>No unsettled bills available.</td></tr>}</tbody><tfoot><tr><th colSpan={3}>Selected totals</th>{columns.map(([key])=><td key={key} className="bill-adjustment-number">{key==='commissionRate'?'':preview.totals?money(preview.totals[key]):'\u2014'}</td>)}</tr></tfoot></table></div>
  <div className="table-pagination"><button className="btn btn-outline" disabled={busy||loading||page===1} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page} / {Math.max(1,Math.ceil(total/25))} · {total} bills</span><button className="btn btn-outline" disabled={busy||loading||page*25>=total} onClick={()=>setPage(p=>p+1)}>Next</button></div>
 </Modal>;
}
