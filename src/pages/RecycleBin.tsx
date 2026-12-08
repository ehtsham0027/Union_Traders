import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { DataTable, type TableColumn } from "../components/DataTable";
import type { DocumentRow } from "../types";

export function RecycleBin({ onToast }: { onToast: (message: string) => void }) {
  const [rows, setRows] = useState<DocumentRow[]>([
    { id: "1", number: "INV-002611", date: "12 Jan, 2026", customer: "Northline Projects", po: "PO-7780", amount: 187000, status: "Archived" },
    { id: "2", number: "QT-000291", date: "09 Jan, 2026", customer: "Prime Infrastructure", po: "—", amount: 326000, status: "Archived" },
  ]);
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no.", render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Deleted date" },
    { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: (r) => `Rs. ${r.amount.toLocaleString("en-PK")}` },
    { key: "status", label: "Status", render: () => <span className="status-pill status-archived">In recycle bin</span> },
  ];
  return <div className="page-stack"><div className="page-title-row"><div><span className="eyebrow">RECOVERY & RETENTION</span><h1>Recycle Bin</h1><p>Restore deleted documents or permanently remove them.</p></div></div><div className="panel table-panel"><div className="recycle-warning"><Trash2 size={18}/><div><strong>Linked documents are grouped together</strong><span>Restoring a Bill, Invoice or Delivery Challan restores the linked transaction set.</span></div></div><DataTable rows={rows} columns={columns} onView={(r)=>onToast(`Deleted record ${r.number}.`)} editTitle="Restore" editIcon={<RotateCcw size={15}/>} onEdit={(r)=>{setRows((prev)=>prev.filter((x)=>x.id!==r.id));onToast(`${r.number} restored in this UI preview.`);}} deleteTitle="Permanently delete" onDelete={(r)=>{if(window.confirm(`Permanently delete ${r.number}? This cannot be undone.`)){setRows((prev)=>prev.filter((x)=>x.id!==r.id));onToast(`${r.number} permanently deleted in the UI preview.`);}}}/><div className="recycle-permission"><Trash2 size={13}/> Permanent deletion: Super Admin only</div></div></div>;
}
