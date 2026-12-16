import {readFileSync} from 'node:fs';
import {syntheticLayout,syntheticPrintContext,upgradeV1ToV2,pageDimensions,type PrintKind,type TemplateLayout} from '../src/shared/document-studio/index.js';
import {createHash} from 'node:crypto';
const byteHash=(bytes:Buffer)=>createHash('sha256').update(bytes).digest('hex');
export const arabic='اللغة العربية';
export const urdu='اردو زبان';
export const mixed='خریدار ABC-123 رقم 42';
export const font=readFileSync(new URL('./fixtures/fonts/Amiri-Regular.ttf',import.meta.url));
export function fixedFixture(kind:PrintKind='bills',size:TemplateLayout['page']['size']='A4',orientation:TemplateLayout['page']['orientation']='portrait',multilingual=false){
  const layout=upgradeV1ToV2(syntheticLayout(kind));layout.page={...layout.page,size,orientation,margins:{left:20,right:20,top:20,bottom:20},...(size==='custom'?{width:540,height:720}:{})};layout.theme.fontSize=8;
  const [w,h]=pageDimensions(layout.page),width=w-40,d=layout.design!;
  const positions:Record<string,{x:number;y:number;width:number;height:number}>={
    'firm-name':{x:20,y:20,width,height:24},title:{x:20,y:50,width:width/3-8,height:28},number:{x:20+width/3,y:50,width:width/3-8,height:28},date:{x:20+width*2/3,y:50,width:width/3,height:28},customer:{x:20,y:86,width,height:28},po:{x:20,y:122,width,height:24},items:{x:20,y:156,width,height:h-156-158},totals:{x:20,y:h-148,width,height:62},remarks:{x:20,y:h-78,width,height:30},'page-number':{x:20,y:h-40,width,height:18},
  };
  for(const p of d.placements){p.first={...positions[p.blockId]};p.continuation=p.blockId==='items'?{...p.first,y:60,height:h-60-158}:{...p.first};}
  const context=syntheticPrintContext(kind);context.firm.logo=null;context.dependencies=context.dependencies.filter(d=>d.role==='builtin-font');context.rendering={...context.rendering,...(context.rendering.mode==='custom'?{rendererVersion:'studio-pdfkit-v2',templateSchemaVersion:2}:{})};
  const images:Record<string,Uint8Array>={};
  if(multilingual){images['amiri-regular']=font;context.dependencies.push({identity:'amiri-regular',sha256:byteHash(font),role:'font',mediaType:'font/ttf',compatibilityVersion:'1'});context.firm.name=arabic;context.customer.name=mixed;context.document.remarks=urdu;
    for(const p of d.placements.filter(p=>['firm-name','customer','remarks'].includes(p.blockId))){p.fontAssetId='amiri-regular';p.direction='rtl';}
  }
  return {layout,context,images};
}
