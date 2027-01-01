import {normalizeCommissionRate} from '../../server/src/shared/bill-adjustment';
import {DateInput} from '../components/DateInput';
import {CustomerFinance} from '../components/CustomerFinance';
import { useMemo, useRef, useState, type FormEvent } from "react";
import { Download, Plus, RefreshCw, Search, SlidersHorizontal } from "lucide-react";
import { Modal } from "../components/Modal";
import { SearchableSelect } from "../components/SearchableSelect";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { businessRequest, useWorkspace, useRecordList, exportRecords, type BusinessRecord } from "../business";
import type { MasterRow, PageKey } from "../types";

const titles: Record<"customers" | "products" | "firms", { title: string; description: string; singular: string }> = {
  customers: { title: "Customers", description: "Manage your shared customer directory and firm associations.", singular: "Customer" },
  products: { title: "Products & Services", description: "Manage shared catalogue items and firm-specific prices.", singular: "Product or service" },
  firms: { title: "Firms", description: "Manage business identities and document presentation settings.", singular: "Firm" },
};

export function MasterDataPage({ page, onToast }: { page: PageKey; onToast: (message: string) => void }) {
  const key = page as "customers" | "products" | "firms";
  const meta = titles[key];
  const { active, firms, capabilities, canModule } = useWorkspace(true);
  const [sort, setSort] = useState("name"), [direction, setDirection] = useState<"asc" | "desc">("asc");
  const [listPage, setListPage] = useState(1), [pageSize, setPageSize] = useState(25);
  const [query, setQuery] = useState("");
  const [dirty, setDirty] = useState(false);
  const openingRequest=useRef(0);
  const closeForm = () => { if (!dirty || window.confirm("Discard unsaved directory changes?")){openingRequest.current++;setModal(false);} };
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<MasterRow | null>(null);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [firm, setFirm] = useState((firms[0] || ""));
  const [openingBalance,setOpeningBalance]=useState('0.00'),[openingBalanceDate,setOpeningBalanceDate]=useState(new Date().toISOString().slice(0,10)),[openingVersion,setOpeningVersion]=useState(0);
  const [saving,setSaving]=useState(false),[openingLoading,setOpeningLoading]=useState(false);
  const [price, setPrice] = useState("0");
  const [firmIds, setFirmIds] = useState<string[]>([]);
  const [prices, setPrices] = useState<Record<string, number>>({});
  const [logoDataUrl, setLogoDataUrl] = useState("");
  const [address, setAddress] = useState("");
  const [taxNumber, setTaxNumber] = useState("");
  const [commissionRate,setCommissionRate]=useState("0");
  const [gstNumber, setGstNumber] = useState("");
  const [view, setView] = useState<MasterRow | null>(null);
  const [showColumns, setShowColumns] = useState(false);
  const [hidden, setHidden] = useState<string[]>([]);
  const [error, setError] = useState("");
  const { records, total, error: loadError, refresh } = useRecordList({ kind: key, q: query, page: listPage, pageSize, sort, direction });
  const filtered = records as MasterRow[];

  const openNew = () => { openingRequest.current++;setOpeningLoading(false); setDirty(false); setEditing(null); setCommissionRate("0"); setOpeningBalance("0.00");setOpeningBalanceDate(new Date().toISOString().slice(0,10));setOpeningVersion(0); setName(""); setContact(""); setPhone(""); setEmail(""); setFirm((firms[0] || "")); setPrice("0"); setFirmIds([]); setPrices({}); setLogoDataUrl(""); setAddress(""); setTaxNumber(""); setGstNumber(""); setError(""); setModal(true); };
  const openEdit = (row: MasterRow) => { const request=++openingRequest.current; setOpeningBalance("0.00");setOpeningVersion(0);if(key==="customers"&&canModule("customer-finance")){setOpeningLoading(true);void businessRequest(`customers/${row.id}/finance`,undefined,"GET").then(({finance})=>{if(request!==openingRequest.current)return;setOpeningBalance(finance.openingBalance);setOpeningBalanceDate(finance.openingBalanceDate||new Date().toISOString().slice(0,10));setOpeningVersion(finance.openingVersion);}).catch(e=>{if(request===openingRequest.current)setError(e.message);}).finally(()=>{if(request===openingRequest.current)setOpeningLoading(false);});} setDirty(false); setEditing(row); setName(row.name); setContact(row.contact || ""); setPhone(row.phone || ""); setEmail(row.email || ""); setFirm(row.firm || (firms[0] || "")); setPrice(String(row.price || 0)); const details = row as BusinessRecord; setCommissionRate(details.commissionRate??"0"); setFirmIds(details.firmIds || []); setPrices(details.prices || {}); setLogoDataUrl(details.logoDataUrl || ""); setAddress(details.address || ""); setTaxNumber(details.taxNumber || ""); setGstNumber(details.gstNumber || ""); setError(""); setModal(true); };
  const save = async (e: FormEvent) => {
    e.preventDefault();if(saving||openingLoading)return;
    if (!name.trim()) { setError("Name is required."); return; }
    if(key==="customers"){try{normalizeCommissionRate(commissionRate);}catch(e){setError((e as Error).message);return;}}
    const record = { ...(key==="customers"?{commissionRate}:{}), ...(key==="customers"&&canModule("customer-finance","edit")?{openingBalance,openingBalanceDate,openingVersion}:{}),version:(editing as BusinessRecord)?.version||1,name, contact, phone, email, firm: firmIds.length ? active.filter(row => firmIds.includes(row.id)).map(row => row.name).join(", ") : "All firms", firmIds, prices, logoDataUrl, address, taxNumber, ...(key === "firms" ? { gstNumber } : {}), price: Number(price), status: "Active" };
    setSaving(true);try {
      await businessRequest(editing ? `records/${editing.id}` : `records/${key}`, record, editing ? "PATCH" : "POST");
      setModal(false); onToast(`${meta.singular} ${editing ? "updated" : "added"}.`);
    } catch (error) { setError(error instanceof Error ? error.message : "Could not save record."); }finally{setSaving(false);}

  };
  const columns: TableColumn<MasterRow>[] = key === "customers" ? [
    { key: "id", label: "Customer ID", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Customer name", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "contact", label: "Contact person" },
    { key: "phone", label: "Phone" },
    { key: "taxNumber", label: "NTN", sortable: false, render: (r) => (r as BusinessRecord).taxNumber || "—" },
    { key: "commissionRate", label: "Commission %", sortable: false, render: (r) => `${(r as BusinessRecord).commissionRate??"0"}%` },
    { key: "firm", label: "Firm association" },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ] : key === "products" ? [
    { key: "id", label: "Code", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Product / service", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "price", label: "Base price", render: (r) => <strong>Rs. {(r.price || 0).toLocaleString("en-PK")}</strong> },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ] : [
    { key: "id", label: "Firm ID", render: (r) => <span className="muted-code">{r.id}</span> },
    { key: "name", label: "Firm name", render: (r) => <strong className="table-primary">{r.name}</strong> },
    { key: "contact", label: "Office" },
    { key: "phone", label: "Phone" },
    { key: "email", label: "Email" },
    { key: "taxNumber", label: "NTN No.", sortable: false, render: (r) => (r as BusinessRecord).taxNumber || "—" },
    { key: "gstNumber", label: "GST No.", sortable: false, render: (r) => (r as BusinessRecord).gstNumber || "—" },
    { key: "status", label: "Status", render: (r) => <StatusPill value={r.status || "Active"}/> },
  ];

  return <div className="page-stack">
    <div className="page-title-row"><div><p>{meta.description}</p></div>{canModule(key,"create") && <button className="btn btn-primary" onClick={openNew}><Plus size={17}/> Add {meta.singular}</button>}</div>
    {loadError && <div className="form-error" role="alert">{loadError}</div>}
    <div className="panel table-panel">
      <div className="table-toolbar"><div className="table-search"><Search size={16}/><input placeholder={`Search ${meta.title.toLowerCase()}...`} value={query} onChange={(e) => { setQuery(e.target.value); setListPage(1); }}/></div><div className="toolbar-filters"><button className="icon-button toolbar-icon" title="Refresh" onClick={() => void refresh()}><RefreshCw size={16}/></button><button className="icon-button toolbar-icon" title="Columns" onClick={() => setShowColumns(!showColumns)}><SlidersHorizontal size={17}/></button><button className="icon-button toolbar-icon" title="Export" onClick={() => { void exportRecords(key, { q: query }).catch(error => onToast(error.message)); }}><Download size={16}/></button></div></div>
      {showColumns && <div className="toolbar-filters">{columns.map(column => <label className="check-label" key={String(column.key)}><input type="checkbox" checked={!hidden.includes(String(column.key))} onChange={e => setHidden(prev => e.target.checked ? prev.filter(key => key !== column.key) : [...prev, String(column.key)])}/>{column.label}</label>)}</div>}
      <div className="table-context"><span><strong>{total}</strong> records</span><span className="firm-context">Shared directory · Firm-aware pricing</span></div>
      <DataTable allowed={(_row,action) => canModule(key,action)} rows={filtered} columns={columns.filter(column => !hidden.includes(String(column.key)))} sorting={{ key: sort, direction, onChange: (key, value) => { setSort(key); setDirection(value); setListPage(1); } }} pagination={{ page: listPage, pageSize, total, onChange: (page, size) => { setListPage(page); setPageSize(size); } }} onView={setView} onEdit={openEdit} onDelete={async (r) => { if (window.confirm(`Move ${r.name} to the Recycle Bin?`)) { try { await businessRequest(`records/${r.id}`, undefined, "DELETE"); onToast("Record moved to the Recycle Bin."); } catch (error) { onToast(error instanceof Error ? error.message : "Could not delete record."); } } }}/>
    </div>
    <Modal open={modal} onClose={closeForm} title={`${editing ? "Edit" : "Add"} ${meta.singular}`} subtitle="Keep your shared directory clean and up to date." size="lg" footer={<><button className="btn btn-outline" onClick={closeForm}>Cancel</button><button className="btn btn-primary" disabled={saving||openingLoading} onClick={() => document.getElementById("master-submit")?.click()}>{editing ? "Save changes" : "Save record"}</button></>}>
      <form className="form-grid" onChange={() => setDirty(true)} onSubmit={save}>
        <div className="form-section-heading full-span"><span>01</span><div><strong>Basic information</strong><small>Enter the main details for this record.</small></div></div>
        <div className="field full-span"><label>{key === "products" ? "Product / service name" : key === "firms" ? "Firm name" : "Customer name"} <em>*</em></label><input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Enter name"/></div>
        {key !== "products" && <><div className="field"><label>Contact person / office</label><input className="input" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Contact name"/></div><div className="field"><label>Phone</label><input className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+92 ..."/></div><div className="field full-span"><label>Email address</label><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com"/></div></>}
        {key === "customers" && <div className="field"><label htmlFor="customer-ntn">NTN (optional)</label><input id="customer-ntn" className="input" type="text" maxLength={120} value={taxNumber} onChange={e => setTaxNumber(e.target.value)} placeholder="Enter NTN if available"/></div>}
        {key === "customers" && <div className="field"><label htmlFor="customer-commission">Default commission %</label><input id="customer-commission" className="input" inputMode="decimal" maxLength={30} value={commissionRate} onChange={e=>setCommissionRate(e.target.value)}/></div>}
        {key === 'customers'&&canModule('customer-finance','edit')&&<><div className="field"><label htmlFor="opening-balance">Opening balance (PKR)</label><input id="opening-balance" disabled={openingLoading} className="input" type="number" step="0.01" value={openingBalance} onChange={e=>setOpeningBalance(e.target.value)}/><small>Positive: customer owes us. Negative: we owe the customer.</small></div><div className="field"><label htmlFor="opening-date">Opening balance date</label><DateInput id="opening-date" disabled={openingLoading} className="input" type="date" value={openingBalanceDate} onChange={e=>setOpeningBalanceDate(e.target.value)}/></div></>}
        {key === "customers" && <fieldset className="full-span"><legend>Associated firms</legend><small>Leave all unchecked for all firms.</small>{active.filter(row => row.kind === "firms").map(row => <label className="check-label" key={row.id}><input type="checkbox" checked={firmIds.includes(row.id)} onChange={e => setFirmIds(prev => e.target.checked ? [...prev, row.id] : prev.filter(id => id !== row.id))}/>{row.name}</label>)}</fieldset>}
        {key === "products" && <><div className="field"><label>Base price (Rs.)</label><input className="input" type="number" value={price} onChange={(e) => setPrice(e.target.value)}/></div><fieldset className="full-span"><legend>Firm-specific prices (optional)</legend>{active.filter(row => row.kind === "firms").map(row => <div className="field" key={row.id}><label>{row.name}</label><input className="input" type="number" min="0" step="0.01" placeholder="Use base price" value={prices[row.id] ?? ""} onChange={e => setPrices(prev => { const next = { ...prev }; if (e.target.value === "") delete next[row.id]; else next[row.id] = Number(e.target.value); return next; })}/></div>)}</fieldset></>}
        {key === "firms" && <><div className="field full-span"><label>Firm logo (PNG, JPEG or WebP, up to 64 KB)</label><input className="input" type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 64 * 1024 || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) { setError("Choose a PNG, JPEG or WebP logo smaller than 64 KB."); return; } const reader = new FileReader(); reader.onload = () => { const image=new Image();image.onload=()=>{const canvas=document.createElement('canvas');const scale=Math.min(1,320/image.width,120/image.height);canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));const ctx=canvas.getContext('2d');if(!ctx){setError('Could not read this logo.');return;}ctx.drawImage(image,0,0,canvas.width,canvas.height);const png=canvas.toDataURL('image/png');if(png.length>89000){setError('Choose a smaller logo for printing.');return;}setLogoDataUrl(png);setDirty(true);};image.onerror=()=>setError('Choose a valid image file.');image.src=String(reader.result); }; reader.readAsDataURL(file); }}/>{logoDataUrl && <><img src={logoDataUrl} alt="Firm logo preview" style={{ maxWidth: 160, maxHeight: 80 }}/><button type="button" className="btn btn-outline" onClick={() => { setLogoDataUrl(""); setDirty(true); }}>Remove logo</button></>}</div><div className="field full-span"><label>Legal / postal address</label><textarea className="input" value={address} onChange={e => setAddress(e.target.value)}/></div><div className="field"><label htmlFor="firm-ntn">NTN No.</label><input id="firm-ntn" className="input" type="text" maxLength={120} value={taxNumber} onChange={e => setTaxNumber(e.target.value)}/></div><div className="field"><label htmlFor="firm-gst">GST No.</label><input id="firm-gst" className="input" type="text" maxLength={120} value={gstNumber} onChange={e => setGstNumber(e.target.value)}/></div></>}
        {error && <div className="form-error full-span">{error}</div>}
        <button id="master-submit" type="submit" hidden/>
      </form>
    </Modal>
    <Modal open={!!view} onClose={() => setView(null)} title="Directory details">{view&&key==="customers"&&canModule("customer-finance")&&<CustomerFinance customerId={view.id}/>} {view && <div className="detail-list">{Object.entries(view).filter(([key, value]) => !["kind", "items", "deleted"].includes(key) && value != null).map(([key, value]) => <div key={key}><span>{key === "commissionRate" ? "Default commission %" : key === "taxNumber" ? "NTN No." : key === "gstNumber" ? "GST No." : key}</span><strong>{typeof value === "object" ? JSON.stringify(value) : String(value)}</strong></div>)}</div>}</Modal>
  </div>;
}
