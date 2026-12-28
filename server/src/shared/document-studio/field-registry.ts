import { z } from 'zod';
import { kinds, type PrintKind, type FinancialPolicy } from './primitives.js';

export const formats = ['text', 'date', 'quantity', 'money', 'percent', 'integer', 'image'] as const;
export type FieldFormat = typeof formats[number];
type Context = 'document' | 'item' | 'page' | 'image';
type Visibility = 'public' | 'prices' | 'tax' | 'totals';
const entries = [
  ['document.kind','text',['text'],'document','public'], ['document.title','text',['text'],'document','public'],
  ['document.number','text',['text'],'document','public'], ['document.date','date',['date'],'document','public'],
  ['document.status','text',['text'],'document','public'], ['document.remarks','text',['text'],'document','public'],
  ['customer.name','text',['text'],'document','public'], ['purchaseOrder.number','text',['text'],'document','public'],
  ['purchaseOrder.date','date',['date'],'document','public'],
  ['firm.name','text',['text'],'document','public'], ['firm.address','text',['text'],'document','public'],
  ['firm.phone','text',['text'],'document','public'], ['firm.email','text',['text'],'document','public'],
  ['firm.taxNumber','text',['text'],'document','public'], ['firm.gstNumber','text',['text'],'document','public'], ['firm.logo','image',['image'],'image','public'],
  ['items[].description','text',['text'],'item','public'], ['items[].quantity','decimal',['quantity'],'item','public'],
  ['items[].unitPrice','decimal',['money'],'item','prices'], ['items[].taxRate','decimal',['percent'],'item','tax'],
  ['items[].taxAmount','decimal',['money'],'item','tax'], ['items[].lineTotal','decimal',['money'],'item','totals'],
  ['totals.subtotal','decimal',['money'],'document','totals'], ['totals.tax','decimal',['money'],'document','tax'],
  ['totals.grandTotal','decimal',['money'],'document','totals'],
  ['presentation.header','text',['text'],'document','public'], ['presentation.footer','text',['text'],'document','public'],
  ['presentation.receivedByLabel','text',['text'],'document','public'], ['presentation.authorizedByLabel','text',['text'],'document','public'],
  ['format.currency','text',['text'],'document','public'], ['format.moneyPlaces','integer',['integer'],'document','public'],
  ['format.locale','text',['text'],'document','public'],
  ['page.number','integer',['integer'],'page','public'], ['page.count','integer',['integer'],'page','public'],
] as const;
export type Binding = typeof entries[number][0];
export const bindingSchema = z.enum(entries.map(e => e[0]) as [Binding, ...Binding[]]);
export const fieldRegistry = Object.freeze(entries.map(([key,dataType,allowedFormats,context,visibility]) => Object.freeze({
  key, label:key.replace(/\[\]/g,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/\./g,' / '), dataType, formats: Object.freeze([...allowedFormats]), contexts: Object.freeze([context]), visibility,
  documentKinds: Object.freeze([...kinds]), readOnly: true as const,
  nullable: ['purchaseOrder.number','purchaseOrder.date','firm.address','firm.phone','firm.email','firm.taxNumber','firm.gstNumber','firm.logo','items[].taxRate'].includes(key),
})));
export function lookupField(binding: Binding) { return fieldRegistry.find(field => field.key === binding)!; }
export function applicableFields(kind: PrintKind) { return fieldRegistry.filter(field => field.documentKinds.includes(kind)); }
export function visibleField(binding: Binding, policy: FinancialPolicy): boolean {
  const visibility: Visibility = lookupField(binding).visibility;
  return visibility === 'public' || (visibility === 'prices' ? policy.showPrices : visibility === 'tax' ? policy.showTax : policy.showTotals);
}
export type BindingContext = Context;
