import { useEffect, useRef, useState, type FormEvent } from "react";
import { CloudUpload, FileText, FileUp, LoaderCircle, Plus, Search, Sparkles, Trash2 } from "lucide-react";
import { Modal } from "../components/Modal";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { SearchableSelect } from "../components/SearchableSelect";
import { businessRequest, useWorkspace } from "../business";
import { normalizeOcr, type ReviewItem } from "../ocr";
import type { DocumentRow } from "../types";

type Extraction = { id: string; fileName: string; result: Record<string, any> };
const money = (value: number) => `Rs. ${value.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function PurchaseOrders({ firm, onToast, onBillCreated }: { firm: string; onToast: (message: string) => void; onBillCreated: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { active, firms, error: loadError } = useWorkspace();
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [processing, setProcessing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [extraction, setExtraction] = useState<Extraction | null>(null);
  const [customer, setCustomer] = useState("");
  const [selectedFirm, setSelectedFirm] = useState("");
  const [po, setPo] = useState("");
  const [date, setDate] = useState("");
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [reviewed, setReviewed] = useState(false);
  const [view, setView] = useState<DocumentRow | null>(null);
  useEffect(() => {
    if (!file) { setPreviewUrl(""); return; }
    const url = URL.createObjectURL(file); setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const rows = active.filter(row => row.kind === "purchase-orders" && (!firm || row.firm === firm) && [row.number, row.customer].join(" ").toLowerCase().includes(query.toLowerCase())) as DocumentRow[];
  const normalized = extraction ? normalizeOcr(extraction.result) : null;
  const subtotal = items.reduce((sum, item) => sum + Math.round(Number(item.quantity) * Number(item.price) * 100), 0) / 100;
  const taxTotal = items.reduce((sum, item) => sum + Math.round(Number(item.tax) * 100), 0) / 100;
  const total = Math.round((subtotal + taxTotal) * 100) / 100;
  const validItems = items.length > 0 && items.every(item => item.description.trim() && [item.quantity, item.price, item.tax].every(value => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0));
  const warnings = normalized ? [...normalized.issues] : [];
  items.forEach((item, index) => {
    if (item.sourceAmount && Math.abs(Number(item.sourceAmount) - Number(item.quantity) * Number(item.price)) > .01) warnings.push(`Line ${index + 1}: calculated amount differs from the PDF amount (${item.sourceAmount}).`);
  });
  if (normalized?.documents.length === 1) {
    const detected = normalized.documents[0].totals?.grand_total;
    if (detected !== undefined && Math.abs(Number(String(detected).replace(/,/g, "")) - total) > .01) warnings.push("The reviewed grand total differs from the OCR grand total. Verify your corrections against the PDF.");
  }
  const updateItem = (index: number, key: keyof ReviewItem, value: string) => { setItems(current => current.map((item, i) => i === index ? { ...item, [key]: value } : item)); setReviewed(false); };
  const handleFile = (selected?: File) => {
    if (!selected || processing || saving) return;
    if (!selected.name.toLowerCase().endsWith(".pdf") || selected.size <= 0 || selected.size > 25 * 1024 * 1024) { setError("Choose a non-empty PDF no larger than 25 MB."); return; }
    setFile(selected); setExtraction(null); setError(""); setReviewed(false);
  };
  const extract = async () => {
    if (!file || processing) return;
    setProcessing(true); setError(""); setExtraction(null); setReviewed(false);
    try {
      const response = await fetch("/api/business/purchase-orders/extract", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/pdf", "X-File-Name": encodeURIComponent(file.name) }, body: file, signal: AbortSignal.timeout(195000) });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Extraction failed. Please try again.");
      const data = normalizeOcr(result.result);
      setExtraction(result); setCustomer(data.customer); setPo(data.po); setDate(data.date); setItems(data.items); setSelectedFirm(firm || firms[0] || ""); setReviewOpen(true);
    } catch(error) { setError(error instanceof Error ? error.message : "Extraction failed."); }
    finally { setProcessing(false); }
  };
  const saveBill = async (event: FormEvent) => {
    event.preventDefault();
    if (!extraction || !reviewed || !validItems || normalized?.multipleOrders) return;
    setSaving(true); setError("");
    try {
      const result = await businessRequest(`purchase-orders/${extraction.id}/bill`, { customer, firm: selectedFirm, po, date, items: items.map(item => ({ description: item.description, unit: item.unit, quantity: Number(item.quantity), price: Number(item.price), tax: Number(item.tax) })), reviewed: true });
      setReviewOpen(false); setExtraction(null); setFile(null); onToast(`${result.record.number}, its invoice and delivery challan saved as linked drafts.`); onBillCreated();
    } catch(error) { setError(error instanceof Error ? error.message : "Could not create bill."); }
    finally { setSaving(false); }
  };
  const columns: TableColumn<DocumentRow>[] = [{ key: "number", label: "PO number" }, { key: "date", label: "PO date" }, { key: "customer", label: "Customer" }, { key: "amount", label: "PO value", render: row => money(row.amount) }, { key: "status", label: "Status", render: row => <StatusPill value={row.status}/> }];
  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">DOCUMENT INTAKE</span><h1>Purchase Orders</h1><p>Extract and review a PDF, then create a bill with its invoice and delivery challan.</p></div></div>
    {(error || loadError) && !reviewOpen && <div className="form-error" role="alert">{error || loadError}</div>}
    {!firms.length && <div className="form-note">Add your business under Firms before creating a bill. You can test PDF extraction now.</div>}
    <div className="panel upload-panel"><div className="panel-heading"><div><h2>Upload purchase order</h2><p>BuildTrack OCR - PDF files up to 25 MB. Processing can take up to 3 minutes.</p></div></div>
      <div className={`dropzone ${file ? "has-file" : ""}`} onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); handleFile(event.dataTransfer.files[0]); }}>
        {file ? <><div className="drop-icon success"><FileText size={25}/></div><strong>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(2)} MB</span><button className="text-link" disabled={processing} onClick={() => { setFile(null); setExtraction(null); if (inputRef.current) inputRef.current.value = ""; }}>Remove file</button></> : <><div className="drop-icon"><CloudUpload size={28}/></div><strong>Drag and drop your PO here</strong><span>or browse files from your device</span><button className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}><FileUp size={15}/> Choose PDF</button></>}
        <input ref={inputRef} type="file" accept="application/pdf,.pdf" disabled={processing} hidden onChange={event => handleFile(event.target.files?.[0])}/>
      </div>
      <div className="upload-footer"><div><strong>Review before saving</strong><span>OCR results are retained for review. No bill is created until you confirm.</span></div><button className="btn btn-primary" disabled={!file || processing} onClick={extract}>{processing ? <LoaderCircle className="spin" size={16}/> : <Sparkles size={16}/>} {processing ? "Extracting PDF..." : "Extract purchase order"}</button></div>
      {extraction && <button className="btn btn-outline" onClick={() => setReviewOpen(true)}>Reopen extraction review</button>}
    </div>
    <div className="panel table-panel"><div className="panel-heading po-list-heading"><div><h2>Saved purchase orders</h2><p>Purchase orders converted into draft bills.</p></div><div className="table-search compact-search"><Search size={15}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search PO or customer..."/></div></div><DataTable rows={rows} columns={columns} onView={setView}/></div>
    <Modal open={reviewOpen} onClose={() => { if (!saving) setReviewOpen(false); }} title="Review extracted purchase order" subtitle="Verify the PDF before saving. The bill, invoice and delivery challan will be created together as linked drafts." size="xl" footer={<><button className="btn btn-outline" disabled={saving} onClick={() => setReviewOpen(false)}>Close review</button><button type="submit" form="ocr-review-form" className="btn btn-primary" disabled={saving || !reviewed || !validItems || !selectedFirm || !!normalized?.multipleOrders}>{saving ? "Saving..." : "Create draft bill"}</button></>}>
      <form id="ocr-review-form" className="profile-form" onSubmit={saveBill}>
        {error && <div className="form-error" role="alert">{error}</div>}
        {previewUrl && <details><summary>Original PDF</summary><a href={previewUrl} target="_blank" rel="noreferrer">Open original PDF in a new tab</a><iframe title="Original purchase order PDF" src={previewUrl} className="ocr-pdf-preview"/></details>}
        <div className="form-grid"><div className="field"><label htmlFor="ocr-po">PO number</label><input id="ocr-po" className="input" required value={po} onChange={event => { setPo(event.target.value); setReviewed(false); }}/></div><div className="field"><label htmlFor="ocr-date">Bill date (from PO)</label><input id="ocr-date" className="input" type="date" required value={date} onChange={event => { setDate(event.target.value); setReviewed(false); }}/></div><div className="field"><label htmlFor="ocr-customer">Customer / buying department</label><input id="ocr-customer" className="input" required value={customer} onChange={event => { setCustomer(event.target.value); setReviewed(false); }}/></div><SearchableSelect label="Your firm" required value={selectedFirm} options={firms} onChange={value => { setSelectedFirm(value); setReviewed(false); }}/></div>
        <div className="review-lines-head"><strong>Extracted line items ({items.length})</strong><button type="button" className="btn btn-outline btn-sm" onClick={() => { setItems(current => [...current, { description: "", unit: "", quantity: "", price: "", tax: "", sourceAmount: "" }]); setReviewed(false); }}><Plus size={14}/> Add item</button></div>
        {!items.length && <div className="form-error">No structured items were detected. Check the OCR text and add the missing items manually.</div>}
        <div className="ocr-items-scroll"><table className="ocr-items-table"><thead><tr><th>Description / specification</th><th>Unit</th><th>Qty</th><th>Unit price</th><th>Tax amount</th><th>Line total</th><th/></tr></thead><tbody>{items.map((item, index) => <tr key={index}><td><input className="input" aria-label={`Item ${index + 1} description`} required value={item.description} onChange={event => updateItem(index, "description", event.target.value)}/></td><td><input className="input" aria-label={`Item ${index + 1} unit`} value={item.unit} onChange={event => updateItem(index, "unit", event.target.value)}/></td>{(["quantity", "price", "tax"] as const).map(key => <td key={key}><input className="input" type="number" min="0" step={key === "quantity" ? "0.000001" : "0.01"} required aria-label={`Item ${index + 1} ${key}`} value={item[key]} onChange={event => updateItem(index, key, event.target.value)}/></td>)}<td>{money(Number(item.quantity) * Number(item.price) + Number(item.tax))}</td><td><button type="button" className="row-action row-action-danger" aria-label={`Remove item ${index + 1}`} onClick={() => { setItems(current => current.filter((_, i) => i !== index)); setReviewed(false); }}><Trash2 size={15}/></button></td></tr>)}</tbody></table></div>
        <div className="detail-list"><div><span>Calculated subtotal</span><strong>{money(subtotal)}</strong></div><div><span>Tax amount</span><strong>{money(taxTotal)}</strong></div><div><span>Grand total</span><strong>{money(total)}</strong></div></div>
        {normalized?.documents.map((doc, index) => <details key={index}><summary>OCR details, totals and checks{normalized.documents.length > 1 ? ` - section ${index + 1}` : ""}</summary><pre className="ocr-evidence">{JSON.stringify({ metadata: doc.metadata, totals: doc.totals, validation: doc.validation, raw_text: doc.raw_text, native_text: doc.native_text }, null, 2)}</pre></details>)}
        {warnings.length > 0 && <div className="ocr-warnings"><strong>Review these issues</strong><ul>{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
        <label className="check-label"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)}/> I checked the customer, firm, PO, date, every line item, tax and totals against the original PDF, including any OCR warnings.</label>
      </form>
    </Modal>
    <Modal open={!!view} onClose={() => setView(null)} title="Saved purchase order" footer={<button className="btn btn-outline" onClick={() => setView(null)}>Close</button>}>{view && <div className="detail-list"><div><span>PO number</span><strong>{view.number}</strong></div><div><span>Customer</span><strong>{view.customer}</strong></div><div><span>Total</span><strong>{money(view.amount)}</strong></div><p>Open Bills to view and edit the saved draft and its line items.</p></div>}</Modal>
  </div>;
}
