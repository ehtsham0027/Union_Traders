import {Decimal} from 'decimal.js';
import type {AdjustmentSection} from './bill-adjustment.js';
/** Display allocation only. Preserve actual recorded cash/deductions and their exact cent totals. */
export function receiptBillSections(sections:AdjustmentSection[],deductions:{category:string;amount:string}[],cash:string,active=true){
 const taxWeights=sections.map(s=>new Decimal(s.gst)),gstSaved=deductions.filter(d=>/gst/i.test(d.category)).reduce((n,d)=>n.add(d.amount),new Decimal(0));
 const legacyCombinedTax=sections.length>1&&taxWeights.some((t,i)=>sections[i].section==='works'&&t.gt(0))&&!deductions.some(d=>/pst/i.test(d.category))&&gstSaved.eq(taxWeights.reduce((n,t)=>n.add(t),new Decimal(0)));
 const gross=sections.map(s=>new Decimal(s.gross)),income=gross.map(()=>new Decimal(0)),commission=gross.map(()=>new Decimal(0)),all=gross.map(()=>new Decimal(0));let apportioned=false;
 const split=(amount:Decimal,weights:Decimal[])=>{const total=weights.reduce((n,w)=>n.add(w),new Decimal(0));let remaining=amount;return weights.map((w,i)=>{const value=i===weights.length-1?remaining:total.gt(0)?amount.mul(w).div(total).toDecimalPlaces(2,Decimal.ROUND_HALF_UP):new Decimal(0);remaining=remaining.sub(value);return value;});};
 for(const d of deductions){
  const amount=new Decimal(d.amount),name=d.category.toLowerCase();
  const target=/pst|works|labor|labour/.test(name)?'works':/gst|items|goods/.test(name)?'items':null,index=sections.findIndex(s=>s.section===target);
  let values:Decimal[];
  if(legacyCombinedTax&&/gst/.test(name)){values=split(amount,taxWeights);apportioned=true;}else if(index>=0)values=sections.map((_,i)=>i===index?amount:new Decimal(0));else {values=split(amount,gross);if(sections.length>1&&amount.gt(0))apportioned=true;}
  values.forEach((value,i)=>{all[i]=all[i].add(value);if(/income\s*tax/.test(name))income[i]=income[i].add(value);if(/commission/.test(name))commission[i]=commission[i].add(value);});
 }
 const capacity=gross.map((value,i)=>Decimal.max(0,value.sub(all[i]))),net=split(active?new Decimal(cash):new Decimal(0),capacity);
 return sections.map((s,i)=>({section:s.section,itemsTotal:s.section==='items'?s.amountWithoutGst:null,gst:s.section==='items'?s.gst:null,worksTotal:s.section==='works'?s.amountWithoutGst:null,pst:s.section==='works'?s.gst:null,incomeTax:income[i].toFixed(2),commission:commission[i].toFixed(2),netSettled:net[i].toFixed(2),splitNote:apportioned?'Combined saved deductions apportioned by section tax/gross values.':''}));
}
