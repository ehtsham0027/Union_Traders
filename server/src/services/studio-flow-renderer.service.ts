import {formatDate} from '../shared/date-display.js';
import {rendererForSchema} from '../shared/document-studio/stationery.js';
import {selectTypography,glyphInk,type Direction} from './studio-typography.service.js';
import {pageDimensions,topLevelBlocks,conditionMatches,resolveCustomFields,type Rect} from '../shared/document-studio/fixed-design.js';
import PDFDocument from 'pdfkit';
import { Decimal } from 'decimal.js';
import { validateTemplate, validatePrintContext, type Block, type TemplateLayout, type PrintContext, type Binding } from '../shared/document-studio/index.js';
import { WorkflowError } from './workflow-policy.service.js';

type TextOp={type:'text';x:number;y:number;width:number;height:number;text:string;font:string;size:number;color:string;align:'left'|'center'|'right';direction?:Direction;blockId:string};
type Op=TextOp|{type:'rule';x:number;y:number;width:number;height:number;color:string;blockId:string}|{type:'image';x:number;y:number;width:number;height:number;assetId:string;blockId:string};
type Group={height:number;ops:Op[]};
export type RenderImages=Record<string,Uint8Array>;
export const RENDER_LIMITS={pages:100,bytes:20*1024*1024,characters:1_000_000,milliseconds:20000,concurrency:2,queue:4,waitMilliseconds:20000,imageBytes:8*1024*1024,imagePixels:8_000_000} as const;
const boldFont=(font:string)=>font==='Times-Roman'?'Times-Bold':font==='Courier'?'Courier-Bold':'Helvetica-Bold';
const fail=(id:string,message:string):never=>{throw new WorkflowError(message,422,{[id]:message});};
export const supported=(s:string,id:string)=>{if(/[^\u0009\u000a\u000d\u0020-\u007e\u00a0-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u0192\u02c6\u02dc\u2013-\u201a\u201c-\u201e\u2020-\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]/u.test(s))fail(id,'The selected built-in font cannot represent this text. Use supported Latin text; embedded fonts are a later phase.');return s.replace(/\r\n?/g,'\n').replace(/\t/g,'    ');};
function value(context:PrintContext,binding:Binding,item?:PrintContext['items'][number],page=1,count=1):unknown {
  if(binding==='page.number')return page;if(binding==='page.count')return count;
  if(binding.startsWith('items[].'))return item?.[binding.slice(8) as keyof typeof item]??null;
  const [a,b]=binding.split('.');return (context[a as keyof PrintContext] as unknown as Record<string,unknown>)?.[b]??null;
}
function format(input:unknown,kind:string,c:PrintContext) {
  if(input==null)return '';
  if(kind==='date')return formatDate(input);
  if(kind==='money'){const fixed=new Decimal(String(input)).toFixed(c.format.moneyPlaces);const [whole,fraction]=fixed.split('.');return `${c.format.currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g,',')}${fraction===undefined?'':'.'+fraction}`;}
  if(kind==='percent')return new Decimal(String(input)).toFixed()+'%';
  if(kind==='quantity')return new Decimal(String(input)).toFixed();return String(input);
}

/** One measured display list drives both pagination and PDF drawing; PDFKit is
 * never allowed to auto-wrap or add a page during the drawing pass. */
export async function renderStudioFlow(layout:TemplateLayout,context:PrintContext,images:RenderImages={}) {
  const valid=validateTemplate(layout,context.policy),print=validatePrintContext(context);
  if(!valid.success)throw new WorkflowError('Template validation failed.',422,Object.fromEntries(valid.errors.map(e=>[e.blockId??e.path,e.message])));
  if(!print.success)throw new WorkflowError('Invalid print context.',422);
  if(layout.documentKind!==context.document.kind)throw new WorkflowError('Template document kind does not match.',422);
  if(context.rendering.mode==='custom'&&(context.rendering.templateSchemaVersion!==layout.schemaVersion||context.rendering.rendererVersion!==(rendererForSchema(layout.schemaVersion))))throw new WorkflowError('Pinned schema and renderer versions do not match.',422);
  const fixed=layout.schemaVersion>=2,design=layout.design,[pageWidth,pageHeight]=pageDimensions(layout.page);
  let direction:Direction='auto',currentFont:string=layout.theme.fontFamily,currentBold:string|undefined;
  const pdf=new PDFDocument({size:fixed?[pageWidth,pageHeight]:'A4',margin:0,autoFirstPage:false,bufferPages:true,fontLayoutCache:!fixed,...(layout.schemaVersion===3?{info:{CreationDate:new Date(context.provenance.capturedAt),ModDate:new Date(context.provenance.capturedAt)}}:{})});
  if(fixed)for(const dep of context.dependencies.filter(d=>d.role==='font')){if(!images[dep.identity])fail(dep.identity,'Pinned font bytes are missing.');pdf.registerFont(dep.identity,Buffer.from(images[dep.identity]));}
  const chunks:Buffer[]=[];let bytes=0;
  // PDFKit caches string image sources. Reuse one data URL per immutable asset,
  // avoiding repeated decode/embedding allocations in recurring bands/rows.
  const imageSources=new Map<string,string>();
  const finished=new Promise<Buffer>((resolve,reject)=>{pdf.on('data',chunk=>{bytes+=chunk.length;if(bytes>RENDER_LIMITS.bytes){pdf.destroy(new Error('PDF size limit.'));return;}chunks.push(chunk);});pdf.on('error',reject);pdf.on('end',()=>resolve(Buffer.concat(chunks)));});
  // Attach a rejection handler immediately, including failures in measurement.
  void finished.catch(()=>{});
  const font=layout.theme.fontFamily,gap=layout.theme.spacing;
  const width=595.28-layout.page.margins.left-layout.page.margins.right;
  const top=layout.page.margins.top+layout.page.headerHeight,bottom=841.89-layout.page.margins.bottom-layout.page.footerHeight,capacity=bottom-top;
  let characters=0;
  function fixedText(text:string,w:number,id:string,style:Block['style'],baseSize:number):Group{
    text=text.replace(/\r\n?/g,'\n').replace(/\t/g,'    ');characters+=text.length;if(characters>RENDER_LIMITS.characters)fail(id,'Character budget exceeded.');
    const size=style?.fontSize??baseSize,f=style?.bold?(currentBold??(context.dependencies.some(d=>d.identity===currentFont&&d.role==='font')?fail(id,'Select an explicit embedded bold font for bold text.'):boldFont(currentFont))):currentFont;
    const font=selectTypography(pdf,f,size,direction,id);if(!font)supported(text,id);
    const pad=2,available=w-pad*2;if(available<1)fail(id,'Text box is too narrow.');
    const measure=(line:string)=>{selectTypography(pdf,f,size,direction,id);const ink=font?glyphInk(font,line,size,direction):{left:0,right:pdf.widthOfString(line),above:size,below:3,advance:pdf.widthOfString(line)};return {...ink,width:Math.max(ink.advance,ink.right)-Math.min(0,ink.left)};};
    const lines:string[]=[];let line='';
    for(const {segment:character} of new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(text)){
      if(character==='\n'){lines.push(line);line='';continue;}
      if(measure(character).width>available)fail(id,'A shaped grapheme exceeds its text box.');
      if(line&&measure(line+character).width>available){const space=line.lastIndexOf(' ');if(space>0){lines.push(line.slice(0,space));line=line.slice(space+1);}else{lines.push(line);line='';}if(line&&measure(line+character).width>available){lines.push(line);line='';}}
      line+=character;
    }lines.push(line);
    let y=0;const ops:Op[]=[];
    for(const text of lines){const ink=measure(text),ascent=font?font.ascent/font.unitsPerEm*size:size,above=Math.max(ascent,ink.above),below=Math.max(font?-font.descent/font.unitsPerEm*size:3,ink.below),height=above+below+2;
      const align=style?.align??(direction==='rtl'||direction==='auto'&&/[\u0600-\u06ff]/u.test(text)?'right':'left');
      const x=align==='right'?w-pad-ink.width:align==='center'?(w-ink.width)/2:pad;
      // Top padding accommodates ink extending above the font's nominal ascender.
      ops.push({type:'text',x:x-Math.min(0,ink.left),y:y+above-ascent,width:ink.advance,height:height-(above-ascent),text,font:f,size,color:style?.color??layout.theme.color,align:'left',direction,blockId:id});y+=height;
    }
    return {height:y,ops};
  }
  function textGroup(text:string,w:number,id:string,style:Block['style']={},baseSize=layout.theme.fontSize):Group {
    if(fixed)return fixedText(text,w,id,style,baseSize);
    text=supported(text,id);characters+=text.length;if(characters>RENDER_LIMITS.characters)fail(id,'Printable text exceeds the supported character budget.');
    const size=style.fontSize??baseSize,f=style.bold?boldFont(font):font;
    pdf.font(f).fontSize(size);const lh=pdf.currentLineHeight(true)+1;
    if(w<1)fail(id,'Column width leaves no room for content.');
    const lines:string[]=[];let line='';
    for(const character of text){
      if(character==='\n'){lines.push(line);line='';continue;}
      if(pdf.widthOfString(character)>w)fail(id,'A character is wider than this column.');
      if(line&&pdf.widthOfString(line+character)>w){
        const space=line.lastIndexOf(' ');
        if(space>0){lines.push(line.slice(0,space));line=line.slice(space+1);}else{lines.push(line);line='';}
        if(line&&pdf.widthOfString(line+character)>w){lines.push(line);line='';}
      }
      line+=character;
    }lines.push(line);
    return {height:lines.length*lh,ops:lines.map((s,i)=>({type:'text',x:0,y:i*lh,width:w,height:lh,text:s,font:f,size,color:style.color??layout.theme.color,align:style.align??'left',blockId:id}))};
  }
  const offset=(ops:Op[],x:number,y:number)=>ops.map(op=>({...op,x:op.x+x,y:op.y+y}));
  function tableGroups(block:Extract<Block,{type:'itemsTable'}>,w:number):{header:Group;rows:Group[]} {
    const columns=[...block.columns,...(fixed?design!.itemColumns.map(c=>({...c,binding:c.fieldId,format:'custom'})):[])];
    const sum=columns.reduce((n,col)=>n+col.width,0),widths=columns.map(col=>w*col.width/sum);
    const cells=(strings:string[],bold=false):Group=>{
      const groups=strings.map((s,i)=>textGroup(s,widths[i]-8,block.id,{...block.style,bold:fixed&&context.dependencies.some(d=>d.identity===currentFont&&d.role==='font')&&!currentBold?false:bold},layout.theme.fontSize));let x=0;
      const height=Math.max(...groups.map(g=>g.height))+10;
      return {height,ops:[...groups.flatMap((g,i)=>{const ops=offset(g.ops,x+4,5);x+=widths[i];return ops;}),{type:'rule',x:0,y:height-1,width:w,height:.5,color:layout.theme.accentColor,blockId:block.id}]};
    };
    return {header:cells(columns.map(col=>col.label),true),rows:context.items.map((item,index)=>cells(columns.map(col=>col.format==='custom'?(design!.fields.find(f=>f.id===col.binding)?.type==='date'?formatDate(resolveCustomFields(design!,context.customFields,index)[col.binding]):String(resolveCustomFields(design!,context.customFields,index)[col.binding]??'')):format(value(context,col.binding as Binding,item),col.format,context))))};
  }
  function group(block:Block,w:number,page=1,count=1):Group {
    switch(block.type){
      case 'text':return textGroup(block.text,w,block.id,block.style);
      case 'field':{const v=value(context,block.binding,undefined,page,count);if(v==null&&block.empty==='hide')return {height:0,ops:[]};return textGroup((block.label?block.label+': ':'')+(v==null&&block.empty==='dash'?'—':format(v,block.format,context)),w,block.id,block.style);}
      case 'spacer':return {height:block.height,ops:[]};
      case 'rule':if(block.width>w)fail(block.id,'Rule exceeds column width.');return {height:block.thickness,ops:[{type:'rule',x:0,y:block.thickness/2,width:block.width,height:block.thickness,color:block.color,blockId:block.id}]};
      case 'image':{
        const assetId=block.source.type==='asset'?block.source.assetId:context.firm.logo?.assetId;
        if(!assetId)return {height:0,ops:[]};if(!images[assetId])fail(block.id,'A pinned image dependency is unavailable.');if(block.width>w)fail(block.id,'Image exceeds column width.');
        return {height:block.height,ops:[{type:'image',x:0,y:0,width:block.width,height:block.height,assetId,blockId:block.id}]};
      }
      case 'signature':{const label=textGroup(block.label,w,block.id,block.style);return {height:24+label.height,ops:[{type:'rule',x:0,y:18,width:w,height:.5,color:layout.theme.color,blockId:block.id},...offset(label.ops,0,24)]};}
      case 'totals':{let y=0;const ops:Op[]=[];for(const binding of block.bindings){const g=textGroup(binding.slice(7)+': '+format(value(context,binding),'money',context),w,block.id,{...block.style,align:block.style?.align??'right',bold:fixed&&context.dependencies.some(d=>d.identity===currentFont&&d.role==='font')&&!currentBold?false:true});ops.push(...offset(g.ops,0,y));y+=g.height+4;}return {height:y,ops};}
      case 'row':{
        let x=0;const sum=block.columns.reduce((n,col)=>n+col.width,0),parts=block.columns.map(col=>{const cw=w*col.width/sum;let y=0;const ops:Op[]=[];for(const child of col.blocks){const g=group(child,cw,page,count);ops.push(...offset(g.ops,0,y));y+=g.height+gap;}const result={height:Math.max(0,y-gap),ops:offset(ops,x,0)};x+=cw;return result;});
        return {height:Math.max(...parts.map(g=>g.height)),ops:parts.flatMap(g=>g.ops)};
      }
      case 'itemsTable':{const t=tableGroups(block,w);let y=0;const ops:Op[]=[];for(const g of [t.header,...t.rows]){ops.push(...offset(g.ops,0,y));y+=g.height;}return {height:y,ops};}
    }
  }
  let pages:Op[][]=[[]];
  if(fixed){
    if(!design)fail('page','Fixed design is missing.');
    const d=design!,blocks=topLevelBlocks(layout),table=blocks.find(b=>b.type==='itemsTable') as Extract<Block,{type:'itemsTable'}>,placement=d.placements.find(p=>p.blockId===table.id)!;
    const select=(p:{fontAssetId?:string;boldFontAssetId?:string;direction:Direction})=>{for(const id of [p.fontAssetId,p.boldFontAssetId])if(id&&!context.dependencies.some(dep=>dep.identity===id&&dep.role==='font'))fail(id,'An embedded font reference is not pinned as a font.');direction=p.direction;currentFont=p.fontAssetId??layout.theme.fontFamily;currentBold=p.boldFontAssetId;};
    let values:Record<string,unknown>;try{values=resolveCustomFields(d,context.customFields);for(let i=0;i<context.items.length;i++)resolveCustomFields(d,context.customFields,i);}catch(e){fail('custom-fields',(e as Error).message);}
    const tablePages:Op[][]=[],tableCache=new Map<number,ReturnType<typeof tableGroups>>();let rowIndex=0,lineStart=0;
    do{
      if(tablePages.length>=RENDER_LIMITS.pages)fail(table.id,'Document exceeds 100 pages.');
      select(placement);const box=tablePages.length===0?placement.first:placement.continuation!;
      let measured=tableCache.get(box.width);if(!measured){measured=tableGroups(table,box.width);tableCache.set(box.width,measured);}const ops=offset(measured.header.ops,box.x,box.y);let used=measured.header.height;
      if(used+24>box.height)fail(table.id,'Table box cannot fit its header and one row.');
      while(rowIndex<measured.rows.length){const row=measured.rows[rowIndex];
        if(lineStart===0&&used+row.height<=box.height+.01){ops.push(...offset(row.ops,box.x,box.y+used));used+=row.height;rowIndex++;continue;}
        // Consume rows in shared vertical slices between complete text-line extents.
        const texts=row.ops.filter((op):op is TextOp=>op.type==='text');
        const starts=[...new Set(texts.filter(op=>op.y>=lineStart-.01).map(op=>op.y))].sort((a,b)=>a-b);
        let end=lineStart;
        for(const start of starts){const at=texts.filter(op=>Math.abs(op.y-start)<.01),extent=Math.max(...at.map(op=>op.y+op.height))+5;if(used+extent-lineStart>box.height+.01)break;end=extent;}
        if(end<=lineStart){if(used<=measured.header.height+.01)fail(table.id,'Table box cannot fit a complete shaped text line.');break;}
        const take=texts.filter(op=>op.y>=lineStart-.01&&op.y+op.height<=end+.01);ops.push(...offset(take.map(op=>({...op,y:op.y-lineStart})),box.x,box.y+used));used+=end-lineStart;
        const remaining=texts.filter(op=>op.y+op.height>end+.01);if(!remaining.length){rowIndex++;lineStart=0;}else{lineStart=Math.min(...remaining.map(op=>op.y));break;}
      }
      tablePages.push(ops);
    }while(rowIndex<context.items.length);
    pages=tablePages;
    for(let index=0;index<pages.length;index++){
      for(const p of d.placements){if(p.blockId===table.id||p.on==='first'&&index!==0||p.on==='last'&&index!==pages.length-1||!conditionMatches(p.condition,values!))continue;
        select(p);const box=index===0?p.first:p.continuation!,b=blocks.find(b=>b.id===p.blockId)!;const drawable=b.type==='image'?{...b,width:box.width,height:box.height}:b.type==='rule'?{...b,width:box.width}:b;const g=group(drawable,box.width,index+1,pages.length);if(g.height>box.height+.01)fail(b.id,'Content exceeds its fixed box height. Resize the box or adjust typography.');pages[index].push(...offset(g.ops,box.x,box.y));
      }
      for(const e of d.customElements){if(e.on==='first'&&index!==0||e.on==='last'&&index!==pages.length-1||!conditionMatches(e.condition,values!))continue;select(e);const box=index===0?e.first:e.continuation!,f=d.fields.find(f=>f.id===e.fieldId)!,g=textGroup(`${f.label}: ${f.type==='date'?formatDate(values![f.id]):values![f.id]??''}`,box.width,e.id);if(g.height>box.height+.01)fail(e.id,'Custom field exceeds its fixed box.');pages[index].push(...offset(g.ops,box.x,box.y));}
    }
  }else{
  let y=top;
  const newPage=()=>{if(pages.length>=RENDER_LIMITS.pages)fail('page','Document exceeds 100 pages.');pages.push([]);y=top;};
  const place=(g:Group)=>{pages[pages.length-1].push(...offset(g.ops,layout.page.margins.left,y));y+=g.height;};
  for(const block of layout.body){
    if(block.type==='itemsTable'){
      const table=tableGroups(block,width);const minimum=table.header.height+12;
      if(minimum>capacity)fail(block.id,'Table header leaves no room for a row.');
      if(y+minimum>bottom)newPage();place(table.header);
      for(const row of table.rows){
        // Split only on measured text-line boundaries, across all cells together.
        const text=row.ops.filter((op):op is TextOp=>op.type==='text');const lh=text[0]?.height??12;const lines=Math.max(1,...text.map(op=>Math.round((op.y-5)/lh)+1));let start=0;
        while(start<lines){let available=Math.floor((bottom-y-10)/lh);if(available<1){newPage();place(table.header);available=Math.floor((bottom-y-10)/lh);}if(available<1)fail(block.id,'Table geometry cannot fit one line.');const take=Math.min(available,lines-start),height=take*lh+10;
          place({height,ops:[...text.filter(op=>op.y>=5+start*lh-.01&&op.y<5+(start+take)*lh-.01).map(op=>({...op,y:op.y-start*lh})),{type:'rule',x:0,y:height-1,width,height:.5,color:layout.theme.accentColor,blockId:block.id}]});start+=take;
          if(start<lines){newPage();place(table.header);}
        }
      }
    }else{
      const g=group(block,width);
      if(g.height>capacity){
        if(block.type!=='text'&&block.type!=='field')fail(block.id,'This atomic row, totals, signature or image cannot fit in the body region.');
        for(const op of g.ops){if(y+op.height>bottom)newPage();place({height:op.height,ops:[{...op,y:0}]});}
      }else{if(y+g.height>bottom)newPage();place(g);}
    }
    y=Math.min(bottom,y+gap);
  }
  // Pass two: page count is known, and band geometry is checked using actual digits.
  for(let index=0;index<pages.length;index++)for(const [band,start,height] of [[layout.bands.header,layout.page.margins.top,layout.page.headerHeight],[layout.bands.footer,bottom,layout.page.footerHeight]] as const){
    if(band.repeat==='firstPage'&&index!==0)continue;let by=0;
    for(const block of band.blocks){const g=group(block,width,index+1,pages.length);if(by+g.height>height+.01)fail(block.id,'Header/footer content exceeds its reserved band.');pages[index].push(...offset(g.ops,layout.page.margins.left,start+by));by+=g.height+gap;}
  }
  }
  if(layout.schemaVersion===3){for(const ops of pages)for(const op of ops){op.x+=layout.stationery!.offset.x;op.y+=layout.stationery!.offset.y;}}
  if(fixed)for(const ops of pages)ops.sort((a,b)=>a.y-b.y||a.x-b.x);
  const bounds=pages.map(ops=>ops.map(op=>({blockId:op.blockId,x:op.x,y:op.y,width:op.width,height:op.height,type:op.type})));
  try{
    for(const ops of pages){pdf.addPage();for(const op of ops){
      if(op.y<0||op.y+op.height>pageHeight+.01||op.x<0||op.x+op.width>pageWidth+.01)fail(op.blockId,'Measured content exceeds page bounds.');
      if(op.type==='text'){if(fixed){selectTypography(pdf,op.font,op.size,op.direction??'auto',op.blockId);pdf.markContent('Span',{actual:op.text});}else pdf.font(op.font).fontSize(op.size);
        // Fixed lines are already wrapped and aligned. An exact advance-width
        // drawing box can trigger PDFKit to wrap again due to rounding/kerning.
        pdf.fillColor(op.color).text(op.text,op.x,op.y,{width:Math.max(1,fixed?pageWidth-op.x:op.width),lineBreak:false,align:op.align});if(fixed)pdf.endMarkedContent();}
      else if(op.type==='rule')pdf.strokeColor(op.color).lineWidth(op.height).moveTo(op.x,op.y).lineTo(op.x+op.width,op.y).stroke();
      else {let source=imageSources.get(op.assetId);if(!source){const buffer=Buffer.from(images[op.assetId]);source=`data:image/${buffer[0]===137?'png':'jpeg'};base64,${buffer.toString('base64')}`;imageSources.set(op.assetId,source);}pdf.image(source,op.x,op.y,{fit:[op.width,op.height],align:'center',valign:'center'});}
    }}pdf.end();return {bytes:await finished,pages:pages.length,bounds};
  }catch(error){pdf.destroy();throw error;}
}
