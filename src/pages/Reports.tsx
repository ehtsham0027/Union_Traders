import { FileBarChart } from "lucide-react";
import { useWorkspace } from "../business";

export function Reports({ firm, onToast }: { firm: string; onToast: (message: string) => void }) {
  const { active, error } = useWorkspace();
  const types = [["bills", "Bills"], ["invoices", "Invoices"], ["delivery-challans", "Delivery challans"], ["quotations", "Quotations"]];
  const documents = active.filter(row => types.some(([key]) => key === row.kind) && (!firm || row.firm === firm));
  return <div className="page-stack"><div className="page-title-row"><div><span className="eyebrow">BUSINESS INSIGHTS</span><h1>Reports & analytics</h1><p>Saved document totals for {firm || "all firms"}.</p></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="report-kpis">{types.map(([key, label]) => { const rows = documents.filter(row => row.kind === key); return <div className="panel report-kpi" key={key}><span>{label}</span><strong>{rows.length}</strong><small>Rs. {rows.reduce((sum, row) => sum + (row.amount || 0), 0).toLocaleString("en-PK")}</small></div>; })}</div>
    {!documents.length && <div className="panel report-note"><FileBarChart size={19}/><div><strong>No report data yet</strong><span>Reports will show your saved documents once you add them.</span></div></div>}
  </div>;
}
