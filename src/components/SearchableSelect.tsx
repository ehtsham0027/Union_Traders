import { Check, ChevronDown, Search, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

export function SearchableSelect({
  label, value, options, onChange, placeholder = "Select an option", required = false, error
}: {
  label: string; value: string; options: string[]; onChange: (value: string) => void;
  placeholder?: string; required?: boolean; error?: string;
}) {
  const listId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [highlighted, setHighlighted] = useState(0);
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
        <button type="button" ref={trigger} aria-label={label || placeholder} aria-invalid={!!error} aria-describedby={error?`${listId}-error`:undefined} aria-haspopup="listbox" aria-controls={listId} className={`select-trigger ${open ? "is-open" : ""}`} onKeyDown={e => { if (["ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); setHighlighted(0); setOpen(true); } }} onClick={() => { setOpen(!open); setHighlighted(0); }} aria-expanded={open}>
          <span className={value ? "" : "placeholder"}>{value || placeholder}</span>
          <span className="select-icons">{value && <span className="select-clear" onClick={(e) => { e.stopPropagation(); onChange(""); }}><X size={13}/></span>}<ChevronDown size={16}/></span>
        </button>
        {open && <div className="select-popover">
          <div className="select-search"><Search size={14}/><input autoFocus value={query} role="combobox" aria-label={`Search ${label || placeholder}`} aria-expanded={open} aria-controls={listId} aria-activedescendant={filtered[highlighted] ? `${listId}-${highlighted}` : undefined} onChange={(e) => { setQuery(e.target.value); setHighlighted(0); }} placeholder={`Search ${label.toLowerCase()}...`} onKeyDown={(e) => { if (["Escape", "Enter", "ArrowDown", "ArrowUp"].includes(e.key)) { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); } if (e.key === "Escape") { setOpen(false); trigger.current?.focus(); } if (e.key === "ArrowDown") setHighlighted(i => Math.min(i + 1, filtered.length - 1)); if (e.key === "ArrowUp") setHighlighted(i => Math.max(0, i - 1)); if (e.key === "Enter" && filtered[highlighted]) { onChange(filtered[highlighted]); setOpen(false); setQuery(""); trigger.current?.focus(); } }}/></div>
          <div className="select-options" role="listbox" id={listId} aria-label={label || placeholder}>
            {filtered.length ? filtered.map((item, index) => <button role="option" aria-selected={item === value} id={`${listId}-${index}`} type="button" key={item} className={`select-option ${item === value || index === highlighted ? "selected" : ""}`} onClick={() => { onChange(item); setOpen(false); setQuery(""); trigger.current?.focus(); }}>{item}{item === value && <Check size={15}/>}</button>) : <div className="select-empty">No matching results</div>}
          </div>
        </div>}
      </div>
      {error&&<small className="form-error" id={`${listId}-error`} role="alert">{error}</small>}
    </div>
  );
}
