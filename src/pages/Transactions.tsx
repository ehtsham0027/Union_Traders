import {DocumentEditor} from './DocumentEditor';
import {useEffect,useRef,useState} from 'react';
import {FilePlus2,FileUp,RefreshCw} from 'lucide-react';
import {DocumentsPage} from './Documents';
import {PurchaseOrders} from './PurchaseOrders';
import {useSavedState,type BusinessRecord} from '../business';

export function Transactions({firm,onToast}:{firm:string;onToast:(m:string)=>void}){
  const [editorRoute,setEditorRoute]=useState(()=>new URLSearchParams(location.hash.split('?')[1]));
  useEffect(()=>{const sync=()=>setEditorRoute(new URLSearchParams(location.hash.split('?')[1]));window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync);},[]);
  const [tab,setTab]=useSavedState('transaction-tab','transactions');
  const [uploadCommand,setUploadCommand]=useState(0);
  const scroll=useRef<Record<string,number>>({});
  const changeTab=(next:string)=>{scroll.current[tab]=window.scrollY;setTab(next);history.replaceState(null,'',`#/transactions?tab=${next}`);window.dispatchEvent(new HashChangeEvent('hashchange'));requestAnimationFrame(()=>window.scrollTo(0,scroll.current[next]||0));};
  useEffect(()=>{const sync=()=>{const [path,query]=location.hash.split('?');const params=new URLSearchParams(query);const next=params.get('tab')||'transactions';if(['transactions','quotations','purchase-orders'].includes(next))setTab(next);const action=params.get('action');if(action==='new'){if(next==='purchase-orders'){setUploadCommand(v=>v+1);history.replaceState(null,'',`#/transactions?tab=${next}`);}else{location.hash=`/transactions?editor=${next==='quotations'?'quotation':'transaction'}`;}}};sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync);},[]);
  useEffect(()=>{window.dispatchEvent(new Event("business-records-changed"));},[tab]);
  if(editorRoute.has('editor'))return <DocumentEditor key={editorRoute.toString()} kind={editorRoute.get('editor')==='quotation'?'quotation':'transaction'} id={editorRoute.get('id')||undefined} quotationId={editorRoute.get('quotation')||undefined} extractionId={editorRoute.get('source')||undefined} firm={firm} onToast={onToast} onExit={()=>{location.hash=`/transactions?tab=${editorRoute.get('editor')==='quotation'?'quotations':'transactions'}`;}}/>;
  return <div className="transaction-workspace"><div className="workspace-tabs panel" role="tablist" aria-label="Transactions workspace" onKeyDown={e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]'));const index=tabs.indexOf(document.activeElement as HTMLButtonElement);const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:(index+(e.key==='ArrowRight'?1:-1)+tabs.length)%tabs.length;tabs[next].focus();tabs[next].click();}}>{[['transactions','Transactions'],['quotations','Quotations'],['purchase-orders','Purchase Orders']].map(([key,label])=><button key={key} role="tab" tabIndex={tab===key?0:-1} aria-selected={tab===key} aria-controls={`workspace-${key}`} id={`tab-${key}`} onClick={()=>changeTab(key)}>{label}</button>)}</div>
    <section hidden={tab!=='transactions'} role="tabpanel" id="workspace-transactions" aria-labelledby="tab-transactions"><DocumentsPage page="bills" firm={firm} onToast={onToast} transactionMode onNewTransaction={()=>{location.hash="/transactions?editor=transaction";}}/></section>
    <section hidden={tab!=='quotations'} role="tabpanel" id="workspace-quotations" aria-labelledby="tab-quotations"><DocumentsPage page="quotations" firm={firm} onToast={onToast}/></section>
    <section hidden={tab!=='purchase-orders'} role="tabpanel" id="workspace-purchase-orders" aria-labelledby="tab-purchase-orders"><PurchaseOrders firm={firm} onToast={onToast} uploadCommand={uploadCommand}/></section>
  </div>;
}
