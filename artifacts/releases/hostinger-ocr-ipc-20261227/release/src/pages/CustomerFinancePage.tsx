import {SearchableSelect} from '../components/SearchableSelect';
import {useEffect,useState} from 'react';
import {businessRequest,useWorkspace} from '../business';
import {CustomerFinance} from '../components/CustomerFinance';
export function CustomerFinancePage(){
 const {canModule,loading}=useWorkspace(true);const [customers,setCustomers]=useState<{id:string;name:string}[]>([]),[id,setId]=useState(''),[error,setError]=useState('');
 useEffect(()=>{if(!canModule('customer-finance'))return;void businessRequest('customer-finance/customers',undefined,'GET').then(r=>setCustomers(r.customers)).catch(e=>setError(e.message));},[loading]);
 if(loading)return <p>Loading access…</p>;if(!canModule('customer-finance'))return <p role="alert">Customer Finance View permission is required.</p>;
 return <div className="page-stack"><p>Combined customer balances across all firms. Accounting currency: PKR.</p>{error&&<div role="alert" className="form-error">{error}</div>}<div className="panel settings-content"><SearchableSelect label="Customer" value={customers.find(c=>c.id===id)?`${customers.find(c=>c.id===id)!.name} (${id})`:''} options={customers.map(c=>`${c.name} (${c.id})`)} onChange={value=>setId(customers.find(c=>`${c.name} (${c.id})`===value)?.id||'')}/>{id&&<CustomerFinance key={id} customerId={id}/>}</div></div>;
}
