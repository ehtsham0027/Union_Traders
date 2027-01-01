/** Presentation only. Storage, API payloads, sorting and date arithmetic stay ISO. */
export function isoDate(value:unknown):string|null {
 const text=String(value??'');if(!/^\d{4}-\d{2}-\d{2}$/.test(text))return null;
 const [year,month,day]=text.split('-').map(Number);
 if(year<1||month<1||month>12||day<1)return null;
 const leap=year%4===0&&(year%100!==0||year%400===0);
 return day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1]?text:null;
}
export function formatDate(value:unknown):string {
 if(value==null)return '';
 const text=value instanceof Date&&!Number.isNaN(value.getTime())?value.toISOString().slice(0,10):String(value);
 return isoDate(text)?`${text.slice(8,10)}-${text.slice(5,7)}-${text.slice(0,4)}`:text;
}
export function parseDisplayDate(value:string):string|null {
 if(value==='')return '';
 if(isoDate(value))return value; // Safe paste/automated entry of canonical dates.
 const match=/^(\d{2})-?(\d{2})-?(\d{4})$/.exec(value);
 return match?isoDate(`${match[3]}-${match[2]}-${match[1]}`):null;
}
export function formatDateTime(value:unknown,timeZone='Asia/Karachi'):string {
 if(value==null||value==='')return '';
 const text=String(value);
 if(isoDate(text))return formatDate(text);
 const date=value instanceof Date?value:new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(text)?text.replace(' ','T')+'Z':text);
 if(Number.isNaN(date.getTime()))return text;
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date);
 const get=(key:string)=>parts.find(p=>p.type===key)?.value||'';
 return `${get('day')}-${get('month')}-${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}
/** Known date properties only; never rewrite free text, IDs, amounts or evidence. */
export function displayDateField(key:string,value:unknown):string {
 return /(?:^date$|Date$|_date$)/.test(key)?formatDate(value):/(?:At$|_at$|^timestamp$)/.test(key)?formatDateTime(value):String(value??'');
}

export function displayJson(value:unknown):string {
 return JSON.stringify(value,(key,v)=>typeof v==='string'?displayDateField(key,v):v,2);
}
