import {formatDateTime} from '../../server/src/shared/date-display';
import {useEffect,useState} from "react";
import { ArrowRight, ClipboardList, FileText, Receipt, Truck, UploadCloud, Users } from "lucide-react";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { businessRequest,useWorkspace } from "../business";
import type { DocumentRow, PageKey } from "../types";

export function Dashboard({ firm, onNavigate, onToast }: { firm: string; onNavigate: (page: PageKey) => void; onToast: (message: string) => void }) {
  const { active, error, loading, formatAmount, formatTotals, metrics,canModule } = useWorkspace("summary");
  const [activity,setActivity]=useState<any[]>([]);useEffect(()=>{if(!canModule("audit"))return;void businessRequest("activity",undefined,"GET").then(r=>setActivity(r.events)).catch(()=>{});},[metrics.length,loading]);
  const firmId = active.find(row => row.kind === "firms" && row.name === firm)?.id;
  const visibleMetrics = metrics.filter(row => !firm || row.firmId === firmId);
  const metricRows = (kind: string) => visibleMetrics.filter(row => row.kind === kind).map(row => ({ id: row.firmId, kind, amount: Number(row.amount), firm: active.find(firm => firm.id === row.firmId)?.name }));
  const documents = active.filter(row => ["bills"].includes(row.kind) && (!firm || row.firm === firm));
  const cards = [
    { title: "Transactions", page: "bills", icon: Receipt, tone: "blue" },
    { title: "Quotations", page: "quotations", icon: ClipboardList, tone: "purple" },
    { title: "Attached Purchase Orders", page: "purchase-orders", icon: UploadCloud, tone: "orange" },
  ];
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no." }, { key: "date", label: "Date" }, { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: row => formatAmount(row.amount, (row as any).firm || firm) },
    { key: "status", label: "Status", render: row => <StatusPill value={row.status}/> },
  ];
  return <div className="page-stack">
    <div className="page-title-row"><div><p>{firm || "All firms"} - overview of your saved documents.</p></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <section className="kpi-grid">{cards.map(item => <button key={item.page} className="kpi-card" onClick={() => {window.location.hash=item.page==="purchase-orders"?"/transactions?tab=transactions&availability=po":`/transactions?tab=${item.page==="bills"?"transactions":item.page}`;}}><div className={`kpi-icon tone-${item.tone}`}><item.icon size={19}/></div><div className="kpi-content"><span>{item.title}</span><strong>{visibleMetrics.filter(row => row.kind === item.page).reduce((sum, row) => sum + row.count, 0)}</strong><small>Saved records</small></div><ArrowRight className="kpi-arrow" size={16}/></button>)}</section>
    <section className="dashboard-main-grid">
      <div className="panel sales-panel"><div className="panel-heading"><div><h2>Business overview</h2><p>One commercial value per transaction.</p></div></div><div className="chart-summary"><strong>{formatTotals(metricRows("bills"))}</strong><span>Total transaction value</span></div>{!documents.length && <p className="workspace-empty">{loading ? "Loading records..." : "No documents yet. Upload a purchase order or create your first document."}</p>}</div>
      <div className="panel quick-panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Start your daily work</p></div></div><div className="quick-grid">{cards.map(item => <button key={item.page} onClick={() => {window.location.hash=item.page==="purchase-orders"?"/transactions?editor=transaction":`/transactions?tab=${item.page==="bills"?"transactions":item.page}&action=new`;}}><span className={`quick-icon tone-${item.tone}`}><item.icon size={20}/></span><strong>{item.page==="bills"?"New Transaction":item.page==="quotations"?"New Quotation":"Upload Purchase Order"}</strong></button>)}<button onClick={() => onNavigate("customers")}><span className="quick-icon tone-rose"><Users size={20}/></span><strong>Add customer</strong></button></div></div>
    </section>
    <div className="panel"><div className="panel-heading"><h2>Firm summaries</h2></div><div className="report-kpis">{active.filter(row=>row.kind==='firms'&&(!firm||row.name===firm)).map(row=><div className="report-kpi" key={row.id}><span>{row.name}</span><strong>{visibleMetrics.filter(m=>m.kind==='bills'&&m.firmId===row.id).reduce((s,m)=>s+m.count,0)} transactions</strong><small>{formatTotals(metricRows('bills').filter(m=>m.id===row.id))}</small></div>)}</div></div>
    <div className="panel"><div className="panel-heading"><h2>Recent activity</h2></div>{activity.length?activity.slice(0,8).map(event=><p key={event.id}>{event.summary} ? {formatDateTime(event.created_at)}</p>):<p className="workspace-empty">No recorded activity yet.</p>}</div>
    <div className="panel table-panel"><div className="panel-heading"><div><h2>Recent transactions</h2><p>Your latest saved records</p></div></div><DataTable rows={documents.slice(0, 10) as DocumentRow[]} columns={columns} onView={row => {window.location.hash=`/transactions?transaction=${(row as any).transactionId}`;}}/></div>
  </div>;
}
