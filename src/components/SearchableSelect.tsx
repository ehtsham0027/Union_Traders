import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

export function SearchableSelect({
  label, value, options, onChange, placeholder = "Select an option", required = false
}: {
  label: string; value: string; options: string[]; onChange: (value: string) => void;
  placeholder?: string; required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const closeOnOutside = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    return () => document.removeEventListener("mousedown", closeOnOutside);
  }, []);
  const filtered = useMemo(() => options.filter((item) => item.toLowerCase().includes(query.toLowerCase())), [options, query]);

  return (
    <div className="field searchable-field" ref={rootRef}>
      <label>{label}{required && <em> *</em>}</label>
      <div className="select-wrap">
        <button type="button" className={`select-trigger ${open ? "is-open" : ""}`} onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className={value ? "" : "placeholder"}>{value || placeholder}</span>
          <span className="select-icons">{value && <span className="select-clear" onClick={(e) => { e.stopPropagation(); onChange(""); }}><X size={13}/></span>}<ChevronDown size={16}/></span>
        </button>
        {open && <div className="select-popover">
          <div className="select-search"><Search size={14}/><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${label.toLowerCase()}...`} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); if (e.key === "Enter" && filtered[0]) { onChange(filtered[0]); setOpen(false); setQuery(""); } }}/></div>
          <div className="select-options">
            {filtered.length ? filtered.map((item) => <button type="button" key={item} className={`select-option ${item === value ? "selected" : ""}`} onClick={() => { onChange(item); setOpen(false); setQuery(""); }}>{item}{item === value && <Check size={15}/>}</button>) : <div className="select-empty">No matching results</div>}
          </div>
        </div>}
      </div>
    </div>
  );
}
