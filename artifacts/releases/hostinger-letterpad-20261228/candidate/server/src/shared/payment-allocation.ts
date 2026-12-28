import {Decimal} from 'decimal.js';
export type AllocationBill={id:string;date:string;outstandingAmount:string};
export function planPayment(bills:AllocationBill[],cash:string,deductions:{amount:string}[]){
 const sorted=[...bills].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
 const remaining=new Map(sorted.map(b=>[b.id,new Decimal(b.outstandingAmount)]));
 const capacity=sorted.reduce((s,b)=>s.add(b.outstandingAmount),new Decimal(0));
 if(deductions.reduce((s,d)=>s.add(d.amount),new Decimal(0)).gt(capacity))throw new Error('Deductions exceed the selected bills’ remaining capacity.');
 const allocations:{transactionId:string;kind:'Cash'|'Deduction';deductionIndex:number|null;amount:string}[]=[];
 const allocate=(value:string,kind:'Cash'|'Deduction',deductionIndex:number|null)=>{
  let left=new Decimal(value);
  for(const bill of sorted){const used=Decimal.min(left,remaining.get(bill.id)!);if(used.gt(0)){allocations.push({transactionId:bill.id,kind,deductionIndex,amount:used.toFixed(2)});remaining.set(bill.id,remaining.get(bill.id)!.sub(used));left=left.sub(used);}if(left.isZero())break;}
  return left.toFixed(2);
 };
 deductions.forEach((d,index)=>allocate(d.amount,'Deduction',index));
 const unallocatedCash=allocate(cash,'Cash',null);
 return {allocations,unallocatedCash,bills:sorted.map(b=>({...b,resultingOutstanding:remaining.get(b.id)!.toFixed(2)}))};
}
