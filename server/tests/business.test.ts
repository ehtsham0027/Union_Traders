import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import mysql from "mysql2/promise";

import { createServer } from "node:http";
import { normalizeOcr, numericText, poDate } from "../../src/ocr.ts";

test("empty installation, PDF extraction, reviewed bill persistence and duplicate prevention", async () => {
  const fixture = { document: { type: "purchase_order", metadata: { po_number: "TEST-PO-1", po_date: "28 Oct, 2026, 2:05:48 PM", department: "Test Buyer" }, rows: [{ item: "Test item", description: "Work", unit: "EACH", quantity: "2", price: "2500.00", tax: "900.00", amount: "5000.00" }], totals: { subtotal: "5000.00", tax_total: "900.00", grand_total: "5900.00" }, issues: ["Uncertain metadata: email"], validation: { grand_total: true } }, manual_review_required: true, auto_post_allowed: false };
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
    for (const table of ["uts_users", "uts_sessions", "uts_business_records", "uts_ocr_extractions", "uts_document_sequences", "uts_app_settings", "uts_audit_events"]) {
      assert.equal(Number((await fresh(table).count({ count: "*" }).first())!.count), 0, `${table} starts empty`);
    }
    const { app } = await import("../src/app.js");
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server!.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/api/auth/`;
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
      const response = await fetch(businessBase + path, { method, headers: { "Content-Type": "application/json", ...(authenticated ? { Cookie: cookie } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
      return { status: response.status, body: await response.json() };
    };
    const upload = async (content = "%PDF-1.7\nTest PDF fixture", authenticated = true) => {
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
    assert.equal(extracted.body.id, "OCR-000001");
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
    const details = { customer: normalized.customer, firm: "Test Firm", po: normalized.po, date: normalized.date, items: normalized.items.map(item => ({ description: item.description, unit: item.unit, quantity: Number(item.quantity), price: Number(item.price), tax: Number(item.tax) })), reviewed: true };
    const route = `purchase-orders/${extracted.body.id}/bill`;
    assert.equal((await business(route, { ...details, reviewed: false })).status, 400);
    assert.equal((await business(route, { ...details, items: [] })).status, 400);
    assert.equal((await business(route, { ...details, date: "2026-02-30" })).status, 400);
    const before = (await business("workspace", undefined, "GET")).body.records;
    assert.equal(before.filter((row: any) => row.kind === "bills").length, 0, "extraction alone never creates a bill");
    const saved = await business(route, details); assert.equal(saved.status, 201);
    assert.equal(saved.body.record.id, "BIL-000001");
    assert.equal(saved.body.record.number, "BIL-000001"); assert.equal(saved.body.record.amount, 5900);
    assert.equal(saved.body.record.taxTotal, 900); assert.equal(saved.body.record.items.length, 1);
    assert.equal((await business(route, details)).status, 409);
    const records = (await business("workspace", undefined, "GET")).body.records;
    assert.equal(records.filter((row: any) => row.kind === "bills").length, 1);
    assert.equal(records.filter((row: any) => row.kind === "purchase-orders").length, 1);
    for (const kind of ["invoices", "delivery-challans"]) {
      const linked = records.filter((row: any) => row.kind === kind);
      assert.equal(linked.length, 1, "retrying conversion does not duplicate linked documents");
      assert.equal(linked[0].billId, saved.body.record.id);
      for (const key of ["customer", "firm", "po", "date", "items", "amount", "subtotal", "taxTotal", "sourceExtractionId"]) assert.deepEqual(linked[0][key], saved.body.record[key]);
      assert.equal(linked[0].status, "Draft");
      assert.match(linked[0].number, kind === "invoices" ? /^INV-\d{6}$/ : /^DC-\d{6}$/);
      assert.equal(saved.body.record[kind === "invoices" ? "invoiceId" : "deliveryChallanId"], linked[0].id);
    }
    const bill = records.find((row: any) => row.kind === "bills");
    assert.equal((await business(`records/${bill.id}`, { amount: 1 }, "PATCH")).body.record.amount, 5900, "server calculates totals from line items");
    assert.equal((await business(`records/${bill.id}`, undefined, "DELETE")).status, 200);
    assert.equal((await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === bill.id).deleted, true);
    assert.equal((await business(`records/${bill.id}/restore`)).status, 200);
    assert.equal((await business("workspace", undefined, "GET")).body.records.find((row: any) => row.id === bill.id).deleted, false);
    const next = await business("records/bills", { customer: "Test Buyer", firm: "Test Firm", date: "2026-10-28", amount: 1 });
    assert.equal(next.body.record.number, "BIL-000002");
    assert.equal(next.body.record.linkedDocuments.length, 2, "manual bills also create linked documents");
    const customers = await Promise.all(Array.from({ length: 5 }, (_, index) => business("records/customers", { name: `Concurrent customer ${index}` })));
    assert.ok(customers.every(result => result.status === 201));
    assert.deepEqual(customers.map(result => result.body.record.id).sort(), ["CUS-000001", "CUS-000002", "CUS-000003", "CUS-000004", "CUS-000005"]);

    // Exercise upgrade of legacy UUIDs, including soft-deleted records and links.
    const legacyBill = randomUUID(), legacyPo = randomUUID(), legacyExtraction = randomUUID();
    const db = await database.getDatabase();
    await db("uts_business_records").insert([
      { id: legacyBill, kind: "bills", data: JSON.stringify({ number: "BIL-009999", customer: "Legacy customer", amount: 100, sourceExtractionId: legacyExtraction }), deleted_at: new Date() },
      { id: legacyPo, kind: "purchase-orders", data: JSON.stringify({ number: "Legacy-PO", billId: legacyBill, sourceExtractionId: legacyExtraction }) },
    ]);
    await db("uts_ocr_extractions").insert({ id: legacyExtraction, file_name: "legacy.pdf", result: JSON.stringify(fixture), bill_id: legacyBill, created_by: 1 });
    const migration = await import("../migrations/202612080004_short_record_ids.cjs");
    await db.transaction(trx => migration.up(trx));
    const migratedBill = await db("uts_business_records").where({ id: "BIL-000003" }).first();
    assert.ok(migratedBill.deleted_at);
    assert.equal(JSON.parse(migratedBill.data).number, "BIL-009999", "existing document numbers are preserved");
    const migratedPo = await db("uts_business_records").where({ id: "PO-000002" }).first();
    assert.equal(JSON.parse(migratedPo.data).billId, migratedBill.id);
    assert.equal(JSON.parse(migratedPo.data).sourceExtractionId, "OCR-000002");
    assert.equal(JSON.parse(migratedBill.data).sourceExtractionId, "OCR-000002");
    assert.equal((await db("uts_ocr_extractions").where({ id: "OCR-000002" }).first()).bill_id, migratedBill.id);
    assert.equal(await db("uts_business_records").where({ id: legacyBill }).first(), undefined);
    assert.equal((await business("records/bills", { customer: "Test", firm: "Test Firm", date: "2026-10-28", amount: 1 })).body.record.id, "BIL-000004");
    const { completeExistingBillDocuments } = await import("../src/services/document-set.service.js");
    const legacyActive = "BIL-000050";
    await db("uts_business_records").insert({ id: legacyActive, kind: "bills", data: JSON.stringify({ customer: "Existing bill", firm: "Test Firm", number: "BIL-009998", amount: 250, items: [] }) });
    await completeExistingBillDocuments(db);
    const repaired = JSON.parse((await db("uts_business_records").where({ id: legacyActive }).first()).data);
    assert.ok(repaired.invoiceId); assert.ok(repaired.deliveryChallanId);
    assert.equal(JSON.parse((await db("uts_business_records").where({ id: repaired.invoiceId }).first()).data).amount, 250);
    const countBefore = await db("uts_business_records").count({ count: "*" }).first();
    await completeExistingBillDocuments(db);
    assert.deepEqual(await db("uts_business_records").count({ count: "*" }).first(), countBefore, "startup repair is idempotent");

    // A downstream document failure must roll back the bill and every counter.
    const pending = await upload(); assert.equal(pending.status, 200);
    const beforeFailure = await db("uts_business_records").count({ count: "*" }).first();
    const sequencesBefore = await db("uts_document_sequences").orderBy("kind");
    await db.raw("CREATE TRIGGER uts_test_fail_challan BEFORE INSERT ON uts_business_records FOR EACH ROW BEGIN IF NEW.kind = 'delivery-challans' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Test downstream failure'; END IF; END");
    try { assert.equal((await business(`purchase-orders/${pending.body.id}/bill`, details)).status, 500); }
    finally { await db.raw("DROP TRIGGER uts_test_fail_challan"); }
    assert.deepEqual(await db("uts_business_records").count({ count: "*" }).first(), beforeFailure);
    assert.deepEqual(await db("uts_document_sequences").orderBy("kind"), sequencesBefore);
    assert.equal((await db("uts_ocr_extractions").where({ id: pending.body.id }).first()).bill_id, null);
    assert.equal((await business(`purchase-orders/${pending.body.id}/bill`, details)).status, 201, "failed conversion can be retried cleanly");
    const { calculateBill } = await import("../src/routes/business.routes.js");
    assert.equal(calculateBill([{ description: "fraction", unit: "", quantity: .1, price: .2, tax: 0 }]).amount, .02);
    for (const bad of ["unauthorized", "invalid", "shape"]) { mode = bad; assert.equal((await upload()).status, 502); }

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
