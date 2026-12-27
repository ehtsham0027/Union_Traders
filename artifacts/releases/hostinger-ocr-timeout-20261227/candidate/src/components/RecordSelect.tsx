import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { businessRequest, type BusinessRecord } from "../business";

export function RecordSelect({ label, kind, firmId, value, onChange, required = false, allowCustom = false, unconverted=false, labelAction, error: fieldError, disabled=false }: {
  label: string; kind: string; firmId?: string; value: string;
  onChange: (value: string, record?: BusinessRecord) => void; required?: boolean; allowCustom?: boolean;
  unconverted?:boolean; labelAction?:ReactNode; error?:string;disabled?:boolean;
}) {
  const id = useId(), root = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false), [query, setQuery] = useState(""), [items, setItems] = useState<BusinessRecord[]>([]);
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [index, setIndex] = useState(0);
  useEffect(() => { const close = (event: MouseEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); }; document.addEventListener("mousedown", close); return () => document.removeEventListener("mousedown", close); }, []);
  useEffect(() => { if (!open) return; let live = true; setBusy(true); const timer = setTimeout(() => { void businessRequest(`records?${new URLSearchParams({ kind, q: query, unconverted:String(unconverted), ...(firmId ? { firmId } : {}), pageSize: "25", sort: "name", direction: "asc" })}`, undefined, "GET").then(result => { if (live) { setItems(result.records); setIndex(0); setError(""); } }).catch(error => { if (live) setError(error.message); }).finally(() => { if (live) setBusy(false); }); }, 180); return () => { live = false; clearTimeout(timer); }; }, [open, query, kind, firmId,unconverted]);
  const select = (row: BusinessRecord) => { onChange(row.name || row.number || row.id, row); setOpen(false); setQuery(""); input.current?.focus(); };
  return <div className="field searchable-field" ref={root}>{labelAction?<div className="record-label-row"><label htmlFor={id}>{label}{required && <em> *</em>}</label>{labelAction}</div>:<label htmlFor={id}>{label}{required && <em> *</em>}</label>}<div className="select-wrap"><div className="select-trigger"><Search size={14}/><input ref={input} disabled={disabled} id={id} className="record-search-input" role="combobox" aria-label={label} aria-invalid={!!fieldError} aria-describedby={fieldError?`${id}-error`:undefined} autoComplete="off" aria-expanded={open} aria-controls={`${id}-options`} aria-autocomplete="list" aria-activedescendant={open && items[index] ? `${id}-${index}` : undefined} value={open ? query : value} placeholder={value || `Select ${label.toLowerCase()}`} required={required && !value} onFocus={() => { setQuery(value); setOpen(true); }} onChange={e => { setQuery(e.target.value); setOpen(true); if (allowCustom) onChange(e.target.value); }} onKeyDown={e => {
    if (["ArrowDown", "ArrowUp", "Enter", "Escape"].includes(e.key) && open) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }
    if (e.key === "ArrowDown") { setOpen(true); setIndex(i => Math.min(i + 1, items.length - 1)); }
    if (e.key === "ArrowUp") setIndex(i => Math.max(0, i - 1));
    if (e.key === "Enter" && open && items[index]) select(items[index]);
    if (e.key === "Escape") setOpen(false);
    if (e.key === "Tab") setOpen(false);
  }}/>{value && <button type="button" className="icon-button" disabled={disabled} aria-label={`Clear ${label}`} onClick={() => { onChange(""); setQuery(""); }}><X size={13}/></button>}<button type="button" className="icon-button" disabled={disabled} aria-label={`Search ${label}`} onClick={() => { input.current?.focus(); setOpen(!open); }}><ChevronDown size={14}/></button></div>{open && <div className="select-popover"><div role="listbox" id={`${id}-options`} aria-label={label} className="select-options">{busy ? <div className="select-empty">Searching...</div> : error ? <div className="form-error">{error}</div> : items.length ? items.map((row, i) => <button type="button" role="option" aria-selected={value === (row.name || row.number)} id={`${id}-${i}`} key={row.id} className={`select-option ${i === index ? "selected" : ""}`} onMouseDown={e => e.preventDefault()} onClick={() => select(row)}>{row.name || row.number} <small>{row.id}</small>{value === row.name && <Check size={14}/>}</button>) : <div className="select-empty">No matching records{allowCustom ? ". You can enter a custom value." : "."}</div>}</div></div>}</div>{fieldError&&<small className="form-error" id={`${id}-error`} role="alert">{fieldError}</small>}</div>;
}
