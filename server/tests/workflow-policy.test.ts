import assert from "node:assert/strict";
import { test } from "node:test";
import { totals, lineSchema, transactionSchema } from "../src/services/workflow-policy.service.js";
import { renderPdf } from "../src/services/pdf.service.js";
import { pdfText } from "./pdf-text.js";
test('items GST and works PST subtotals reconcile with the combined grand total',()=>{
 const result=totals([
  lineSchema.parse({description:'Goods',quantity:'1',price:'100',taxRate:'18',lineSection:'items'}),
  lineSchema.parse({description:'Labor',quantity:'2',price:'50',taxRate:'16',lineSection:'works'}),
  lineSchema.parse({description:'Inclusive work',quantity:'1',price:'116',taxRate:'16',taxInclusive:true,lineSection:'works'}),
 ]);
 assert.deepEqual(result.sectionTotals,{items:{total:'100.00',tax:'18.00',subtotal:'118.00'},works:{total:'200.00',tax:'32.00',subtotal:'232.00'}});
 assert.equal(result.subtotal,'300.00');assert.equal(result.taxTotal,'50.00');assert.equal(result.amount,'350.00');
 assert.deepEqual(totals(result.items),result);
 assert.equal(totals([{quantity:'1',price:'100',taxRate:'16'}]).sectionTotals.works.subtotal,'116.00');
 assert.equal(lineSchema.safeParse({description:'Work',quantity:1,price:100,lineSection:'other'}).success,false);
 assert.deepEqual(totals([]).sectionTotals,{items:{total:'0.00',tax:'0.00',subtotal:'0.00'},works:{total:'0.00',tax:'0.00',subtotal:'0.00'}});
});
test('GST-inclusive lines extract GST and preserve the entered gross amount', () => {
  const line = {description:'Included GST',quantity:'1',price:'100',taxRate:'18',taxInclusive:true};
  const parsed = lineSchema.parse(line);
  assert.equal(parsed.taxInclusive,true);
  const result = totals([parsed]);
  assert.equal(result.subtotal,'84.75');assert.equal(result.taxTotal,'15.25');assert.equal(result.amount,'100.00');
  assert.equal(result.items[0].price,'100.00');assert.equal(result.items[0].taxInclusive,true);
  assert.deepEqual(totals(result.items),result,'recalculating saved lines preserves inclusive mode');
  const mixed = totals([line,{...line,taxInclusive:false}]);
  assert.equal(mixed.subtotal,'184.75');assert.equal(mixed.taxTotal,'33.25');assert.equal(mixed.amount,'218.00');
  const multiple = totals([{...line,quantity:'3'}]);
  assert.equal(multiple.subtotal,'254.24');assert.equal(multiple.taxTotal,'45.76');assert.equal(multiple.amount,'300.00');
  assert.equal(totals([{...line,taxRate:'0'}]).taxTotal,'0.00');
  const rounding = totals([{...line,price:'0.03',taxRate:'100'}]);
  assert.equal(rounding.subtotal,'0.02');assert.equal(rounding.taxTotal,'0.01');assert.equal(rounding.amount,'0.03');
  assert.throws(()=>totals([{...line,tax:'18'}]),/reason/);
  assert.throws(()=>totals([{...line,tax:'101',taxOverrideReason:'Reviewed'}]),/cannot exceed/);
  assert.equal(lineSchema.safeParse({...line,taxInclusive:'false'}).success,false);
});
test("decimal totals round each line, require tax override evidence", () => {
  assert.equal(totals([{ description: "fraction", quantity: "0.1", price: "0.20", tax: "0" }]).amount, "0.02");
  assert.equal(totals([{ quantity: "3", price: "0.335", taxRate: "10" }]).amount, "1.11");
  assert.equal(totals([{ quantity: "2", price: "15", tax: "5" }]).taxTotal, "5.00");
  assert.throws(() => totals([{ quantity: 1, price: 100, taxRate: 10, tax: 20 }]), /reason/);
  assert.equal(totals([{ quantity: 1, price: 100, taxRate: 10, tax: 20, taxOverrideReason: "Reviewed correction" }]).amount, "120.00");
  assert.equal(lineSchema.safeParse({ description: "work", quantity: "0.0000001", price: 1 }).success, false);
  assert.equal(lineSchema.safeParse({ description: "work", quantity: 1, price: "1.001" }).success, false);
  assert.equal(transactionSchema.safeParse({ customer: "Buyer", firm: "Firm", date: "2026-02-30", items: [{ description: "work", quantity: 1, price: 1 }] }).success, false);
});
test("PDF output treats user fields as text and excludes financial values from a default DC", async () => {
  const data = { number: "DC-1", customer: '<img src=x onerror="alert(1)">', amount: "999.91", items: [{ description: "<script>bad</script>", quantity: "1", price: "999.91", tax: "0" }] };
  const pdf=await renderPdf([{kind:"delivery-challans",data,firm:{name:"Test firm"},settings:{}}]);
  assert.equal(pdf.subarray(0,5).toString(),"%PDF-");const html=pdfText(pdf);
  assert.ok(html.includes("<script>bad</script>"), "HTML-shaped input is literal PDF text");
  assert.ok(!html.includes("999.91"));
});
test('PDF repeats table headers across pages and retains long descriptions',async()=>{
  const description='Detailed product specification '.repeat(65)+'END-OF-DESCRIPTION';
  const pdf=await renderPdf([{kind:'bills',firm:{name:'Print test firm'},settings:{},data:{number:'BIL-MULTIPAGE',customer:'Test buyer',date:'2026-12-09',items:Array.from({length:12},(_,i)=>({description:`Line ${i}: ${description}`,quantity:1,price:'1.00',tax:'0.00',lineTotal:'1.00'})),subtotal:'12.00',taxTotal:'0.00',amount:'12.00'}}]);
  const text=pdfText(pdf);
  assert.equal((text.match(/END-OF-DESCRIPTION/g)||[]).length,12);
  assert.ok((text.match(/Description/g)||[]).length>1);
  assert.ok(text.includes('Grand total:'));
});

import { purchaseOrderIdentity } from "../src/services/po-identity.service.js";
test("PO identity uses normalized number and original PO date only", () => {
 const a = purchaseOrderIdentity({ po: " PO-001 ", poDate: "2026-10-28", date: "2026-12-09", firm: "A", customer: "X" });
 const b = purchaseOrderIdentity({ po: "po-001", poDate: "2026-10-28", date: "2026-11-09", firm: "B", customer: "Y" });
 assert.equal(a.identity, b.identity);
 assert.notEqual(a.identity, purchaseOrderIdentity({ po: "PO-001", poDate: "2026-10-29" }).identity);
 assert.equal(purchaseOrderIdentity({ po: "", date: "2026-10-28" }).identity, null);
 assert.throws(() => purchaseOrderIdentity({ po: "PO-001", poDate: "2026-02-30" }), /date/);
});
