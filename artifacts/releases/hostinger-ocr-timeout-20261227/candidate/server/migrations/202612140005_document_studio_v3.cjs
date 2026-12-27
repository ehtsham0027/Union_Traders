// Additive capability marker. No existing draft/version/snapshot/artifact is changed.
exports.up=async function(db){await db.schema.alterTable('uts_document_template_assets',t=>{t.integer('background_schema_version').unsigned().nullable();});};
exports.down=async function(){throw new Error('Retain stationery dependencies and historical PDFs. No destructive down migration.');};
