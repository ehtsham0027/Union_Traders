import {z} from 'zod';
import {idSchema,textSchema,labelSchema,dateSchema,inspectJson} from './primitives.js';
import type {TemplateLayout,Block} from './template-schema.js';

export const customValueSchema=z.union([textSchema,z.boolean(),z.number().finite().min(-1e9).max(1e9),z.null()]);
export const customValuesSchema=z.record(idSchema,customValueSchema).refine(v=>Object.keys(v).length<=64);
export const customSnapshotSchema=z.strictObject({firm:customValuesSchema,document:customValuesSchema,items:z.array(customValuesSchema).max(1000)});
export const customFieldSchema=z.strictObject({id:idSchema.refine(id=>!['__proto__','constructor','prototype'].includes(id)),label:labelSchema.min(1),scope:z.enum(['static','firm','document','item']),type:z.enum(['text','number','boolean','date','choice']),required:z.boolean(),default:customValueSchema,choices:z.array(labelSchema.min(1)).max(30)});
export type CustomField=z.infer<typeof customFieldSchema>;
export function validCustomValue(field:CustomField,value:unknown){
  if(value==null||value==='')return !field.required;
  switch(field.type){case 'text':return textSchema.safeParse(value).success;case 'number':return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e9;case 'boolean':return typeof value==='boolean';case 'date':return dateSchema.safeParse(value).success;case 'choice':return typeof value==='string'&&field.choices.includes(value);}
}
// Bounded, flat DNF: any group may match, every predicate in that group must match.
// References are field IDs, never paths or executable expressions.
export const conditionSchema=z.strictObject({any:z.array(z.strictObject({all:z.array(z.strictObject({fieldId:idSchema,op:z.enum(['eq','neq','present']),value:customValueSchema})).min(1).max(8)})).min(1).max(8)});
export type Condition=z.infer<typeof conditionSchema>;
export function conditionMatches(condition:Condition|undefined,values:Record<string,unknown>){return !condition||condition.any.some(group=>group.all.every(p=>p.op==='present'?values[p.fieldId]!=null&&values[p.fieldId]!=='':p.op==='eq'?values[p.fieldId]===p.value:values[p.fieldId]!==p.value));}
export const rectSchema=z.strictObject({x:z.number().finite().min(0).max(2000),y:z.number().finite().min(0).max(2000),width:z.number().finite().min(8).max(2000),height:z.number().finite().min(2).max(2000)});
export type Rect=z.infer<typeof rectSchema>;
export const placementSchema=z.strictObject({blockId:idSchema,first:rectSchema,continuation:rectSchema.optional(),on:z.enum(['first','every','last']),direction:z.enum(['auto','ltr','rtl']),fontAssetId:idSchema.optional(),boldFontAssetId:idSchema.optional(),condition:conditionSchema.optional()});
export const designSchema=z.strictObject({
  version:z.literal(1),placements:z.array(placementSchema).min(1).max(200),
  fields:z.array(customFieldSchema).max(64),
  customElements:z.array(z.strictObject({id:idSchema,fieldId:idSchema,first:rectSchema,continuation:rectSchema.optional(),on:z.enum(['first','every','last']),direction:z.enum(['auto','ltr','rtl']),fontAssetId:idSchema.optional(),condition:conditionSchema.optional()})).max(64),
  itemColumns:z.array(z.strictObject({fieldId:idSchema,label:labelSchema.min(1),width:z.number().positive().max(100)})).max(10),
});
export type FixedDesign=z.infer<typeof designSchema>;
export function resolveCustomFields(design:FixedDesign,snapshot:z.infer<typeof customSnapshotSchema>|undefined,itemIndex?:number){
  const values:Record<string,unknown>={};
  for(const f of design.fields){const source=f.scope==='firm'?snapshot?.firm:f.scope==='document'?snapshot?.document:f.scope==='item'?snapshot?.items[itemIndex??0]:undefined;const value=source&&Object.prototype.hasOwnProperty.call(source,f.id)?source[f.id]:f.default;if(!validCustomValue(f,value))throw new Error(`Custom field ${f.id} requires a valid ${f.type} value.`);values[f.id]=value;}
  return values;
}
export function syntheticCustomFields(design:FixedDesign,count=1):z.infer<typeof customSnapshotSchema>{
  const result:z.infer<typeof customSnapshotSchema>={firm:{},document:{},items:Array.from({length:count},()=>({}))};
  for(const f of design.fields){const value=f.default??(f.required?(f.type==='boolean'?false:f.type==='number'?1:f.type==='date'?'2026-12-14':f.type==='choice'?f.choices[0]??null:'Synthetic value'):null);if(f.scope==='firm'||f.scope==='document')result[f.scope][f.id]=value;if(f.scope==='item')for(const item of result.items)item[f.id]=value;}
  return result;
}
export const pageDimensions=(page:TemplateLayout['page']):[number,number]=>{
  const sizes={A4:[595.28,841.89],A5:[419.53,595.28],Letter:[612,792],custom:[page.width??595.28,page.height??841.89]};
  const [w,h]=sizes[page.size];return page.orientation==='landscape'?[h,w]:[w,h];
};
export function topLevelBlocks(layout:TemplateLayout):Block[]{return [...layout.bands.header.blocks,...layout.body,...layout.bands.footer.blocks];}
export const rectanglesOverlap=(a:Rect,b:Rect)=>Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>.01;

/** Deterministic structural upgrade. It never claims pixel equivalence to the flow
 * renderer. A separate draft must pass measured PDF review before publication. */
export function upgradeV1ToV2(source:TemplateLayout):TemplateLayout{
  if(inspectJson(source).length||source.schemaVersion!==1)throw new Error('Upgrade requires a validated v1 layout.');
  const layout=structuredClone(source);layout.schemaVersion=2;
  const flatten=(blocks:Block[]):Block[]=>blocks.flatMap(b=>b.type==='row'?b.columns.flatMap(c=>flatten(c.blocks)):[b]);
  layout.body=flatten(layout.body);layout.bands.header.blocks=flatten(layout.bands.header.blocks);layout.bands.footer.blocks=flatten(layout.bands.footer.blocks);
  const width=595.28-layout.page.margins.left-layout.page.margins.right,x=layout.page.margins.left;
  const placements:FixedDesign['placements']=[];
  let y=layout.page.margins.top;
  for(const block of layout.bands.header.blocks){placements.push({blockId:block.id,first:{x,y,width,height:24},continuation:{x,y,width,height:24},on:layout.bands.header.repeat==='everyPage'?'every':'first',direction:'auto'});y+=28;}
  y=Math.max(y+8,layout.page.margins.top+layout.page.headerHeight);
  const tableIndex=layout.body.findIndex(b=>b.type==='itemsTable');
  for(const [index,block] of layout.body.entries()){
    const height=block.type==='itemsTable'?Math.max(40,841.89-layout.page.margins.bottom-layout.page.footerHeight-y-150):block.type==='totals'?66:block.type==='image'?block.height:block.type==='signature'?48:block.type==='row'?60:24;
    const rect={x,y,width,height};placements.push({blockId:block.id,first:rect,continuation:{...rect},on:block.type==='itemsTable'?'every':index>tableIndex?'last':'first',direction:'auto'});y+=height+8;
  }
  y=841.89-layout.page.margins.bottom-layout.page.footerHeight;
  for(const block of layout.bands.footer.blocks){const rect={x,y,width,height:24};placements.push({blockId:block.id,first:rect,continuation:{...rect},on:layout.bands.footer.repeat==='everyPage'?'every':'first',direction:'auto'});y+=28;}
  for(const p of placements)for(const r of [p.first,p.continuation])if(r){r.y=Math.min(r.y,1900);r.height=Math.min(r.height,2000);}
  layout.design={version:1,placements,fields:[],customElements:[],itemColumns:[]};return layout;
}

