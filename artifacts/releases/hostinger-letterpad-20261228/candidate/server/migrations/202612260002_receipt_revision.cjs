// Keep the financial content revision independent of optimistic versions,
// which also advance when a bill reconciliation changes receipt allocations.
exports.up=async function(db){
 if(!await db.schema.hasColumn('uts_receipts','revision')){
  await db.schema.alterTable('uts_receipts',t=>{t.integer('revision').notNullable().defaultTo(1);});
 }
 // DDL commits independently on MariaDB. Always resume the repair on retry,
 // including when the column was committed before an interrupted backfill.
 await db.raw("UPDATE uts_receipts r SET revision = 1 + (SELECT COUNT(*) FROM uts_receipt_reversals v WHERE v.receipt_id=r.id AND v.reason='edit') WHERE revision < 1 + (SELECT COUNT(*) FROM uts_receipt_reversals v WHERE v.receipt_id=r.id AND v.reason='edit')");
};
exports.down=async function(){throw new Error('Financial history migration is forward-only.');};
