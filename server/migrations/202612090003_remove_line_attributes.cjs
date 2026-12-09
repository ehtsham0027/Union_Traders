// Fresh installations omit these fields in the schema. This migration also
// removes them from existing testing installations without resetting records.
const removed = new Set(['unit','itemType','item_type','category','fieldSources','sources','ocrReview','showUnit','showParts','showServices']);
function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>!removed.has(key)).map(([key,item])=>[key,clean(item)]));
}
exports.up = async function(knex) {
  await knex.schema.dropTableIfExists('uts_editor_field_sources');
  for (const table of ['uts_transaction_lines','uts_quotation_lines','uts_catalogue_items']) {
    for (const column of ['unit','item_type']) {
      if (await knex.schema.hasColumn(table,column)) await knex.schema.alterTable(table,t=>t.dropColumn(column));
    }
  }
  for (const [table,column,key='id'] of [['uts_business_records','data'],['uts_transactions','data'],['uts_record_versions','snapshot'],['uts_firm_settings','data','firm_id'],['uts_ocr_extractions','review_data']]) {
    // Retain all commercial amounts, identities, attachments and raw OCR output.
    let lastId = null;
    for (;;) {
      const query=knex(table).select(key,column).orderBy(key).limit(200);
      if (lastId!==null) query.where(key,'>',lastId);
      const rows=await query;
      if (!rows.length) break;
      for (const row of rows) {
        if (row[column]==null) continue;
        const original=typeof row[column]==='string'?JSON.parse(row[column]):row[column];
        const data=JSON.stringify(clean(original));
        if (data!==JSON.stringify(original)) await knex(table).where({[key]:row[key]}).update({[column]:data});
      }
      lastId=rows[rows.length-1][key];
    }
  }
};
// Removed metadata cannot be recovered; rollback deliberately does not recreate
// attributes that are no longer part of the application contract.
exports.down = async function() {};
