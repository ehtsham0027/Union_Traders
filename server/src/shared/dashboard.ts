export type DashboardPeriod='month'|'6m'|'12m'|'year';
export type DashboardData={
 generatedAt:string;from:string;to:string;currency:'PKR';
 access:{transactions:boolean;finance:boolean;quotations:boolean;purchaseOrders:boolean};
 billing:{count:number;total:string;items:string;gst:string;works:string;pst:string}|null;
 cashInPeriod:string|null;
 advanceBalance:{total:string;count:number}|null;
 outstanding:{total:string;count:number}|null;
 settlement:{cash:string;deductions:string;outstanding:string;settled:number;partial:number;unsettled:number}|null;
 trend:{month:string;billed:string;cash:string}[];
 firms:{id:string;name:string;bills:number;billed:string;outstanding:string|null}[];
 customers:{id:string;name:string;bills:number;outstanding:string}[];
 recent:{id:string;number:string;date:string;customer:string;firm:string;amount:string;outstanding:string|null}[];
 firmsWithoutBills:number|null;reviewOrders:number|null;
};
