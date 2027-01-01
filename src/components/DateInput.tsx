import {useEffect,useRef,type InputHTMLAttributes} from 'react';
import {CalendarDays} from 'lucide-react';
import {formatDate,isoDate,parseDisplayDate} from '../../server/src/shared/date-display';
import './DateInput.css';

type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'value'|'onChange'|'type'> & {
 value:string;type?:string;onChange:(event:{target:{value:string}})=>void;
};
/** Canonical ISO value/change contract, explicit day-month-year visible field. */
export function DateInput({type='date',value,onChange,...props}:Props){
 const text=useRef<HTMLInputElement>(null),picker=useRef<HTMLInputElement>(null);
 const display=formatDate(value);
 useEffect(()=>{if(type==='date')text.current?.setCustomValidity(value&& !isoDate(value)?'Enter a valid date in DD-MM-YYYY format.':'');},[value,type]);
 if(type!=='date')return <input {...props} type={type} value={value} onChange={onChange}/>;
 const label=props['aria-label']||props.id||'Date';
 return <span className="date-input-control">
  <input {...props} ref={text} type="text" value={display} placeholder="DD-MM-YYYY" inputMode="numeric" maxLength={10}
   aria-invalid={props['aria-invalid']||(!!value&&!isoDate(value))} onChange={e=>onChange({target:{value:parseDisplayDate(e.target.value)??e.target.value}})}/>
  {!props.readOnly&&<><input ref={picker} type="date" tabIndex={-1} aria-hidden="true" className="date-input-picker" value={isoDate(value)||''} disabled={props.disabled} min={props.min} max={props.max} onChange={e=>{onChange(e);text.current?.focus();}}/>
   <button type="button" className="date-input-calendar" disabled={props.disabled} aria-label={`Open calendar for ${label}`} title="Choose date" onClick={()=>{try{picker.current?.showPicker();}catch{picker.current?.focus();}}}><CalendarDays size={17}/></button></>}
 </span>;
}
