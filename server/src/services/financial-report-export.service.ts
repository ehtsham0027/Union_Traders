import {formatDate,formatDateTime,displayDateField} from '../shared/date-display.js';
import ExcelJS from 'exceljs';
import {Decimal} from 'decimal.js';
import type {FinancialReport,ReportColumn} from '../shared/financial-reports.js';
import {runPdfWorker} from './studio-render-runner.service.js';

export const summaryLabels:Record<string,string>={openingBalance:'Signed opening',advances:'Active advances',actualMoneyReceived:'Actual receipts',cashAllocated:'Allocated cash',unallocatedCash:'Unallocated cash',deductionsAllocated:'Allocated deductions',accountBalance:'CAB',outstandingBills:'OBB',billAmount:'Bill amount',cash:'Cash allocated',deductions:'Deductions',outstanding:'Outstanding'};
// Assign text as literal strings, never as formula objects. Keep values beyond
// Excel's 15 significant decimal digits as text rather than rounding money.
function cell(value:unknown,column?:ReportColumn):ExcelJS.CellValue{
 if(value===null||value===undefined)return '';
 if(column?.money){const text=new Decimal(String(value)).toFixed(2);return new Decimal(text).precision()<=15?Number(text):text;}
 if(column?.key==='date'&&/^\d{4}-\d{2}-\d{2}$/.test(String(value)))return new Date(`${value}T00:00:00.000Z`);
 if(typeof value==='number')return value;
 return displayDateField(column?.key||'',value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').slice(0,32767);
}
export async function reportXlsx(report:FinancialReport){
 const workbook=new ExcelJS.Workbook();workbook.creator='Union Traders';workbook.created=new Date(report.generatedAt);
 const meta=workbook.addWorksheet('Report');meta.columns=[{width:38},{width:95}];
 const info=[['Report',report.title],['Currency','PKR'],['Scope',report.scope],['Firm',report.firm?.name||'All firms / authorized details'],['Firm ID',report.firm?.id||'Not selected'],['Generated',formatDateTime(report.generatedAt)+' PKT'],['Customer',report.customer?.name||'All customers'],['From',formatDate(report.filters.from)||'Not limited'],['To',formatDate(report.filters.to)||'Not limited'],['Summary basis',report.summaryLabel],...report.notes.map(n=>['Note',n])];
 for(const row of info)meta.addRow(row.map(v=>cell(v)));
 for(const [key,value] of Object.entries(report.summary)){const row=meta.addRow([summaryLabels[key]||key,cell(value,{key,label:key,money:true})]);row.getCell(2).numFmt='#,##0.00;[Red]-#,##0.00';}
 for(const section of report.sections){
  const sheet=workbook.addWorksheet(section.key.slice(0,31));sheet.addRow([section.title]);sheet.addRow([section.note]);sheet.addRow([`Rows: ${section.total}`]);sheet.addRow(section.columns.map(c=>c.label));sheet.views=[{state:'frozen',ySplit:4}];sheet.autoFilter={from:{row:4,column:1},to:{row:4,column:section.columns.length}};
  sheet.columns=section.columns.map(c=>({width:c.money?19:25}));
  for(const row of section.rows){const added=sheet.addRow(section.columns.map(c=>cell(row[c.key],c)));section.columns.forEach((c,i)=>{if(c.money&&typeof added.getCell(i+1).value==='number')added.getCell(i+1).numFmt='#,##0.00;[Red]-#,##0.00';if(c.key==='date')added.getCell(i+1).numFmt='dd-mm-yyyy';});}
  for(const [key,value] of Object.entries(section.totals))sheet.addRow(['Section total',summaryLabels[key]||key,cell(value,{key,label:key,money:true})]);
  sheet.getRow(4).font={bold:true,color:{argb:'FFFFFFFF'}};sheet.getRow(4).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF10263F'}};
  sheet.pageSetup={paperSize:9,orientation:'portrait',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4'};
 }
 return Buffer.from(await workbook.xlsx.writeBuffer());
}
export async function reportPdf(report:FinancialReport){return (await runPdfWorker({type:'financial-report',report})).bytes;}
