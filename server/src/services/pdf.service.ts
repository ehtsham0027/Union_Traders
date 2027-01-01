import {formatDate} from '../shared/date-display.js';
import PDFDocument from 'pdfkit';
import type { Data } from './workflow-policy.service.js';
import {WorkflowError} from './workflow-policy.service.js';

// Pure JS renderer: no headless browser, network fetches or native runtime.
export async function renderPdf(documents: {kind:string; data:Data; firm:Data; settings:Data}[], correctedGeometry=false) {
  const pdf=new PDFDocument({size:'A4',margin:44,autoFirstPage:false,bufferPages:true});
  const chunks:Buffer[]=[];
  const finished=new Promise<Buffer>((resolve,reject)=>{pdf.on('data',chunk=>chunks.push(chunk));pdf.on('end',()=>resolve(Buffer.concat(chunks)));pdf.on('error',reject);});
  for(const {kind,data,firm,settings} of documents) {
    pdf.addPage();
    const t=settings.templates?.[kind]||{};
    const dc=kind==='delivery-challans', prices=!dc||!!t.showPrice,tax=!dc||!!t.showTax,total=!dc||!!t.showTotals;
    const accent=/^#[0-9a-f]{6}$/i.test(t.accentColor||settings.accentColor)?(t.accentColor||settings.accentColor):'#c58b24';
    const font=t.fontFamily||settings.fontFamily;
    const normal=['Helvetica','Times-Roman','Courier'].includes(font)?font:'Helvetica';
    const bold=normal==='Times-Roman'?'Times-Bold':normal==='Courier'?'Courier-Bold':'Helvetica-Bold';
    const money=(value:unknown)=>`${settings.currency||'PKR'} ${Number(value||0).toLocaleString('en-PK',{minimumFractionDigits:settings.decimalPlaces??2,maximumFractionDigits:settings.decimalPlaces??2})}`;
    const text=(v:unknown)=>String(v??'').replace(/[\u0000-\u0008\u000b-\u001f]/g,'');
    const title=({'bills':'Bill','invoices':'Invoice','delivery-challans':'Delivery Challan',quotations:'Quotation'} as Data)[kind];
    if(firm.logoDataUrl) {try{pdf.image(Buffer.from(firm.logoDataUrl.split(',')[1],'base64'),44,pdf.y,{fit:[110,50]});pdf.moveDown(4);}catch{throw new WorkflowError('The firm logo could not be printed. Upload a valid PNG or JPEG logo in Firms.');}}
    pdf.font(bold).fontSize(20).fillColor('#10263f').text(text(firm.name),{align:t.layout==='letterhead'?'center':'left'});
    // Contexts captured before GST support retain their exact prior header path.
    pdf.font(normal).fontSize(9).text([firm.address,firm.phone,firm.email,...(firm.gstNumber?[]:[firm.taxNumber])].filter(Boolean).join(' | '));
    if(firm.gstNumber)pdf.text([firm.taxNumber?'NTN No.: '+text(firm.taxNumber):'', 'GST No.: '+text(firm.gstNumber)].filter(Boolean).join(' | '));
    pdf.moveDown().strokeColor(accent).lineWidth(2).moveTo(44,pdf.y).lineTo(551,pdf.y).stroke();pdf.moveDown();
    if(t.header)pdf.font(normal).fontSize(10).text(text(t.header)).moveDown();
    pdf.font(bold).fontSize(16).text(`${title} ${text(data.number)}`);
    pdf.font(normal).fontSize(10).text(`Date: ${formatDate(data.date)}   Status: ${text(data.status)}`).text(`Customer: ${text(data.customer)}`);
    if(t.showPo!==false)pdf.text(`PO reference: ${text(data.po)}${data.poDate?' ('+formatDate(data.poDate)+')':''}`);
    pdf.moveDown();
    const quantity=t.showQuantity!==false;
    const columns=[{label:'Description',width:190}, ...(quantity?[{label:'Qty',width:45}]:[]),...(prices?[{label:'Unit price',width:75}]:[]),...(tax?[{label:'Tax',width:75}]:[]),...(total?[{label:'Amount',width:77}]:[])];
    const scale=507/columns.reduce((s,c)=>s+c.width,0);columns.forEach(c=>c.width*=scale);
    const header=()=>{let x=44;const y=pdf.y;pdf.rect(44,y,507,23).fill('#eef2f6');pdf.fillColor('#10263f').font(bold).fontSize(9);columns.forEach(c=>{pdf.text(c.label,x+4,y+6,{width:c.width-8});x+=c.width;});pdf.y=y+27;};
    header();
    for(const item of data.items||[]) {
      const cells=[text(item.description),...(quantity?[text(item.quantity)]:[]),...(prices?[money(item.price)]:[]),...(tax?[(item.taxRate!=null?text(item.taxRate)+'% / ':'')+money(item.tax)]:[]),...(total?[money(item.lineTotal??Number(item.quantity)*Number(item.price)+Number(item.tax||0))]:[])];
      pdf.font(normal).fontSize(t.layout==='compact'?8:9);
      const wrap=(value:string,width:number)=>{const lines:string[]=[];let line='';for(const char of value){if(char==='\n'){lines.push(line);line='';continue;}if(line&&pdf.widthOfString(line+char)>width){lines.push(line);line='';}line+=char;}lines.push(line);return lines;};
      const lines=cells.map((cell,i)=>wrap(cell,columns[i].width-8)),lineHeight=pdf.currentLineHeight(true);
      const count=Math.max(...lines.map(value=>value.length));let offset=0;
      while(offset<count){
        let capacity=Math.floor((740-pdf.y-14)/lineHeight);
        if(capacity<1){pdf.addPage();header();pdf.font(normal).fontSize(t.layout==='compact'?8:9);capacity=Math.floor((740-pdf.y-14)/lineHeight);}
        const take=Math.min(capacity,count-offset),height=take*lineHeight+14,y=pdf.y;let x=44;
        lines.forEach((value,i)=>{pdf.text(value.slice(offset,offset+take).join('\n'),x+4,y+5,{width:columns[i].width-8,lineBreak:false});x+=columns[i].width;});
        pdf.strokeColor('#dce2e9').lineWidth(.5).moveTo(44,y+height).lineTo(551,y+height).stroke();pdf.y=y+height;offset+=take;
        if(offset<count){pdf.addPage();header();pdf.font(normal).fontSize(t.layout==='compact'?8:9);}
      }
    }
    const block=(content:string,boldText=false)=>{if(correctedGeometry)pdf.x=44;if(pdf.y+pdf.heightOfString(content,{width:507})+15>740)pdf.addPage();pdf.font(boldText?bold:normal).fontSize(10).text(content,{width:507});pdf.moveDown(.5);};
    pdf.moveDown();
    if(total){block('Subtotal: '+money(data.subtotal));if(tax)block('Tax: '+money(data.taxTotal));block('Grand total: '+money(data.amount),true);}
    if(t.showRemarks!==false)block(text(data.documentRemarks??data.remarks));
    if(t.showReceivedBy||t.showAuthorizedBy){pdf.moveDown(2);block([t.showReceivedBy?'________________   '+(t.receivedByLabel||'Received by'):'',t.showAuthorizedBy?'________________   '+(t.authorizedByLabel||'Authorized by'):''].filter(Boolean).join('     '));}
    if(t.footer)block(text(t.footer));
  }
  pdf.end();return finished;
}
