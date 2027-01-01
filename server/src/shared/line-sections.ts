import {Decimal} from 'decimal.js';

export type LineSection='items'|'works';
export function lineSection(line:{lineSection?:LineSection;taxRate?:string|number|null}):LineSection {
 return line.lineSection??(Number(line.taxRate)===16?'works':'items');
}

/** Aggregate authoritative calculated lines without recalculating their tax. */
export function sectionTotals(lines:{lineSection?:LineSection;taxRate?:string|number|null;tax:string;lineTotal:string}[]) {
 const groups={items:{total:new Decimal(0),tax:new Decimal(0)},works:{total:new Decimal(0),tax:new Decimal(0)}};
 for(const line of lines){const group=groups[lineSection(line)];group.total=group.total.plus(new Decimal(line.lineTotal).minus(line.tax));group.tax=group.tax.plus(line.tax);}
 const format=(group:typeof groups.items)=>({total:group.total.toFixed(2),tax:group.tax.toFixed(2),subtotal:group.total.plus(group.tax).toFixed(2)});
 return {items:format(groups.items),works:format(groups.works)};
}
