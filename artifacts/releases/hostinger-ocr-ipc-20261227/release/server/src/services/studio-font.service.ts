import {create} from 'fontkit';
import {WorkflowError} from './workflow-policy.service.js';

export const FONT_LIMITS={bytes:2*1024*1024,glyphs:20000,tables:80,perTemplate:4,aggregateBytes:6*1024*1024};
/** Only single-face, static TrueType outlines. No containers, compression, SVG,
 * color glyphs or variable-font programs. Called inside the bounded PDF worker. */
export function inspectFont(bytes:Buffer){
  const fail=():never=>{throw new WorkflowError('Invalid or unsupported font. Use an embeddable static TrueType font of at most 2 MiB.',422);};
  if(bytes.length<12||bytes.length>FONT_LIMITS.bytes||bytes.readUInt32BE(0)!==0x00010000)fail();
  const tables=bytes.readUInt16BE(4),tags=new Map<string,{offset:number;length:number}>();
  if(tables>FONT_LIMITS.tables||12+tables*16>bytes.length)fail();
  for(let i=0;i<tables;i++){const p=12+i*16,tag=bytes.toString('ascii',p,p+4),offset=bytes.readUInt32BE(p+8),length=bytes.readUInt32BE(p+12);if(tags.has(tag)||offset<12+tables*16||offset+length>bytes.length)fail();tags.set(tag,{offset,length});}
  for(const tag of ['head','hhea','maxp','hmtx','cmap','loca','glyf','name'])if(!tags.has(tag))fail();
  for(const tag of ['fvar','SVG ','COLR','CBDT','sbix'])if(tags.has(tag))fail();
  const os=tags.get('OS/2');if(!os||os.length<10)fail();
  const rights=bytes.readUInt16BE(os!.offset+8);if(rights&0x0302)fail(); // restricted, bitmap-only, or no subsetting
  try{
    const font=create(bytes);if('fonts' in font)return fail();if(font.numGlyphs>FONT_LIMITS.glyphs||font.numGlyphs<1)fail();
    const sample=font.layout('Union 123');if(sample.glyphs.some(g=>!Number.isFinite(g.advanceWidth)))fail();
    return {parser:'fontkit-3.0.0',format:'static-truetype',family:font.familyName.slice(0,120),postscriptName:font.postscriptName.slice(0,120),glyphCount:font.numGlyphs,unitsPerEm:font.unitsPerEm,embeddingRights:rights,arabic:font.hasGlyphForCodePoint(0x627),urdu:font.hasGlyphForCodePoint(0x6cc)};
  }catch{ return fail(); }
}
