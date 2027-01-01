import {Decimal} from 'decimal.js';

export type AdjustmentBill={id:string;billNo:string;date:string;firm:string;version:number;amountWithoutGst:string;gst:string;gross:string;outstanding:string;partlySettled:boolean};
const money=(value:string)=>{
 if(!/^\d+(\.\d{1,2})?$/.test(value)||new Decimal(value).gt('1000000000000'))throw new Error('Enter valid nonnegative bill amounts with at most two decimals.');
 return new Decimal(value);
};
export function normalizeCommissionRate(value:string){
 if(!/^\d+(\.\d{1,4})?$/.test(value)||new Decimal(value).gt(100))throw new Error('Commission must be between 0 and 100%, with at most four decimal places.');
 return new Decimal(value).toString();
}
/** GST is deducted once: the rounded 1/5 withholding share plus its exact remainder. */
export function calculateBillAdjustment(amountWithoutGst:string,gst:string,commissionRate:string){
 const base=money(amountWithoutGst),tax=money(gst);
 const rate=new Decimal(normalizeCommissionRate(commissionRate)),gross=base.add(tax);
 if(gross.gt('1000000000000'))throw new Error('Bill amount exceeds the supported limit.');
 const round=(value:Decimal)=>value.toDecimalPlaces(2,Decimal.ROUND_HALF_UP);
 const income=round(gross.mul('0.055')),withholding=round(tax.div(5)),gstAdjustment=tax.sub(withholding),commission=round(gross.mul(rate).div(100));
 const net=gross.sub(tax).sub(income).sub(commission);
 if(net.lt(0))throw new Error('Deductions exceed the gross bill amount. Reduce commission.');
 return {amountWithoutGst:base.toFixed(2),gst:tax.toFixed(2),gross:gross.toFixed(2),incomeTax:income.toFixed(2),withholdingTax:withholding.toFixed(2),gstAdjustment:gstAdjustment.toFixed(2),commissionRate:rate.toString(),commission:commission.toFixed(2),net:net.toFixed(2)};
}
