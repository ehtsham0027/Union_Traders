import { useRef, useState } from "react";
import { CheckCircle2, CloudUpload, FileText, FileUp, Info, Search, ShieldCheck, Sparkles, UploadCloud, X } from "lucide-react";
import { Modal } from "../components/Modal";
import { DataTable, StatusPill, type TableColumn } from "../components/DataTable";
import { initialDocuments } from "../data";
import type { DocumentRow } from "../types";

export function PurchaseOrders({ onToast }: { onToast: (message: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rows = initialDocuments["purchase-orders"].filter((r) => [r.number, r.customer].join(" ").toLowerCase().includes(query.toLowerCase()));
  const columns: TableColumn<DocumentRow>[] = [
    { key: "number", label: "PO number", render: (r) => <strong className="table-primary">{r.number}</strong> },
    { key: "date", label: "Received date" },
    { key: "customer", label: "Customer" },
    { key: "amount", label: "PO value", render: (r) => <strong>Rs. {r.amount.toLocaleString("en-PK")}</strong> },
    { key: "status", label: "Review status", render: (r) => <StatusPill value={r.status}/> },
  ];
  const handleFile = (f?: File) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".pdf")) { onToast("Please choose a PDF file.",); return; }
    if (f.size > 25 * 1024 * 1024) { onToast("The file must be 25 MB or smaller."); return; }
    setFile(f);
  };
  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">DOCUMENT INTAKE</span><h1>Purchase Orders</h1><p>Upload customer POs, review extracted details and convert them into transactions.</p></div><button className="btn btn-outline" onClick={() => onToast("The OCR endpoint will be connected in the backend integration phase.")}><Info size={16}/> OCR connection details</button></div>
    <div className="po-workspace">
      <div className="panel upload-panel">
        <div className="panel-heading"><div><h2>Upload purchase order</h2><p>Start with a PDF from your customer.</p></div><span className="upload-badge"><ShieldCheck size={14}/> Secure upload</span></div>
        <div className={`dropzone ${file ? "has-file" : ""}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); handleFile(e.dataTransfer.files[0]); }}>
          {file ? <><div className="drop-icon success"><FileText size={25}/></div><strong>{file.name}</strong><span>{(file.size / 1024 / 1024).toFixed(2)} MB · Ready for review</span><button className="text-link" onClick={() => setFile(null)}>Remove file</button></> : <><div className="drop-icon"><CloudUpload size={28}/></div><strong>Drag and drop your PO here</strong><span>or browse files from your device</span><button className="btn btn-outline btn-sm" onClick={() => inputRef.current?.click()}><FileUp size={15}/> Choose PDF</button><small>PDF only · Maximum file size 25 MB</small></>}
          <input ref={inputRef} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => handleFile(e.target.files?.[0])}/>
        </div>
        <div className="upload-footer"><div><strong>What happens next?</strong><span>OCR extracts key details for your review. Nothing is saved until you confirm it.</span></div><button className="btn btn-primary" disabled={!file} onClick={() => setReviewOpen(true)}><Sparkles size={16}/> Preview OCR review</button></div>
      </div>
      <div className="panel ocr-info-panel">
        <div className="ocr-illustration"><div className="ocr-orbit orbit-one"/><div className="ocr-orbit orbit-two"/><div className="ocr-file"><FileText size={34}/><span>PDF</span></div><div className="ocr-spark spark-one">✦</div><div className="ocr-spark spark-two">✧</div></div>
        <h3>Less typing. More clarity.</h3><p>BuildTrack OCR helps identify the key information in your customer's purchase order.</p>
        <ul><li><CheckCircle2 size={16}/> Purchase order number and dates</li><li><CheckCircle2 size={16}/> Customer and supplier details</li><li><CheckCircle2 size={16}/> Items, quantities and prices</li><li><CheckCircle2 size={16}/> Totals and validation notes</li></ul>
        <div className="ocr-note"><Info size={15}/> Human review is always required before saving.</div>
      </div>
    </div>
    <div className="panel table-panel">
      <div className="panel-heading po-list-heading"><div><h2>Recent purchase orders</h2><p>Review the latest uploads and conversions.</p></div><div className="table-search compact-search"><Search size={15}/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search PO or customer..."/></div></div>
      <DataTable rows={rows} columns={columns} onView={(r) => onToast(`Opening ${r.number} preview.`)} onEdit={(r) => onToast(`Reviewing ${r.number}.`)} onPrint={(r) => onToast(`Print ${r.number} preview.`)}/>
    </div>
    <Modal open={reviewOpen} onClose={() => setReviewOpen(false)} title="Review extracted purchase order" subtitle="Sample review state for the frontend. Live OCR will be connected to your existing BuildTrack API in the backend phase." size="xl" footer={<><button className="btn btn-outline" onClick={() => setReviewOpen(false)}>Close review</button><button className="btn btn-primary" onClick={() => { setReviewOpen(false); onToast("OCR review UI demonstrated. No transaction was saved."); }}>Confirm review (demo)</button></>}>
      <div className="review-banner"><Sparkles size={18}/><div><strong>Extraction preview ready</strong><span>{file?.name || "sample-purchase-order.pdf"} · Human verification required</span></div><StatusPill value="Pending review"/></div>
      <div className="form-grid review-grid">
        <div className="field"><label>PO number</label><input className="input" defaultValue="PO-7842"/></div>
        <div className="field"><label>PO date</label><input className="input" type="date" defaultValue="2026-01-28"/></div>
        <div className="field"><label>Customer</label><input className="input" defaultValue="ABC Construction (Pvt) Ltd."/></div>
        <div className="field"><label>Detected total (Rs.)</label><input className="input" defaultValue="642000"/></div>
      </div>
      <div className="review-lines"><div className="review-lines-head"><strong>Extracted line items</strong><span>2 sample rows</span></div><div className="review-line"><span>Cement (50 kg)</span><span>500 Bag</span><strong>Rs. 600,000</strong></div><div className="review-line"><span>Steel Bar (12 mm)</span><span>20 Kg</span><strong>Rs. 42,000</strong></div></div>
      <div className="form-note"><span>✦</span> Verify the original PDF before confirming. OCR output is never automatically posted.</div>
    </Modal>
  </div>;
}
