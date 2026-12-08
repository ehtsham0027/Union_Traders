import { ArrowRight, ClipboardList, FileText, Receipt, Truck, UploadCloud, Users } from "lucide-react";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { useWorkspace } from "../business";
import type { DocumentRow, PageKey } from "../types";

export function Dashboard({ firm, onNavigate, onToast }: { firm: string; onNavigate: (page: PageKey) => void; onToast: (message: string) => void }) {
  const { active, error, loading } = useWorkspace();
  const documents = active.filter(row => ["bills", "invoices", "delivery-challans", "quotations"].includes(row.kind) && (!firm || row.firm === firm));
  const cards = [
    { title: "Bills", page: "bills" as PageKey, icon: Receipt, tone: "blue" },
    { title: "Invoices", page: "invoices" as PageKey, icon: FileText, tone: "green" },
    { title: "Delivery challans", page: "delivery-challans" as PageKey, icon: Truck, tone: "orange" },
    { title: "Quotations", page: "quotations" as PageKey, icon: ClipboardList, tone: "purple" },
  ];
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no." }, { key: "date", label: "Date" }, { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: row => `Rs. ${row.amount.toLocaleString("en-PK")}` },
    { key: "status", label: "Status", render: row => <StatusPill value={row.status}/> },
  ];
  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">WORKSPACE</span><h1>Dashboard</h1><p>{firm || "All firms"} - overview of your saved documents.</p></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <section className="kpi-grid">{cards.map(item => <button key={item.page} className="kpi-card" onClick={() => onNavigate(item.page)}><div className={`kpi-icon tone-${item.tone}`}><item.icon size={19}/></div><div className="kpi-content"><span>{item.title}</span><strong>{documents.filter(row => row.kind === item.page).length}</strong><small>Saved records</small></div><ArrowRight className="kpi-arrow" size={16}/></button>)}</section>
    <section className="dashboard-main-grid">
      <div className="panel sales-panel"><div className="panel-heading"><div><h2>Business overview</h2><p>Bills and invoices are shown separately.</p></div></div><div className="chart-summary"><strong>Rs. {documents.filter(row => row.kind === "bills").reduce((sum, row) => sum + (row.amount || 0), 0).toLocaleString("en-PK")}</strong><span>Total bill value</span></div><div className="chart-summary"><strong>Rs. {documents.filter(row => row.kind === "invoices").reduce((sum, row) => sum + (row.amount || 0), 0).toLocaleString("en-PK")}</strong><span>Total invoice value</span></div>{!documents.length && <p className="workspace-empty">{loading ? "Loading records..." : "No documents yet. Upload a purchase order or create your first document."}</p>}</div>
      <div className="panel quick-panel"><div className="panel-heading"><div><h2>Quick actions</h2><p>Start your daily work</p></div></div><div className="quick-grid">{cards.map(item => <button key={item.page} onClick={() => onNavigate(item.page)}><span className={`quick-icon tone-${item.tone}`}><item.icon size={20}/></span><strong>{item.title}</strong></button>)}<button onClick={() => onNavigate("purchase-orders")}><span className="quick-icon tone-navy"><UploadCloud size={20}/></span><strong>Upload PO</strong></button><button onClick={() => onNavigate("customers")}><span className="quick-icon tone-rose"><Users size={20}/></span><strong>Add customer</strong></button></div></div>
    </section>
    <div className="panel table-panel"><div className="panel-heading"><div><h2>Recent documents</h2><p>Your latest saved records</p></div></div><DataTable rows={documents.slice(0, 10) as DocumentRow[]} columns={columns} onView={row => onNavigate(active.find(record => record.id === row.id)?.kind as PageKey || "bills")}/></div>
  </div>;
}
