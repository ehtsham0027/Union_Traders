import {useEffect,useId,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown,Search,X} from 'lucide-react';

type Option={id:string;name:string};
/** ID-valued autocomplete for an already-authorized option list. */
export function AutocompleteSelect({id:providedId,label,value,options,onChange,placeholder='Select an option',required=false,disabled=false}:{id?:string;label:string;value:string;options:Option[];onChange:(id:string)=>void;placeholder?:string;required?:boolean;disabled?:boolean}){
 const generated=useId(),id=providedId||generated,root=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[index,setIndex]=useState(0);
 const selected=options.find(o=>o.id===value);
 const filtered=useMemo(()=>options.filter(o=>o.name.trimStart().toLocaleLowerCase().startsWith(query.trim().toLocaleLowerCase())),[options,query]);
 useEffect(()=>{const outside=(e:MouseEvent)=>{if(!root.current?.contains(e.target as Node))setOpen(false);};document.addEventListener('mousedown',outside);return()=>document.removeEventListener('mousedown',outside);},[]);
 const select=(option:Option)=>{onChange(option.id);setQuery('');setIndex(0);setOpen(false);};
 return <div className="field searchable-field" ref={root}><label htmlFor={id}>{label}</label><div className="select-wrap"><div className="select-trigger"><Search size={14}/><input id={id} ref={input} className="record-search-input" role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-options`} aria-activedescendant={open&&filtered[index]?`${id}-option-${filtered[index].id}`:undefined} autoComplete="off" required={required} disabled={disabled} placeholder={placeholder} value={open?query:selected?.name||''} onFocus={()=>{setQuery('');setIndex(Math.max(0,options.findIndex(o=>o.id===value)));setOpen(true);}} onChange={e=>{setQuery(e.target.value);setIndex(0);setOpen(true);if(value)onChange('');}} onBlur={e=>{if(!root.current?.contains(e.relatedTarget as Node))setOpen(false);}} onKeyDown={e=>{
  if(['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key)){if(e.key!=='Enter'||open){e.preventDefault();e.stopPropagation();e.nativeEvent.stopImmediatePropagation();}}
  if(e.key==='ArrowDown'){setOpen(true);setIndex(open?Math.min(index+1,Math.max(0,filtered.length-1)):Math.max(0,options.findIndex(o=>o.id===value)));}
  if(e.key==='ArrowUp'){setOpen(true);setIndex(open?Math.max(0,index-1):Math.max(0,options.findIndex(o=>o.id===value)));}
  if(e.key==='Enter'&&open&&filtered[index])select(filtered[index]);
  if(e.key==='Escape'||e.key==='Tab')setOpen(false);
 }}/>{value&&<button type="button" className="icon-button" disabled={disabled} aria-label={`Clear ${label}`} onMouseDown={e=>e.preventDefault()} onClick={()=>{onChange('');setQuery('');setIndex(0);input.current?.focus();setOpen(true);}}><X size={13}/></button>}<button type="button" className="icon-button" disabled={disabled} aria-label={`Search ${label}`} onMouseDown={e=>e.preventDefault()} onClick={()=>{if(open)setOpen(false);else{input.current?.focus();setQuery('');setIndex(Math.max(0,options.findIndex(o=>o.id===value)));setOpen(true);}}}><ChevronDown size={14}/></button></div>{open&&<div className="select-popover"><div className="select-options" role="listbox" id={`${id}-options`} aria-label={label}>{filtered.length?filtered.map((option,i)=><button type="button" role="option" aria-selected={option.id===value} id={`${id}-option-${option.id}`} key={option.id} className={`select-option ${i===index?'selected':''}`} onMouseDown={e=>e.preventDefault()} onClick={()=>select(option)}>{option.name}{option.id===value&&<Check size={14}/>}</button>):<div className="select-empty">No matching customers</div>}</div></div>}</div></div>;
}
