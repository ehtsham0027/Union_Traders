// Additive metadata only. No layout, assignment, document or artifact is rewritten.
exports.up = async function(db) {
  await db.schema.alterTable('uts_document_template_assets',t=>{t.text('metadata_json','longtext').nullable();});
};
exports.down = async function(){throw new Error('Retain v2 dependencies and historical PDFs. Disable authoring; no destructive down migration.');};
