// Loaded only for PDF review. No scripting, annotation, form or remote resource layer.
export async function loadBrowserPdf(data:Uint8Array){
 const pdf=await import('pdfjs-dist');
 pdf.GlobalWorkerOptions.workerSrc=new URL('pdfjs-dist/build/pdf.worker.min.mjs',import.meta.url).href;
 return pdf.getDocument({data,standardFontDataUrl:'/pdfjs-standard/',useWasm:false,useSystemFonts:false,disableFontFace:false,stopAtErrors:true}).promise;
}
