import {amountInWords} from '../shared/amount-in-words.js';
import {formatDate} from '../shared/date-display.js';
import PDFDocument from 'pdfkit';
import {Decimal} from 'decimal.js';
import {validatePrintContext,type PrintContext} from '../shared/document-studio/index.js';
import {commercialGridOptionsSchema} from '../shared/commercial-grid.js';
import {RENDER_LIMITS,supported} from './studio-flow-renderer.service.js';
import {WorkflowError} from './workflow-policy.service.js';

/** Presentation-only aggregation of authoritative line/totals strings. No tax
 * rates, payments or commercial transactions are inferred. */
export function commercialTaxGroups(c:PrintContext){
 const groups=new Map<string,{rate:string|null;base:Decimal;tax:Decimal;total:Decimal}>();
 for(const item of c.items){
  const rate=item.taxRate==null?null:new Decimal(item.taxRate).toFixed(),key=rate??'unknown';
  const group=groups.get(key)??{rate,base:new Decimal(0),tax:new Decimal(0),total:new Decimal(0)};
  const base=new Decimal(item.lineTotal).minus(item.taxAmount);
  if(base.isNegative())throw new WorkflowError('Line amounts are inconsistent; the document was not adjusted.',422);
  group.base=group.base.plus(base);group.tax=group.tax.plus(item.taxAmount);group.total=group.total.plus(item.lineTotal);groups.set(key,group);
 }
 const rows=[...groups.values()];
 for(const [key,total] of [['base',c.totals.subtotal],['tax',c.totals.tax],['total',c.totals.grandTotal]] as const){
  if(!rows.reduce((n,r)=>n.plus(r[key]),new Decimal(0)).eq(total))throw new WorkflowError('Saved line and document totals disagree; the document was not adjusted.',422);
 }
 return rows;
}

export async function renderCommercialGrid(input:PrintContext,rawOptions:unknown):Promise<Buffer>{
 const parsed=validatePrintContext(input),options=commercialGridOptionsSchema.safeParse(rawOptions);
 if(!parsed.success||!options.success)throw new WorkflowError('Invalid bordered document data or margins.',422);
 const o=options.data,original=parsed.data;
 if(o.lineMeta&&o.lineMeta.length!==original.items.length)throw new WorkflowError('Line classifications do not match the document.',422);
 if(o.sectionedTaxes&&o.headerStyle!=='reference')throw new WorkflowError('Sectioned tax documents require the reference layout.',422);
 if(o.sectionedTaxes||o.umerSections||o.fourStarSections)commercialTaxGroups(original);
 if(o.umerSections&&(o.headerStyle!=='umer'||original.document.kind!=='bills'))throw new WorkflowError('Sectioned Umer format supports Bills only.',422);
 if(o.fourStarSections&&(o.headerStyle!=='bordered'||original.document.kind!=='bills'))throw new WorkflowError('Four Star format supports Bills only.',422);
 const metadata=original.items.map((item,index)=>o.lineMeta?.[index]??{section:Number(item.taxRate)===16?'works' as const:'items' as const,taxInclusive:false});
 const selected=original.items.map((item,index)=>({item,meta:metadata[index]})).filter(row=>!o.sectionedTaxes||original.document.kind!=='invoices'||row.meta.section==='items');
 const c=o.sectionedTaxes&&original.document.kind==='invoices'?{...original,items:selected.map(row=>row.item),totals:{subtotal:selected.reduce((sum,row)=>sum.plus(new Decimal(row.item.lineTotal).minus(row.item.taxAmount)),new Decimal(0)).toFixed(2),tax:selected.reduce((sum,row)=>sum.plus(row.item.taxAmount),new Decimal(0)).toFixed(2),grandTotal:selected.reduce((sum,row)=>sum.plus(row.item.lineTotal),new Decimal(0)).toFixed(2)}}:original;
 const bill=c.document.kind==='bills',dc=c.document.kind==='delivery-challans';
 const reference=o.headerStyle==='reference',umer=o.headerStyle==='umer',sectionedBill=o.sectionedTaxes&&bill,positioned=!dc;
 let activeSection:string|null=null,sectionStarted=false;
 if(reference&&dc)throw new WorkflowError('Reference format supports Bills and Invoices only.',422);
 if(!['bills','invoices','delivery-challans'].includes(c.document.kind)||(!dc&&(!c.policy.showPrices||!c.policy.showTax||!c.policy.showTotals)))throw new WorkflowError('Unsupported bordered document policy.',422);
 const groups=dc?[]:commercialTaxGroups(c),mm=72/25.4;
 // Bills and Invoices use equal physical side margins, retaining configured width.
 const side=positioned?(o.margins.left+o.margins.right)/2:null;
 const left=(side??o.margins.left)*mm,right=595.28-(side??o.margins.right)*mm;
 const top=o.margins.top*mm,bottom=841.89-o.margins.bottom*mm-20,width=right-left;
 const pdf=new PDFDocument({size:'A4',margin:0,autoFirstPage:false,bufferPages:true,info:{Title:`${dc?'Delivery Challan':bill?'Bill':'Sales Tax Invoice'} ${c.document.number}`}});
 const chunks:Buffer[]=[];let bytes=0,characters=0,pages=0,y=top;
 const done=new Promise<Buffer>((resolve,reject)=>{pdf.on('data',chunk=>{bytes+=chunk.length;if(bytes>RENDER_LIMITS.bytes){pdf.destroy(new Error('PDF byte limit.'));return;}chunks.push(chunk);});pdf.on('end',()=>resolve(Buffer.concat(chunks)));pdf.on('error',reject);});void done.catch(()=>{});
 const money=(v:Decimal.Value)=>{const [w,f]=new Decimal(v).toFixed(c.format.moneyPlaces).split('.');return w.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(f===undefined?'':'.'+f);};
 const rate=(v:string|null)=>v==null?'Unknown':new Decimal(v).toFixed()+'%';
 const wrap=(value:string,w:number,size:number,bold=false)=>{
  characters+=value.length;if(characters>RENDER_LIMITS.characters)throw new WorkflowError('Document character budget exceeded.',422);
  const text=supported(value,'commercial-grid'),lines:string[]=[];let line='';pdf.font(bold?(reference?'Helvetica-Bold':'Times-Bold'):(umer||o.fourStarSections?'Times-Roman':'Helvetica')).fontSize(size);
  for(const token of text.match(/[^\S\n]+|\n|[^\s]+/g)||[]){
   if(token==='\n'){lines.push(line.trimEnd());line='';continue;}
   if(/^\s+$/.test(token)){if(line)line+=' ';continue;}
   if(line&&pdf.widthOfString(line+token)>w){lines.push(line.trimEnd());line='';}
   for(const char of token){if(line&&pdf.widthOfString(line+char)>w){lines.push(line);line='';}line+=char;}
  }lines.push(line.trimEnd());return lines;
 };
 const text=(value:string,x:number,at:number,w:number,size:number,bold=false,align:'left'|'center'|'right'='left',underline=false)=>{
  pdf.font(bold?(reference?'Helvetica-Bold':'Times-Bold'):(umer||o.fourStarSections?'Times-Roman':'Helvetica')).fontSize(size).fillColor(umer?'#000000':'#111111');const advance=pdf.widthOfString(value);
  if(advance>w+.1)throw new WorkflowError('Bordered document text exceeds its column.',422);
  pdf.text(value,x+(align==='right'?w-advance:align==='center'?(w-advance)/2:0),at,{lineBreak:false,underline});
 };
 // Position the complete text block in the middle of a cell, including wrapped text.
 const cellText=(lines:string[],x:number,at:number,w:number,h:number,size:number,bold=false,align:'left'|'center'|'right'='left',leading=size+3)=>{
  const blockHeight=lines.length?size+(lines.length-1)*leading:0;
  const offset=(h-blockHeight)/2+size*.2;
  lines.forEach((line,index)=>text(line,x,at+offset+index*leading,w,size,bold,align));
 };
 const numeric=(value:string)=>/^(?:(?:Rs\.?|PKR)\s*)?[-+]?\d[\d,.]*(?:\s*%)?$/.test(value.trim());
 const rectangle=(x:number,at:number,w:number,h:number)=>pdf.rect(x,at,w,h).lineWidth(.65).strokeColor(umer?'#000000':'#222222').stroke();
 const weights=dc?[.11,.65,.24]:bill?(umer?[.08,.50,.15,.11,.16]:[.06,.11,.44,.17,.22]):[.055,.085,.345,.14,.11,.135,.13];
 let widths=weights.map(w=>width*w);
 let headings=dc?['Sr.No','Name of items','Qty.']:bill?(umer?['Sr.#',o.umerSections?'Detail of Items / Works':'Detail of Items','Rate','Qty','Amount (PKR)']:['Sr.#','Qty','Detail of Items','Rate','Amount']):['Sr.#','Qty','Detail of Items','Value excl. S.T','Rate of S.T','Total S.T payable','Value incl. S.T'];
 const drawCells=(lines:string[][],sizes:number[],at:number,h:number,bold=false,heading=false)=>{
  let x=left;
  lines.forEach((cell,i)=>{rectangle(x,at,sizes[i],h);
   const descriptionColumn=dc?1:bill?(umer?1:2):2;
   const align=heading?(i===descriptionColumn?'left':'center'):cell.length&&(cell.every(numeric)||cell.join(' ').startsWith('Bill No:'))?'center':'left';
   cellText(cell,x+4,at,sizes[i]-8,h,9,bold,align,heading?13:12);x+=sizes[i];});
 };
 const referenceHeader=()=>{
  const gstNumber=(c.firm as typeof c.firm & {gstNumber?:string|null}).gstNumber;
  const registrations=[c.firm.taxNumber?'NTN: '+c.firm.taxNumber:null,gstNumber?'GST: '+gstNumber:null].filter((v):v is string=>!!v);
  const seller=[{value:c.firm.name,bold:true},...[c.firm.address,...registrations,c.firm.phone,c.firm.email].filter((v):v is string=>!!v).map(value=>({value,bold:false}))];
  if(!o.preprinted){
   for(const field of seller.slice(0,2))for(const line of wrap(field.value,width-12,field.bold?15:8,field.bold)){text(line,left+6,y,width-12,field.bold?15:8,field.bold);y+=field.bold?20:12;}
   for(const line of registrations){text(line,left+6,y,width-12,8);y+=12;}y+=12;
  }
  // Two full-width rows: document title, then horizontal number/date metadata.
  text(bill?'BILL':'SALE INVOICE',left,y,width,20,true,'center');y+=positioned?26:30;
  const metadata=[`${bill?'Bill':'Invoice'} No: ${c.document.number}`,`Date: ${formatDate(c.document.date)}`];
  const parts=metadata.map(v=>wrap(v,width/2-12,9));const metadataHeight=Math.max(...parts.map(v=>v.length*13))+8;
  parts.forEach((lines,i)=>{if(positioned){const at=y+(metadataHeight-9-(lines.length-1)*13)/2+9*.2;lines.forEach((line,j)=>text(line,left+i*width/2,at+j*13,width/2,9,false,i?'right':'left'));}else cellText(lines,left+i*width/2+6,y,width/2-12,metadataHeight,9,false,'center',13);});y+=metadataHeight;
  pdf.moveTo(left,y).lineTo(right,y).lineWidth(.8).strokeColor(umer?'#000000':'#222222').stroke();y+=positioned?10:16;
  const gap=18,boxWidth=(width-gap)/2;
  const buyer=[{value:c.customer.name,bold:true},...(c.purchaseOrder.number?[{value:'PO reference: '+c.purchaseOrder.number,bold:false}]:[]),...(c.purchaseOrder.date?[{value:'PO date: '+formatDate(c.purchaseOrder.date),bold:false}]:[])];
  const boxes=[seller,buyer].map(fields=>fields.flatMap(field=>wrap(field.value,boxWidth-20,9,field.bold).map(value=>({...field,value}))));
  const boxLeading=positioned?11:13,boxPadding=positioned?27:32;
  const boxHeight=Math.max(64,...boxes.map(lines=>boxPadding+lines.length*boxLeading));
  if(y+boxHeight+65>bottom)throw new WorkflowError('Seller/Buyer details leave no room for the table. Reduce the top blank space or shorten the details.',422);
  boxes.forEach((lines,i)=>{const x=left+i*(boxWidth+gap);pdf.rect(x,y,boxWidth,boxHeight).lineWidth(.5).strokeColor('#bbbbbb').stroke();text(i?'BUYER':'SELLER',x+10,y+(positioned?8:10),boxWidth-20,8,true);lines.forEach((line,j)=>text(line.value,x+10,y+(positioned?24:29)+j*boxLeading,boxWidth-20,9,line.bold));});y+=boxHeight+(positioned?12:20);
 };
 const umerHeader=()=>{
  text(dc?'DELIVERY CHALLAN':bill?'BILL':'SALE INVOICE',left,y,width,24,true,'center');y+=36;
  const label=dc?'Challan No.':bill?'Bill No.':'Invoice No.';
  const values=positioned?[label+' '+c.document.number,'Date: '+formatDate(c.document.date)]:[label,c.document.number,'Date',formatDate(c.document.date)],sizes=positioned?[width/2,width/2]:[width*.19,width*.31,width*.18,width*.32];
  const lines=values.map((v,i)=>wrap(v,sizes[i]-16,11,!positioned&&i%2===0)),h=Math.max(30,...lines.map(v=>v.length*14+14));let x=left;
  lines.forEach((cell,i)=>{rectangle(x,y,sizes[i],h);cellText(cell,x+8,y,sizes[i]-16,h,11,!positioned&&i%2===0,positioned?(i?'right':'left'):'center',14);x+=sizes[i];});y+=h;
  const customer=wrap(c.customer.name,width*.81-16,11),labelLines=wrap('Customer Name',width*.19-16,11,true),customerHeight=Math.max(30,customer.length*14+14,labelLines.length*14+14);
  rectangle(left,y,width*.19,customerHeight);rectangle(left+width*.19,y,width*.81,customerHeight);
  cellText(labelLines,left+8,y,width*.19-16,customerHeight,11,true,'left',14);
  cellText(customer,left+width*.19+8,y,width*.81-16,customerHeight,11,false,'left',14);y+=customerHeight+12;
  if(dc){const sentence=`Vide Purchase/Work Order No. ${c.purchaseOrder.number||'Not provided'} dated ${formatDate(c.purchaseOrder.date)||'Not provided'}, please receive the items listed below as ordered by your good honour.`;for(const line of wrap(sentence,width-8,10)){text(line,left+4,y,width-8,10);y+=14;}y+=8;}
 };
 const horizontalTotals=()=>{
  const gst=groups.length===1&&groups[0].rate!=null?'GST '+rate(groups[0].rate):groups.length>1?'GST (mixed rates)':'GST';
  const labels=['Subtotal (PKR)',gst+' (PKR)','Grand Total (PKR)'],values=[c.totals.subtotal,c.totals.tax,c.totals.grandTotal],w=width/3;
  const labelLines=labels.map(v=>wrap(v,w-16,11,true)),valueLines=values.map(v=>wrap(money(v),w-16,15,true));
  const labelHeight=Math.max(28,...labelLines.map(v=>v.length*14+12)),valueHeight=Math.max(36,...valueLines.map(v=>v.length*18+14)),h=labelHeight+valueHeight;
  if(y+14+h>bottom)header();if(y+14+h>bottom)throw new WorkflowError('Totals cannot fit the reserved margins.',422);y+=14;
  for(let i=0;i<3;i++){const x=left+i*w;rectangle(x,y,w,labelHeight);rectangle(x,y+labelHeight,w,valueHeight);cellText(labelLines[i],x+8,y,w-16,labelHeight,11,true,'left',14);cellText(valueLines[i],x+8,y+labelHeight,w-16,valueHeight,15,true,'center',18);}y+=h;
 };
 const header=()=>{
  if(++pages>RENDER_LIMITS.pages)throw new WorkflowError('Bordered document page limit exceeded.',422);
  pdf.addPage();y=top;
  if(!o.preprinted&&!reference){
   for(const [value,size,bold] of [[c.firm.name,16,true],[c.firm.address,8,false],[c.firm.taxNumber?'NTN: '+c.firm.taxNumber:null,8,false]] as const){
    if(!value)continue;for(const line of wrap(value,width-8,size,bold)){text(line,left+4,y,width-8,size,bold,'center');y+=size+4;}
   }y+=8;
  }
  if(umer){umerHeader();}else if(reference){referenceHeader();}else if(dc){
   pdf.font('Times-BoldItalic').fontSize(20).fillColor('#111111');
   pdf.text('DELIVERY CHALLAN',left,y,{width,align:'center',underline:true,lineBreak:false});y+=30;
   for(const line of wrap(`Challan No: ${c.document.number}    Date: ${formatDate(c.document.date)}`,width-8,9)){text(line,left+4,y,width-8,9);y+=13;}y+=5;
   for(const line of wrap(c.customer.name,width-8,14,true)){text(line,left+4,y,width-8,14,true,'center',true);y+=18;}y+=6;
   text('Dear Sir,',left+4,y,width-8,10);y+=18;
   const sentence=`Vide Purchase/Work Order No. ${c.purchaseOrder.number||'Not provided'} dated ${formatDate(c.purchaseOrder.date)||'Not provided'}, please receive the items listed below as ordered by your good honour.`;
   for(const line of wrap(sentence,width-8,10)){text(line,left+4,y,width-8,10);y+=14;}y+=4;
  }else if(bill){
   const cells=[`Bill No: ${c.document.number}`,'Bill',`Date: ${formatDate(c.document.date)}`],sizes=[width*.31,width*.38,width*.31];
   const lines=cells.map((v,i)=>wrap(v,sizes[i]-8,i===1?19:9,true));const h=Math.max(36,...lines.map((v,i)=>v.length*(i===1?23:13)+10));let x=left;
   lines.forEach((v,i)=>{rectangle(x,y,sizes[i],h);cellText(v,x+4,y,sizes[i]-8,h,i===1?19:9,true,i===0?'left':i===2?'right':'center',i===1?23:13);x+=sizes[i];});y+=h;
  }else{
   rectangle(left,y,width,34);text('SALES TAX INVOICE',left+4,y+7,width-8,18,true,'center');y+=34;
   const values=[`Invoice No: ${c.document.number}`,`Date: ${formatDate(c.document.date)}`],sizes=[width*.65,width*.35],lines=values.map((v,i)=>wrap(v,sizes[i]-8,9));const h=Math.max(...lines.map(v=>v.length*13+10));let x=left;
   lines.forEach((v,i)=>{rectangle(x,y,sizes[i],h);cellText(v,x+4,y,sizes[i]-8,h,9,false,i?'right':'left',13);x+=sizes[i];});y+=h;
  }
  if(!dc&&!reference&&!umer){const customer=wrap(c.customer.name,width-12,14,true),h=customer.length*18+10;rectangle(left,y,width,h);cellText(customer,left+6,y,width-12,h,14,true,'left',18);y+=h;if(o.fourStarSections)y+=12;}
  const lines=headings.map((v,i)=>wrap(v,widths[i]-8,9,true)),hh=Math.max(...lines.map(v=>v.length*13+10));
  if(y+hh+24>bottom)throw new WorkflowError('Firm/customer heading leaves no room for document rows. Shorten the heading or reduce reserved margins.',422);
  if(o.fourStarSections){if(activeSection)fourStarHeading(activeSection+(sectionStarted?' (continued)':''));}else if(sectionedBill){if(activeSection)sectionHeading(activeSection+(sectionStarted?' (continued)':''));}else{drawCells(lines,widths,y,hh,true,true);y+=hh;if(o.umerSections&&activeSection)umerSectionHeading(activeSection+(sectionStarted?' (continued)':''));}
 };
 function sectionHeading(title:string){
  rectangle(left,y,width,24);cellText([title],left+7,y,width-14,24,10,true);y+=24;
  const lines=headings.map((value,i)=>wrap(value,widths[i]-8,9,true)),height=Math.max(...lines.map(v=>v.length*13+10));
  drawCells(lines,widths,y,height,true,true);y+=height;
 }
 function fourStarHeading(title:string){
  const works=activeSection==='EXECUTION OF WORKS';
  widths=[.065,.105,.475,.16,.195].map(w=>w*width);
  headings=works?['Sr.#','Qty','Description of Works','Charges','Amount']:['Sr.#','Qty','Detail of Items','Rate','Amount'];
  rectangle(left,y,width,24);cellText([title],left+6,y,width-12,24,12,true);y+=24;
  const lines=headings.map((v,i)=>wrap(v,widths[i]-8,9,true)),h=Math.max(...lines.map(v=>v.length*13+10));drawCells(lines,widths,y,h,true,true);y+=h;
 }
 function umerSectionHeading(title:string){
  pdf.rect(left,y,width,20).fill('#e9e9e9');rectangle(left,y,width,20);cellText([title],left+7,y,width-14,20,10,true);y+=20;
 }
 const mergedSectionTotal=(label:string,value:Decimal)=>{
  if(y+rowHeight>bottom)header();const amountWidth=widths[4];rectangle(left,y,width-amountWidth,rowHeight);rectangle(right-amountWidth,y,amountWidth,rowHeight);cellText([label],left+4,y,width-amountWidth-12,rowHeight,9,true);cellText([money(value)],right-amountWidth+4,y,amountWidth-8,rowHeight,9,true,'center');y+=rowHeight;
 };
 const minimumRows=o.tableRows?.minimumRows??15,rowHeight=o.tableRows?o.tableRows.rowHeightMm*mm:16;
 const row=(values:string[],bold=false,keepTogether=false)=>{
  const lines=values.map((v,i)=>wrap(v,widths[i]-8,9,bold)),count=Math.max(...lines.map(v=>v.length));let offset=0;
  const padding=o.tableRows?5:10,minHeight=o.tableRows?rowHeight:22;
  if(keepTogether&&y+Math.max(minHeight,count*12+padding)>bottom)header();
  while(offset<count){
   if(y+minHeight>bottom)header();const take=Math.min(count-offset,Math.floor((bottom-y-padding)/12));if(take<1)throw new WorkflowError('Document row cannot fit its margins.',422);
   const height=Math.max(minHeight,take*12+padding);drawCells(lines.map(v=>v.slice(offset,offset+take)),widths,y,height,bold);y+=height;offset+=take;
  }
 };
 const fillEmptyRows=(count:number)=>{
  // Blank writing space is presentation only: no item, serial, quantity or money.
  for(let i=count;i<minimumRows;i++){
   if(y+rowHeight>bottom)header();
   drawCells(widths.map(()=>[]),widths,y,rowHeight);y+=rowHeight;
  }
 };
 // Row settings apply to the complete bill; absent sections never consume slots.
 const sectionEntries=(['items','works'] as const).map(section=>({section,entries:original.items.map((item,index)=>({item,meta:metadata[index]})).filter(row=>row.meta.section===section)})).filter(group=>group.entries.length>0);
 const blankSlots=Math.max(0,minimumRows-original.items.length);
 const fillSectionRows=(section:'items'|'works')=>{
  const index=sectionEntries.findIndex(group=>group.section===section),count=sectionEntries.length;
  if(index<0)return;
  const blanks=Math.floor(blankSlots/count)+(index<blankSlots%count?1:0);
  for(let i=0;i<blanks;i++){if(y+rowHeight>bottom)header();drawCells(widths.map(()=>[]),widths,y,rowHeight);y+=rowHeight;}
 };
 try{
  header();
  if(dc){
   c.items.forEach((item,i)=>row([String(i+1),item.description,new Decimal(item.quantity).toFixed()]));
   fillEmptyRows(c.items.length);
  }else if(sectionedBill){
   for(const {section,entries} of sectionEntries){
    activeSection=section==='items'?'ITEMS / GOODS':'LABOR / WORKS';sectionStarted=false;
    if(y+90>bottom)header();else sectionHeading(activeSection);sectionStarted=true;
    let base=new Decimal(0),tax=new Decimal(0),gross=new Decimal(0);const rates=new Set<string>();
    entries.forEach(({item,meta},index)=>{
     const amount=new Decimal(item.lineTotal).minus(item.taxAmount),quantity=new Decimal(item.quantity);
     const unit=meta.taxInclusive?(quantity.isZero()?new Decimal(item.unitPrice).div(new Decimal(1).plus(new Decimal(item.taxRate||0).div(100))):amount.div(quantity)):new Decimal(item.unitPrice);
     row([String(index+1),quantity.toFixed(),item.description,money(unit),money(amount)]);
     base=base.plus(amount);tax=tax.plus(item.taxAmount);gross=gross.plus(item.lineTotal);rates.add(item.taxRate==null?'Unknown':rate(item.taxRate));
    });
    fillSectionRows(section);
    const label=section==='items'?'Items':'Works',taxName=section==='items'?'GST':'PST',suffix=rates.size===1?' '+[...rates][0]:rates.size>1?' (mixed)':'';
    row(['','','',label+' total',money(base)],false,true);row(['','','',taxName+suffix,money(tax)],false,true);row(['','','',label+' subtotal',money(gross)],true,true);y+=10;
   }
   activeSection=null;const grandLines=wrap('Amount in words: '+amountInWords(c.totals.grandTotal),width-8,9);if(y+48+grandLines.length*13+7>bottom)header();
   rectangle(left,y,width,36);cellText(['GRAND TOTAL PAYABLE'],left+8,y,width*.65,36,12,true);cellText([(c.format.currency==='PKR'?'Rs. ':c.format.currency+' ')+money(c.totals.grandTotal)],left+width*.65,y,width*.35-8,36,14,true,'center');y+=48;
   for(const line of grandLines){if(y+20>bottom)header();text(line,left+4,y,width-8,9);y+=13;}
  }else if(o.fourStarSections){
   const parts:{section:'items'|'works';base:Decimal;tax:Decimal;rates:Set<string>}[]=[];
   for(const {section,entries} of sectionEntries){
    activeSection=section==='items'?'SUPPLY OF GOODS':'EXECUTION OF WORKS';sectionStarted=false;
    if(y+100>bottom)header();else fourStarHeading(activeSection);sectionStarted=true;
    const part={section,base:new Decimal(0),tax:new Decimal(0),rates:new Set<string>()};
    entries.forEach(({item,meta},index)=>{
     const amount=new Decimal(item.lineTotal).minus(item.taxAmount),quantity=new Decimal(item.quantity),unit=meta.taxInclusive?(quantity.isZero()?new Decimal(item.unitPrice).div(new Decimal(1).plus(new Decimal(item.taxRate||0).div(100))):amount.div(quantity)):new Decimal(item.unitPrice);
     row([String(index+1),quantity.toFixed(),item.description,money(unit),money(amount)]);
     part.base=part.base.plus(amount);part.tax=part.tax.plus(item.taxAmount);part.rates.add(item.taxRate==null?'Unknown':rate(item.taxRate));
    });
    fillSectionRows(section);
    if(y+30>bottom)header();const amountWidth=widths[4];rectangle(left,y,width-amountWidth,30);rectangle(right-amountWidth,y,amountWidth,30);
    cellText([section==='items'?'Total Goods Value':'Total Works Value'],left+4,y,width-amountWidth-10,30,10,true);cellText([money(part.base)],right-amountWidth+4,y,amountWidth-8,30,10,true,'center');y+=46;parts.push(part);
   }
   activeSection=null;
   const label=(name:string,part:typeof parts[number])=>name+(part.rates.size===1?' ('+[...part.rates][0]+')':part.rates.size>1?' (mixed rates)':'');
   const summary:[string,Decimal.Value][]=parts.flatMap(part=>[[part.section==='items'?'Goods Value':'Works Value',part.base],[label(part.section==='items'?'GST on Goods':'PST on Works',part),part.tax]] as [string,Decimal.Value][]);summary.push(['GRAND TOTAL',c.totals.grandTotal]);
   const sw=width*.58,lw=sw*.66,vw=sw-lw,x=right-sw;
   const rows=summary.map(([name,value],index)=>({lines:wrap(name,lw-12,10,index===summary.length-1),value:money(value),bold:index===summary.length-1}));const height=rows.reduce((sum,r)=>sum+Math.max(21,r.lines.length*13+8),0);
   if(y+height>bottom)header();if(y+height>bottom)throw new WorkflowError('Totals cannot fit the reserved margins.',422);
   for(const r of rows){const h=Math.max(21,r.lines.length*13+8);rectangle(x,y,lw,h);rectangle(x+lw,y,vw,h);cellText(r.lines,x+6,y,lw-12,h,10,r.bold,'left',13);cellText([r.value],x+lw+6,y,vw-12,h,10,r.bold,'center');y+=h;}
  }else if(o.umerSections){
   const sectionTaxes:Decimal[]=[],taxLabels:string[]=[];
   for(const {section,entries} of sectionEntries){
    activeSection=section==='items'?'A. MATERIALS / GOODS':'B. SERVICES / WORKS';sectionStarted=false;
    if(y+60>bottom)header();else umerSectionHeading(activeSection);sectionStarted=true;
    let base=new Decimal(0),tax=new Decimal(0);const rates=new Set<string>();
    entries.forEach(({item,meta},index)=>{
     const amount=new Decimal(item.lineTotal).minus(item.taxAmount),quantity=new Decimal(item.quantity);
     const unit=meta.taxInclusive?(quantity.isZero()?new Decimal(item.unitPrice).div(new Decimal(1).plus(new Decimal(item.taxRate||0).div(100))):amount.div(quantity)):new Decimal(item.unitPrice);
     row([String(index+1),item.description,money(unit),quantity.toFixed(),money(amount)]);base=base.plus(amount);tax=tax.plus(item.taxAmount);rates.add(item.taxRate==null?'Unknown':rate(item.taxRate));
    });
    fillSectionRows(section);
    mergedSectionTotal(section==='items'?'Materials Total':'Works Total',base);
    sectionTaxes.push(tax);taxLabels.push((section==='items'?'GST':'PST')+(rates.size===1?' '+[...rates][0]:rates.size>1?' (mixed rates)':''));
   }
   activeSection=null;
   const labels=['Subtotal (PKR)',...taxLabels.map(label=>label+' (PKR)'),'Grand Total (PKR)'],values=[c.totals.subtotal,...sectionTaxes,c.totals.grandTotal],w=width/labels.length;
   const labelLines=labels.map(v=>wrap(v,w-12,10,true)),valueLines=values.map(v=>wrap(money(v),w-12,13,true));
   const lh=Math.max(28,...labelLines.map(v=>v.length*13+12)),vh=Math.max(32,...valueLines.map(v=>v.length*16+12));
   if(y+14+lh+vh>bottom)header();if(y+14+lh+vh>bottom)throw new WorkflowError('Totals cannot fit the reserved margins.',422);y+=14;
   for(let i=0;i<labels.length;i++){const x=left+i*w;rectangle(x,y,w,lh);rectangle(x,y+lh,w,vh);cellText(labelLines[i],x+6,y,w-12,lh,10,true,'left',13);cellText(valueLines[i],x+6,y+lh,w-12,vh,13,true,'center',16);}y+=lh+vh;
  }else if(bill){
   c.items.forEach((item,i)=>row(umer?[String(i+1),item.description,money(item.unitPrice),new Decimal(item.quantity).toFixed(),money(new Decimal(item.lineTotal).minus(item.taxAmount))]:[String(i+1),new Decimal(item.quantity).toFixed(),item.description,money(item.unitPrice),money(new Decimal(item.lineTotal).minus(item.taxAmount))]));
   fillEmptyRows(c.items.length);
   if(umer){horizontalTotals();}else{
   if(y+66>bottom)header();
   row(['','','','Subtotal',money(c.totals.subtotal)],true,true);
   const gst=groups.length===1&&groups[0].rate!=null?'GST '+rate(groups[0].rate):groups.length>1?'GST (mixed rates)':'GST';
   row(['','','',gst,money(c.totals.tax)],true,true);row(['','','','Grand total',money(c.totals.grandTotal)],true,true);}
  }else{
   if(o.sectionedTaxes&&!groups.length)row(['','','No GST items on this bill.','','','','']);
   groups.forEach((group,i)=>row([String(i+1),'',o.billNumber?'Bill No: '+o.billNumber:'Bill reference unavailable',money(group.base),rate(group.rate),money(group.tax),money(group.total)]));
   // User-specified allocation of saved sales tax, not a deduction from invoice value.
   // Derive the balance from rounded withholding so both printed amounts reconcile exactly.
   const salesTax=new Decimal(c.totals.tax),withholding=salesTax.div(5).toDecimalPlaces(c.format.moneyPlaces,Decimal.ROUND_HALF_UP);
   row(['','','Withholding Tax (1/5)','','',money(withholding),''],false,true);
   row(['','','Balance Sales Tax (4/5)','','',money(salesTax.minus(withholding)),''],false,true);
   fillEmptyRows(groups.length+2);
   if(umer){horizontalTotals();}else row(['','','Total',money(c.totals.subtotal),groups.length===1?rate(groups[0].rate):'Mixed',money(c.totals.tax),money(c.totals.grandTotal)],true,true);
  }
  if(c.document.remarks){for(const line of wrap(c.document.remarks,width-8,8)){if(y+20>bottom)header();text(line,left+4,y+6,width-8,8);y+=12;}}
  if(positioned){
   // Reserve real writing space on the final page, above the page footer.
   activeSection=null;const space=64;
   if(y+space>bottom)header();
   if(y+space>bottom)throw new WorkflowError('Signature and stamp space cannot fit the reserved margins.',422);
   const at=bottom-space,w=Math.min(150,width*.32),line=at+43;
   pdf.moveTo(left,line).lineTo(left+w,line).lineWidth(.6).strokeColor('#222222').stroke();
   text('Signature',left,line+7,w,9,false,'center');
   pdf.rect(right-w,at,w,43).lineWidth(.6).stroke();text('Stamp',right-w,line+7,w,9,false,'center');
  }
  const range=pdf.bufferedPageRange();for(let n=0;n<range.count;n++){pdf.switchToPage(n);if(!dc)text('Currency: '+c.format.currency,left,bottom+8,width/2,8);text(`Page ${n+1} of ${range.count}`,left+width/2,bottom+8,width/2,8,false,'right');}
  pdf.end();return await done;
 }catch(error){pdf.destroy();throw error;}
}
