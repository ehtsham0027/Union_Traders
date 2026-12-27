import bidiFactory from 'bidi-js';
import type {Font,Glyph,GlyphPosition} from 'fontkit';
import {WorkflowError} from './workflow-policy.service.js';

const bidi=bidiFactory();
export type Direction='auto'|'ltr'|'rtl';
/** Shape logical runs, then reorder runs by UAX #9. Never reverse Arabic text
 * before shaping: joining and mark placement require logical input. */
export function shapeBidi(font:Font,text:string,direction:Direction,logicalOrder=false){
  const embedding=bidi.getEmbeddingLevels(text,direction==='auto'?undefined:direction),mirrored=bidi.getMirroredCharactersMap(text,embedding);
  const runs:{start:number;end:number;level:number}[]=[];
  for(let i=0;i<text.length;){const start=i,level=embedding.levels[i];while(i<text.length&&embedding.levels[i]===level)i++;runs.push({start,end:i,level});}
  const indices=Array.from({length:text.length},(_,i)=>i);
  for(const [a,b] of bidi.getReorderSegments(text,embedding)){const reversed=indices.slice(a,b+1).reverse();indices.splice(a,reversed.length,...reversed);}
  const order:number[]=[];
  for(const i of indices){const r=runs.findIndex(r=>i>=r.start&&i<r.end);if(order.at(-1)!==r)order.push(r);}
  const glyphs:Glyph[]=[],positions:GlyphPosition[]=[];const logicalEntries:{glyph:Glyph;position:GlyphPosition;run:number;ordinal:number;x:number}[]=[];let visualX=0;
  for(const r of order){const run=runs[r];let logical='';for(let i=run.start;i<run.end;i++)logical+=mirrored.get(i)??text[i];const shaped=font.layout(logical,undefined,undefined,undefined,run.level%2?'rtl':'ltr');shaped.glyphs.forEach((glyph,i)=>{logicalEntries.push({glyph,position:shaped.positions[i],run:r,ordinal:run.level%2?-i:i,x:visualX});visualX+=shaped.positions[i].xAdvance;});glyphs.push(...shaped.glyphs);positions.push(...shaped.positions);}
  if(logicalOrder){const entries=logicalEntries.sort((a,b)=>a.run-b.run||a.ordinal-b.ordinal);return {glyphs:entries.map(e=>e.glyph),positions:entries.map((e,i)=>({...e.position,xAdvance:i===entries.length-1?visualX:0,xOffset:e.x+e.position.xOffset})),advanceWidth:visualX};}
  return {glyphs,positions,advanceWidth:positions.reduce((n,p)=>n+p.xAdvance,0)};
}
// PDFKit's stock embedded-font wrapper splits on spaces before shaping. This
// versioned adapter uses its existing subset/ToUnicode writer with whole bidi
// lines. The pinned PDFKit/fontkit versions are covered by PDF extraction tests.
export function selectTypography(pdf:PDFKit.PDFDocument,name:string,size:number,direction:Direction,id:string){
  pdf.font(name).fontSize(size);
  const embedded=(pdf as unknown as {_font:{font?:Font;scale:number;layout:(text:string,features?:unknown,onlyWidth?:boolean)=>unknown}})._font;
  const font=embedded.font&&typeof embedded.font.layout==='function'?embedded.font:undefined;
  if(font){embedded.layout=(text:string)=>{
    for(const character of text)if(!/[\n\r\t\u200c\u200d]/u.test(character)&&!font.hasGlyphForCodePoint(character.codePointAt(0)!))throw new WorkflowError('The selected font has a missing glyph.',422,{[id]:`Missing glyph U+${character.codePointAt(0)!.toString(16).toUpperCase()}. Select a covering font.`});
    const run=shapeBidi(font,text,direction,true),scale=embedded.scale;
    return {glyphs:run.glyphs,positions:run.positions.map((p,i)=>({xAdvance:p.xAdvance*scale,yAdvance:p.yAdvance*scale,xOffset:p.xOffset*scale,yOffset:p.yOffset*scale,advanceWidth:run.glyphs[i].advanceWidth*scale})),advanceWidth:run.advanceWidth*scale};
  };}
  return font;
}
export function glyphInk(font:Font,text:string,size:number,direction:Direction){
  const run=shapeBidi(font,text,direction),scale=size/font.unitsPerEm;let x=0,left=0,right=0,top=0,bottom=0;
  run.glyphs.forEach((g,i)=>{const p=run.positions[i],box=g.bbox;left=Math.min(left,x+p.xOffset+box.minX);right=Math.max(right,x+p.xOffset+box.maxX);top=Math.max(top,p.yOffset+box.maxY);bottom=Math.min(bottom,p.yOffset+box.minY);x+=p.xAdvance;});
  return {left:left*scale,right:right*scale,above:top*scale,below:-bottom*scale,advance:x*scale};
}
