import { useMemo, useState, type FormEvent } from "react";
import { Download, Filter, Plus, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { Modal } from "../components/Modal";
import { SearchableSelect } from "../components/SearchableSelect";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { customers, firms, initialDocuments, pageMeta, parts, services } from "../data";
import type { DocumentRow, PageKey } from "../types";

const money = (v: number) => `Rs. ${v.toLocaleString("en-PK")}`;

export function DocumentsPage({ page, firm, onToast }: { page: PageKey; firm: string; onToast: (message: string) => void }) {
  const config = pageMeta[page];
  const [rows, setRows] = useState<DocumentRow[]>([...(initialDocuments[page as keyof typeof initialDocuments] || [])]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [modal, setModal] = useState(false);
  const [view, setView] = useState<DocumentRow | null>(null);
  const [editing, setEditing] = useState<DocumentRow | null>(null);
  const [customer, setCustomer] = useState("");
  const [selectedFirm, setSelectedFirm] = useState(firm);
  const [po, setPo] = useState("");
  const [amount, setAmount] = useState("250000");
  const [date, setDate] = useState("2026-12-08");
  const [formError, setFormError] = useState("");
  const [lineItems, setLineItems] = useState<{ id: string; name: string; qty: string; rate: string; kind: string }[]>([]);
  const lineTotal = lineItems.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.rate) || 0), 0);

  const filtered = useMemo(() => rows.filter((r) => {
    const q = query.toLowerCase();
    const match = [r.number, r.customer, r.po].some((v) => v.toLowerCase().includes(q));
    return match && (status === "All statuses" || r.status === status);
  }), [rows, query, status]);

  const openNew = () => { setEditing(null); setCustomer(""); setPo(""); setAmount("250000"); setSelectedFirm(firm); setDate("2026-12-08"); setFormError(""); setLineItems([]); setModal(true); };
  const openEdit = (row: DocumentRow) => { setEditing(row); setCustomer(row.customer); setPo(row.po === "—" ? "" : row.po); setAmount(String(row.amount)); setSelectedFirm(firm); setDate("2026-12-08"); setFormError(""); setLineItems([]); setModal(true); };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!customer) { setFormError("Please select a customer."); return; }
    const value = lineItems.length ? lineTotal : Number(amount);
    const dateLabel = new Date(`${date}T00:00:00`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    if (!Number.isFinite(value) || value < 0) { setFormError("Enter a valid amount."); return; }
    if (editing) {
      setRows((prev) => prev.map((r) => r.id === editing.id ? { ...r, customer, po: po || "—", amount: value, date: dateLabel } : r));
      onToast(`${config.singular} updated in this UI preview.`);
    } else {
      const next = rows.length + 1;
      const number = `${config.prefix}-${String(2648 + next).padStart(6, "0")}`;
      setRows((prev) => [{ id: String(Date.now()), number, date: dateLabel, customer, po: po || "—", amount: value, status: "Draft" }, ...prev]);
      onToast(`${config.singular} created as a local UI demo record.`);
    }
    setModal(false);
  };
  const remove = (row: DocumentRow) => {
    if (window.confirm(`Move ${row.number} to the Recycle Bin?`)) {
      setRows((prev) => prev.filter((r) => r.id !== row.id));
      onToast(`${row.number} moved to the demo Recycle Bin.`);
    }
  };

  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: `${config.singular} No.`, render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Date" },
    { key: "customer", label: "Customer" },
    { key: "po", label: "PO No." },
    { key: "amount", label: "Amount", render: (r) => <strong>{money(r.amount)}</strong> },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status}/> },
  ];

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">DOCUMENT MANAGEMENT</span><h1>{config.title}</h1><p>{config.description}</p></div><button className="btn btn-primary" onClick={openNew}><Plus size={17}/> New {config.singular}</button></div>
    <div className="panel table-panel">
      <div className="table-toolbar">
        <div className="table-search"><Search size={16}/><input placeholder={`Search by ${config.singular.toLowerCase()} no., customer, PO no...`} value={query} onChange={(e) => setQuery(e.target.value)}/><kbd>⌘ F</kbd></div>
        <div className="toolbar-filters"><div className="filter-searchable"><SearchableSelect label="" value={status} options={["All statuses","Issued","Draft","Pending review","Converted","Needs review"]} onChange={setStatus} placeholder="All statuses"/></div><button className="icon-button toolbar-icon" title="Refresh list" onClick={() => onToast("List refreshed.")}><RefreshCw size={16}/></button><button className="icon-button toolbar-icon" title="More filters" onClick={() => onToast("Advanced filters will be available with the backend.")}><SlidersHorizontal size={17}/></button><button className="icon-button toolbar-icon" title="Export" onClick={() => onToast("Export will be connected to the API.")}><Download size={16}/></button></div>
      </div>
      <div className="table-context"><span>Showing <strong>{filtered.length}</strong> of <strong>{rows.length}</strong> entries</span><span className="firm-context">Firm: <strong>{firm}</strong></span></div>
      <DataTable rows={filtered} columns={columns} onView={(row) => setView(row)} onEdit={openEdit} onPrint={(row) => onToast(`Print preview for ${row.number} is a UI demo.`)} onDelete={remove}/>
    </div>

    <Modal open={modal} onClose={() => setModal(false)} title={editing ? `Edit ${config.singular}` : `Create ${config.singular}`} subtitle="Enter the document details. You can review and update them before saving." size="lg" footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={() => document.getElementById("document-form-submit")?.click()}>{editing ? "Save changes" : `Create ${config.singular}`}</button></>}>
      <form id="document-form" className="form-grid" onSubmit={save}>
        <div className="form-section-heading"><span>01</span><div><strong>Document details</strong><small>Choose the firm and customer for this document.</small></div></div>
        <SearchableSelect label="Firm" value={selectedFirm} options={firms} onChange={setSelectedFirm} required/>
        <SearchableSelect label="Customer" value={customer} options={customers} onChange={setCustomer} required/>
        <div className="field"><label>{config.singular} number</label><input className="input" value={editing?.number || `${config.prefix}-AUTO`} readOnly/></div>
        <div className="field"><label>Document date</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)}/></div>
        <div className="field"><label>Purchase Order reference</label><input className="input" value={po} onChange={(e) => setPo(e.target.value)} placeholder="e.g. PO-7842"/></div>
        <div className="form-section-heading full-span"><span>02</span><div><strong>Line items</strong><small>Add parts or services. Service lines are tax-free.</small></div><button type="button" className="btn btn-outline btn-sm line-add-button" onClick={() => setLineItems((prev) => [...prev, { id: String(Date.now()), name: "", qty: "1", rate: "0", kind: "Part" }])}><Plus size={14}/> Add line</button></div>
        {lineItems.length > 0 && <div className="line-items-editor full-span">
          <div className="line-item-header"><span>Part / service</span><span>Qty</span><span>Unit rate (Rs.)</span><span>Line total</span><span></span></div>
          {lineItems.map((item) => <div className="line-item-row" key={item.id}>
            <SearchableSelect label="" value={item.name} options={[...parts, ...services]} onChange={(name) => setLineItems((prev) => prev.map((line) => line.id === item.id ? { ...line, name, kind: services.includes(name) ? "Service" : "Part", rate: name === "Cement (50 kg)" ? "1200" : name === "Steel Bar (12 mm)" ? "2100" : name === "Sand (Crush)" ? "150" : name === "Installation" ? "25000" : line.rate } : line))} placeholder="Search item..."/>
            <input className="input" aria-label="Quantity" type="number" min="0" step="0.01" value={item.qty} onChange={(e) => setLineItems((prev) => prev.map((line) => line.id === item.id ? { ...line, qty: e.target.value } : line))}/>
            <input className="input" aria-label="Unit rate" type="number" min="0" value={item.rate} onChange={(e) => setLineItems((prev) => prev.map((line) => line.id === item.id ? { ...line, rate: e.target.value } : line))}/>
            <strong className="line-amount">Rs. {((Number(item.qty)||0)*(Number(item.rate)||0)).toLocaleString("en-PK")}</strong>
            <button type="button" className="row-action row-action-danger" title="Remove line" aria-label="Remove line" onClick={() => setLineItems((prev) => prev.filter((line) => line.id !== item.id))}><Trash2 size={14}/></button>
          </div>)}
          <div className="line-total"><span>Line items subtotal</span><strong>Rs. {lineTotal.toLocaleString("en-PK")}</strong></div>
        </div>}
        <div className="field"><label>Document amount (Rs.)</label><input className="input" type="number" min="0" value={lineItems.length ? String(lineTotal) : amount} readOnly={lineItems.length > 0} onChange={(e) => setAmount(e.target.value)}/><small className="field-hint">{lineItems.length ? "Calculated from line items" : "Enter a total or add line items above"}</small></div>
        <div className="form-note full-span"><span>✦</span> The document number will be generated from the selected firm's numbering settings when the backend is connected. This UI preview does not persist financial data.</div>
        {formError && <div className="form-error full-span">{formError}</div>}
        <button id="document-form-submit" type="submit" hidden/>
      </form>
    </Modal>

    <Modal open={!!view} onClose={() => setView(null)} title={`${config.singular} details`} subtitle="Read-only preview of this sample record." size="md" footer={<button className="btn btn-primary" onClick={() => setView(null)}>Close</button>}>
      {view && <div className="detail-list"><div><span>Document number</span><strong>{view.number}</strong></div><div><span>Customer</span><strong>{view.customer}</strong></div><div><span>Date</span><strong>{view.date}</strong></div><div><span>PO reference</span><strong>{view.po}</strong></div><div><span>Amount</span><strong>{money(view.amount)}</strong></div><div><span>Status</span><StatusPill value={view.status}/></div></div>}
    </Modal>
  </div>;
}
