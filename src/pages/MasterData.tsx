import { useMemo, useState, type FormEvent } from "react";
import { Download, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { Modal } from "../components/Modal";
import { SearchableSelect } from "../components/SearchableSelect";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { businessRequest, useWorkspace } from "../business";
import type { MasterRow, PageKey } from "../types";

const titles: Record<"customers" | "products" | "firms", { title: string; description: string; singular: string }> = {
  customers: { title: "Customers", description: "Manage your shared customer directory and firm associations.", singular: "Customer" },
  products: { title: "Products & Services", description: "Manage shared catalogue items and firm-specific prices.", singular: "Product or service" },
  firms: { title: "Firms", description: "Manage business identities and document presentation settings.", singular: "Firm" },
};

export function MasterDataPage({ page, onToast }: { page: PageKey; onToast: (message: string) => void }) {
  const key = page as "customers" | "products" | "firms";
  const meta = titles[key];
  const { active, firms, error: loadError, refresh } = useWorkspace();
  const rows = active.filter(row => row.kind === key) as MasterRow[];
  const [query, setQuery] = useState("");
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<MasterRow | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [firm, setFirm] = useState((firms[0] || ""));
  const [unit, setUnit] = useState("Unit");
  const [price, setPrice] = useState("0");
  const [error, setError] = useState("");
  const filtered = useMemo(() => rows.filter((r) => [r.id, r.name, r.contact || "", r.email || ""].join(" ").toLowerCase().includes(query.toLowerCase())), [rows, query]);

  const openNew = () => { setEditing(null); setName(""); setContact(""); setPhone(""); setEmail(""); setFirm((firms[0] || "")); setUnit("Unit"); setPrice("0"); setError(""); setModal(true); };
  const openEdit = (row: MasterRow) => { setEditing(row); setName(row.name); setContact(row.contact || ""); setPhone(row.phone || ""); setEmail(row.email || ""); setFirm(row.firm || (firms[0] || "")); setUnit(row.unit || "Unit"); setPrice(String(row.price || 0)); setError(""); setModal(true); };
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) { setError("Name is required."); return; }
    const record: Omit<MasterRow, "id"> = { name, contact, phone, email, firm, unit, price: Number(price), category: key === "products" ? "Part" : undefined, status: "Active" };
    try {
      await businessRequest(editing ? `records/${editing.id}` : `records/${key}`, record, editing ? "PATCH" : "POST");
      setModal(false); onToast(`${meta.singular} ${editing ? "updated" : "added"}.`);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save record."); }

  };
  const columns: TableColumn<MasterRow>[] = key === "customers" ? [
    { key: "id", label: "Customer ID", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Customer name", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "contact", label: "Contact person" },
    { key: "phone", label: "Phone" },
    { key: "firm", label: "Firm association" },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ] : key === "products" ? [
    { key: "id", label: "Code", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Product / service", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "category", label: "Type" },
    { key: "unit", label: "Unit" },
    { key: "price", label: "Base price", render: (r) => <strong>Rs. {(r.price || 0).toLocaleString("en-PK")}</strong> },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ] : [
    { key: "id", label: "Firm ID", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Firm name", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "contact", label: "Office" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email" },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ];

  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">DIRECTORY MANAGEMENT</span><h1>{meta.title}</h1><p>{meta.description}</p></div><button className="btn btn-primary" onClick={openNew}><Plus size={17}/> Add {meta.singular}</button></div>
    {loadError && <div className="form-error" role="alert">{loadError}</div>}
    <div className="panel table-panel">
      <div className="table-toolbar"><div className="table-search"><Search size={16}/><input placeholder={`Search ${meta.title.toLowerCase()}...`} value={query} onChange={(e) => setQuery(e.target.value)}/></div><div className="toolbar-filters"><button className="icon-button toolbar-icon" title="Refresh" onClick={() => void refresh()}><RefreshCw size={16}/></button><button className="icon-button toolbar-icon" title="Columns" onClick={() => onToast("Column settings will be available in a later build.")}><SlidersHorizontal size={17}/></button><button className="icon-button toolbar-icon" title="Export" onClick={() => onToast("Export will be connected to the backend.")}><Download size={16}/></button></div></div>
      <div className="table-context"><span><strong>{filtered.length}</strong> records</span><span className="firm-context">Shared directory · Firm-aware pricing</span></div>
      <DataTable rows={filtered} columns={columns} onView={(r) => onToast(`${r.name} · ${r.id}`)} onEdit={openEdit} onDelete={async (r) => { if (window.confirm(`Move ${r.name} to the Recycle Bin?`)) { try { await businessRequest(`records/${r.id}`, undefined, "DELETE"); onToast("Record moved to the Recycle Bin."); } catch (error) { onToast(error instanceof Error ? error.message : "Could not delete record."); } } }}/>
    </div>
    <Modal open={modal} onClose={() => setModal(false)} title={`${editing ? "Edit" : "Add"} ${meta.singular}`} subtitle="Keep your shared directory clean and up to date." size="lg" footer={<><button className="btn btn-outline" onClick={() => setModal(false)}>Cancel</button><button className="btn btn-primary" onClick={() => document.getElementById("master-submit")?.click()}>{editing ? "Save changes" : "Save record"}</button></>}>
      <form className="form-grid" onSubmit={save}>
        <div className="form-section-heading full-span"><span>01</span><div><strong>Basic information</strong><small>Enter the main details for this record.</small></div></div>
        <div className="field full-span"><label>{key === "products" ? "Product / service name" : key === "firms" ? "Firm name" : "Customer name"} <em>*</em></label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter name"/></div>
        {key !== "products" && <><div className="field"><label>Contact person / office</label><input className="input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Contact name"/></div><div className="field"><label>Phone</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 ..."/></div><div className="field full-span"><label>Email address</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com"/></div></>}
        {key === "customers" && <SearchableSelect label="Associated firm" value={firm} options={["All firms", ...firms]} onChange={setFirm}/>}
        {key === "products" && <><div className="field"><label>Unit</label><input className="input" value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="Bag, Kg, Cft..."/></div><div className="field"><label>Base price (Rs.)</label><input className="input" type="number" value={price} onChange={(e) => setPrice(e.target.value)}/></div><div className="form-note full-span"><span>✦</span> Services can be marked tax-free in the full product editor. Firm-specific prices are configured separately.</div></>}
        {key === "firms" && <div className="form-note full-span"><span>✦</span> Each firm can have its own logo, document layouts, typography and numbering sequences.</div>}
        {error && <div className="form-error full-span">{error}</div>}
        <button id="master-submit" type="submit" hidden/>
      </form>
    </Modal>
  </div>;
}
