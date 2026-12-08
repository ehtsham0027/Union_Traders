import { motion } from "framer-motion";
import {
  ArrowDownRight, ArrowUpRight, ArrowRight, FileText, Receipt, Truck,
  ClipboardList, Plus, UploadCloud, Users, Package, MoreHorizontal, Clock3, CheckCircle2
} from "lucide-react";
import { StatusPill, DataTable, type TableColumn } from "../components/DataTable";
import type { DocumentRow, PageKey } from "../types";

const recent: DocumentRow[] = [
  { id: "1", number: "INV-002648", date: "28 Jan 2026", customer: "ABC Construction (Pvt) Ltd.", po: "PO-7842", amount: 642000, status: "Issued" },
  { id: "2", number: "BIL-001481", date: "27 Jan 2026", customer: "Skyline Developers", po: "PO-7839", amount: 395000, status: "Draft" },
  { id: "3", number: "DC-000925", date: "26 Jan 2026", customer: "Falcon Builders", po: "PO-7835", amount: 218500, status: "Issued" },
  { id: "4", number: "QT-000318", date: "25 Jan 2026", customer: "Greenfield Enterprises", po: "—", amount: 785000, status: "Pending review" },
];

const money = (v: number) => `Rs. ${v.toLocaleString("en-PK")}`;

export function Dashboard({ onNavigate, onToast }: { onNavigate: (page: PageKey) => void; onToast: (message: string) => void }) {
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no.", render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Date" },
    { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: (r) => <strong>{money(r.amount)}</strong> },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status}/> },
  ];
  const kpis = [
    { title: "Bills", value: "48", delta: "+12%", note: "vs. last 30 days", icon: Receipt, tone: "blue", page: "bills" as PageKey },
    { title: "Invoices", value: "36", delta: "+8%", note: "vs. last 30 days", icon: FileText, tone: "green", page: "invoices" as PageKey },
    { title: "Delivery challans", value: "27", delta: "+14%", note: "vs. last 30 days", icon: Truck, tone: "orange", page: "delivery-challans" as PageKey },
    { title: "Quotations", value: "19", delta: "−5%", note: "vs. last 30 days", icon: ClipboardList, tone: "purple", page: "quotations" as PageKey },
  ];
  return <div className="page-stack">
    <section className="kpi-grid">
      {kpis.map((item, index) => <motion.button key={item.title} className="kpi-card" onClick={() => onNavigate(item.page)} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * .06 }}>
        <div className={`kpi-icon tone-${item.tone}`}><item.icon size={19}/></div><div className="kpi-content"><span>{item.title}</span><strong>{item.value}</strong><small className={item.delta.startsWith("−") ? "delta-down" : "delta-up"}>{item.delta} <em>{item.note}</em></small></div><ArrowRight className="kpi-arrow" size={16}/>
      </motion.button>)}
    </section>

    <section className="dashboard-main-grid">
      <div className="panel sales-panel">
        <div className="panel-heading"><div><h2>Business overview</h2><p>Document value overview across the selected firm</p></div><select className="small-select" defaultValue="This month"><option>This month</option><option>Last 30 days</option><option>This quarter</option></select></div>
        <div className="chart-summary"><strong>Rs. 8,42,000</strong><span className="trend"><ArrowUpRight size={15}/> 12.8% <em>compared to last month</em></span></div>
        <div className="chart-area">
          <div className="chart-y-labels"><span>1.2M</span><span>900K</span><span>600K</span><span>300K</span><span>0</span></div>
          <svg viewBox="0 0 720 230" preserveAspectRatio="none" className="sales-chart" role="img" aria-label="Business value trend chart">
            <defs><linearGradient id="chartFill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#5579e7" stopOpacity=".28"/><stop offset="100%" stopColor="#5579e7" stopOpacity=".015"/></linearGradient></defs>
            {[25,70,115,160,205].map((y) => <line key={y} x1="0" x2="720" y1={y} y2={y} stroke="#e8edf3" strokeDasharray="4 6"/>)}
            <path d="M0 198 C28 190 38 150 70 158 S112 129 145 140 S185 112 216 124 S258 105 288 117 S324 87 356 100 S402 76 430 91 S470 55 500 72 S540 88 570 62 S612 76 640 48 S685 55 720 32 L720 220 L0 220Z" fill="url(#chartFill)"/>
            <path d="M0 198 C28 190 38 150 70 158 S112 129 145 140 S185 112 216 124 S258 105 288 117 S324 87 356 100 S402 76 430 91 S470 55 500 72 S540 88 570 62 S612 76 640 48 S685 55 720 32" fill="none" stroke="#4c6fe0" strokeWidth="3" strokeLinecap="round"/>
            <circle cx="640" cy="48" r="5" fill="#fff" stroke="#4c6fe0" strokeWidth="3"/>
          </svg>
          <div className="chart-x-labels"><span>Jan</span><span>Feb</span><span>Mar</span><span>Apr</span><span>May</span><span>Jun</span></div>
        </div>
      </div>
      <div className="panel quick-panel">
        <div className="panel-heading"><div><h2>Quick actions</h2><p>Jump into your daily work</p></div><button className="icon-button" title="More actions" onClick={() => onToast("More quick actions will be available here.")}><MoreHorizontal size={18}/></button></div>
        <div className="quick-grid">
          <button onClick={() => onNavigate("bills")}><span className="quick-icon tone-blue"><Receipt size={20}/></span><strong>New Bill</strong></button>
          <button onClick={() => onNavigate("invoices")}><span className="quick-icon tone-green"><FileText size={20}/></span><strong>New Invoice</strong></button>
          <button onClick={() => onNavigate("delivery-challans")}><span className="quick-icon tone-orange"><Truck size={20}/></span><strong>New DC</strong></button>
          <button onClick={() => onNavigate("quotations")}><span className="quick-icon tone-purple"><ClipboardList size={20}/></span><strong>New Quotation</strong></button>
          <button onClick={() => onNavigate("purchase-orders")}><span className="quick-icon tone-navy"><UploadCloud size={20}/></span><strong>Upload PO</strong></button>
          <button onClick={() => onNavigate("customers")}><span className="quick-icon tone-rose"><Users size={20}/></span><strong>Add customer</strong></button>
        </div>
      </div>
    </section>

    <section className="dashboard-bottom-grid">
      <div className="panel recent-panel">
        <div className="panel-heading"><div><h2>Recent documents</h2><p>Your latest activity across documents</p></div><button className="btn btn-ghost btn-sm" onClick={() => onNavigate("invoices")}>View all <ArrowRight size={15}/></button></div>
        <DataTable rows={recent} columns={columns} onView={() => onToast("Document preview is a UI demo.")} onEdit={() => onToast("Document editing is available in the document workspace.")} onPrint={() => onToast("Print preview will be connected to document templates.")}/>
      </div>
      <div className="panel activity-panel">
        <div className="panel-heading"><div><h2>Recent activity</h2><p>Latest updates from your workspace</p></div></div>
        <div className="activity-list">
          <div className="activity-item"><span className="activity-icon green"><CheckCircle2 size={16}/></span><div><strong>Invoice INV-002648 created</strong><p>ABC Construction · by Ahsan</p><small><Clock3 size={12}/> 12 minutes ago</small></div></div>
          <div className="activity-item"><span className="activity-icon blue"><UploadCloud size={16}/></span><div><strong>Purchase Order uploaded</strong><p>PO-7839 · Skyline Developers</p><small><Clock3 size={12}/> 1 hour ago</small></div></div>
          <div className="activity-item"><span className="activity-icon gold"><Users size={16}/></span><div><strong>Customer profile updated</strong><p>Concord Engineering</p><small><Clock3 size={12}/> Yesterday</small></div></div>
        </div>
      </div>
    </section>
  </div>;
}
