import { businessRequest, useWorkspace } from "../business";
import { RotateCcw, Trash2 } from "lucide-react";
import { DataTable, type TableColumn } from "../components/DataTable";
import type { DocumentRow } from "../types";

export function RecycleBin({ onToast }: { onToast: (message: string) => void }) {
  const { records, error } = useWorkspace();
  const rows = records.filter(row => row.deleted).map(row => ({ ...row, number: row.number || row.name || row.id, date: row.date || "", customer: row.customer || row.contact || "", po: row.po || "", amount: row.amount || 0, status: "Archived" })) as DocumentRow[];
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no.", render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Deleted date" },
    { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: (r) => `Rs. ${r.amount.toLocaleString("en-PK")}` },
    { key: "status", label: "Status", render: () => <span className="status-pill status-archived">In recycle bin</span> },
  ];
  return <div className="page-stack"><div className="page-title-row"><div><span className="eyebrow">RECOVERY & RETENTION</span><h1>Recycle Bin</h1><p>Review and restore deleted records.</p></div></div>{error && <div className="form-error" role="alert">{error}</div>}<div className="panel table-panel"><div className="recycle-warning"><Trash2 size={18}/><div><strong>Your deleted records are retained here</strong><span>Restore a record to return it to its original list.</span></div></div><DataTable rows={rows} columns={columns} onView={(r)=>onToast(`Deleted record ${r.number}.`)} editTitle="Restore" editIcon={<RotateCcw size={15}/>} onEdit={async row => { try { await businessRequest(`records/${row.id}/restore`); onToast("Record restored."); } catch(error) { onToast(error instanceof Error ? error.message : "Restore failed."); } }}/></div></div>;
}
