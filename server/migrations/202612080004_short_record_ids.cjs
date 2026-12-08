// Change existing identifiers without changing document numbers or business data.
exports.up = async function up(knex) {
  const prefixes = {
    customers: "CUS", products: "PRD", firms: "FIR", bills: "BIL", invoices: "INV",
    "delivery-challans": "DC", quotations: "QT", "purchase-orders": "PO", extractions: "OCR",
  };
  const records = await knex("uts_business_records").orderBy("created_at").orderBy("id");
  const extractions = await knex("uts_ocr_extractions").orderBy("created_at").orderBy("id");
  const counters = new Map();
  const mapping = new Map();
  const all = [...records, ...extractions.map(row => ({ ...row, kind: "extractions" }))];
  for (const row of all) {
    const prefix = prefixes[row.kind];
    if (!prefix) throw new Error("Unsupported record kind during ID migration.");
    const match = row.id.match(new RegExp(`^${prefix}-(\\d{6,})$`));
    counters.set(row.kind, Math.max(counters.get(row.kind) || 0, match ? Number(match[1]) : 0));
  }
  for (const kind of counters.keys()) {
    const current = await knex("uts_document_sequences").where({ kind: `id:${kind}` }).first();
    if (current) counters.set(kind, Math.max(counters.get(kind), current.last_number));
  }
  for (const row of all) {
    const prefix = prefixes[row.kind];
    if (new RegExp(`^${prefix}-\\d{6,}$`).test(row.id)) continue;
    const next = counters.get(row.kind) + 1;
    counters.set(row.kind, next);
    mapping.set(row.id, `${prefix}-${String(next).padStart(6, "0")}`);
  }
  for (const row of records) {
    const data = JSON.parse(row.data);
    for (const key of ["id", "billId", "sourceExtractionId"]) {
      if (mapping.has(data[key])) data[key] = mapping.get(data[key]);
    }
    await knex("uts_business_records").where({ id: row.id }).update({ id: mapping.get(row.id) || row.id, data: JSON.stringify(data) });
  }
  for (const row of extractions) {
    await knex("uts_ocr_extractions").where({ id: row.id }).update({
      id: mapping.get(row.id) || row.id,
      bill_id: mapping.get(row.bill_id) || row.bill_id,
    });
  }
  // Empty installations stay empty. Allocate counters only for existing records.
  for (const [kind, last_number] of counters) {
    await knex("uts_document_sequences").insert({ kind: `id:${kind}`, last_number }).onConflict("kind").merge();
  }
};

// The former application can read short IDs as strings, so rollback preserves them.
exports.down = async function down() {};
