// Additive and restartable. Never rewrite immutable deductions or allocations.
const parse=value=>{try{return typeof value==='string'?JSON.parse(value):value;}catch{return null;}};
const key=row=>JSON.stringify([row.category,Number(row.amount).toFixed(2),row.remarks||'']);
exports.up=async function(db){
 // Also repair installations that already recorded the earlier migration.
 await require('./202612260002_receipt_revision.cjs').up(db);
 if(!await db.schema.hasColumn('uts_receipt_deductions','entry_position'))
  await db.schema.alterTable('uts_receipt_deductions',t=>t.integer('entry_position').unsigned().nullable());
 if(!await db.schema.hasColumn('uts_receipt_deductions','order_source'))
  await db.schema.alterTable('uts_receipt_deductions',t=>t.string('order_source',24).nullable());
 const groups=await db('uts_receipt_deductions').whereNull('entry_position').distinct('receipt_id','receipt_version');
 for(const group of groups)await db.transaction(async trx=>{
  const rows=await trx('uts_receipt_deductions').where(group).orderBy('id').forUpdate();
  // One whole content revision commits atomically. Completed revisions are left alone.
  if(rows.some(row=>row.entry_position!==null))throw new Error('Partially ordered deduction revision requires inspection.');
  const reversals=await trx('uts_receipt_reversals').where({receipt_id:group.receipt_id,reason:'edit'});
  const matches=reversals.filter(row=>Number(parse(row.before_values)?.receipt?.revision)+1===group.receipt_version);
  let ordered=rows,source='legacy-display';
  if(matches.length===1){
   const input=parse(matches[0].after_values)?.deductions;
   if(Array.isArray(input)&&input.length===rows.length){
    const remaining=[...rows],recovered=[];
    for(const entry of input){const index=remaining.findIndex(row=>key(row)===key(entry));if(index<0)break;recovered.push(remaining.splice(index,1)[0]);}
    if(!remaining.length){ordered=recovered;source='recovered-edit';}
   }
  }
  // Original submission order is unrecoverable for some legacy revisions.
  // Freeze their former display order explicitly; this is NOT claimed as submission order.
  for(let position=0;position<ordered.length;position++)await trx('uts_receipt_deductions').where({id:ordered[position].id}).update({entry_position:position,order_source:source});
 });
 // Guarded separately because a crash may occur between backfill and index DDL.
 const [indexes]=await db.raw("SHOW INDEX FROM uts_receipt_deductions WHERE Key_name='uts_deduction_revision_position'");
 if(!indexes.length)await db.schema.alterTable('uts_receipt_deductions',t=>t.unique(['receipt_id','receipt_version','entry_position'],'uts_deduction_revision_position'));
};
exports.down=async function(){throw new Error('Financial history migration is forward-only.');};
