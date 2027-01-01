import {pdfText} from "./pdf-text.js";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mysql from "mysql2/promise";

import { createServer } from "node:http";
import { normalizeOcr, numericText, poDate } from "../../src/ocr.ts";

test("empty installation, PDF extraction, reviewed bill persistence and duplicate prevention", async () => {
  const fixture = { document: { type: "purchase_order", metadata: { po_number: "TEST-PO-1", po_date: "28 Oct, 2026, 2:05:48 PM", department: "Test Buyer" }, rows: [{ item: "Test item", description: "Work", quantity: "2", price: "2500.00", tax: "900.00", amount: "5000.00" }], totals: { subtotal: "5000.00", tax_total: "900.00", grand_total: "5900.00" }, issues: ["Uncertain metadata: email"], validation: { grand_total: true } }, manual_review_required: true, auto_post_allowed: false };
  let mode = "success";
  let calls = 0;
  const ocrToken = randomBytes(32).toString("hex");
  const mock = createServer(async (req, res) => {
    calls++;
    assert.equal(req.headers["x-ocr-token"], ocrToken);
    const chunks: Buffer[] = []; for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const content = Buffer.concat(chunks).toString();
    assert.ok(content.includes('name="file"'));
    assert.ok(content.includes("%PDF-"));
    res.setHeader("Content-Type", "application/json");
    if (mode === "unauthorized") { res.statusCode = 401; res.end(JSON.stringify({ detail: "Internal provider error" })); return; }
    if (mode === "invalid") { res.end("not JSON"); return; }
    if (mode === "shape") { res.end("{}"); return; }
    res.end(JSON.stringify(fixture));
  });
  mock.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => mock.once("listening", resolve));
  const mockAddress = mock.address(); assert.ok(mockAddress && typeof mockAddress !== "string");
  process.env.OCR_URL = `http://127.0.0.1:${mockAddress.port}/ocr`;
  process.env.OCR_MODE = "external";
  process.env.OCR_API_TOKEN = ocrToken;
  const directory = await mkdtemp(join(tmpdir(), "uts-business-test-"));
  const databaseName = `uts_business_test_${randomBytes(6).toString("hex")}`;
  const credentials = {
    host: process.env.AUTH_TEST_MYSQL_HOST || "localhost",
    port: Number(process.env.AUTH_TEST_MYSQL_PORT || 3306),
    user: process.env.AUTH_TEST_MYSQL_USER || "root",
    password: process.env.AUTH_TEST_MYSQL_PASSWORD || "",
    database: databaseName,
  };
  process.env.NODE_ENV = "test";
  process.env.PRIVATE_DATA_DIR = directory;
  process.env.PUBLIC_WEB_ROOT = "";
  process.env.APP_ENCRYPTION_KEY = randomBytes(32).toString("hex");
  process.env.INSTALLATION_SECRET = randomBytes(32).toString("hex");
  const admin = await mysql.createConnection({ ...credentials, database: undefined });
  let server: ReturnType<(typeof import("../src/app.js"))["app"]["listen"]> | undefined;
  let closeDatabase: (() => Promise<void>) | undefined;
  try {
    await admin.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);
    const config = await import("../src/services/database-config.service.js");
    const database = await import("../src/database/knex.js");
    closeDatabase = database.closeDatabase;
    await (await import("../src/services/installation.service.js")).installApplication(credentials);
    const fresh = await database.getDatabase();
    for (const table of ["uts_users", "uts_sessions", "uts_business_records", "uts_ocr_extractions", "uts_document_sequences", "uts_app_settings", "uts_transactions", "uts_transaction_lines", "uts_transaction_documents", "uts_record_versions", "uts_document_numbers", "uts_firm_settings", "uts_numbering_settings", "uts_user_firms", "uts_creation_requests"]) {
      assert.equal(Number((await fresh(table).count({ count: "*" }).first())!.count), 0, `${table} starts empty`);
    }
    assert.equal((await fresh('uts_audit_events').where({event_type:'finance.migration_initialized'})).length,1);
    assert.equal(await fresh.schema.hasTable('uts_transaction_adjustments'),false);assert.equal(await fresh.schema.hasTable('uts_quotation_adjustments'),false);assert.equal(await fresh.schema.hasColumn('uts_transactions','adjustment_total'),false);
    // Rehearse legacy baseline down/up in its own empty target. Additive Studio
    // foreign keys deliberately protect firms in the installed application.
    const baseline=await import('../migrations/202612090001_application_schema.cjs');
    const editorMigration=await import('../migrations/202612090002_editor_sources.cjs');
    const baselineName=databaseName+'_baseline';
    await admin.query(`CREATE DATABASE \`${baselineName}\` CHARACTER SET utf8mb4`);
    const rehearsal=database.createDatabaseClient({...credentials,database:baselineName});
    try {
      await baseline.up(rehearsal);await editorMigration.up(rehearsal);
      await editorMigration.down(rehearsal);await baseline.down(rehearsal);
      assert.equal(await rehearsal.schema.hasTable('uts_transactions'),false);
      await baseline.up(rehearsal);await editorMigration.up(rehearsal);
      assert.equal(await rehearsal.schema.hasTable('uts_transactions'),true);
    } finally {await rehearsal.destroy();await admin.query(`DROP DATABASE \`${baselineName}\``);}
    assert.equal(await fresh.schema.hasTable('uts_transactions'),true);
    const { app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server!.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/v1/auth/`;
    const request = async (path: string, body?: unknown, cookie?: string, method = "POST", key?: string) => {
      const response = await fetch(base + path, {
        method,
        headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(key ? { "X-Installation-Key": key } : {}) },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      });
      return { status: response.status, body: await response.json(), cookie: response.headers.get("set-cookie") };
    };
    const setup = await request("setup", { name: "Test Admin", email: "admin@example.test", password: "Test-Password-123" }, undefined, "POST", process.env.INSTALLATION_SECRET);
    assert.equal(setup.status, 201);
    const cookie = setup.cookie!.split(";")[0];
    const businessBase = base.replace("/auth/", "/business/");
    const business = async (path: string, body?: unknown, method = "POST", authenticated = true) => {
      if(method==='POST'&&(path==='records/bills'||/^purchase-orders\/[^/]+\/bill$/.test(path)||/^quotations\/[^/]+\/convert$/.test(path)))body={clientRequestId:randomUUID(),...(body as object)};
      const response = await fetch(businessBase + path, { method, headers: { "Content-Type": "application/json", ...(authenticated ? { Cookie: cookie } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    let fixtureUpload = 0;
    const upload = async (content = `%PDF-1.7\nTest PDF fixture ${fixtureUpload++}`, authenticated = true) => {
      const response = await fetch(businessBase + "purchase-orders/extract", { method: "POST", headers: { "Content-Type": "application/pdf", "X-File-Name": "test.pdf", ...(authenticated ? { Cookie: cookie } : {}) }, body: content });
      return { status: response.status, body: await response.json() };
    };
    assert.equal((await business("workspace", undefined, "GET", false)).status, 401);
    assert.deepEqual((await business("workspace", undefined, "GET")).body.records, []);
    assert.equal((await upload("%PDF-1.7", false)).status, 401);
    assert.equal((await upload("invalid file")).status, 400);
    assert.equal(calls, 0);
    const firm = await business("records/firms", { name: "Test Firm" }); assert.equal(firm.status, 201);
    assert.equal(firm.body.record.id, "FIR-000001");
    const extracted = await upload(); assert.equal(extracted.status, 200);
    assert.match(extracted.body.id, /^TMP-[a-f0-9]{32}$/);
    assert.equal(extracted.body.temporary, true);
    assert.equal((await fresh("uts_ocr_extractions")).length, 0, "OCR alone never persists a purchase order");
    assert.equal(calls, 1);
    assert.equal(JSON.stringify(extracted.body).includes(ocrToken), false);
    const normalized = normalizeOcr(extracted.body.result);
    assert.equal(normalized.customer, "Test Buyer");
    assert.equal(normalized.po, "TEST-PO-1"); assert.equal(normalized.date, "2026-10-28");
    assert.equal(normalized.items[0].description, "Test item \u2014 Work");
    assert.ok(normalized.issues.includes("Uncertain metadata: email"));
    assert.equal(numericText(null), ""); assert.equal(numericText("unknown"), "");
    assert.equal(numericText("1,000.00"), "1000.00"); assert.equal(poDate("Oct 28, 2026"), "2026-10-28");
    assert.equal(normalizeOcr({ pages: [fixture.document, { ...fixture.document, metadata: { po_number: "OTHER" } }] }).multipleOrders, true);
    const details = { customer: normalized.customer, firm: "Test Firm", po: normalized.po, date: normalized.date, items: normalized.items.map(item => ({ description: item.description, quantity: Number(item.quantity), price: Number(item.price), tax: Number(item.tax) })) };
    const route = `purchase-orders/${extracted.body.id}/bill`;
    assert.equal((await business(route, { ...details, items: [] })).status, 400);
    assert.equal((await business(route, { ...details, date: "2026-02-30" })).status, 400);
    const before = (await business("workspace", undefined, "GET")).body.records;
    assert.equal(before.filter((row: any) => row.kind === "bills").length, 0, "extraction alone never creates a bill");
    const saved = await business(route, details); assert.equal(saved.status, 201);
    assert.equal(saved.body.record.id, "BIL-000001");
    assert.equal(saved.body.record.number, "BIL-000001"); assert.equal(saved.body.record.amount, "5900.00");
    assert.equal(saved.body.record.taxTotal, "900.00"); assert.equal(saved.body.record.items.length, 1);
    assert.equal((await business(route, details)).status, 409);
    const records = (await business("workspace", undefined, "GET")).body.records;
    assert.equal(records.filter((row: any) => row.kind === "bills").length, 1);
    assert.equal(records.filter((row: any) => row.kind === "purchase-orders").length, 1);
    for (const kind of ["invoices", "delivery-challans"]) {
      const linked = records.filter((row: any) => row.kind === kind);
      assert.equal(linked.length, 1, "retrying conversion does not duplicate linked documents");
      assert.equal(linked[0].billId, saved.body.record.id);
      for (const key of ["customer", "firm", "po", "date", "items", "amount", "subtotal", "taxTotal", "sourceExtractionId"]) assert.deepEqual(linked[0][key], saved.body.record[key]);
      assert.equal(linked[0].status, "Issued");
      assert.match(linked[0].number, kind === "invoices" ? /^INV-\d{6}$/ : /^DC-\d{6}$/);
      assert.equal(saved.body.record[kind === "invoices" ? "invoiceId" : "deliveryChallanId"], linked[0].id);
    }
    const bill = records.find((row: any) => row.kind === "bills");
    assert.equal((await business(`records/${bill.id}`, { amount: 1,version:bill.version }, "PATCH")).body.record.amount, "5900.00", "server calculates totals from line items");
    assert.equal((await business(`records/${bill.id}`, undefined, "DELETE")).status, 200);
    assert.equal((await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === bill.id).deleted, true);
    assert.equal((await business(`records/${bill.id}/restore`)).status, 200);
    assert.equal((await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === bill.id).deleted, false);
    const next = await business("records/bills", { customer: "Test Buyer", firm: "Test Firm", date: "2026-10-28", items: [{ description: "Manual item", quantity: 1, price: 1, tax: 0 }] });
    assert.equal(next.body.record.number, "BIL-000002");
    assert.equal(next.body.linkedDocuments.length, 2, "manual bills also create linked documents");
    const customers = await Promise.all(Array.from({ length: 5 }, (_, index) => business("records/customers", { name: `Concurrent customer ${index}` })));
    assert.ok(customers.every(result => result.status === 201));
    assert.deepEqual(customers.map(result => result.body.record.id).sort(), ["CUS-000002", "CUS-000003", "CUS-000004", "CUS-000005", "CUS-000006"]);

    const db=await database.getDatabase();
    // A downstream document failure must roll back the bill and every counter.
    const pending = await upload(); assert.equal(pending.status, 200);
    const beforeFailure = await db("uts_business_records").count({ count: "*" }).first();
    const sequencesBefore = await db("uts_document_sequences").orderBy("kind");
    await db.raw("CREATE TRIGGER uts_test_fail_challan BEFORE INSERT ON uts_business_records FOR EACH ROW BEGIN IF NEW.kind = 'delivery-challans' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Test downstream failure'; END IF; END");
    try { assert.equal((await business(`purchase-orders/${pending.body.id}/bill`, { ...details, po: "TEST-PO-RETRY" })).status, 500); }
    finally { await db.raw("DROP TRIGGER uts_test_fail_challan"); }
    assert.deepEqual(await db("uts_business_records").count({ count: "*" }).first(), beforeFailure);
    assert.deepEqual(await db("uts_document_sequences").orderBy("kind"), sequencesBefore);
    assert.equal(await db("uts_ocr_extractions").where({ id: pending.body.id }).first(), undefined);
    assert.equal((await business(`purchase-orders/${pending.body.id}/bill`, { ...details, po: "TEST-PO-RETRY" })).status, 201, "failed conversion can be retried cleanly");
    // Shared transaction behavior is identical through all three representations.
    const invoiceId = saved.body.record.invoiceId;
    const changed = await business(`records/${invoiceId}`, { ...details, version:2, items: [{ description: "Updated service", quantity: "0.1", price: "0.20", tax: "0.00", }] }, "PATCH");
    assert.equal(changed.status, 200);
    assert.equal(changed.body.record.amount, "0.02");
    assert.equal(changed.body.record.taxTotal, "0.00", "explicit zero tax is retained");
    const synchronized = (await business("workspace", undefined, "GET")).body.records.filter((row: any) => row.transactionId === changed.body.record.transactionId);
    assert.equal(synchronized.length, 3);
    assert.ok(synchronized.every((row: any) => row.amount === "0.02" && row.items[0].description === "Updated service"));
    assert.equal((await business(`records/${invoiceId}`, { version: 1 }, "PATCH")).status, 409, "stale edits rejected");
    assert.equal((await business("records/invoices", details)).status, 400);
    assert.equal((await business("records/delivery-challans", details)).status, 400);
    assert.equal((await business(`records/${invoiceId}`, undefined, "DELETE")).status, 200);
    const deletedSet = (await business("workspace", undefined, "GET")).body.records.filter((row: any) => row.transactionId === changed.body.record.transactionId);
    assert.ok(deletedSet.every((row: any) => row.deleted));
    assert.equal((await business(`records/${saved.body.record.deliveryChallanId}/restore`)).status, 200);
    assert.ok((await business(`records/${invoiceId}/versions`, undefined, "GET")).body.versions.length >= 3);
    assert.equal((await business(`records/${firm.body.record.id}`, undefined, "DELETE")).status, 409, "cannot remove a firm with historical documents");
    const print = await fetch(businessBase + `documents/pdf?ids=${saved.body.record.deliveryChallanId}&inline=true`, { headers: { Cookie: cookie } });
    const html = pdfText(Buffer.from(await print.arrayBuffer()));
    assert.equal(print.status, 200); assert.ok(html.includes("Updated service"));
    assert.ok(!html.includes("Grand total:") && !html.includes("Unit price"), "DC financials hidden by default");
    const originalFile = await fetch(businessBase + `purchase-orders/${extracted.body.id}/file`, { headers: { Cookie: cookie } });
    assert.equal(originalFile.status, 200); assert.match(await originalFile.text(), /^%PDF-1.7\nTest PDF fixture/);
    const preferences = (await business(`settings/${firm.body.record.id}`, undefined, "GET")).body.settings;
    assert.equal(preferences.defaultTaxRate,0);preferences.defaultTaxRate=16;
    assert.equal((await business(`settings/${firm.body.record.id}`,{...preferences,defaultTaxRate:101},'PUT')).status,400);

    assert.equal((await business(`settings/${firm.body.record.id}`,{...preferences,currency:'USD'},'PUT')).status,400,'Customer accounting is PKR only');
    preferences.currency = "PKR";
    preferences.numbering = preferences.numbering.map((row: any) => ({ ...row, prefix: row.kind === "bills" ? "CUSTOM-" : row.prefix, next_number: row.kind === "bills" ? 42 : row.next_number }));
    preferences.templates["delivery-challans"] = { showPrice: true, showTax: true, showTotals: true, footer: "Test terms <script>alert(1)</script>" };
    assert.equal((await business(`settings/${firm.body.record.id}`, preferences, "PUT")).status, 200);
    assert.equal((await business(`settings/${firm.body.record.id}`, undefined, "GET")).body.settings.currency, "PKR");
    assert.equal((await business(`settings/${firm.body.record.id}`,undefined,'GET')).body.settings.defaultTaxRate,16);
    const nextPreview=(await business(`settings/${firm.body.record.id}`,undefined,'GET')).body.settings.numbering.find((row:any)=>row.kind==='bills');assert.equal(nextPreview.nextNumber,'CUSTOM-000042');
    const configured = await business("records/bills", { ...details, po: "" });
    assert.equal(configured.body.record.number, "CUSTOM-000042");
    const configuredPrint = pdfText(Buffer.from(await (await fetch(businessBase + `documents/pdf?ids=${configured.body.record.deliveryChallanId}&inline=true`, { headers: { Cookie: cookie } })).arrayBuffer()));
    assert.ok(configuredPrint.includes("Grand total:") && configuredPrint.includes("PKR"));
    assert.ok(configuredPrint.includes("<script>alert(1)</script>"), "user HTML remains inert PDF text");
    const concurrentDocuments = await Promise.all(Array.from({ length: 4 }, () => business("records/bills", { ...details, po: "" })));
    assert.ok(concurrentDocuments.every(row => row.status === 201));
    assert.equal(new Set(concurrentDocuments.map(row => row.body.record.number)).size, 4);
    const secondFirm = await business("records/firms", { name: "Second Firm" });
    assert.equal((await business("records/bills", { ...details, firm: "Second Firm", po: "" })).body.record.number, "BIL-000001", "numbering is independent per firm");
    const quote = await business("records/quotations", { ...details, po: "", items: [{ description: "Original quote", quantity: 1, price: 10, tax: 0 }] });
    assert.equal(quote.status, 201);
    assert.equal((await business(`quotations/${quote.body.record.id}/convert`, {})).status, 201);
    assert.equal((await business(`quotations/${quote.body.record.id}/convert`, {})).status, 409);
    const quoteAfter = (await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === quote.body.record.id);
    assert.deepEqual(quoteAfter.items, quote.body.record.items, "conversion preserves original quotation");
    assert.equal((await business("users", { name: "Reader", email: "reader@example.test", password: "Reader-test-123", active: true, role: "employee", firms: [{ firmId: firm.body.record.id, permissions: ["read"] }] })).status, 201);
    const readerLogin = await request("login", { email: "reader@example.test", password: "Reader-test-123" });
    const readerCookie = readerLogin.cookie!.split(";")[0];
    const readerRequest = (path: string, method = "GET", body?: unknown) => fetch(businessBase + path, { method, headers: { Cookie: readerCookie, "Content-Type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const readerRecords = await (await readerRequest("workspace")).json();
    assert.ok(!readerRecords.records.some((row: any) => row.firmId === secondFirm.body.record.id || row.id === secondFirm.body.record.id));
    assert.equal((await readerRequest("records/bills", "POST", details)).status, 403);
    assert.equal((await readerRequest(`documents/pdf?ids=${invoiceId}&inline=true`)).status, 403);
    assert.equal((await readerRequest(`settings/${secondFirm.body.record.id}`)).status, 403);
    assert.equal((await readerRequest("users")).status, 403);
    assert.equal((await readerRequest(`records/${invoiceId}`, "DELETE")).status, 403);
    assert.equal((await readerRequest(`records/${invoiceId}`, "PATCH", { items: details.items })).status, 403);
    assert.equal((await readerRequest(`records/${invoiceId}/restore`, "POST", {})).status, 403);
    const catalogue = await business("records/products", { name: "Tax-free work", price: 5, prices: { [firm.body.record.id]: 7 } });
    const catalogueBill = await business("records/bills", { ...details, po: "", items: [{ description: "Saved work snapshot", quantity: 2, price: 7, tax: 0, itemId: catalogue.body.record.id }] });
    assert.equal(catalogueBill.body.record.amount, "14.00");
    await business(`records/${catalogue.body.record.id}`, { price: 50, name: "Renamed work" }, "PATCH");
    const snapshotBill = (await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === catalogueBill.body.record.id);
    assert.equal(snapshotBill.items[0].description, "Saved work snapshot");
    assert.equal(snapshotBill.items[0].price, "7.00");
    const restrictedCustomer = await business("records/customers", { name: "Second firm only", firmIds: [secondFirm.body.record.id] });
    assert.equal(restrictedCustomer.status, 201);
    assert.equal((await business("records/bills", { ...details, customer: "Second firm only" })).status, 400, "customer association enforced even without an explicit customer ID");
    assert.equal((await readerRequest(`export?kind=bills&firmId=${firm.body.record.id}`)).status, 403);
    const exported = await fetch(businessBase + `export?kind=bills&firmId=${firm.body.record.id}`, { headers: { Cookie: cookie } });
    assert.equal(exported.status, 200); assert.ok((await exported.text()).includes("CUSTOM-000042"));
    const duplicateOriginal = await fetch(businessBase + `purchase-orders/${extracted.body.id}/file`, { headers: { Cookie: cookie } });
    const duplicatePdf = await upload(await duplicateOriginal.text());
    assert.equal((await business(`purchase-orders/${duplicatePdf.body.id}/bill`, details)).status, 409, "re-uploading the same PDF cannot create another transaction for the firm");
    const poForQuotation = await upload();
    const poQuote = await business("records/quotations", details);
    assert.equal((await business(`quotations/${poQuote.body.record.id}/convert`, { sourceExtractionId: poForQuotation.body.id })).status, 409, "Duplicate PO identity is rejected without a verification gate");
    const convertedWithPo = await business(`quotations/${poQuote.body.record.id}/convert`, { ...details, po: "TEST-PO-QUOTATION", sourceExtractionId: poForQuotation.body.id });
    assert.equal(convertedWithPo.status, 201);
    assert.equal(convertedWithPo.body.record.sourceExtractionId, poForQuotation.body.id);
    assert.equal((await business(`purchase-orders/${poForQuotation.body.id}/bill`, details)).status, 409);
    const permanentId = configured.body.record.id;
    assert.equal((await readerRequest(`records/${permanentId}/permanent`, "DELETE")).status, 403);
    assert.equal((await business(`records/${permanentId}/permanent`, undefined, "DELETE")).status, 409);
    await business(`records/${permanentId}`, undefined, "DELETE");
    assert.equal((await business(`records/${permanentId}/permanent`, undefined, "DELETE")).status, 409,'preserved print history forbids implicit purge');
    assert.ok(await db("uts_business_records").where({ id: permanentId }).first());
    assert.ok(await db("uts_document_numbers").where({ firm_id: firm.body.record.id, kind: "bills", number: "CUSTOM-000042", document_id: permanentId }).first(), "retained numbers remain reserved");
    const override = await business("records/bills", { ...details, po: "", numberOverride: "CUSTOM-000042" });
    assert.equal(override.status, 409);
    assert.equal((await business("records/bills", { ...details, po: "", numberOverride: "CUSTOM-UNIQUE" })).status, 201);
    const cursor=await db('uts_numbering_settings').where({firm_id:firm.body.record.id,kind:'bills'}).first();
    await db('uts_numbering_settings').where({firm_id:firm.body.record.id,kind:'bills'}).update({next_number:42,annual_reset:false});
    const skipPreview=(await business(`settings/${firm.body.record.id}`,undefined,'GET')).body.settings.numbering.find((row:any)=>row.kind==='bills');assert.notEqual(skipPreview.nextNumber,'CUSTOM-000042');
    assert.equal(Number((await db('uts_numbering_settings').where({firm_id:firm.body.record.id,kind:'bills'}).first()).next_number),42,'Preview does not reserve numbers');
    const thisYear=Number(new Intl.DateTimeFormat('en',{timeZone:preferences.timezone,year:'numeric'}).format(new Date()));
    await db('uts_numbering_settings').where({firm_id:firm.body.record.id,kind:'bills'}).update({annual_reset:true,sequence_year:thisYear-1});
    assert.equal((await business(`settings/${firm.body.record.id}`,undefined,'GET')).body.settings.numbering.find((row:any)=>row.kind==='bills').nextNumber,'CUSTOM-000001');
    await db('uts_numbering_settings').where({firm_id:firm.body.record.id,kind:'bills'}).update({next_number:cursor.next_number,annual_reset:cursor.annual_reset,sequence_year:cursor.sequence_year});
    const duplicateScannedPo = await upload("%PDF-1.7\nDifferent scan of the same purchase order");
    assert.equal((await business(`purchase-orders/${duplicateScannedPo.body.id}/bill`, details)).status, 409);
    assert.equal((await business("records/bills", { ...details, customer: "Different customer", firm: "Second Firm" })).status, 409, "identity is PO number plus PO date across firms and customers");
    assert.equal((await business("records/bills", { ...details, poDate: "2026-10-29" })).status, 201, "same PO number on a different PO date is distinct");
    const identityRace = await Promise.all(Array.from({ length: 2 }, () => business("records/bills", { ...details, po: "RACE-PO", poDate: "2026-10-28" })));
    assert.deepEqual(identityRace.map(result => result.status).sort(), [201, 409]);
    const poDateBefore = saved.body.record.poDate;
    assert.equal(poDateBefore, details.date);
    const updatedDate = await business(`records/${invoiceId}`, { date: "2026-12-09",version:changed.body.record.version }, "PATCH");
    assert.equal(updatedDate.body.record.poDate, poDateBefore, "editing a bill date does not change the PO identity");
    const repeatableManual = { ...details, po: "", clientRequestId: "test-manual-save-request-001" };
    const idempotent = await Promise.all(Array.from({ length: 2 }, () => business("records/bills", repeatableManual)));
    assert.ok(idempotent.every(result => result.status === 201), JSON.stringify(idempotent));
    assert.equal(idempotent[0].body.record.id, idempotent[1].body.record.id, "simultaneous retries create one manual transaction");
    assert.equal((await business("records/bills", { ...repeatableManual, customer: "Changed request" })).status, 409);
    const paged = await business("records?kind=bills&pageSize=2&page=1&sort=number&direction=asc", undefined, "GET");
    assert.equal(paged.status, 200); assert.equal(paged.body.records.length, 2); assert.ok(paged.body.total > 2);
    const secondPage = await business("records?kind=bills&pageSize=2&page=2&sort=number&direction=asc", undefined, "GET");
    assert.ok(!secondPage.body.records.some((row: any) => paged.body.records.some((first: any) => first.id === row.id)));
    assert.equal((await business("records?kind=bills&pageSize=1000", undefined, "GET")).status, 400);
    const forbiddenList = await readerRequest(`records?kind=bills&firmId=${secondFirm.body.record.id}`); assert.equal(forbiddenList.status, 403);
    const limitedList = await (await readerRequest("records?kind=bills&pageSize=100")).json();
    assert.ok(limitedList.records.every((row: any) => row.firmId === firm.body.record.id));
    const summary = (await business("workspace?summary=true", undefined, "GET")).body;
    const liveBills = (await business("workspace", undefined, "GET")).body.records.filter((row: any) => row.kind === 'bills' && !row.deleted);
    assert.equal(summary.metrics.filter((row: any) => row.kind === 'bills').reduce((sum: number, row: any) => sum + row.count, 0), liveBills.length);
    const context = (await business("workspace?context=true", undefined, "GET")).body.records;
    assert.ok(context.every((row: any) => row.kind === "firms"));
    const v1Error = await fetch(businessBase.replace("/api/business/", "/api/v1/business/") + "records/bills", { method: "POST", headers: { Cookie: cookie, "Content-Type": "application/json" }, body: JSON.stringify({}) });
    const v1Body = await v1Error.json(); assert.equal(v1Error.status, 400); assert.equal(v1Body.error.code, "VALIDATION_ERROR"); assert.ok(v1Body.error.request_id); assert.ok(v1Body.error.fields.customer); assert.equal(v1Error.headers.get("x-request-id"), v1Body.error.request_id);
    preferences.templates["delivery-challans"] = { ...preferences.templates["delivery-challans"], layout: "letterhead", fontFamily: "Times-Roman", accentColor: "#334455", showParts: false, showServices: true, showPo: false, showRemarks: false, showReceivedBy: true, showAuthorizedBy: true, receivedByLabel: "Buyer acknowledgement", authorizedByLabel: "Supplier authorization" };
    assert.equal((await business(`settings/${firm.body.record.id}`, preferences, "PUT")).status, 200);
    const templateHtml = pdfText(Buffer.from(await (await fetch(businessBase + `documents/pdf?ids=${saved.body.record.deliveryChallanId}&inline=true`, { headers: { Cookie: cookie } })).arrayBuffer()));
    assert.ok(!templateHtml.includes('Supplier authorization')&&!templateHtml.includes('Buyer acknowledgement'),'saved appearance inherits its prior settings');
    assert.ok(templateHtml.includes('PO reference:'));
    const newLayoutDocument=await business('records/bills',{...details,po:''});assert.equal(newLayoutDocument.status,201);
    const newLayoutText=pdfText(Buffer.from(await (await fetch(businessBase+`documents/pdf?ids=${newLayoutDocument.body.record.deliveryChallanId}&inline=true`,{headers:{Cookie:cookie}})).arrayBuffer()));
    assert.ok(newLayoutText.includes('Supplier authorization')&&newLayoutText.includes('Buyer acknowledgement')&&!newLayoutText.includes('PO reference:'));
    const events = await db('uts_audit_events').select('event_type');
    assert.ok(events.some(row => row.event_type === 'auth.login_succeeded')); assert.ok(events.some(row => row.event_type === 'ocr.retained_on_document_save'));
    // Restore the encrypted full backup into a generated, isolated empty DB.
    const { createBackup, readBackup, restoreBackup } = await import('../src/services/backup.service.js');
    const backup = await createBackup(db); const archive = await readBackup(backup.file);
    assert.ok(archive.files.length > 0); assert.ok(!(await readFile(backup.file, 'utf8')).includes('Test Buyer'));
    const restoredName = databaseName + '_restore';
    await admin.query(`CREATE DATABASE \`${restoredName}\` CHARACTER SET utf8mb4`);
    const restored = database.createDatabaseClient({ ...credentials, database: restoredName });
    try {
      const restoredUploads = join(directory, 'restore-check'); const result = await restoreBackup(restored, backup.file, restoredUploads);
      assert.equal(result.files, archive.files.length);
      assert.deepEqual(await restored('uts_transactions').count({ count: '*' }).first(), await db('uts_transactions').count({ count: '*' }).first());
      assert.equal(Number((await restored('uts_sessions').count({ count: '*' }).first())!.count), 0);
      const sourceFile = archive.files[0]; assert.deepEqual(await readFile(join(restoredUploads, sourceFile.name)), Buffer.from(sourceFile.data, 'base64'));
      await assert.rejects(() => restoreBackup(restored, backup.file, restoredUploads), /empty database/);
    } finally { await restored.destroy(); await admin.query(`DROP DATABASE \`${restoredName}\``); }
    // Central transaction search traverses explicitly linked references and line snapshots.
    const inspect=(await business(`transactions/${saved.body.record.transactionId}`,undefined,'GET')).body;
    assert.equal(inspect.documents.filter((d:any)=>['bills','invoices','delivery-challans'].includes(d.kind)).length,3);
    assert.ok(inspect.events.some((e:any)=>e.event_type==='transaction.created'));
    assert.ok(inspect.versions.length>=3);
    const currentInvoice=inspect.documents.find((d:any)=>d.kind==='invoices');
    assert.equal((await business(`records/${currentInvoice.id}/presentation`,{number:'INVOICE-UNIQUE-SEARCH',remarks:'Invoice-only remarks'},'PATCH')).status,200);
    const reloaded=(await business(`transactions/${saved.body.record.transactionId}`,undefined,'GET')).body;
    assert.equal(reloaded.documents.find((d:any)=>d.kind==='invoices').documentRemarks,'Invoice-only remarks');
    assert.ok(!reloaded.documents.find((d:any)=>d.kind==='bills').documentRemarks);
    assert.equal(reloaded.documents.find((d:any)=>d.kind==='bills').number,inspect.documents.find((d:any)=>d.kind==='bills').number);
    for(const q of ['INVOICE-UNIQUE-SEARCH',saved.body.record.transactionId,'Updated service']){
      const found=(await business(`records?transaction=true&q=${encodeURIComponent(q)}`,undefined,'GET')).body;
      assert.ok(found.records.some((r:any)=>r.transactionId===saved.body.record.transactionId));
    }
    const quoteSearch=(await business(`records?transaction=true&q=${encodeURIComponent(quote.body.record.number)}`,undefined,'GET')).body.records;
    assert.ok(quoteSearch.some((r:any)=>r.sourceQuotationId===quote.body.record.id));
    const batchStarted=Date.now();
    const batchPdf=await fetch(businessBase+`documents/pdf?ids=${[saved.body.record.id,currentInvoice.id,saved.body.record.deliveryChallanId].join(',')}`,{headers:{Cookie:cookie}});
    const batchDiagnostics={status:batchPdf.status,elapsedMs:Date.now()-batchStarted,...(batchPdf.status===200?{}:{response:await batchPdf.clone().text(),artifacts:await db('uts_document_pdf_artifacts').select('state','attempt_count','error_code','engine_version')})};
    console.info('Combined commercial PDF diagnostics',JSON.stringify(batchDiagnostics));
    assert.equal(batchPdf.status,200,JSON.stringify(batchDiagnostics));assert.match(batchPdf.headers.get('content-type')!,/application\/pdf/);assert.match(batchPdf.headers.get('content-disposition')!,/attachment/);
    const batch=Buffer.from(await batchPdf.arrayBuffer());assert.equal(batch.subarray(0,5).toString(),'%PDF-');assert.ok(batch.length>1000);assert.ok(pdfText(batch).includes('Invoice-only remarks'));
    assert.equal((await readerRequest(`documents/pdf?ids=${saved.body.record.id}`)).status,403);
    const duplicateCustomers=await Promise.all(['  NEW Concurrent Buyer  ','new concurrent buyer'].map(customer=>business('records/bills',{...details,po:'',customer,items:[{description:'New Concurrent Service',quantity:1,price:12,tax:0}]})));
    assert.ok(duplicateCustomers.every(r=>r.status===201),JSON.stringify(duplicateCustomers));
    assert.equal(new Set(duplicateCustomers.map(r=>r.body.record.customerId)).size,1);
    assert.equal(new Set(duplicateCustomers.map(r=>r.body.record.items[0].itemId)).size,1);
    assert.ok(duplicateCustomers.every(r=>r.body.record.taxTotal==='0.00'));
    assert.equal((await db('uts_customers').where({id:duplicateCustomers[0].body.record.customerId})).length,1);
    assert.equal((await db('uts_catalogue_firms').where({item_id:duplicateCustomers[0].body.record.items[0].itemId,firm_id:firm.body.record.id}).first()).price,'12.00');
    assert.equal((await business('records/bills',{...details,po:'',items:[{description:'New Concurrent Service',quantity:1,price:1,tax:0}]})).status,201);
    const poRecord=(await business('workspace',undefined,'GET')).body.records.find((r:any)=>r.kind==='purchase-orders'&&r.sourceExtractionId===extracted.body.id);
    assert.equal((await business(`records/${poRecord.id}`,undefined,'DELETE')).status,409);
    // A failed mandatory document insert rolls back new masters as well.
    await db.raw("CREATE TRIGGER uts_test_master_rollback BEFORE INSERT ON uts_business_records FOR EACH ROW BEGIN IF NEW.kind = 'delivery-challans' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic failure'; END IF; END");
    try{assert.equal((await business('records/bills',{...details,po:'',customer:'Rollback Buyer',items:[{description:'Rollback Part',quantity:1,price:1,tax:0}]})).status,500);}finally{await db.raw('DROP TRIGGER uts_test_master_rollback');}
    assert.equal((await db('uts_customers').where({name:'Rollback Buyer'})).length,0);
    assert.equal((await db('uts_catalogue_items').where({name:'Rollback Part'})).length,0);
    const failedSources=[];
    for (const bad of ["unauthorized", "invalid", "shape"]) {
      mode=bad;
      const response=await fetch(businessBase+'editor/upload',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/pdf','X-File-Name':'failed.pdf'},body:`%PDF-1.7 Failed fixture ${bad}`});
      assert.equal(response.status,200);const source=await response.json();failedSources.push(source);
      assert.equal((await business(`purchase-orders/${source.id}/retry`)).status,502);
    }
    const failed=(await business(`editor/sources/${failedSources[0].id}`,undefined,'GET')).body.source;
    assert.equal(failed.state,'Failed');assert.equal((await fetch(businessBase+`purchase-orders/${failed.id}/file`,{headers:{Cookie:cookie}})).status,200);
    mode='success';assert.equal((await business(`purchase-orders/${failed.id}/retry`)).status,200);
    const draft={customer:'Corrected Buyer',firm:'Test Firm',po:'REVIEW-DRAFT',date:'2026-12-09',items:[{description:'Review work',quantity:'',price:'1',tax:'0'}]};
    assert.equal((await business(`purchase-orders/${failed.id}/review`,draft,'PATCH')).status,200);
    const resumed=(await business(`editor/sources/${failed.id}`,undefined,'GET')).body.source;assert.deepEqual(resumed.review,draft);assert.equal(resumed.state,'Review Required');
    assert.equal(resumed.temporary,true);
    const poPage=(await business('purchase-orders/extractions?pageSize=1&page=1&status=Failed&sort=fileName&direction=asc',undefined,'GET')).body;
    assert.equal(poPage.extractions.length,0);assert.equal(poPage.total,0,'Failed temporary uploads do not appear in saved purchase orders');
    const sourceReport=(await business('records?kind=purchase-orders&q=REVIEW-DRAFT',undefined,'GET')).body.records;
    assert.equal(sourceReport.length,0,'Unconfirmed reviews do not create reportable PO records');
    assert.equal((await fetch(businessBase.replace('/api/v1/business/','/api/health'))).status,404,'No unversioned compatibility API');
    assert.equal((await business(`purchase-orders/${failed.id}/bill`,{...draft,reviewed:true})).status,400);
    // Dedicated editor previews/calculations must not create masters/documents or consume numbers.
    const editorData={customer:'Editor New Buyer',firm:'Test Firm',date:'2026-12-09',internalNotes:'Private internal note',po:'',items:[{description:'Editor service',quantity:'2',price:'10.00',tax:'0'}],documentNotes:{bills:'Bill-only editor note',invoices:'Invoice-only editor note'}};
    const countAtPreview=await db('uts_business_records').count({count:'*'}).first(),sequencesAtPreview=await db('uts_document_sequences').orderBy('kind'),numbersAtPreview=await db('uts_document_numbers').count({count:'*'}).first();
    const calculated=(await business('editor/calculate',{items:editorData.items})).body;
    assert.equal(calculated.amount,'20.00');assert.equal(calculated.taxTotal,'0.00');
    for(const kind of ['bills','invoices','delivery-challans','quotations']){
      const response=await fetch(businessBase+`editor/preview?kind=${kind}`,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(editorData)});
      assert.equal(response.status,200);const pdf=Buffer.from(await response.arrayBuffer());assert.equal(pdf.subarray(0,5).toString(),'%PDF-');const text=pdfText(pdf);const defaults=(await business(`editor/defaults/${firm.body.record.id}?kind=${kind}`,undefined,'GET')).body.settings;const nextNumber=defaults.numbering.find((row:any)=>row.kind===kind)?.nextNumber;assert.ok(nextNumber&&text.includes(nextNumber),'Preview displays the next number without allocating it');assert.ok(!text.includes('Private internal note'));if(kind==='bills')assert.ok(text.includes('Bill-only editor note'));
    }
    assert.deepEqual(await db('uts_business_records').count({count:'*'}).first(),countAtPreview);assert.deepEqual(await db('uts_document_sequences').orderBy('kind'),sequencesAtPreview);assert.deepEqual(await db('uts_document_numbers').count({count:'*'}).first(),numbersAtPreview);
    assert.equal((await business('editor/calculate',{items:[{description:'Bad',quantity:1,price:'1.001'}]})).status,400);
    const independent={...editorData,clientRequestId:'editor-quote-request-001'};
    const quoteRetry=await Promise.all([business('records/quotations',independent),business('records/quotations',independent)]);assert.ok(quoteRetry.every(r=>r.status===201),JSON.stringify(quoteRetry));assert.equal(quoteRetry[0].body.record.id,quoteRetry[1].body.record.id);
    const editorQuote=quoteRetry[0].body.record;assert.equal(editorQuote.amount,'20.00');assert.ok(editorQuote.customerId);assert.ok(editorQuote.items[0].itemId);assert.equal((await db('uts_transaction_documents').where({document_id:editorQuote.id})).length,0);
    const editorTransaction=await business('records/bills',{...editorData,clientRequestId:'editor-transaction-001'});assert.equal(editorTransaction.status,201);const tx=editorTransaction.body.record;
    const savedSet=(await business(`transactions/${tx.transactionId}`,undefined,'GET')).body.documents;
    assert.equal(savedSet.find((r:any)=>r.kind==='bills').documentRemarks,'Bill-only editor note');assert.equal(savedSet.find((r:any)=>r.kind==='invoices').documentRemarks,'Invoice-only editor note');
    assert.equal((await business(`records/${tx.id}`,{...editorData,version:tx.version,documentNotes:{bills:'Updated bill remark',invoices:'Invoice-only editor note'}},'PATCH')).status,200);
    // Retain an upload without OCR; explicit human manual correction remains possible.
    const retained=await fetch(businessBase+'editor/upload',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/pdf','X-File-Name':'editor-source.pdf','X-Firm-Id':firm.body.record.id},body:'%PDF-1.7 editor attachment fixture'});assert.equal(retained.status,200);const uploadOnly=await retained.json();assert.equal(uploadOnly.state,'Uploaded');
    assert.equal((await business(`editor/sources/${uploadOnly.id}`,undefined,'GET')).body.source.fileName,'editor-source.pdf');
    const sourced={...editorData,po:'EDITOR-SOURCE-PO',poDate:'2026-12-09',sourceExtractionId:uploadOnly.id};
    const sourcedSave=await business('records/bills',sourced);assert.equal(sourcedSave.status,201);assert.equal(sourcedSave.body.record.sourceExtractionId,uploadOnly.id);
    // Cleanup upgrades an existing testing database without changing its money or links.
    const cleanup=await import('../migrations/202612090003_remove_line_attributes.cjs');
    for(const table of ['uts_transaction_lines','uts_quotation_lines','uts_catalogue_items']){
      assert.equal(await db.schema.hasColumn(table,'unit'),false);assert.equal(await db.schema.hasColumn(table,'item_type'),false);
      await db.schema.alterTable(table,t=>{t.string('unit',80).default('Each');t.string('item_type',20).default('PART');});
    }
    assert.equal(await db.schema.hasTable('uts_editor_field_sources'),false);
    await db.schema.createTable('uts_editor_field_sources',t=>{t.string('source',30);});
    const beforeCleanup=await db('uts_business_records').where({id:tx.id}).first();const prior=JSON.parse(beforeCleanup.data);prior.items[0].unit='Each';prior.items[0].itemType='PART';prior.fieldSources=[{source:'OCR extracted'}];
    await db('uts_business_records').where({id:tx.id}).update({data:JSON.stringify(prior)});
    await cleanup.up(db);
    const afterCleanup=JSON.parse((await db('uts_business_records').where({id:tx.id}).first()).data);
    assert.equal(afterCleanup.amount,prior.amount);assert.equal(afterCleanup.transactionId,prior.transactionId);
    assert.ok(!('unit' in afterCleanup.items[0]));assert.ok(!('itemType' in afterCleanup.items[0]));assert.ok(!('fieldSources' in afterCleanup));
    for(const table of ['uts_transaction_lines','uts_quotation_lines','uts_catalogue_items']){assert.equal(await db.schema.hasColumn(table,'unit'),false);assert.equal(await db.schema.hasColumn(table,'item_type'),false);}
    assert.equal(await db.schema.hasTable('uts_editor_field_sources'),false);

    const dueProjectCleanup=await import('../migrations/202612090004_remove_due_project.cjs');
    for(const table of ['uts_transactions','uts_quotations']){
      assert.equal(await db.schema.hasColumn(table,'due_date'),false);assert.equal(await db.schema.hasColumn(table,'project_reference'),false);
      await db.schema.alterTable(table,t=>{t.date('due_date').nullable();t.string('project_reference',255).default('');});
    }
    const removedMetadata={...afterCleanup,dueDate:'2026-12-20',projectReference:'Removed test project'};
    await db('uts_business_records').where({id:tx.id}).update({data:JSON.stringify(removedMetadata)});
    await dueProjectCleanup.up(db);
    const cleanedDetails=JSON.parse((await db('uts_business_records').where({id:tx.id}).first()).data);
    assert.ok(!('dueDate' in cleanedDetails));assert.ok(!('projectReference' in cleanedDetails));assert.equal(cleanedDetails.amount,removedMetadata.amount);assert.equal(cleanedDetails.transactionId,removedMetadata.transactionId);
    for(const table of ['uts_transactions','uts_quotations']){assert.equal(await db.schema.hasColumn(table,'due_date'),false);assert.equal(await db.schema.hasColumn(table,'project_reference'),false);}
    // Simulate an installed test schema containing the removed feature, then upgrade it.
    for(const table of ['uts_transaction_adjustments','uts_quotation_adjustments'])await db.schema.createTable(table,t=>{t.string('label');t.decimal('amount',20,2);});
    await db.schema.alterTable('uts_transactions',t=>t.decimal('adjustment_total',20,2).defaultTo(0));
    const affected=[...savedSet.map((r:any)=>r.id),editorQuote.id];
    for(const record of await db('uts_business_records').whereIn('id',affected)){
      const old=JSON.parse(record.data);await db('uts_business_records').where({id:record.id}).update({data:JSON.stringify({...old,amount:'18.00',adjustmentTotal:'-2.00',adjustments:[{label:'Discount',amount:'-2.00',reason:'Removed'}]})});
    }
    const removeAdjustments=await import('../migrations/202612100001_remove_adjustments.cjs');await removeAdjustments.up(db);
    assert.equal(await db.schema.hasColumn('uts_transactions','adjustment_total'),false);
    for(const table of ['uts_transaction_adjustments','uts_quotation_adjustments'])assert.equal(await db.schema.hasTable(table),false);
    for(const record of await db('uts_business_records').whereIn('id',affected)){
      const cleaned=JSON.parse(record.data);assert.ok(!('adjustments' in cleaned));assert.ok(!('adjustmentTotal' in cleaned));assert.equal(cleaned.amount,'20.00');
    }
    assert.equal((await db('uts_quotations').where({id:editorQuote.id}).first()).grand_total,'20.00');

  } finally {
    await new Promise<void>(resolve => mock.close(() => resolve()));
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()));
    if (closeDatabase) await closeDatabase();
    // The identifier is generated above and never uses the application's database name.
    await admin.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);
    await admin.end();
    await rm(directory, { recursive: true, force: true });
  }
});
