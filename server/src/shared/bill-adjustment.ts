import {Decimal} from 'decimal.js';
import {lineSection,type LineSection} from './line-sections.js';

export type AdjustmentSection={section:LineSection;amountWithoutGst:string;gst:string;gross:string;incomeTaxRate:'5.5'|'11'};
export type AdjustmentBill={id:string;billNo:string;date:string;firm:string;version:number;amountWithoutGst:string;gst:string;gross:string;outstanding:string;partlySettled:boolean;sections:AdjustmentSection[]};
const money=(value:string)=>{
 if(!/^\d+(\.\d{1,2})?$/.test(value)||new Decimal(value).gt('1000000000000'))throw new Error('Enter valid nonnegative bill amounts with at most two decimals.');
 return new Decimal(value);
};
export function normalizeCommissionRate(value:string){
 if(!/^\d+(\.\d{1,4})?$/.test(value)||new Decimal(value).gt(100))throw new Error('Commission must be between 0 and 100%, with at most four decimal places.');
 return new Decimal(value).toString();
}
/** GST is deducted once: the rounded 1/5 withholding share plus its exact remainder. */
export function calculateBillAdjustment(amountWithoutGst:string,gst:string,commissionRate:string,incomeTaxRate:'5.5'|'11'='5.5'){
 if(!['5.5','11'].includes(incomeTaxRate))throw new Error('Invalid section income-tax rate.');
 const base=money(amountWithoutGst),tax=money(gst);
 const rate=new Decimal(normalizeCommissionRate(commissionRate)),gross=base.add(tax);
 if(gross.gt('1000000000000'))throw new Error('Bill amount exceeds the supported limit.');
 const round=(value:Decimal)=>value.toDecimalPlaces(2,Decimal.ROUND_HALF_UP);
 const income=round(gross.mul(incomeTaxRate).div(100)),withholding=round(tax.div(5)),gstAdjustment=tax.sub(withholding),commission=round(gross.mul(rate).div(100));
 const net=gross.sub(tax).sub(income).sub(commission);
 if(net.lt(0))throw new Error('Deductions exceed the gross bill amount. Reduce commission.');
 return {amountWithoutGst:base.toFixed(2),gst:tax.toFixed(2),gross:gross.toFixed(2),incomeTax:income.toFixed(2),withholdingTax:withholding.toFixed(2),gstAdjustment:gstAdjustment.toFixed(2),commissionRate:rate.toString(),commission:commission.toFixed(2),net:net.toFixed(2)};
}

/** Read authoritative saved lines; never reprice historical bills or trust client section totals. */
export function billAdjustmentSections(lines:{lineSection?:LineSection;taxRate?:string|number|null;tax:string;lineTotal:string}[],base:string,tax:string,gross:string):AdjustmentSection[]{
 if(!Array.isArray(lines)||!lines.length)throw new Error('Bill lines are missing. Correct the bill before settling.');
 const groups=new Map<LineSection,{base:Decimal;tax:Decimal}>();
 for(const line of lines){
  if(!line||line.lineSection!==undefined&&!['items','works'].includes(line.lineSection))throw new Error('Invalid bill line section.');
  const lineTax=money(line.tax),total=money(line.lineTotal),amount=total.sub(lineTax);
  if(amount.lt(0))throw new Error('Bill line totals are inconsistent.');
  const section=lineSection(line),group=groups.get(section)??{base:new Decimal(0),tax:new Decimal(0)};
  group.base=group.base.add(amount);group.tax=group.tax.add(lineTax);groups.set(section,group);
 }
 const result:AdjustmentSection[]=[];
 for(const section of ['items','works'] as const){const group=groups.get(section);if(group)result.push({section,amountWithoutGst:group.base.toFixed(2),gst:group.tax.toFixed(2),gross:group.base.add(group.tax).toFixed(2),incomeTaxRate:section==='items'?'5.5':'11'});}
 for(const [key,expected] of [['amountWithoutGst',base],['gst',tax],['gross',gross]] as const)if(!result.reduce((sum,r)=>sum.add(r[key]),new Decimal(0)).eq(money(expected)))throw new Error('Bill section totals disagree with the saved bill. Correct it before settling.');
 return result;
}
export function calculateSectionedBillAdjustment(sections:AdjustmentSection[],commissionRate:string){
 const rows=sections.map(section=>({...calculateBillAdjustment(section.amountWithoutGst,section.gst,commissionRate,section.incomeTaxRate),section:section.section,incomeTaxRate:section.incomeTaxRate}));
 const keys=['amountWithoutGst','gst','gross','incomeTax','commission','net'] as const;
 const totals=Object.fromEntries(keys.map(key=>[key,rows.reduce((sum,r)=>sum.add(r[key]),new Decimal(0)).toFixed(2)])) as Record<typeof keys[number],string>;
 return {rows,totals};
}
