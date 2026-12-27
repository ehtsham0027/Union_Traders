import { businessRequest, useRecordList, useWorkspace } from "../business";
import { useState } from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { DataTable, type TableColumn } from "../components/DataTable";
import type { DocumentRow } from "../types";

export function RecycleBin({ onToast }: { onToast: (message: string) => void }) {
  const { can, capabilities,canModule } = useWorkspace(true);
  const [sort, setSort] = useState("deleted_at"), [direction, setDirection] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(1), [pageSize, setPageSize] = useState(25);
  const { records, total, error } = useRecordList({ deleted: "true", page, pageSize, sort, direction });
  const rows = records.filter(row => row.deleted).map(row => ({ ...row, number: row.number || row.name || row.id, date: row.deletedAt ? new Date(row.deletedAt).toLocaleDateString("en-CA") : row.date || "", customer: row.customer || row.contact || "", po: row.po || "", amount: row.amount || 0, status: "Archived" })) as DocumentRow[];
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "Document no.", render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Deleted date" },
    { key: "customer", label: "Customer" },
    { key: "amount", label: "Amount", render: (r) => `Rs. ${r.amount.toLocaleString("en-PK")}` },
    { key: "status", label: "Status", render: () => <span className="status-pill status-archived">In recycle bin</span> },
  ];
  return <div className="page-stack"><div className="page-title-row"><div><p>Review and restore deleted records.</p></div></div>{error && <div className="form-error" role="alert">{error}</div>}<div className="panel table-panel"><div className="recycle-warning"><Trash2 size={18}/><div><strong>Your deleted records are retained here</strong><span>Restore a record to return it to its original list.</span></div></div><DataTable allowed={(row, action) => canModule('recycle-bin','delete')&&canModule(['bills','invoices','delivery-challans'].includes((row as any).kind)?'transactions':(row as any).kind,'delete')&&(action === "delete" ? capabilities.superAdmin : ['customers','products','firms'].includes((row as any).kind)||can("restore", (row as any).firmId) || capabilities.superAdmin)} sorting={{ key: sort === "deleted_at" ? "date" : sort, direction, onChange: (key, value) => { setSort(key === "date" ? "deleted_at" : key); setDirection(value); setPage(1); } }} pagination={{ page, pageSize, total, onChange: (page, size) => { setPage(page); setPageSize(size); } }} rows={rows} columns={columns} deleteTitle="Permanently delete linked set" onDelete={async row => { if (!window.confirm(`Permanently delete ${row.number} and its linked set? This cannot be undone.`)) return; try { await businessRequest(`records/${row.id}/permanent`, undefined, "DELETE"); onToast("Permanently deleted."); } catch(error) { onToast(error instanceof Error ? error.message : "Deletion failed."); } }} editTitle="Restore" editIcon={<RotateCcw size={15}/>} onEdit={async row => { try { await businessRequest(`records/${row.id}/restore`); onToast("Record restored."); } catch(error) { onToast(error instanceof Error ? error.message : "Restore failed."); } }}/></div></div>;
}
