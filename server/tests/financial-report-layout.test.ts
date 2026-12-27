import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {PDFDocument} from '@cantoo/pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {reportPdf} from '../src/services/financial-report-export.service.js';
import type {FinancialReport} from '../src/shared/financial-reports.js';

test('financial PDF resets text origins and measures wrapped sections across portrait pages',async()=>{
 const columns=['number','date','firm','customer','billAmount','cash','deductions','outstanding','status'].map(key=>({key,label:key,money:['billAmount','cash','deductions','outstanding'].includes(key)}));
 const report:FinancialReport={type:'settlement',title:'Bill Settlement Ledger',generatedAt:'2026-12-26T00:00:00.000Z',currency:'PKR',scope:'All-firm totals; authorized details only',filters:{customerId:'test-customer',firmId:'',from:'',to:''},firm:null,customer:{id:'test-customer',name:'Customer with a long wrapped display name for layout verification'},summary:{accountBalance:'123.45',outstandingBills:'60.60'},summaryLabel:'Current all-firm balances',notes:['Current records only. '+('Measured full-width note with wrapped text. '.repeat(30))],canExport:true,sections:[
  {key:'bills',title:'Current bill settlements',note:'Canonical bills count once.',columns,rows:Array.from({length:60},(_,i)=>({id:String(i),number:'BILL-'+String(i).padStart(3,'0'),date:'1900-01-01',firm:'Test firm',customer:'Customer with wrapped words',billAmount:'1.01',cash:'0.00',deductions:'0.00',outstanding:'1.01',status:'Unsettled'})),total:60,page:1,pageSize:25,totals:{billAmount:'60.60',outstanding:'60.60'}},
  {key:'categories',title:'Authorized active deductions by category with a deliberately long heading that wraps at the full page width',note:'Empty sections must retain readable headings and full-width notes.',columns:[{key:'category',label:'Category'},{key:'amount',label:'Allocated deduction',money:true}],rows:[],total:0,page:1,pageSize:25,totals:{}},
  {key:'allocations',title:'Authorized settlement and cancellation details',note:'Wrapped values stay within measured rows.',columns:[{key:'reason',label:'Reason'},{key:'amount',label:'Amount',money:true}],rows:[{id:'wrapped',reason:'Wrapped cancellation reason. '.repeat(35),amount:'12.34'}],total:1,page:1,pageSize:25,totals:{amount:'12.34'}}
 ]};
 const bytes=await reportPdf(report);const parsed=await PDFDocument.load(bytes);assert.ok(parsed.getPageCount()>2);for(const page of parsed.getPages()){assert.ok(Math.abs(page.getWidth()-595.28)<1);assert.ok(Math.abs(page.getHeight()-841.89)<1);}
 const loading=getDocument({data:new Uint8Array(bytes),useSystemFonts:true});const positions:any[]=[];
 try{const pdf=await loading.promise;let dates=0;let headings=0;let totals=0;let continued=0;
  for(let n=1;n<=pdf.numPages;n++){const content=await(await pdf.getPage(n)).getTextContent();const items=(content.items as any[]).filter(i=>i.str?.trim());positions.push({page:n,items:items.map(i=>({text:i.str,x:i.transform[4],y:i.transform[5],width:i.width}))});
   dates+=items.filter(i=>i.str==='1900-01-01').length;
   for(const item of items){assert.ok(item.transform[4]>=37&&item.transform[4]+item.width<559,'Text stays within page margins: '+item.str);assert.ok(item.transform[5]>45&&item.transform[5]<810||item.str.startsWith('Union Traders | Page '),'Text stays above footer: '+item.str);
    if(item.str.startsWith('Authorize')){headings++;assert.ok(Math.abs(item.transform[4]-38)<.1,'Section heading must start at page margin; actual x='+item.transform[4]);}
    if(item.str.startsWith('Section total')){totals++;assert.ok(Math.abs(item.transform[4]-38)<.1,'Totals must start at page margin');}
    if(item.str.includes('(continued)')){continued++;assert.ok(Math.abs(item.transform[4]-38)<.1);}
   }
  }assert.equal(dates,60);assert.ok(headings>=2);assert.equal(totals,3);assert.ok(continued>0);
 }finally{await loading.destroy();}
 const out=resolve('artifacts/phase3-corrections');await mkdir(out,{recursive:true});await writeFile(resolve(out,'financial-layout.pdf'),bytes);await writeFile(resolve(out,'financial-layout-positions.json'),JSON.stringify(positions,null,2));
});
