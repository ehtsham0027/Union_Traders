import assert from 'node:assert/strict';
import {test} from 'node:test';
import ExcelJS from 'exceljs';
import {formatDate,formatDateTime,parseDisplayDate,displayDateField,displayJson} from '../src/shared/date-display.js';
import {syntheticPrintContext,syntheticLayout} from '../src/shared/document-studio/fixtures.js';
import {renderStudioFlow} from '../src/services/studio-flow-renderer.service.js';
import {renderCommercialGrid} from '../src/services/commercial-grid-pdf.service.js';
import {renderPdf} from '../src/services/pdf.service.js';
import {renderLetterpad} from '../src/services/letterpad-pdf.service.js';
import {reportPdf,reportXlsx} from '../src/services/financial-report-export.service.js';
import type {FinancialReport} from '../src/shared/financial-reports.js';
import {pdfText} from './pdf-text.js';

test('display dates are exact, timezone-independent and do not alter canonical/unknown values',()=>{
 for(const date of ['2026-12-28','1900-01-01','2000-02-29','2024-02-29','0001-01-01']){const shown=date.slice(8)+'-'+date.slice(5,7)+'-'+date.slice(0,4);assert.equal(formatDate(date),shown);assert.equal(parseDisplayDate(shown),date);assert.equal(parseDisplayDate(date),date);}
 for(const invalid of ['31-02-2026','29-02-1900','00-12-2026','12-13-2026','1-2-2026','31-04-2026'])assert.equal(parseDisplayDate(invalid),null);
 assert.equal(parseDisplayDate('28122026'),'2026-12-28');assert.equal(parseDisplayDate(''),'');assert.equal(formatDate(null),'');assert.equal(formatDate('Not set'),'Not set');
 assert.equal(formatDateTime('2026-12-28T23:30:01Z'),'29-12-2026 04:30:01');assert.equal(formatDateTime('2026-12-28 00:00:01'),'28-12-2026 05:00:01');
 assert.equal(displayDateField('date','2026-12-28'),'28-12-2026');assert.equal(displayDateField('createdAt','2026-12-28T00:00:00Z'),'28-12-2026 05:00:00');assert.equal(displayDateField('number','2026-12-28'),'2026-12-28');const source={date:'2026-12-28',number:'2026-12-28'};assert.deepEqual(JSON.parse(displayJson(source)),{date:'28-12-2026',number:'2026-12-28'});assert.equal(source.date,'2026-12-28');
});

test('commercial, Studio and letter-pad PDFs display document and PO dates without mutating contexts',async()=>{
 for(const kind of ['bills','invoices','delivery-challans','quotations'] as const){
  const c=syntheticPrintContext(kind,true);c.firm.logo=null;c.document.date='2026-12-28';c.purchaseOrder={number:'PO-SYNTHETIC',date:'2026-11-19'};
  const before=JSON.stringify(c),options={version:1,preprinted:true,billNumber:'BIL-123',margins:{top:40,bottom:25,left:15,right:15}};
  const studio=await renderStudioFlow(syntheticLayout(kind),c);assert.ok(pdfText(studio.bytes).includes('28-12-2026'));
  const letter=await renderLetterpad(c,options.margins);const lt=pdfText(letter);assert.ok(lt.includes('28-12-2026'));assert.ok(lt.includes('19-11-2026'));
  if(kind!=='quotations'){const grid=pdfText(await renderCommercialGrid(c,options));assert.ok(grid.includes('28-12-2026'));assert.ok(!grid.includes('2026-12-28'));if(kind==='delivery-challans')assert.ok(grid.includes('19-11-2026'));}
  const legacy=pdfText(await renderPdf([{kind,data:{number:'SYNTHETIC',date:c.document.date,po:'PO-SYNTHETIC',poDate:'2026-11-19',customer:c.customer.name,items:[],amount:0},firm:{name:c.firm.name},settings:{}}]));assert.ok(legacy.includes('28-12-2026'));assert.ok(legacy.includes('19-11-2026'));
  assert.equal(JSON.stringify(c),before);
 }
});

test('report PDF and genuine XLSX show DD-MM-YYYY with typed Excel dates and identical source values',async()=>{
 const report:FinancialReport={type:'outstanding',title:'Synthetic outstanding report',generatedAt:'2026-12-28T00:00:00Z',currency:'PKR',scope:'Authorized details',filters:{customerId:'',firmId:'',from:'2026-01-02',to:'2026-12-28'},firm:null,customer:null,summary:{outstanding:'120.01'},summaryLabel:'Current records',notes:[],canExport:true,sections:[{key:'bills',title:'Bills',note:'Current dates',columns:[{key:'date',label:'Date'},{key:'outstanding',label:'Outstanding',money:true},{key:'cancelledAt',label:'Cancelled'}],rows:[{id:'synthetic',date:'2026-12-28',outstanding:'120.01',cancelledAt:'2026-12-28T00:00:00Z'}],total:1,page:1,pageSize:25,totals:{outstanding:'120.01'}}]};
 const before=JSON.stringify(report),text=pdfText(await reportPdf(report));assert.ok(text.includes('28-12-2026'));assert.ok(text.includes('02-01-2026'));assert.ok(!text.includes('2026-12-28'));
 const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(await reportXlsx(report) as any);const sheet=workbook.getWorksheet('bills')!;
 assert.ok(sheet.getCell('A5').value instanceof Date);assert.equal((sheet.getCell('A5').value as Date).toISOString(),'2026-12-28T00:00:00.000Z');assert.equal(sheet.getCell('A5').numFmt,'dd-mm-yyyy');assert.equal(sheet.getCell('B5').value,120.01);assert.equal(sheet.getCell('C5').value,'28-12-2026 05:00:00');
 assert.equal(workbook.getWorksheet('Report')!.getCell('B8').value,'02-01-2026');assert.equal(JSON.stringify(report),before);
});
