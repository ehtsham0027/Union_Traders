import {DateInput} from '../components/DateInput';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Decimal} from 'decimal.js';
import {ArrowLeft,Plus} from 'lucide-react';
import {businessRequest,today,useWorkspace} from '../business';
import {DataTable} from '../components/DataTable';
import {Modal} from '../components/Modal';
import {AutocompleteSelect} from '../components/AutocompleteSelect';
import {FinancialReports} from '../components/FinancialReports';
import type {ReportRow} from '../../server/src/shared/financial-reports';

type Advance={id:string;customerId:string;customer:string;date:string;amount:string;remarks:string;version:number;clientRequestId?:string};
type Balance={id:string;customer:string;accountBalance:string};

function AccountBalance({amount}:{amount:string}){
 const value=new Decimal(amount),negative=value.isNegative()&&!value.isZero();
 const formatted=value.abs().toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g,',');
 return <div className="advance-account-balance"><strong className={value.isZero()?'balance-zero':negative?'balance-negative':'balance-positive'} aria-label={`${value.isZero()?'Settled':negative?'You owe customer':'Customer owes you'}: PKR ${formatted}`}>{value.isZero()?'':negative?'-':'+'}{formatted}</strong>{negative&&<small>You owe customer</small>}</div>;
}

export function Advances({onToast}:{onToast:(message:string)=>void}){
 const {canModule,loading}=useWorkspace(true),canFinance=canModule('customer-finance'),canView=canModule('advances');
 const [rows,setRows]=useState<Advance[]>([]),[balances,setBalances]=useState<Balance[]>([]),[customers,setCustomers]=useState<{id:string;name:string}[]>([]);
 const [filter,setFilter]=useState(()=>new URLSearchParams(location.hash.split('?')[1]).get('customerId')||'');
 const [form,setForm]=useState<Advance|null>(null),[ledgerId,setLedgerId]=useState(()=>{const params=new URLSearchParams(location.hash.split('?')[1]);return params.get('view')==='ledger'?params.get('customerId')||'':'';}),[busy,setBusy]=useState(false),[refreshing,setRefreshing]=useState(true),[error,setError]=useState('');
 const generation=useRef(0);
 useEffect(()=>{const sync=()=>{const params=new URLSearchParams(location.hash.split('?')[1]);setLedgerId(params.get('view')==='ledger'?params.get('customerId')||'':'');};window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync);},[]);
 useEffect(()=>{window.scrollTo(0,0);},[ledgerId]);
 const load=useCallback(async()=>{
  const request=++generation.current;setRefreshing(true);
  try{
   const [advances,summary,options]=await Promise.all([businessRequest('advances',undefined,'GET'),canFinance?businessRequest('advances/balances',undefined,'GET'):Promise.resolve({records:[]}),businessRequest('advances/customers',undefined,'GET')]);
   if(request===generation.current){setRows(advances.records);setBalances(summary.records);setCustomers(options.customers);setError('');}
  }catch(e){if(request===generation.current){setRows([]);setBalances([]);setError((e as Error).message);}}
  finally{if(request===generation.current)setRefreshing(false);}
 },[canFinance]);
 useEffect(()=>{if(loading||!canView)return;void load();const changed=()=>{void load();};window.addEventListener('business-records-changed',changed);return()=>{generation.current++;window.removeEventListener('business-records-changed',changed);};},[loading,canView,load]);
 const save=async()=>{
  if(!form||busy)return;if(!form.customerId){setError('Select a customer from the suggestions.');return;}
  setBusy(true);setError('');
  try{await businessRequest(form.id?`advances/${form.id}`:'advances',form,form.id?'PATCH':'POST');setForm(null);await load();onToast('Advance saved. Customer balance updated.');}
  catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const edit=(row:Advance)=>{setError('');setForm({...row});};
 const remove=async(row:Advance)=>{if(!window.confirm('Delete this advance and reverse its account effect?'))return;try{await businessRequest(`advances/${row.id}`,{version:row.version},'DELETE');await load();onToast('Advance deleted. Customer balance updated.');}catch(e){setError((e as Error).message);}};
 const [opening,setOpening]=useState<{openingBalance:string;openingBalanceDate:string;openingVersion:number;recordVersion:number}|null>(null);
 const accountAction=async(row:ReportRow,action:'edit'|'delete')=>{
  if(row.kind==='Advance'){
   const advance=rows.find(entry=>entry.id===row.id&&entry.customerId===ledgerId);
   if(!advance){setError('Entry changed. Refresh the ledger before trying again.');return;}
   if(action==='edit')edit(advance);else await remove(advance);return;
  }
  if(row.kind!=='Signed opening')return;
  try{
   const [result,record]=await Promise.all([businessRequest(`customers/${ledgerId}/finance`,undefined,'GET'),businessRequest(`records/${ledgerId}`,undefined,'GET')]);
   const next={openingBalance:result.finance.openingBalance,openingBalanceDate:result.finance.openingBalanceDate||today(),openingVersion:result.finance.openingVersion,recordVersion:record.record.version||1};
   if(action==='edit')setOpening(next);
   else if(window.confirm('Clear this opening balance to zero? Its audit history will be retained.')){await businessRequest(`records/${ledgerId}`,{openingBalance:'0.00',openingBalanceDate:next.openingBalanceDate,openingVersion:next.openingVersion,version:next.recordVersion},'PATCH');await load();onToast('Opening balance cleared.');}
  }catch(e){setError((e as Error).message);}
 };
 const saveOpening=async()=>{
  if(!opening||busy)return;setBusy(true);setError('');
  try{await businessRequest(`records/${ledgerId}`,{openingBalance:opening.openingBalance,openingBalanceDate:opening.openingBalanceDate,openingVersion:opening.openingVersion,version:opening.recordVersion},'PATCH');setOpening(null);await load();onToast('Opening balance updated.');}catch(e){setError((e as Error).message);}finally{setBusy(false);}
 };
 const advanceColumns=[{key:'date',label:'Date'},{key:'customer',label:'Customer'},{key:'amount',label:'Amount (PKR)'},{key:'remarks',label:'Remarks'}];
 const historyRows=rows.filter(row=>row.customerId===ledgerId);
 const ledger=balances.find(row=>row.id===ledgerId);
 const balanceCard=ledger&&<section className="panel customer-ledger-balance" aria-label="Current customer balance"><span>Final balance (PKR)</span><AccountBalance amount={ledger.accountBalance}/></section>;
 const add=()=>{setError('');setForm({id:'',customerId:ledgerId||filter,customer:'',date:today(),amount:'',remarks:'',version:1,clientRequestId:crypto.randomUUID()});};
 if(loading)return <p>Loading access...</p>;
 if(!canView)return <p role="alert">You do not have permission to view advances.</p>;
 return <div className={`page-stack${ledgerId?' customer-ledger':''}`}>
  {ledgerId?<div className="customer-ledger-header"><h2>{ledger?.customer||(refreshing?'Loading customer...':'Customer')}</h2><div className="customer-ledger-actions"><a className="btn btn-outline" href={`#/advances${filter?'?customerId='+encodeURIComponent(filter):''}`}><ArrowLeft size={16}/>Back to balances</a>{canModule('advances','create')&&<button className="btn btn-primary" onClick={add}><Plus size={17}/>Add advance</button>}</div></div>:<div className="page-title-row"><div className="field advances-customer-filter"><label htmlFor="advance-customer-filter">Customer</label><select id="advance-customer-filter" className="input" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All customers</option>{customers.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></div>{canModule('advances','create')&&<button className="btn btn-primary" onClick={add}><Plus size={17}/>Add advance</button>}</div>}
  {error&&<div className="form-error" role="alert">{error}</div>}
  {ledgerId?(canFinance?<>
   {!canModule('reports')&&balanceCard}
   {!refreshing&&!ledger&&!error&&<p role="alert">Customer not found.</p>}
   {ledger&&canModule('reports')&&<FinancialReports key={ledgerId} ledgerCustomerId={ledgerId} ledgerBalanceCard={balanceCard} ledgerAccountActions={{allowed:(row,action)=>row.kind==='Advance'?canModule('advances',action):row.kind==='Signed opening'&&canModule('customers','edit')&&canModule('customer-finance','edit'),run:(row,action)=>void accountAction(row,action)}} ledgerAdvanceHistory={<section className="panel table-panel" aria-label="Advance history"><div className="ledger-section-header"><h3>Advance history</h3></div><DataTable loading={refreshing} rows={historyRows} columns={advanceColumns} allowed={(_row,action)=>canModule('advances',action)} onEdit={edit} onDelete={row=>void remove(row)} emptyMessage="No active advances for this customer."/></section>} onToast={onToast}/>}
   {ledger&&!canModule('reports')&&<><p className="muted">Reports View permission is required for the complete statement. Your authorized advance history is shown below.</p><section className="panel table-panel" aria-label="Advance history"><div className="ledger-section-header"><h3>Advance history</h3></div><DataTable loading={refreshing} rows={historyRows} columns={advanceColumns} allowed={(_row,action)=>canModule('advances',action)} onEdit={edit} onDelete={row=>void remove(row)} emptyMessage="No active advances for this customer."/></section></>}
  </>:<p role="alert">Customer Finance View permission is required to view this customer ledger.</p>):<div className="panel table-panel">{canFinance?<DataTable loading={refreshing} rows={balances.filter(row=>(!filter||row.id===filter)&&(!!filter||row.accountBalance!=='0.00'))} columns={[{key:'customer',label:'Customer'},{key:'accountBalance',label:'Final balance (PKR)',render:row=><AccountBalance amount={row.accountBalance}/>}]} onView={row=>{location.hash=`/advances?view=ledger&customerId=${encodeURIComponent(row.id)}`;}} emptyMessage="No customer balances outstanding."/>:<><p className="muted">Customer Finance View permission is required to see final balances.</p><DataTable loading={refreshing} rows={rows.filter(row=>!filter||row.customerId===filter)} columns={advanceColumns} allowed={(_row,action)=>canModule('advances',action)} onEdit={edit} onDelete={row=>void remove(row)}/></>}</div>}
  <Modal open={!!opening} title="Edit opening balance" onClose={()=>{if(!busy)setOpening(null);}} footer={<button className="btn btn-primary" disabled={busy} onClick={()=>void saveOpening()}>Save opening balance</button>}>{opening&&<div className="form-grid"><div className="field"><label htmlFor="ledger-opening-amount">Opening balance (PKR)</label><input id="ledger-opening-amount" className="input" inputMode="decimal" value={opening.openingBalance} onChange={event=>setOpening({...opening,openingBalance:event.target.value})}/></div><div className="field"><label htmlFor="ledger-opening-date">Opening date</label><DateInput id="ledger-opening-date" className="input" type="date" value={opening.openingBalanceDate} onChange={event=>setOpening({...opening,openingBalanceDate:event.target.value})}/></div>{error&&<p role="alert" className="form-error">{error}</p>}</div>}</Modal>
  <Modal open={!!form} onClose={()=>{if(!busy&&window.confirm('Discard unsaved advance changes?'))setForm(null);}} title={form?.id?'Edit advance':'Add advance'} footer={<button className="btn btn-primary" disabled={busy} onClick={()=>void save()}>{busy?'Saving...':'Save advance'}</button>}>
   {form&&<form className="form-grid" onSubmit={e=>{e.preventDefault();void save();}}><div className="full-span"><AutocompleteSelect id="advance-customer" label="Customer" value={form.customerId} options={customers} placeholder="Select or type customer name" required disabled={busy} onChange={customerId=>setForm(prev=>prev?{...prev,customerId}:prev)}/></div><div className="field"><label htmlFor="advance-date">Date</label><DateInput id="advance-date" className="input" type="date" required value={form.date} onChange={e=>setForm({...form,date:e.target.value})}/></div><div className="field"><label htmlFor="advance-amount">Amount (PKR)</label><input id="advance-amount" className="input" type="number" min="0.01" step="0.01" required value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})}/></div><div className="field full-span"><label htmlFor="advance-remarks">Remarks</label><textarea id="advance-remarks" className="input" maxLength={4000} value={form.remarks} onChange={e=>setForm({...form,remarks:e.target.value})}/></div>{error&&<div className="form-error full-span" role="alert">{error}</div>}</form>}
  </Modal>
 </div>;
}
