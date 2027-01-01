import {formatDate,formatDateTime,displayDateField} from '../shared/date-display.js';
import PDFDocument from 'pdfkit';
import type {FinancialReport} from '../shared/financial-reports.js';
import {RENDER_LIMITS,supported} from './studio-flow-renderer.service.js';

// Dedicated portrait report task; commercial renderers/templates are untouched.
export async function renderFinancialReport(report:FinancialReport):Promise<Buffer>{
 const pdf=new PDFDocument({size:'A4',layout:'portrait',margin:38,bufferPages:true,info:{Title:report.title,Author:'Union Traders'}}),chunks:Buffer[]=[];
 const done=new Promise<Buffer>((resolve,reject)=>{pdf.on('data',c=>chunks.push(c));pdf.on('end',()=>resolve(Buffer.concat(chunks)));pdf.on('error',reject);});
 const clean=(v:unknown)=>supported(String(v??''),'financial-report');
 const margin=38,width=pdf.page.width-margin*2,bottom=pdf.page.height-55;
 const newPage=()=>{pdf.addPage();if(pdf.bufferedPageRange().count>RENDER_LIMITS.pages)throw new Error('Report exceeds page budget.');};
 const room=(height:number)=>{if(height>bottom-margin)throw new Error('Report text exceeds page budget. Narrow the text or use Excel.');if(pdf.y+height>bottom)newPage();};
 const measure=(v:unknown,size=9,bold=false)=>{pdf.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size);return pdf.heightOfString(clean(v),{width,align:'left'});};
 const text=(v:unknown,size=9,bold=false)=>{const value=clean(v),height=measure(value,size,bold);room(height);pdf.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size).fillColor('#10263f').text(value,margin,pdf.y,{width,align:'left'});};
 text(report.title,17,true);text(`${report.customer?.name||'All customers'} | PKR`,11);text(report.scope);text(`From: ${formatDate(report.filters.from)||'Not limited'}  To: ${formatDate(report.filters.to)||'Not limited'}`);text(`Generated: ${formatDateTime(report.generatedAt)} PKT`);pdf.moveDown(.5);
 text(report.firm?`Firm: ${report.firm.name} (${report.firm.id})`:'Firm: All firms / authorized details');
 if(report.customer)for(const key of ['address','phone','email'] as const)if(report.customer[key])text(report.customer[key]);
 const labels:Record<string,string>={accountBalance:'Customer Account Balance (CAB)',outstandingBills:'Outstanding Bills Balance (OBB)',openingBalance:'Signed opening',advances:'Active advances',actualMoneyReceived:'Actual receipts',cashAllocated:'Allocated cash',unallocatedCash:'Unallocated cash',deductionsAllocated:'Allocated deductions',billAmount:'Bill amount',cash:'Cash allocated',deductions:'Deductions',outstanding:'Outstanding'};
 text(report.summaryLabel,10,true);for(const [key,value] of Object.entries(report.summary))text(`${labels[key]||key}: ${value}`);
 for(const note of report.notes)text(note,8);pdf.moveDown();
 for(const section of report.sections){
  const cellWidth=width/section.columns.length;
  pdf.font('Helvetica-Bold').fontSize(7);const headerHeight=Math.max(33,...section.columns.map(c=>pdf.heightOfString(clean(c.label),{width:cellWidth-4})+8));
  room(measure(section.title,12,true)+measure(section.note,8)+measure(`Rows: ${section.total}`,8)+4+headerHeight+4);text(section.title,12,true);text(section.note,8);text(`Rows: ${section.total}`,8);pdf.moveDown(.4);
  const header=()=>{const y=pdf.y;pdf.rect(margin,y,width,headerHeight).fill('#eef2f6');section.columns.forEach((c,i)=>pdf.font('Helvetica-Bold').fontSize(7).fillColor('#10263f').text(clean(c.label),margin+2+i*cellWidth,y+4,{width:cellWidth-4,align:'left'}));pdf.y=y+headerHeight+4;};header();
  for(const row of section.rows){
   pdf.font('Helvetica').fontSize(7);const values=section.columns.map(c=>clean(displayDateField(c.key,row[c.key])));const height=Math.max(14,...values.map(v=>pdf.heightOfString(v,{width:cellWidth-5})))+8;
   if(height+measure(section.title+' (continued)',10,true)+headerHeight+4>bottom-margin)throw new Error('Report row exceeds page budget. Narrow the text or use Excel.');
   if(pdf.y+height>bottom){newPage();text(section.title+' (continued)',10,true);header();}
   const y=pdf.y;section.columns.forEach((c,i)=>pdf.font('Helvetica').fontSize(7).fillColor('#10263f').text(values[i],40+i*cellWidth,y+3,{width:cellWidth-5,align:c.money?'right':'left'}));pdf.moveTo(38,y+height-2).lineTo(38+width,y+height-2).strokeColor('#dddddd').stroke();pdf.y=y+height;
  }
  for(const [key,value] of Object.entries(section.totals))text(`Section total ${key}: ${value}`,8,true);pdf.moveDown();
 }
 const range=pdf.bufferedPageRange();for(let i=0;i<range.count;i++){pdf.switchToPage(i);pdf.font('Helvetica').fontSize(8).fillColor('#666666').text(`Union Traders | Page ${i+1} of ${range.count}`,38,pdf.page.height-38,{lineBreak:false});}
 pdf.end();return done;
}
