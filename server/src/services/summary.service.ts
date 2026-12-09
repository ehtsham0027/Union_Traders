import type { Knex } from "knex";
import type { Actor } from "./workflow-policy.service.js";

export async function workspaceSummary(db: Knex, actor: Actor) {
  const access = actor.role === "super_admin" ? null : await db("uts_user_firms").where({ user_id: actor.id });
  const ids = access?.filter(row => JSON.parse(row.permissions).includes("read")).map(row => row.firm_id);
  const base = db("uts_business_records").whereIn("kind", ["bills", "invoices", "delivery-challans", "quotations"]).whereNull("deleted_at");
  if (ids) { if (!ids.length) base.whereRaw("1=0"); else base.whereIn(db.raw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.firmId'))") as any, ids); }
  const metrics = await base.clone().select("kind").select(db.raw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.firmId')) AS firmId")).count({ count: "id" }).select(db.raw("COALESCE(SUM(CAST(JSON_UNQUOTE(JSON_EXTRACT(data, '$.amount')) AS DECIMAL(20,2))),0) AS amount")).groupByRaw("kind, JSON_UNQUOTE(JSON_EXTRACT(data, '$.firmId'))");
  const firms = await db("uts_business_records").where({ kind: "firms" }).whereNull("deleted_at");
  const recent = [];
  for (const firm of firms) if (!ids || ids.includes(firm.id)) recent.push(...await base.clone().whereRaw("JSON_UNQUOTE(JSON_EXTRACT(data, '$.firmId')) = ?", [firm.id]).orderBy("created_at", "desc").orderBy("id", "desc").limit(10));
  const orders=db('uts_ocr_extractions');if(ids){if(!ids.length)orders.whereRaw('1=0');else orders.whereIn('firm_id',ids);}
  const orderMetrics=await orders.select('firm_id as firmId').count({count:'id'}).groupBy('firm_id');
  return { metrics: [...metrics.map(row => ({ ...row, count: Number(row.count) })),...orderMetrics.map((row:any)=>({kind:'purchase-orders',firmId:row.firmId,count:Number(row.count),amount:'0.00'}))], recent };
}
