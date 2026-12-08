import { useMemo, useState, type FormEvent } from "react";
import { Download, Plus, RefreshCw, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { Modal } from "../components/Modal";
import { SearchableSelect } from "../components/SearchableSelect";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { pageMeta } from "../data";
import { businessRequest, useWorkspace, today, type BusinessRecord } from "../business";
import type { DocumentRow, PageKey } from "../types";

const money = (v: number) => `Rs. ${v.toLocaleString("en-PK")}`;

export function DocumentsPage({ page, firm, onToast }: { page: PageKey; firm: string; onToast: (message: string) => void }) {
  const config = pageMeta[page];
  const { active, firms, customers, error: loadError, refresh } = useWorkspace();
  const rows = active.filter(row => row.kind === page && (!firm || row.firm === firm)) as DocumentRow[];
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [modal, setModal] = useState(false);
  const [view, setView] = useState<DocumentRow | null>(null);
  const [editing, setEditing] = useState<DocumentRow | null>(null);
  const [customer, setCustomer] = useState("");
  const [selectedFirm, setSelectedFirm] = useState(firm);
  const [po, setPo] = useState("");
  const [amount, setAmount] = useState("0");
  const [date, setDate] = useState(today);
  const [formError, setFormError] = useState("");
  const [lineItems, setLineItems] = useState<{ id: string; name: string; qty: string; rate: string; kind: string; tax: string; unit: string }[]>([]);
  const lineTotal = lineItems.reduce((sum, item) => sum + (Number(item.qty) || 0) * (Number(item.rate) || 0) + (Number(item.tax) || 0), 0);

  const filtered = useMemo(() => rows.filter((r) => {
    const q = query.toLowerCase();
    const match = [r.number, r.customer, r.po].some((v) => v.toLowerCase().includes(q));
    return match && (status === "All statuses" || r.status === status);
  }), [rows, query, status]);

  const openNew = () => { setEditing(null); setCustomer(""); setPo(""); setAmount("0"); setSelectedFirm(firm); setDate(today()); setFormError(""); setLineItems([]); setModal(true); };
  const openEdit = (row: DocumentRow) => {
    const record = row as BusinessRecord;
    setEditing(row); setCustomer(row.customer); setPo(row.po || ""); setAmount(String(row.amount));
    setSelectedFirm(record.firm || firm); setDate(/^\d{4}-\d{2}-\d{2}$/.test(row.date) ? row.date : today()); setFormError("");
    setLineItems((record.items || []).map((item, index) => ({ id: String(index), name: item.description, qty: String(item.quantity), rate: String(item.price), kind: "Part", tax: String(item.tax), unit: item.unit })));
    setModal(true);
  };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!customer.trim() || !selectedFirm) { setFormError("Enter a customer and select a firm. Add your firm in Firms first."); return; }
    const value = lineItems.length ? lineTotal : Number(amount);
    if (!Number.isFinite(value) || value < 0) { setFormError("Enter a valid amount."); return; }
    const items = lineItems.map(item => ({ description: item.name, quantity: Number(item.qty), price: Number(item.rate), tax: Number(item.tax), unit: item.unit }));
    try {
      await businessRequest(editing ? `records/${editing.id}` : `records/${page}`, { customer, firm: selectedFirm, po, date, amount: value, items }, editing ? "PATCH" : "POST");
      onToast(!editing && page === "bills" ? "Bill, invoice and delivery challan created as linked drafts." : `${config.singular} ${editing ? "updated" : "created"}.`); setModal(false);
    } catch (error) { setFormError(error instanceof Error ? error.message : "Could not save document."); }
  };
  const remove = async (row: DocumentRow) => {
    if (!window.confirm(`Move ${row.number} to the Recycle Bin?`)) return;
    try { await businessRequest(`records/${row.id}`, undefined, "DELETE"); onToast(`${row.number} moved to the Recycle Bin.`); }
    catch (error) { onToast(error instanceof Error ? error.message : "Could not delete document."); }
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
    <div className="page-title-row"><div><span className="eyebrow">DOCUMENT MANAGEMENT</span><h1>{config.title}</h1><p>{page === "bills" ? "Creating a bill also creates a linked draft invoice and delivery challan." : config.description}</p></div><button className="btn btn-primary" onClick={openNew}><Plus size={17}/> New {config.singular}</button></div>
    {loadError && <div className="form-error" role="alert">{loadError}</div>}
    <div className="panel table-panel">
      <div className="table-toolbar">
        <div className="table-search"><Search size={16}/><input placeholder={`Search by ${config.singular.toLowerCase()} no., customer, PO no...`} value={query} onChange={(e) => setQuery(e.target.value)}/><kbd>⌘ F</kbd></div>
        <div className="toolbar-filters"><div className="filter-searchable"><SearchableSelect label="" value={status} options={["All statuses","Issued","Draft","Pending review","Converted","Needs review"]} onChange={setStatus} placeholder="All statuses"/></div><button className="icon-button toolbar-icon" title="Refresh list" onClick={() => void refresh()}><RefreshCw size={16}/></button><button className="icon-button toolbar-icon" title="More filters" onClick={() => onToast("Advanced filters will be available with the backend.")}><SlidersHorizontal size={17}/></button><button className="icon-button toolbar-icon" title="Export" onClick={() => onToast("Export will be connected to the API.")}><Download size={16}/></button></div>
      </div>
      <div className="table-context"><span>Showing <strong>{filtered.length}</strong> of <strong>{rows.length}</strong> entries</span><span className="firm-context">Firm: <strong>{firm}</strong></span></div>
      <DataTable rows={filtered} columns={columns} onView={(row) => setView(row)} onEdit={openEdit} onPrint={(row) => onToast(`Print preview for ${row.number} is a UI demo.`)} onDelete={remove}/>
    </div>

    <Modal open={modal} onClose={() => setModal(false)} title={editing ? `Edit ${config.singular}` : `Create ${config.singular}`} subtitle="Enter the document details. You can review and update them before saving." size="lg" footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={() => document.getElementById("document-form-submit")?.click()}>{editing ? "Save changes" : `Create ${config.singular}`}</button></>}>
      <form id="document-form" className="form-grid" onSubmit={save}>
        <div className="form-section-heading"><span>01</span><div><strong>Document details</strong><small>Choose the firm and customer for this document.</small></div></div>
        <SearchableSelect label="Firm" value={selectedFirm} options={firms} onChange={setSelectedFirm} required/>
        <div className="field"><label htmlFor="document-customer">Customer</label><input id="document-customer" className="input" list="document-customers" value={customer} onChange={event => setCustomer(event.target.value)} required/><datalist id="document-customers">{customers.map(name => <option key={name} value={name}/>)}</datalist></div>
        <div className="field"><label>{config.singular} number</label><input className="input" value={editing?.number || `${config.prefix}-AUTO`} readOnly/></div>
        <div className="field"><label>Document date</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)}/></div>
        <div className="field"><label>Purchase Order reference</label><input className="input" value={po} onChange={(e) => setPo(e.target.value)} placeholder="Purchase order reference"/></div>
        <div className="form-section-heading full-span"><span>02</span><div><strong>Line items</strong><small>Add parts or services. Verify quantities, prices and tax amounts before saving.</small></div><button type="button" className="btn btn-outline btn-sm line-add-button" onClick={() => setLineItems((prev) => [...prev, { id: String(Date.now()), name: "", qty: "1", rate: "0", kind: "Part", tax: "0", unit: "" }])}><Plus size={14}/> Add line</button></div>
        {lineItems.length > 0 && <div className="line-items-editor full-span">
          <div className="line-item-header"><span>Part / service</span><span>Qty</span><span>Unit rate (Rs.)</span><span>Line total</span><span></span></div>
          {lineItems.map((item) => <div className="line-item-row" key={item.id}>
            <input className="input" aria-label="Item description" value={item.name} onChange={event => setLineItems(prev => prev.map(line => line.id === item.id ? { ...line, name: event.target.value } : line))} required/>
            <input className="input" aria-label="Quantity" type="number" min="0" step="0.01" value={item.qty} onChange={(e) => setLineItems((prev) => prev.map((line) => line.id === item.id ? { ...line, qty: e.target.value } : line))}/>
            <input className="input" aria-label="Unit rate" type="number" min="0" step="0.01" value={item.rate} onChange={(e) => setLineItems((prev) => prev.map((line) => line.id === item.id ? { ...line, rate: e.target.value } : line))}/>
            <strong className="line-amount">Rs. {((Number(item.qty)||0)*(Number(item.rate)||0)).toLocaleString("en-PK")}</strong>
            <button type="button" className="row-action row-action-danger" title="Remove line" aria-label="Remove line" onClick={() => setLineItems((prev) => prev.filter((line) => line.id !== item.id))}><Trash2 size={14}/></button>
          </div>)}
          {lineItems.map(item => <div key={`tax-${item.id}`} className="form-grid"><div className="field"><label>{item.name || "Item"} - tax amount (Rs.)</label><input className="input" type="number" min="0" step="0.01" value={item.tax} onChange={event => setLineItems(prev => prev.map(line => line.id === item.id ? { ...line, tax: event.target.value } : line))}/></div><div className="field"><label>Unit</label><input className="input" value={item.unit} onChange={event => setLineItems(prev => prev.map(line => line.id === item.id ? { ...line, unit: event.target.value } : line))}/></div></div>)}
          <div className="line-total"><span>Grand total including line tax</span><strong>Rs. {lineTotal.toLocaleString("en-PK")}</strong></div>
        </div>}
        <div className="field"><label>Document amount (Rs.)</label><input className="input" type="number" min="0" step="0.01" value={lineItems.length ? String(lineTotal) : amount} readOnly={lineItems.length > 0} onChange={(e) => setAmount(e.target.value)}/><small className="field-hint">{lineItems.length ? "Calculated from line items" : "Enter a total or add line items above"}</small></div>
        <div className="form-note full-span"><span>✦</span> Document numbers are assigned by the server. Saved bills include the reviewed item quantities, rates and tax amounts.</div>
        {formError && <div className="form-error full-span">{formError}</div>}
        <button id="document-form-submit" type="submit" hidden/>
      </form>
    </Modal>

    <Modal open={!!view} onClose={() => setView(null)} title={`${config.singular} details`} subtitle="Saved document details." size="md" footer={<button className="btn btn-primary" onClick={() => setView(null)}>Close</button>}>
      {view && <div className="detail-list"><div><span>Document number</span><strong>{view.number}</strong></div><div><span>Customer</span><strong>{view.customer}</strong></div><div><span>Date</span><strong>{view.date}</strong></div><div><span>PO reference</span><strong>{view.po}</strong></div><div><span>Amount</span><strong>{money(view.amount)}</strong></div><div><span>Status</span><StatusPill value={view.status}/></div></div>}
      {view && (view as BusinessRecord).items?.map((item, index) => <div className="review-line" key={index}><span>{item.description}</span><span>{item.quantity} {item.unit} x {money(item.price)}</span><strong>{money(item.quantity * item.price + item.tax)} (tax {money(item.tax)})</strong></div>)}
      {view && <div className="detail-list">{active.filter(record => record.id !== view.id && ["bills", "invoices", "delivery-challans"].includes(record.kind) && (record.id === ((view as BusinessRecord).billId || view.id) || record.billId === ((view as BusinessRecord).billId || view.id))).map(record => <div key={record.id}><span>{pageMeta[record.kind].singular}</span><a href={`#/${record.kind}`}>{record.number}</a></div>)}</div>}
    </Modal>
  </div>;
}
