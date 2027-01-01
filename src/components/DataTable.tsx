import {displayDateField} from '../../server/src/shared/date-display';
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Eye, Pencil, Printer, Trash2 } from "lucide-react";

export type TableColumn<T> = { key: string; label: string; render?: (row: T) => ReactNode; className?: string; sortable?: boolean };

export function IconAction({ title, onClick, children, danger = false }: { title: string; onClick: () => void; children: ReactNode; danger?: boolean }) {
  return <button type="button" className={`row-action ${danger ? "row-action-danger" : ""}`} title={title} aria-label={title} onClick={onClick}>{children}</button>;
}

export function StatusPill({ value }: { value: string }) {
  const cls = value.toLowerCase().replace(/\s+/g, "-");
  return <span className={`status-pill status-${cls}`}>{value}</span>;
}

export function DataTable<T extends { id: string }>({
  rows, columns, onView, onEdit, onDelete, onPrint, emptyMessage = "No records found.", editTitle = "Edit", deleteTitle = "Move to recycle bin", editIcon, deleteIcon, pagination, sorting, allowed, actions,loading=false
}: {
  allowed?: (row: T, action: "edit" | "delete" | "print") => boolean;
  actions?: (row:T)=>ReactNode;
  loading?:boolean;
  pagination?: { page: number; pageSize: number; total: number; onChange: (page: number, pageSize: number) => void };
  sorting?: { key: string; direction: "asc" | "desc"; onChange: (key: string, direction: "asc" | "desc") => void };
  rows: T[]; columns: TableColumn<T>[]; onView?: (row: T) => void; onEdit?: (row: T) => void;
  onDelete?: (row: T) => void; onPrint?: (row: T) => void; emptyMessage?: string; editTitle?: string; deleteTitle?: string; editIcon?: ReactNode; deleteIcon?: ReactNode;
}) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [localPage, setLocalPage] = useState(1);
  const [localPageSize, setLocalPageSize] = useState(5);
  const page = pagination?.page ?? localPage, pageSize = pagination?.pageSize ?? localPageSize;
  const setPage = (next: number | ((current: number) => number)) => { const value = typeof next === "function" ? next(page) : next; if (pagination) pagination.onChange(value, pageSize); else setLocalPage(value); };

  const sortedRows = useMemo(() => {
    if (pagination || !sortKey) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = (a as unknown as Record<string, unknown>)[sortKey];
      const bv = (b as unknown as Record<string, unknown>)[sortKey];
      if (typeof av === "number" && typeof bv === "number") return sortDirection === "asc" ? av - bv : bv - av;
      const result = String(av ?? "").localeCompare(String(bv ?? ""), undefined, { numeric: true, sensitivity: "base" });
      return sortDirection === "asc" ? result : -result;
    });
    return copy;
  }, [rows, sortKey, sortDirection, !!pagination]);

  const total = pagination?.total ?? sortedRows.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const visibleRows = pagination ? sortedRows : sortedRows.slice((page - 1) * pageSize, page * pageSize);
  useEffect(() => { if (!loading && page > pageCount) setPage(pageCount); }, [page, pageCount,loading]);

  const toggleSort = (key: string) => {
    if (sorting) { sorting.onChange(key, sorting.key === key && sorting.direction === "asc" ? "desc" : "asc"); return; }
    if (sortKey === key) setSortDirection((prev) => prev === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDirection("asc"); }
    setPage(1);
  };

  return (
    <div className="table-component">
      <div className="table-scroll">
        <table className="data-table" aria-busy={loading}>
          <thead><tr><th className="action-col">Actions</th>{columns.map((c) => <th key={c.key} className={c.className}>{c.sortable===false?c.label:<button className="table-sort" type="button" onClick={() => toggleSort(c.key)}>{c.label}{(sorting?.key ?? sortKey) === c.key ? ((sorting?.direction ?? sortDirection) === "asc" ? <ArrowUp size={12}/> : <ArrowDown size={12}/>) : <ArrowUpDown size={11}/>}</button>}</th>)}</tr></thead>
          <tbody>
            {!loading && visibleRows.length ? visibleRows.map((row) => <tr key={row.id}>
              <td className="action-col">
                <div className="row-actions">{actions?.(row)}
                  {onEdit && (!allowed || allowed(row, "edit")) && <IconAction title={editTitle} onClick={() => onEdit(row)}>{editIcon || <Pencil size={15}/>}</IconAction>}
                  {onView && <IconAction title="View details" onClick={() => onView(row)}><Eye size={15}/></IconAction>}
                  {onPrint && (!allowed || allowed(row, "print")) && <IconAction title="Print / preview" onClick={() => onPrint(row)}><Printer size={15}/></IconAction>}
                  {onDelete && (!allowed || allowed(row, "delete")) && <IconAction title={deleteTitle} onClick={() => onDelete(row)} danger>{deleteIcon || <Trash2 size={15}/>}</IconAction>}
                </div>
              </td>
              {columns.map((c) => <td key={c.key} className={c.className}>{c.render ? c.render(row) : displayDateField(c.key,(row as unknown as Record<string, unknown>)[c.key] ?? "—")}</td>)}
            </tr>) : <tr><td colSpan={columns.length + 1}><div className="table-empty">{loading?'Loading records…':emptyMessage}</div></td></tr>}
          </tbody>
        </table>
      </div>
      <div className="table-pagination">
        <div className="table-page-meta">
          <span>Rows</span>
          <select value={pageSize} onChange={(e) => { if (pagination) pagination.onChange(1, Number(e.target.value)); else { setLocalPageSize(Number(e.target.value)); setLocalPage(1); } }} aria-label="Rows per page">
            <option value={5}>5</option><option value={10}>10</option><option value={25}>25</option>
          </select>
          <span>Showing <strong>{total ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, total)}</strong> of <strong>{total}</strong></span>
        </div>
        <div className="table-page-controls">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))} aria-label="Previous page">‹</button>
          <span className="page-number">{page} / {pageCount}</span>
          <button type="button" disabled={page >= pageCount} onClick={() => setPage((p) => Math.min(pageCount, p + 1))} aria-label="Next page">›</button>
        </div>
      </div>
    </div>
  );
}
