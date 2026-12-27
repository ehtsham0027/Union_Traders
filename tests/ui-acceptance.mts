import {runFinanceAcceptance} from './finance-ui-acceptance.mts';
import {runStationeryAcceptance} from './studio-v3-ui-acceptance.mts';
import {runFixedStudioAcceptance} from './studio-v2-ui-acceptance.mts';
import {runStudioAcceptance} from './studio-ui-acceptance.mts';
import assert from "node:assert/strict";
import { randomBytes,randomUUID } from "node:crypto";
import { mkdtemp, rm, mkdir, writeFile, readFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import mysql from "mysql2/promise";
import { createServer as httpServer } from "node:http";
import { createServer as viteServer } from "vite";
import { chromium } from "@playwright/test";
const privateDir = await mkdtemp(join(tmpdir(), "uts-browser-"));
const databaseName = `uts_browser_test_${randomBytes(6).toString("hex")}`;
const credentials = { host: process.env.AUTH_TEST_MYSQL_HOST || "localhost", port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306), user: process.env.AUTH_TEST_MYSQL_USER || "root", password: process.env.AUTH_TEST_MYSQL_PASSWORD || "", database: databaseName };
const fixture = { document: { type: "purchase_order", metadata: { po_number: "UI-PO-001", po_date: "2026-12-09", department: "Test Buyer", supplier: "Test Firm A" }, rows: [{ item: "Test part", quantity: "2", price: "5.00", tax: "1.00", amount: "10.00" }], totals: { subtotal: "10.00", tax_total: "1.00", grand_total: "11.00" }, issues: [], validation: { grand_total: true } }, auto_post_allowed: false, manual_review_required: true };
let failOcr=false;
const mock = httpServer(async (req,res) => { for await (const _ of req) {} if(failOcr){res.statusCode=503;res.end(JSON.stringify({error:"Synthetic failure"}));return;}res.setHeader("Content-Type","application/json"); res.end(JSON.stringify(fixture)); });
mock.listen(0,"127.0.0.1"); await new Promise<void>(done=>mock.once("listening",done)); const mockPort = (mock.address() as any).port;
Object.assign(process.env, { NODE_ENV: "development", LOCAL_MAILBOX: "true", FRONTEND_ORIGIN: "http://127.0.0.1:5189", PRIVATE_DATA_DIR: privateDir, PUBLIC_WEB_ROOT: "", APP_ENCRYPTION_KEY: randomBytes(32).toString("hex"), INSTALLATION_SECRET: randomBytes(32).toString("hex"), OCR_MODE: "external", OCR_URL: `http://127.0.0.1:${mockPort}/ocr`, OCR_API_TOKEN: "synthetic-test-token", SMTP_HOST: "", SMTP_FROM: "", APP_URL: "http://127.0.0.1:5189", SERVE_FRONTEND: "false" });
const admin = await mysql.createConnection({ ...credentials, database: undefined });
let api: any, vite: any, browser: any, closeDatabase: any;
try {
 await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
 const database = await import("../server/src/database/knex.ts"); closeDatabase = database.closeDatabase;
 const { installApplication } = await import("../server/src/services/installation.service.ts"); await installApplication(credentials);
 const { app } = await import("../server/src/app.ts"); api = app.listen(0,"127.0.0.1"); await new Promise<void>(done=>api.once("listening",done)); const port = api.address().port;
 const base = `http://127.0.0.1:${port}/api/v1/`;
 const setup = await fetch(base+"auth/setup", { method:"POST", headers:{"Content-Type":"application/json","X-Installation-Key":process.env.INSTALLATION_SECRET!}, body:JSON.stringify({ name:"Acceptance Admin",email:"admin@example.test",password:"Acceptance-test-123" }) }); assert.equal(setup.status,201); const cookie = setup.headers.get("set-cookie")!.split(";")[0];
 const request = async(path:string, body?:unknown, method="POST") => { if(method==='POST'&&(path==='records/bills'||/^purchase-orders\/[^/]+\/bill$/.test(path)||/^quotations\/[^/]+\/convert$/.test(path)))body={clientRequestId:randomUUID(),...(body as object)}; const response = await fetch(base+"business/"+path,{method,headers:{Cookie:cookie,"Content-Type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})}); const data=await response.json(); assert.ok(response.ok,JSON.stringify(data)); return data; };
 const firms=[]; for(const name of ["Test Firm A","Test Firm B","Test Firm C"]) firms.push((await request("records/firms",{name,address:"Synthetic test address"})).record);
 await request("records/customers",{name:"Test Buyer"});
 await request("records/products",{name:"Test Service",price:10,prices:{[firms[0].id]:12}});
 const colors=["#112233","#445566","#778899"];
 for(const [index,firm] of firms.entries()) { const settings=(await request(`settings/${firm.id}`,undefined,"GET")).settings; settings.templates.bills={layout:["standard","compact","letterhead"][index],fontFamily:["Helvetica","Times-Roman","Courier"][index],accentColor:colors[index],footer:`Firm ${index+1} terms`}; await request(`settings/${firm.id}`,settings,"PUT"); }
 vite=await viteServer({optimizeDeps:{force:process.env.UI_TEST_COLD_START==='true'},server:{fs:{allow:[process.cwd(),await realpath(resolve("node_modules"))]},host:"127.0.0.1",port:5189,strictPort:true,proxy:{"/api":{target:`http://127.0.0.1:${port}`,changeOrigin:false}}}}); await vite.listen();
 // listen() means the socket is open, not that the cold React/module graph and
 // dependency optimizer are ready. Complete that work before browser navigation.
 await vite.environments.client.depsOptimizer?.scanProcessing;
 await vite.warmupRequest('/src/main.tsx');await vite.waitForRequestsIdle();
 const optimizer= vite.environments.client.depsOptimizer;
 await Promise.all(Object.values({...optimizer?.metadata.optimized,...optimizer?.metadata.discovered}).map((entry:any)=>entry.processing));
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL || "chrome"}); const context=await browser.newContext({timezoneId:'Australia/Brisbane',viewport:{width:1440,height:1000}}); const page=await context.newPage(); page.setDefaultTimeout(30000); const errors:string[]=[];page.on("pageerror",(error:any)=>{errors.push(error.message);console.error("Browser page error:",error.message);});
 await page.goto("http://127.0.0.1:5189/#/transactions"); await page.getByLabel("Email address",{exact:true}).fill("admin@example.test").catch(async e=>{await page.screenshot({path:".tmp/phase5b-browser-startup.png",fullPage:true});console.error(await page.locator("body").innerText());throw e;}); await page.getByLabel("Password",{exact:true}).fill("Acceptance-test-123"); await page.getByRole("button",{name:"Sign in to your account",exact:true}).click(); await page.getByRole("heading",{name:"Transactions",exact:true}).waitFor();
 if(process.env.STUDIO_V3_UI_ONLY==='true'){await runStationeryAcceptance(page,request,firms[0]);}else if(process.env.STUDIO_V2_UI_ONLY==='true'){await runFixedStudioAcceptance(page,firms[0]);}else if(process.env.STUDIO_UI_ONLY==='true'){await runStudioAcceptance(page,request,firms[0],await database.getDatabase());}else{
 assert.ok((await page.locator(".topbar-firm-picker").textContent())!.includes("All firms"));
 await runFinanceAcceptance(page);
 // Every signed-in page uses the shared title/back controls and centered search.
 for(const [navigation,title] of [['Dashboard','Dashboard'],['Customers','Customers'],['Products & Services','Products & Services'],['Firms','Firms'],['Reports','Reports & analytics'],['Recycle Bin','Recycle Bin'],['Settings','Settings']]){
  await page.locator('.sidebar').getByRole('button',{name:navigation,exact:true}).click();await page.locator('.topbar').getByRole('heading',{name:title,exact:true}).waitFor();
  assert.equal(await page.locator('.main-content h1').count(),0);assert.equal(await page.getByRole('button',{name:'Go back',exact:true}).count(),1);
 }
 await page.getByRole('button',{name:'Go back',exact:true}).click();await page.locator('.topbar').getByRole('heading',{name:'Recycle Bin',exact:true}).waitFor();
 await page.locator('.sidebar').getByRole('button',{name:'Transactions',exact:true}).click();await page.locator('.topbar').getByRole('heading',{name:'Transactions',exact:true}).waitFor();
 const topbarBox=await page.locator('.topbar').boundingBox(),globalSearch=await page.locator('.topbar-search').boundingBox();assert.ok(Math.abs((globalSearch!.x+globalSearch!.width/2)-(topbarBox!.x+topbarBox!.width/2))<2,'Global search is centered');

 // Editors collapse the sidebar; expanding overlays without moving the form.
 await page.goto('http://127.0.0.1:5189/#/transactions?editor=transaction');await page.getByRole('heading',{name:'Create Transaction',exact:true}).waitFor();
 assert.ok(await page.locator('.sidebar').evaluate((el:HTMLElement)=>el.classList.contains('sidebar-collapsed')));
 await page.waitForTimeout(250);const editorLeft=await page.locator('.app-main').evaluate((el:HTMLElement)=>el.getBoundingClientRect().left);
 await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();await page.getByRole('button',{name:'Close navigation',exact:true}).waitFor();await page.waitForTimeout(250);
 assert.equal(await page.locator('.app-main').evaluate((el:HTMLElement)=>el.getBoundingClientRect().left),editorLeft);
 await page.getByRole('button',{name:'Close navigation',exact:true}).click();await page.getByRole('button',{name:'Expand sidebar',exact:true}).waitFor();
 await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();await page.keyboard.press('Escape');await page.getByRole('button',{name:'Expand sidebar',exact:true}).waitFor();
 await page.getByRole('button',{name:'Expand sidebar',exact:true}).click();await page.locator('.sidebar').getByRole('button',{name:'Transactions',exact:true}).click();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();
 assert.equal(await page.getByRole('button',{name:'Close navigation',exact:true}).count(),0);

 await page.getByRole("button",{name:"New Transaction",exact:true}).click(); await page.getByRole("heading",{name:"Create Transaction",exact:true}).waitFor(); await page.getByRole("button",{name:"Firm",exact:true}).click(); await page.getByRole("option",{name:"Test Firm A",exact:true}).click(); await page.getByRole("combobox",{name:"Customer",exact:true}).fill("Test Buyer"); await page.getByRole("option",{name:/Test Buyer/}).click();
 await page.getByRole("button",{name:"Add line",exact:true}).click(); await page.getByRole("combobox",{name:"Line 1 item",exact:true}).fill("Test Service"); await page.getByRole("option",{name:/Test Service/}).click(); await page.getByRole("spinbutton",{name:"Line 1 quantity",exact:true}).fill("2");
 const billNumberField=page.getByLabel('Bill Number',{exact:true});await billNumberField.waitFor();
 await page.waitForFunction(()=>document.querySelector<HTMLInputElement>('#editor-document-number')?.value==='BIL-000001');
 const numberBox=await billNumberField.boundingBox(),poBox=await page.getByLabel('PO Number',{exact:true}).boundingBox();assert.ok(numberBox!.x<poBox!.x&&Math.abs(numberBox!.y-poBox!.y)<2,'Bill number precedes PO Number in the same row');
 await billNumberField.fill('BIL-EDIT-000001');
 const linesStyle=await page.locator('.editor-lines-scroll').evaluate((el:HTMLElement)=>({maxHeight:getComputedStyle(el).maxHeight,clientHeight:el.clientHeight,scrollHeight:el.scrollHeight}));assert.equal(linesStyle.maxHeight,'none');assert.ok(linesStyle.scrollHeight<=linesStyle.clientHeight+1,'Line items have no inner vertical overflow');
 await page.getByRole("button",{name:"Save Transaction",exact:true}).click(); await page.getByRole("button",{name:"Confirm save",exact:true}).click(); await page.getByRole("dialog").waitFor({state:"hidden"}); await page.getByRole("button",{name:"View Transaction",exact:true}).first().waitFor();
 let workspace=await request("workspace",undefined,"GET"); let bill=workspace.records.find((row:any)=>row.kind==="bills"); assert.equal(bill.number,"BIL-EDIT-000001");assert.equal(bill.amount,"24.00"); assert.equal(bill.taxTotal,"0.00"); assert.equal(workspace.records.filter((row:any)=>row.transactionId===bill.transactionId).length,3);
 await page.goto("http://127.0.0.1:5189/#/transactions"); await page.getByRole("button",{name:"Edit Transaction",exact:true}).first().click();await page.getByRole("heading",{name:"Edit Transaction",exact:true}).waitFor();await page.getByRole("spinbutton",{name:"Line 1 quantity",exact:true}).fill("3"); await page.getByRole("button",{name:"Save Transaction",exact:true}).click(); await page.getByRole("button",{name:"Confirm save",exact:true}).click(); await page.getByRole("dialog").waitFor({state:"hidden"}); workspace=await request("workspace",undefined,"GET"); assert.ok(workspace.records.filter((row:any)=>row.transactionId===bill.transactionId).every((row:any)=>row.amount==="36.00"));
 await page.goto("http://127.0.0.1:5189/#/transactions"); await page.getByLabel("More Actions",{exact:true}).first().click(); page.once("dialog",(dialog:any)=>dialog.accept()); await page.getByRole("button",{name:"Move transaction to Recycle Bin",exact:true}).first().click(); await page.waitForTimeout(400); workspace=await request("workspace",undefined,"GET"); assert.ok(workspace.records.filter((row:any)=>row.transactionId===bill.transactionId).every((row:any)=>row.deleted));
 await page.goto("http://127.0.0.1:5189/#/recycle-bin"); const restored=page.waitForResponse(response=>response.url().endsWith(`/records/${bill.id}/restore`)&&response.request().method()==="POST");await page.getByRole("button",{name:"Restore",exact:true}).first().click();assert.equal((await restored).status(),200); workspace=await request("workspace",undefined,"GET"); assert.ok(workspace.records.filter((row:any)=>row.transactionId===bill.transactionId).every((row:any)=>!row.deleted));
 await page.goto("http://127.0.0.1:5189/#/transactions?editor=transaction"); await page.getByRole("heading",{name:"Create Transaction",exact:true}).waitFor(); await page.locator('input[type="file"]').setInputFiles({name:"synthetic-order.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.7 synthetic fixture")}); await page.waitForFunction(()=>Array.from(document.querySelectorAll('input')).some(input=>input.value==='UI-PO-001')); await page.getByRole("button",{name:"Save Transaction",exact:true}).click(); await page.getByRole("button",{name:"Confirm save",exact:true}).click(); await page.getByRole("heading",{name:"Transactions",exact:true}).waitFor().catch(async (error:Error)=>{console.log((await page.locator("body").innerText()).slice(-6500));throw error;}); workspace=await request("workspace",undefined,"GET"); const poBill=workspace.records.find((row:any)=>row.kind==="bills"&&row.po==="UI-PO-001"); assert.equal(poBill.amount,"11.00");assert.equal(poBill.poDate,"2026-12-09");
 const quote=(await request("records/quotations",{customer:"Test Buyer",firm:"Test Firm A",date:"2026-12-09",items:[{description:"Quote work",quantity:1,price:15,tax:0}]})).record;
 await page.goto("http://127.0.0.1:5189/#/transactions?tab=quotations");await page.getByRole("button",{name:"View details",exact:true}).first().click(); await page.getByRole("dialog").getByRole("button",{name:"Convert quotation",exact:true}).click();await page.getByRole("heading",{name:"Create Transaction",exact:true}).waitFor();await page.getByRole("button",{name:"Save Transaction",exact:true}).click();await page.getByRole("button",{name:"Confirm save",exact:true}).click();await page.getByRole("heading",{name:"Transactions",exact:true}).waitFor();workspace=await request("workspace",undefined,"GET");assert.equal(workspace.records.filter((row:any)=>row.kind==="bills"&&row.sourceQuotationId===quote.id).length,1);
 await mkdir(resolve(".tmp/acceptance"),{recursive:true});
 for(const [index,firm] of firms.entries()) { const document=index===0?bill:(await request("records/bills",{customer:"Test Buyer",firm:firm.name,date:"2026-12-09",items:[{description:"Print acceptance",quantity:1,price:10,tax:0}]})).record; const response=await fetch(base+`business/documents/pdf?ids=${document.id}`,{headers:{Cookie:cookie}});assert.equal(response.status,200);assert.ok(response.headers.get('content-type')?.includes('application/pdf'));const pdf=Buffer.from(await response.arrayBuffer());assert.equal(pdf.subarray(0,5).toString(),'%PDF-');await writeFile(resolve(`.tmp/acceptance/firm-${index+1}.pdf`),pdf); }

 // Central navigation, persisted tab filters, real document preview/download and recorded history.
 await page.goto('http://127.0.0.1:5189/#/transactions');await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();
 assert.equal(await page.locator('.sidebar').getByRole('button',{name:'Bills',exact:true}).count(),0);
 assert.equal(await page.locator('.sidebar').getByRole('button',{name:'Transactions',exact:true}).count(),1);
 const invoice=(await request('workspace',undefined,'GET')).records.find((r:any)=>r.kind==='invoices'&&r.billId===bill.id);
 const search=page.getByPlaceholder(/Search any document reference/);await search.fill(invoice.number);await page.getByRole('button',{name:'View Transaction',exact:true}).first().waitFor();
 await page.getByRole('tab',{name:'Quotations',exact:true}).click();await page.getByRole('tab',{name:'Transactions',exact:true}).click();assert.equal(await search.inputValue(),invoice.number);
 await page.getByRole('row').filter({hasText:'Test Firm A'}).getByRole('button',{name:`View Invoice ${invoice.number}`,exact:true}).click();await page.getByTitle('Invoice preview',{exact:true}).waitFor();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download PDF',exact:true}).click()]);assert.match(download.suggestedFilename(),/\.pdf$/);assert.equal((await readFile((await download.path())!)).subarray(0,5).toString(),'%PDF-');
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.getByRole('row').filter({hasText:'Test Firm A'}).getByRole('button',{name:'View Transaction',exact:true}).first().click();await page.getByRole('tab',{name:'History',exact:true}).click();await page.getByText(/transaction.created:/).first().waitFor();
 await page.getByRole('tab',{name:'Documents',exact:true}).click();await page.getByRole('checkbox',{name:`Select ${bill.number}`,exact:true}).check();await page.getByRole('checkbox',{name:`Select ${invoice.number}`,exact:true}).check();
 const [batchDownload]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download selected PDF',exact:true}).click()]);assert.equal((await readFile((await batchDownload.path())!)).subarray(0,5).toString(),'%PDF-');
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});await search.fill('');
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(200);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),`No page overflow at ${width}`);await page.screenshot({path:resolve(`.tmp/acceptance/transactions-${width}.png`),fullPage:true});}
 await page.reload();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();assert.equal(await search.inputValue(),'');
 await request('records/bills',{customer:'Test Buyer',firm:'Test Firm A',date:'2026-12-09',items:[{description:'Pagination verification',quantity:1,price:1,tax:0}]});
 await page.getByRole('button',{name:'Refresh list',exact:true}).click();await page.getByRole('combobox',{name:'Rows per page',exact:true}).selectOption('5');
 await page.getByRole('button',{name:'Next page',exact:true}).waitFor();await page.getByRole('button',{name:'Next page',exact:true}).click();await page.getByText('2 / 2',{exact:true}).waitFor();
 await page.reload();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();await page.getByText('2 / 2',{exact:true}).waitFor();
 await page.getByRole('tab',{name:'Quotations',exact:true}).click();await page.getByRole('tab',{name:'Transactions',exact:true}).click();await page.getByText('2 / 2',{exact:true}).waitFor();


 // New full-page editor: manual-first hybrid intake, conflict review, rerun and independent quote.
 await page.goto('http://127.0.0.1:5189/#/settings');await page.getByRole('heading',{name:'Settings',exact:true}).waitFor();
 await page.getByRole('button',{name:'General',exact:true}).click();await page.getByRole('button',{name:'Configure firm',exact:true}).click();await page.getByRole('option',{name:'Test Firm A',exact:true}).click();await page.getByLabel('Default item tax rate (%)',{exact:true}).fill('16');
 await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.getByText('Settings saved.',{exact:true}).waitFor();
 assert.equal((await request(`settings/${firms[0].id}`,undefined,'GET')).settings.defaultTaxRate,16);
 fixture.document.metadata.po_number="EDITOR-HYBRID-PO";fixture.document.metadata.supplier="Unknown OCR Supplier";fixture.document.metadata.department="Unknown OCR Buyer";
 await page.goto('http://127.0.0.1:5189/#/transactions?editor=transaction');await page.getByRole('heading',{name:'Create Transaction',exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog').count(),0,'Primary editor is a page');
 assert.equal(await page.getByRole('button',{name:'Taxes & Adjustments',exact:true}).count(),0);
 assert.equal(await page.getByLabel('Due Date',{exact:true}).count(),0);assert.equal(await page.getByLabel('Reference / Project',{exact:true}).count(),0);
 assert.equal(await page.getByRole('group',{name:'Creation method',exact:true}).count(),0);assert.equal(await page.locator('.editor-po-label').count(),0);
 const intakeBox=await page.locator('.editor-intake-row').boundingBox(),summaryBox=await page.locator('.editor-summary').boundingBox();assert.ok(summaryBox!.y>=intakeBox!.y+intakeBox!.height,'Summary starts below the full-width header');
 assert.equal(await page.getByRole('textbox',{name:'Search documents and directories',exact:true}).count(),1);
 assert.ok(await page.locator('.editor-grand-total').evaluate((el:HTMLElement)=>!!(el.compareDocumentPosition(document.querySelector('.editor-remarks-card')!)&Node.DOCUMENT_POSITION_FOLLOWING)),'Remarks follows Grand Total');

 for(const column of ['Type','Unit','Source'])assert.equal(await page.locator('.editor-lines').getByRole('columnheader',{name:column,exact:true}).count(),0);

 await page.getByRole('button',{name:'Firm',exact:true}).click();await page.getByRole('option',{name:'Test Firm A',exact:true}).click();
 await page.getByRole('combobox',{name:'Customer',exact:true}).fill('Editor manual buyer');
 await page.getByRole('button',{name:'Add line',exact:true}).click();
 await page.getByRole('combobox',{name:'Line 1 item',exact:true}).fill('Test Service');await page.getByRole('option',{name:/Test Service/}).click();
 assert.equal(await page.getByRole('spinbutton',{name:'Line 1 taxRate',exact:true}).inputValue(),'16');
 const droppedPdf=await page.evaluateHandle(()=>{const transfer=new DataTransfer();transfer.items.add(new File(['%PDF-1.7 editor hybrid fixture'],'editor-hybrid.pdf',{type:'application/pdf'}));return transfer;});await page.locator('.editor-upload').dispatchEvent('drop',{dataTransfer:droppedPdf});await droppedPdf.dispose();
 await page.getByText('editor-hybrid.pdf',{exact:true}).first().waitFor();
 await page.getByRole('spinbutton',{name:'Line 2 quantity',exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog',{name:'Review OCR differences',exact:true}).count(),0);
 assert.equal(await page.getByRole('combobox',{name:'Customer',exact:true}).inputValue(),'Editor manual buyer');
 assert.equal(await page.getByRole('button',{name:'Firm',exact:true}).getAttribute('aria-invalid'),'true');
 assert.ok(!(await page.getByRole('button',{name:'Firm',exact:true}).innerText()).includes('Test Firm A'));
 await page.getByText('No saved firm matches OCR supplier "Unknown OCR Supplier". Select the correct firm.',{exact:true}).waitFor();
 await page.getByText('No saved customer matches OCR customer "Unknown OCR Buyer". Select or add the correct customer.',{exact:true}).waitFor();
 await page.getByRole('button',{name:'Firm',exact:true}).click();await page.getByRole('option',{name:'Test Firm A',exact:true}).click();

 assert.equal(await page.getByLabel('Transaction Date',{exact:true}).inputValue(),fixture.document.metadata.po_date);
 await page.getByRole('spinbutton',{name:'Line 2 quantity',exact:true}).fill('3');
 await page.getByRole('button',{name:'Re-run OCR',exact:true}).click();
 await page.getByRole('button',{name:'Re-run OCR',exact:true}).waitFor();
 assert.equal(await page.getByRole('dialog',{name:'Review OCR differences',exact:true}).count(),0);
 assert.equal(await page.getByRole('spinbutton',{name:'Line 2 quantity',exact:true}).inputValue(),'3');
 assert.equal(await page.getByLabel('Discount amount',{exact:true}).count(),0);
 await page.getByRole('button',{name:'Preview',exact:true}).click();
 for(const type of ['Bill','Invoice','Delivery Challan']){await page.locator('.editor-preview-tabs').getByRole('button',{name:type,exact:true}).click();await page.getByTitle(`${type} live preview`,{exact:true}).waitFor();}
 await page.getByRole('button',{name:'Close dialog',exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 assert.equal(await page.getByRole('checkbox',{name:/I verified the PO/}).count(),0);
 for(const width of [390,768,1440]){await page.setViewportSize({width,height:1000});await page.waitForTimeout(200);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),`Editor no overflow at ${width}`);await page.screenshot({path:resolve(`.tmp/acceptance/editor-${width}.png`),fullPage:true});}
 await page.getByRole('button',{name:'Save Transaction',exact:true}).click();await page.getByRole('button',{name:'Confirm save',exact:true}).click();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();
 workspace=await request('workspace',undefined,'GET');const hybrid=workspace.records.find((r:any)=>r.kind==='bills'&&r.customer==='Editor manual buyer');assert.ok(hybrid);assert.equal(hybrid.items.length,2);assert.equal(hybrid.items[1].quantity,'3');assert.equal(hybrid.amount,'30.42');
 await page.goto('http://127.0.0.1:5189/#/transactions?editor=quotation');await page.getByRole('heading',{name:'Create Quotation',exact:true}).waitFor();
 await page.getByRole('button',{name:'Firm',exact:true}).click();await page.getByRole('option',{name:'Test Firm A',exact:true}).click();await page.getByRole('combobox',{name:'Customer',exact:true}).fill('Independent editor buyer');
 await page.getByRole('button',{name:'Add line',exact:true}).click();await page.getByRole('combobox',{name:'Line 1 item',exact:true}).fill('Independent editor product');await page.getByRole('spinbutton',{name:'Line 1 price',exact:true}).fill('9');
 await page.getByRole('button',{name:'Save Quotation',exact:true}).click();await page.getByRole('button',{name:'Confirm save',exact:true}).click();await page.getByRole('heading',{name:'Quotations',exact:true}).waitFor();
 workspace=await request('workspace',undefined,'GET');const independent=workspace.records.find((r:any)=>r.kind==='quotations'&&r.customer==='Independent editor buyer');assert.ok(independent);assert.equal(workspace.records.filter((r:any)=>r.kind==='bills'&&r.customer==='Independent editor buyer').length,0);

 // Compact master creation, leave protection, attachment replacement/removal and failed OCR fallback.
 await page.goto('http://127.0.0.1:5189/#/transactions?editor=transaction');await page.getByRole('heading',{name:'Create Transaction',exact:true}).waitFor();
 await page.getByRole('button',{name:'Firm',exact:true}).click();await page.getByRole('option',{name:'Test Firm A',exact:true}).click();
 const customerLabelBox=await page.locator('.record-label-row label').boundingBox(),addCustomerBox=await page.getByRole('button',{name:'Add new customer',exact:false}).boundingBox();assert.ok(Math.abs(customerLabelBox!.y-addCustomerBox!.y)<8,'Add customer sits beside the field label');
 await page.getByRole('button',{name:'Add new customer',exact:false}).click();let master=page.getByRole('dialog',{name:'Add customer',exact:true});await master.getByLabel('Name',{exact:true}).fill('Compact editor buyer');await master.getByRole('button',{name:'Add to directory',exact:true}).click();await master.waitFor({state:'hidden'});
 assert.equal(await page.getByRole('combobox',{name:'Customer',exact:true}).inputValue(),'Compact editor buyer');
 page.once('dialog',(d:any)=>d.dismiss());await page.locator('.sidebar').getByRole('button',{name:'Dashboard',exact:true}).click();await page.getByRole('heading',{name:'Create Transaction',exact:true}).waitFor();await page.waitForURL((url:URL)=>url.hash.includes('editor=transaction'));
 await page.getByRole('button',{name:'Add line',exact:true}).click();await page.getByRole('button',{name:'+ New product / service',exact:true}).click();master=page.getByRole('dialog',{name:'Add product or service',exact:true});await master.getByLabel('Name',{exact:true}).fill('Compact editor service');await master.getByLabel('Firm unit price',{exact:true}).fill('7');await master.getByRole('button',{name:'Add to directory',exact:true}).click();await master.waitFor({state:'hidden'});assert.equal(await page.getByRole('combobox',{name:'Line 1 item',exact:true}).inputValue(),'Compact editor service');
 await page.getByRole('button',{name:'Add line',exact:true}).click();await page.getByRole('combobox',{name:'Line 2 item',exact:true}).fill('Extra manual part');await page.getByRole('button',{name:'Move line 2 up',exact:true}).click();assert.equal(await page.getByRole('combobox',{name:'Line 1 item',exact:true}).inputValue(),'Extra manual part');await page.getByRole('button',{name:'Remove line 1',exact:true}).click();
 failOcr=true;await page.locator('.editor-upload input[type=file]').setInputFiles({name:'failure-first.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 failure fixture one')});await page.getByText('failure-first.pdf',{exact:true}).first().waitFor();await page.getByRole('alert').filter({hasText:/finish manually/}).waitFor();
 page.once('dialog',(d:any)=>d.accept());await page.locator('.editor-upload input[type=file]').setInputFiles({name:'failure-replaced.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7 failure fixture two')});await page.getByText('failure-replaced.pdf',{exact:true}).first().waitFor();
 await page.getByRole('alert').filter({hasText:/finish manually/}).waitFor();failOcr=false;assert.equal(await page.getByRole('combobox',{name:'Line 1 item',exact:true}).inputValue(),'Compact editor service');
 await page.locator('.editor-file-options > summary').click();page.once('dialog',(d:any)=>d.accept());await page.locator('.editor-attachment-links').getByRole('button',{name:'Remove',exact:true}).click();await page.getByRole('button',{name:'Select PDF',exact:true}).waitFor();
 await page.getByRole('button',{name:'Save Transaction',exact:true}).click();await page.getByRole('button',{name:'Confirm save',exact:true}).click();await page.getByRole('heading',{name:'Transactions',exact:true}).waitFor();workspace=await request('workspace',undefined,'GET');const fallback=workspace.records.find((r:any)=>r.kind==='bills'&&r.customer==='Compact editor buyer');assert.ok(fallback);assert.equal(fallback.amount,'8.12');assert.equal(fallback.taxTotal,'1.12');assert.equal(fallback.sourceExtractionId,null);

 await runStudioAcceptance(page,request,firms[0],await database.getDatabase());
 await request("users",{name:"Test Reader",email:"reader@example.test",password:"Reader-test-123",role:"employee",active:true,firms:[{firmId:firms[0].id,permissions:["read"]}]});
 await page.getByRole("button",{name:"Account options for Acceptance Admin"}).click();await page.getByRole("button",{name:"Logout",exact:true}).click(); await page.getByLabel("Email address",{exact:true}).fill("reader@example.test");await page.getByLabel("Password",{exact:true}).fill("Reader-test-123");await page.getByRole("button",{name:"Sign in to your account",exact:true}).click();await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();await page.goto("http://127.0.0.1:5189/#/transactions");await page.getByRole("heading",{name:"Transactions",exact:true}).waitFor();await page.getByRole("tab",{name:"Transactions",exact:true}).waitFor();assert.equal(await page.getByRole("button",{name:"New Transaction",exact:true}).count(),0);assert.ok(!(await page.locator(".topbar-firm-picker").textContent())!.includes("All firms"));
 await page.getByRole("button",{name:"Account options for Test Reader"}).click();await page.getByRole("button",{name:"Logout",exact:true}).click();await page.getByRole("button",{name:"Forgot password?",exact:true}).click();await page.getByLabel("Account email",{exact:true}).fill("reader@example.test");await page.getByRole("button",{name:"Send reset link",exact:true}).click();await page.getByRole("link",{name:"Open local email inbox",exact:true}).click();await page.getByRole("heading",{name:"Local email inbox",exact:true}).waitFor();await page.getByRole("link",{name:"Reset password",exact:true}).first().click();await page.getByLabel("New password",{exact:true}).fill("Recovered-reader-123");await page.getByLabel("Confirm new password",{exact:true}).fill("Recovered-reader-123");await page.getByRole("button",{name:"Save new password",exact:true}).click();await page.getByRole("status").filter({hasText:"Password reset"}).waitFor();await page.getByLabel("Email address",{exact:true}).fill("reader@example.test");await page.getByLabel("Password",{exact:true}).fill("Recovered-reader-123");await page.getByRole("button",{name:"Sign in to your account",exact:true}).click();await page.getByRole("heading",{name:"Dashboard",exact:true}).waitFor();
 }
 assert.deepEqual(errors,[]); console.log(process.env.STUDIO_V3_UI_ONLY==='true'?'PASS: Phase 5B browser workflow.':process.env.STUDIO_V2_UI_ONLY==='true'?"PASS: Phase 5A focused browser run; commercial regression assertions run separately.":process.env.STUDIO_UI_ONLY==='true'?"PASS: Studio-only iteration; existing commercial assertions were skipped in this focused run.":"PASS: real API browser acceptance - manual and hybrid page editors, OCR rerun/conflicts/failure fallback, compact masters, row controls, leave guard, attachments, linked lifecycle, quotation conversion, PDF previews/downloads, responsive layouts, permissions and recovery.");
} catch(error){const failed=browser?.contexts()[0]?.pages()[0];if(failed){await failed.screenshot({path:'.tmp/phase5b-browser-failure.png',fullPage:true});console.error(await failed.locator('body').innerText());}throw error;} finally { if(browser)await browser.close();if(vite)await vite.close();if(api)await new Promise<void>(done=>api.close(()=>done()));if(closeDatabase)await closeDatabase();await new Promise<void>(done=>mock.close(()=>done()));await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await admin.end();await rm(privateDir,{recursive:true,force:true}); }
