const removed=new Set(['dueDate','due_date','projectReference','project_reference']);
function clean(value) {
  if(Array.isArray(value))return value.map(clean);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>!removed.has(key)).map(([key,item])=>[key,clean(item)]));
}
exports.up=async function(knex){
  for(const table of ['uts_transactions','uts_quotations'])for(const column of ['due_date','project_reference']){
    if(await knex.schema.hasColumn(table,column))await knex.schema.alterTable(table,t=>t.dropColumn(column));
  }
  for(const [table,column] of [['uts_business_records','data'],['uts_transactions','data'],['uts_record_versions','snapshot']]){
    let lastId=null;
    for(;;){
      const query=knex(table).select('id',column).orderBy('id').limit(200);
      if(lastId!==null)query.where('id','>',lastId);
      const rows=await query;if(!rows.length)break;
      for(const row of rows){
        const original=typeof row[column]==='string'?JSON.parse(row[column]):row[column];
        const data=JSON.stringify(clean(original));
        if(data!==JSON.stringify(original))await knex(table).where({id:row.id}).update({[column]:data});
      }
      lastId=rows[rows.length-1].id;
    }
  }
};
// This intentionally removed metadata cannot be reconstructed by rollback.
exports.down=async function(){};
