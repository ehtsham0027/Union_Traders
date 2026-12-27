import {z} from 'zod';
import {idSchema,hashSchema} from './primitives.js';
import type {TemplateLayout} from './template-schema.js';

const coordinate=z.number().finite().min(0).max(2000);
export const backgroundSchema=z.strictObject({
  assetId:idSchema,sha256:hashSchema,sourcePage:z.number().int().min(1).max(20),
  box:z.strictObject({x:coordinate,y:coordinate,width:coordinate.positive(),height:coordinate.positive()}),
  crop:z.strictObject({x:z.number().min(0).max(1),y:z.number().min(0).max(1),width:z.number().positive().max(1),height:z.number().positive().max(1)})
    .refine(c=>c.x+c.width<=1.000001&&c.y+c.height<=1.000001,'Crop must remain inside the original page.'),
  fit:z.enum(['contain','cover','stretch']),alignX:z.enum(['left','center','right']),alignY:z.enum(['top','center','bottom']),
  rotation:z.union([z.literal(0),z.literal(90),z.literal(180),z.literal(270)]),scale:z.number().finite().min(.1).max(4),
  opacity:z.number().finite().min(0).max(1),layer:z.enum(['behind','above']),visible:z.boolean(),
}).refine(b=>b.layer!=='above'||b.opacity<=.3,'Artwork above dynamic content is limited to 30% opacity.');
export const stationerySchema=z.strictObject({
  version:z.literal(1),mode:z.enum(['full','preprinted']),
  offset:z.strictObject({x:z.number().finite().min(-36).max(36),y:z.number().finite().min(-36).max(36)}),
  first:backgroundSchema.nullable(),continuation:backgroundSchema.nullable(),final:backgroundSchema.nullable(),
  overrides:z.array(z.strictObject({page:z.number().int().min(1).max(100),background:backgroundSchema.nullable()})).max(100),
}).refine(s=>new Set(s.overrides.map(o=>o.page)).size===s.overrides.length,'Page overrides must be unique.');
export type Stationery=z.infer<typeof stationerySchema>;
export type Background=z.infer<typeof backgroundSchema>;
export const emptyStationery=():Stationery=>({version:1,mode:'full',offset:{x:0,y:0},first:null,continuation:null,final:null,overrides:[]});
export function backgrounds(s:Stationery|undefined):Background[]{return s?[s.first,s.continuation,s.final,...s.overrides.map(o=>o.background)].filter((b):b is Background=>!!b):[];}
/** Explicit override, optional final, first, continuation. A one-page document uses final when supplied. */
export function backgroundForPage(s:Stationery,page:number,count:number){const o=s.overrides.find(o=>o.page===page);return o?o.background:page===count&&s.final?s.final:page===1?s.first:s.continuation;}
export const rendererForSchema=(version:1|2|3)=>version===3?'studio-pdfkit-v3':version===2?'studio-pdfkit-v2':'studio-pdfkit-v1';
/** Returns a new draft value. Never mutates its source or any published identity. */
export function upgradeV2ToV3(source:TemplateLayout):TemplateLayout{if(source.schemaVersion!==2)throw new Error('Upgrade requires a v2 draft.');return {...structuredClone(source),schemaVersion:3,stationery:emptyStationery()};}
