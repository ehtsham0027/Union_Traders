import {Decimal} from 'decimal.js';
const small=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function words(n:number):string {
 if(n<20)return small[n];if(n<100)return tens[Math.floor(n/10)]+(n%10?' '+words(n%10):'');
 for(const [scale,label] of [[1e12,'trillion'],[1e9,'billion'],[1e6,'million'],[1000,'thousand'],[100,'hundred']] as const)if(n>=scale)return words(Math.floor(n/scale))+' '+label+(n%scale?' '+words(n%scale):'');
 return '';
}
export function amountInWords(amount:string):string {
 const value=new Decimal(amount);if(value.isNegative()||value.gt('1000000000000'))throw Error('Amount outside supported range');
 const [whole,fraction]=value.toFixed(2,Decimal.ROUND_HALF_UP).split('.');
 const text=words(Number(whole))+' rupees'+(Number(fraction)?' and '+words(Number(fraction))+' paisa':'')+' only.';
 return text[0].toUpperCase()+text.slice(1);
}
