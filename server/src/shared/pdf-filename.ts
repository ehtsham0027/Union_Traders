/** Portable filenames only; business document numbers remain untouched. */
export function pdfFilename(number: unknown, fallback = 'document'): string {
  const clean=(value: string)=>Array.from(Array.from(value).map(c=>c.length===1&&c.charCodeAt(0)>=0xd800&&c.charCodeAt(0)<=0xdfff?'-':c).join('').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069/\\:*?"<>|]/g,'-').replace(/\.pdf$/i,'').replace(/^[. ]+|[. ]+$/g,'')).slice(0,180).join('').replace(/[. ]+$/g,'');
  let stem=clean(typeof number==='string'?number:'')||clean(fallback)||'document';
  if(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem))stem='_'+stem;
  return stem+'.pdf';
}

export function pdfDisposition(filename: string, inline = false): string {
  const safe=pdfFilename(filename),ascii=safe.replace(/[^\x20-\x7e]/g,'_');
  const encoded=encodeURIComponent(safe).replace(/[!'()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
  return `${inline?'inline':'attachment'}; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function responsePdfFilename(disposition: string|null, fallback = 'document.pdf'): string {
  const encoded=/filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition||'');
  if(encoded)try{return pdfFilename(decodeURIComponent(encoded[1].trim()),fallback);}catch{/* Fall back to the safe ASCII name. */}
  const plain=/\bfilename\s*=\s*(?:"([^"]*)"|([^;]+))/i.exec(disposition||'');
  return pdfFilename(plain?.[1]??plain?.[2]?.trim(),fallback);
}

/** Keep the full document number even when a firm's name is very long. */
export function businessPdfFilename(kind: string, number: unknown, firm: unknown): string {
 const serial=pdfFilename(number).slice(0,-4);
 if(!['bills','invoices'].includes(kind)||typeof firm!=='string'||!firm.trim())return serial+'.pdf';
 const prefix=pdfFilename(firm).slice(0,-4).slice(0,Math.max(0,177-Array.from(serial).length)).trim();
 return pdfFilename(prefix?prefix+' - '+serial:serial);
}
