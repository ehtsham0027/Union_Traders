import { useState } from "react";
import { Building2, FileText, Hash, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { SearchableSelect } from "../components/SearchableSelect";
import { useWorkspace } from "../business";

const initial = [
  { type: "Bill", prefix: "BIL-", next: "000001", suffix: "", padding: "6" },
  { type: "Invoice", prefix: "INV-", next: "000001", suffix: "", padding: "6" },
  { type: "Delivery Challan", prefix: "DC-", next: "000001", suffix: "", padding: "6" },
  { type: "Quotation", prefix: "QT-", next: "000001", suffix: "", padding: "6" },
];

export function Settings({ onToast }: { onToast: (message: string) => void }) {
  const { firms } = useWorkspace();
  const [tab, setTab] = useState("Numbering");
  const [firm, setFirm] = useState("");
  const [sequences, setSequences] = useState(initial);
  const [showPrice, setShowPrice] = useState(false);
  const [showTax, setShowTax] = useState(false);
  const [showTotals, setShowTotals] = useState(false);
  const tabs = [{ name: "Numbering", icon: Hash }, { name: "Document templates", icon: FileText }, { name: "Firms", icon: Building2 }, { name: "Users & roles", icon: Users }, { name: "General", icon: SlidersHorizontal }];
  const update = (index: number, key: string, value: string) => setSequences((prev) => prev.map((s,i) => i === index ? { ...s, [key]: value } : s));
  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">WORKSPACE PREFERENCES</span><h1>Settings</h1><p>Configure firm-level documents, numbering and access preferences.</p></div><button className="btn btn-primary" onClick={() => onToast("Settings saved locally for this UI preview.")}>Save changes</button></div>
    <div className="settings-layout">
      <div className="panel settings-nav">{tabs.map(({name,icon:Icon})=><button key={name} className={tab===name?"active":""} onClick={()=>setTab(name)}><Icon size={17}/>{name}</button>)}</div>
      <div className="panel settings-content">
        {tab === "Numbering" && <>
          <div className="settings-heading"><div className="settings-heading-icon"><Hash size={19}/></div><div><h2>Document numbering</h2><p>Control automatic numbering independently for each firm and document type.</p></div></div>
          <div className="settings-firm-row"><SearchableSelect label="Configure firm" value={firm} options={firms} onChange={setFirm}/><div className="settings-help"><ShieldCheck size={15}/> Changes apply to the selected firm only.</div></div>
          <div className="sequence-list">{sequences.map((s,i)=><div className="sequence-card" key={s.type}><div className="sequence-title"><div><strong>{s.type}</strong><span>Next number preview</span></div><code>{s.prefix}{s.next}{s.suffix}</code></div><div className="sequence-fields"><div className="field"><label>Prefix</label><input className="input" value={s.prefix} onChange={(e)=>update(i,"prefix",e.target.value)}/></div><div className="field"><label>Next sequence</label><input className="input" value={s.next} onChange={(e)=>update(i,"next",e.target.value)}/></div><div className="field"><label>Number width</label><input className="input" type="number" min="1" max="12" value={s.padding} onChange={(e)=>update(i,"padding",e.target.value)}/></div><div className="field"><label>Suffix (optional)</label><input className="input" value={s.suffix} onChange={(e)=>update(i,"suffix",e.target.value)} placeholder="e.g. /26"/></div></div><div className="sequence-actions"><button className="btn btn-outline btn-sm" onClick={()=>{ if(window.confirm(`Reset ${s.type} sequence for ${firm}? Existing document numbers will not change.`)){update(i,"next","000001");onToast(`${s.type} sequence reset in the UI preview.`);} }}><Hash size={14}/> Reset sequence</button><span>Existing document numbers remain unchanged.</span></div></div>)}</div>
          <div className="form-note"><span>✦</span> Sequence changes are applied to future documents only. Duplicate numbers are prevented by the backend.</div>
        </>}
        {tab === "Document templates" && <>
          <div className="settings-heading"><div className="settings-heading-icon"><FileText size={19}/></div><div><h2>Delivery Challan visibility</h2><p>Choose which financial details appear on each firm's delivery challan.</p></div></div>
          <SearchableSelect label="Configure firm" value={firm} options={firms} onChange={setFirm}/>
          <div className="visibility-list">{[{label:"Show unit prices",value:showPrice,set:setShowPrice},{label:"Show tax percentages and amounts",value:showTax,set:setShowTax},{label:"Show subtotal and grand total",value:showTotals,set:setShowTotals}].map((item)=><label className="visibility-row" key={item.label}><div><strong>{item.label}</strong><span>Controls printed Delivery Challan only; transaction data is preserved.</span></div><button type="button" className={`toggle ${item.value?"on":""}`} onClick={()=>item.set(!item.value)} aria-pressed={item.value}><i/></button></label>)}</div>
          <div className="template-preview"><div className="template-preview-head"><span>DELIVERY CHALLAN</span><strong>DC-AUTO</strong></div><div className="template-preview-line"/><div className="template-preview-line short"/><div className="template-preview-table"><span>Description</span><span>Qty</span>{(showPrice||showTax||showTotals)&&<span>Amount</span>}</div><div className="template-preview-line"/><div className="template-preview-line short"/></div>
        </>}
        {tab === "Firms" && <div className="settings-placeholder"><Building2 size={28}/><h2>Firm profiles</h2><p>Manage legal details, contact information, logos and document identities for each firm.</p><button className="btn btn-outline" onClick={()=>onToast("Open Firms from the sidebar to edit firm profiles.")}>Go to firms</button></div>}
        {tab === "Users & roles" && <div className="settings-placeholder"><Users size={28}/><h2>Users & permissions</h2><p>Manage employees, assign firm access and control permitted actions.</p><button className="btn btn-outline" onClick={()=>onToast("User and role management will be connected to the backend.")}>Manage users</button></div>}
        {tab === "General" && <div className="settings-placeholder"><SlidersHorizontal size={28}/><h2>General preferences</h2><p>Configure date format, locale, currency, session preferences and application-wide defaults.</p><button className="btn btn-outline" onClick={()=>onToast("General preferences saved in the UI preview.")}>Save preferences</button></div>}
      </div>
    </div>
  </div>;
}
