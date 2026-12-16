import {stationerySchema,backgrounds} from './stationery.js';
import { z } from 'zod';
import {designSchema,pageDimensions,topLevelBlocks,rectanglesOverlap,validCustomValue} from './fixed-design.js';
import { bindingSchema, formats, lookupField, visibleField, type Binding, type BindingContext } from './field-registry.js';
import { kindSchema, idSchema, fontSchema, colorSchema, textSchema, labelSchema, policySchema, defaultPolicy, inspectJson, issue, zodIssues, canonicalPath, pathParts, type ValidationResult, type FinancialPolicy } from './primitives.js';

const size = z.number().finite().positive().max(507);
const styleSchema = z.strictObject({ fontSize: z.number().min(6).max(36).optional(), bold: z.boolean().optional(), align: z.enum(['left','center','right']).optional(), color: colorSchema.optional() });
const base = { id: idSchema, style: styleSchema.optional() };
const leafSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...base, type: z.literal('text'), text: textSchema }),
  z.strictObject({ ...base, type: z.literal('field'), binding: bindingSchema, format: z.enum(formats), label: labelSchema.optional(), empty: z.enum(['hide','dash']).optional() }),
  z.strictObject({ ...base, type: z.literal('spacer'), height: z.number().finite().min(0).max(100) }),
  z.strictObject({ ...base, type: z.literal('rule'), width: size, thickness: z.number().positive().max(10), color: colorSchema }),
  z.strictObject({ ...base, type: z.literal('image'), source: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('binding'), binding: z.literal('firm.logo') }),
    z.strictObject({ type: z.literal('asset'), assetId: idSchema }),
  ]), width: size, height: z.number().positive().max(700), fit: z.literal('contain') }),
  z.strictObject({ ...base, type: z.literal('itemsTable'), source: z.literal('items'), repeatHeader: z.literal(true), splitTallRows: z.literal(true), columns: z.array(z.strictObject({ binding: bindingSchema, label: labelSchema.min(1), width: z.number().positive().max(100), format: z.enum(formats) })).min(1).max(20) }),
  z.strictObject({ ...base, type: z.literal('totals'), bindings: z.array(z.enum(['totals.subtotal','totals.tax','totals.grandTotal'])).min(1).max(3), keepTogether: z.literal(true) }),
  z.strictObject({ ...base, type: z.literal('signature'), label: labelSchema.min(1) }),
]);
type Leaf = z.infer<typeof leafSchema>;
export type Block = Leaf | { id: string; type: 'row'; style?: z.infer<typeof styleSchema>; columns: { width: number; blocks: Block[] }[] };
export const blockSchema: z.ZodType<Block> = z.lazy(() => z.discriminatedUnion('type', [
  ...leafSchema.options,
  z.strictObject({ ...base, type: z.literal('row'), columns: z.array(z.strictObject({ width: z.number().positive().max(100), blocks: z.array(blockSchema).min(1).max(200) })).min(1).max(20) }),
]));
const band = z.strictObject({ repeat: z.enum(['firstPage','everyPage']), blocks: z.array(blockSchema).max(200) });
const extendedTemplateStructureSchema = z.strictObject({
  schema: z.literal('union-traders.document-template'), schemaVersion: z.union([z.literal(1),z.literal(2),z.literal(3)]), fieldRegistryVersion: z.literal(1),
  name: labelSchema.min(1).refine(s => s.trim().length > 0), documentKind: kindSchema,
  page: z.strictObject({ size: z.enum(['A4','A5','Letter','custom']), orientation: z.enum(['portrait','landscape']), width:z.number().finite().min(144).max(2000).optional(), height:z.number().finite().min(144).max(2000).optional(), margins: z.strictObject({ top: z.number().min(0).max(200), right: z.number().min(0).max(200), bottom: z.number().min(0).max(200), left: z.number().min(0).max(200) }), headerHeight: z.number().min(0).max(300), footerHeight: z.number().min(0).max(300) }),
  theme: z.strictObject({ fontFamily: fontSchema, fontSize: z.number().min(6).max(36), color: colorSchema, accentColor: colorSchema, spacing: z.number().min(0).max(100) }),
  bands: z.strictObject({ header: band, footer: band }), body: z.array(blockSchema).min(1).max(200), design:designSchema.optional(),stationery:stationerySchema.optional(),
});
export type TemplateLayout = z.infer<typeof extendedTemplateStructureSchema>;
export const v1TemplateStructureSchema=extendedTemplateStructureSchema.omit({design:true,stationery:true}).extend({schemaVersion:z.literal(1),page:extendedTemplateStructureSchema.shape.page.omit({width:true,height:true}).extend({size:z.literal('A4'),orientation:z.literal('portrait')})});
export const v2TemplateStructureSchema=extendedTemplateStructureSchema.omit({stationery:true}).extend({schemaVersion:z.literal(2),design:designSchema});
export const v3TemplateStructureSchema=extendedTemplateStructureSchema.extend({schemaVersion:z.literal(3),design:designSchema,stationery:stationerySchema});
export const templateStructureSchema=z.discriminatedUnion('schemaVersion',[v1TemplateStructureSchema,v2TemplateStructureSchema,v3TemplateStructureSchema]);

/** Ownership and actual asset bytes are deliberately NOT checked by this pure validator. */
export function templateSemantics(layout: TemplateLayout, policy?: FinancialPolicy) {
  const errors: ReturnType<typeof issue>[] = [], ids = new Set<string>(), required = new Set<Binding>();
  let nodes = 0, tables = 0, totals = 0;
  const present=new Set<Binding>();
  const [pageWidth,pageHeight]=pageDimensions(layout.page);
  for(const b of backgrounds(layout.stationery))if(b.box.x+b.box.width>pageWidth+.01||b.box.y+b.box.height>pageHeight+.01)errors.push(issue('INVALID_GEOMETRY','$.stationery'));
  const contentWidth = pageWidth - layout.page.margins.left - layout.page.margins.right;
  const contentHeight = pageHeight - layout.page.margins.top - layout.page.margins.bottom - (layout.schemaVersion===1?layout.page.headerHeight+layout.page.footerHeight:0);
  if (contentWidth < 100 || contentHeight < 100) errors.push(issue('INVALID_GEOMETRY','$.page'));
  const literal=(text:string,path:(string|number)[],blockId?:string)=>{
    if (/<\/?(?:script|iframe|object|embed)\b|javascript:|\$[({]|\{\{|\b(?:items\[\]|totals)\./i.test(text)) errors.push(issue('UNSAFE_INPUT',canonicalPath(path),blockId));
  };
  literal(layout.name,['name']);
  const check = (binding: Binding, format: string, context: BindingContext, path: (string|number)[], blockId: string, inBand: boolean) => {
    const field = lookupField(binding);
    present.add(binding);
    if (!(field.contexts as readonly string[]).includes(context) || !field.documentKinds.includes(layout.documentKind)) errors.push(issue('INVALID_BINDING',canonicalPath(path),blockId));
    if (!(field.formats as readonly string[]).includes(format)) errors.push(issue('INVALID_FORMAT',canonicalPath(path),blockId));
    if ((inBand && field.visibility !== 'public') || (policy && !visibleField(binding,policy))) errors.push(issue('FINANCIAL_POLICY',canonicalPath(path),blockId));
    if (!inBand) required.add(binding);
  };
  const walk = (blocks: Block[], path: (string|number)[], depth: number, inBand: boolean, width: number, height: number) => {
    for (const [index,block] of blocks.entries()) {
      const p = [...path,index]; nodes++;
      if ('text' in block) literal(block.text,[...p,'text'],block.id);
      if ('label' in block && block.label!==undefined) literal(block.label,[...p,'label'],block.id);
      if (layout.schemaVersion===1 && inBand && height < (block.style?.fontSize??layout.theme.fontSize) && ['text','field','signature'].includes(block.type)) errors.push(issue('INVALID_GEOMETRY',canonicalPath(p),block.id));
      if (ids.has(block.id)) errors.push(issue('DUPLICATE_ID',canonicalPath([...p,'id']),block.id));
      ids.add(block.id);
      if (depth > 4 || nodes > 200) { errors.push(issue('RESOURCE_LIMIT',canonicalPath(p),block.id)); return; }
      if (block.type === 'row') {
        const sum = block.columns.reduce((s,c)=>s+c.width,0);
        block.columns.forEach((column,i)=>walk(column.blocks,[...p,'columns',i,'blocks'],depth+1,inBand,width*column.width/sum,height));
      } else if (block.type === 'field') {
        const context: BindingContext = lookupField(block.binding).contexts[0] === 'page' ? 'page' : 'document';
        if (context === 'page' && !inBand) errors.push(issue('INVALID_BINDING',canonicalPath(p),block.id));
        check(block.binding,block.format,context,[...p,'binding'],block.id,inBand);
      } else if (block.type === 'itemsTable') {
        tables++; if (inBand) errors.push(issue('INVALID_BINDING',canonicalPath(p),block.id));
        const bindings = new Set<string>();
        block.columns.forEach((column,i)=>{
          literal(column.label,[...p,'columns',i,'label'],block.id);
          if (bindings.has(column.binding)) errors.push(issue('DUPLICATE_ID',canonicalPath([...p,'columns',i]),block.id));
          bindings.add(column.binding); check(column.binding,column.format,'item',[...p,'columns',i,'binding'],block.id,inBand);
        });
      } else if (block.type === 'totals') {
        totals++; if (inBand) errors.push(issue('INVALID_BINDING',canonicalPath(p),block.id));
        if (new Set(block.bindings).size !== block.bindings.length) errors.push(issue('DUPLICATE_ID',canonicalPath(p),block.id));
        block.bindings.forEach((binding,i)=>check(binding,'money','document',[...p,'bindings',i],block.id,inBand));
      } else if (layout.schemaVersion===1 && ((block.type === 'image' && (block.width > width || block.height > height)) || (block.type === 'rule' && block.width > width) || (block.type === 'spacer' && block.height > height))) errors.push(issue('INVALID_GEOMETRY',canonicalPath(p),block.id));
    }
  };
  walk(layout.bands.header.blocks,['bands','header','blocks'],1,true,contentWidth,layout.page.headerHeight);
  walk(layout.bands.footer.blocks,['bands','footer','blocks'],1,true,contentWidth,layout.page.footerHeight);
  walk(layout.body,['body'],1,false,contentWidth,contentHeight);
  const must: Binding[] = ['document.title','document.number','document.date','customer.name','items[].description','items[].quantity'];
  if (layout.documentKind !== 'delivery-challans') must.push('items[].unitPrice','items[].taxAmount','items[].lineTotal','totals.subtotal','totals.tax','totals.grandTotal');
  if (tables !== 1 || totals > 1 || !present.has('firm.name') || must.some(binding=>!required.has(binding))) errors.push(issue('MISSING_CONTENT','$.body'));
  if(layout.schemaVersion===1){
    if(layout.design||layout.page.size!=='A4'||layout.page.orientation!=='portrait'||layout.page.width!==undefined||layout.page.height!==undefined)errors.push(issue('UNSUPPORTED_VERSION','$.schemaVersion'));
  }else if(!layout.design){errors.push(issue('UNSUPPORTED_VERSION','$.schemaVersion'));}
  else {
    const d=layout.design,blocks=topLevelBlocks(layout),fieldIds=new Set(d.fields.map(f=>f.id));
    if(layout.page.size==='custom'&&(!layout.page.width||!layout.page.height))errors.push(issue('INVALID_GEOMETRY','$.page'));
    if(layout.page.size!=='custom'&&(layout.page.width!==undefined||layout.page.height!==undefined))errors.push(issue('INVALID_GEOMETRY','$.page'));
    if(fieldIds.size!==d.fields.length)errors.push(issue('DUPLICATE_ID','$.design.fields'));
    for(const f of d.fields){literal(f.label,['design','fields']);if(!validCustomValue({...f,required:f.scope==='static'?f.required:false},f.default)||f.type==='choice'&&(!f.choices.length||new Set(f.choices).size!==f.choices.length))errors.push(issue('INVALID_STRUCTURE','$.design.fields'));}
    const placements=new Set(d.placements.map(p=>p.blockId));
    if(!blocks.some(b=>b.type==='itemsTable'))errors.push(issue('INVALID_STRUCTURE','$.body'));
    if(placements.size!==d.placements.length||blocks.length!==d.placements.length||blocks.some(b=>!placements.has(b.id)))errors.push(issue('MISSING_CONTENT','$.design.placements'));
    for(const e of d.customElements){if(ids.has(e.id))errors.push(issue('DUPLICATE_ID','$.design.customElements',e.id));ids.add(e.id);if(!fieldIds.has(e.fieldId)||d.fields.find(f=>f.id===e.fieldId)?.scope==='item')errors.push(issue('INVALID_BINDING','$.design.customElements',e.id));}
    if(new Set(d.itemColumns.map(c=>c.fieldId)).size!==d.itemColumns.length||d.itemColumns.some(c=>d.fields.find(f=>f.id===c.fieldId)?.scope!=='item'))errors.push(issue('INVALID_BINDING','$.design.itemColumns'));
    const entries=[...d.placements,...d.customElements.map(e=>({...e,blockId:e.id}))];
    for(const e of entries){
      if(e.on!=='first'&&!e.continuation)errors.push(issue('INVALID_GEOMETRY','$.design.placements',e.blockId));
      for(const r of [e.first,e.continuation])if(r&&(r.x<layout.page.margins.left||r.y<layout.page.margins.top||r.x+r.width>pageWidth-layout.page.margins.right+.01||r.y+r.height>pageHeight-layout.page.margins.bottom+.01))errors.push(issue('INVALID_GEOMETRY','$.design.placements',e.blockId));
      const b=blocks.find(b=>b.id===e.blockId);
      if(b?.type==='itemsTable'&&(e.on!=='every'||e.condition))errors.push(issue('MISSING_CONTENT','$.design.placements',e.blockId));
      // Required and financial content cannot be hidden by template predicates.
      const protectedBlock=(b:Block):boolean=>b.type==='field'&&['firm.name','document.title','document.number','document.date','customer.name'].includes(b.binding)||b.type==='totals'||b.type==='itemsTable'||b.type==='row'&&b.columns.some(c=>c.blocks.some(protectedBlock));
      if(b&&e.condition&&protectedBlock(b))errors.push(issue('MISSING_CONTENT','$.design.placements',e.blockId));
      for(const g of e.condition?.any??[])for(const p of g.all){const f=d.fields.find(f=>f.id===p.fieldId);if(!f||f.scope==='item'||p.op!=='present'&&!validCustomValue({...f,required:true},p.value))errors.push(issue('INVALID_BINDING','$.design.placements',e.blockId));}
    }
    // Both first and final-only elements may coexist on a short document.
    for(const page of ['first','continuation'] as const){const active=entries.filter(e=>page==='first'||e.on!=='first');for(let i=0;i<active.length;i++)for(let j=i+1;j<active.length;j++){const a=active[i][page],b=active[j][page];if(a&&b&&rectanglesOverlap(a,b))errors.push(issue('INVALID_GEOMETRY','$.design.placements',active[j].blockId));}}
  }
  return errors.slice(0,100);
}
export const templateSchema = templateStructureSchema.superRefine((value,ctx)=>{
  for (const error of templateSemantics(value)) ctx.addIssue({ code: 'custom', message: error.message, params: { studioCode: error.code, blockId: error.blockId }, path: pathParts(error.path) });
});
export function validateTemplate(input: unknown, policy?: FinancialPolicy): ValidationResult<TemplateLayout> {
  const unsafe = inspectJson(input); if (unsafe.length) return { success:false,errors:unsafe };
  const parsed = templateStructureSchema.safeParse(input);
  if (!parsed.success) return { success:false,errors:zodIssues(parsed.error).map(error=>{
    // Only follow schema-generated paths through preflighted own data properties.
    let cursor:unknown=input,blockId:string|undefined;
    for(const part of [...pathParts(error.path),null]){
      if(cursor!==null&&typeof cursor==='object'){
        const id=Object.getOwnPropertyDescriptor(cursor,'id')?.value;
        if(idSchema.safeParse(id).success)blockId=id as string;
        cursor=part===null?undefined:Object.getOwnPropertyDescriptor(cursor,part)?.value;
      }else break;
    }
    return {...error,...(blockId?{blockId}:{})};
  }) };
  const parsedPolicy = policySchema.safeParse(policy ?? defaultPolicy(parsed.data.documentKind));
  if (!parsedPolicy.success) return { success:false,errors:[issue('FINANCIAL_POLICY','$.policy')] };
  const errors = templateSemantics(parsed.data,parsedPolicy.data);
  return errors.length ? { success:false,errors } : { success:true,data:parsed.data };
}
