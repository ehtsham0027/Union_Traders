import {canonicalSerialize,templateStructureSchema,inspectJson,type TemplateLayout,type Block} from '../document-studio.js';
export type Region='header'|'body'|'footer';
export type EditorState={present:TemplateLayout;past:TemplateLayout[];future:TemplateLayout[]};
export const initialEditor=(layout:TemplateLayout):EditorState=>({present:structuredClone(layout),past:[],future:[]});
export function editorChange(state:EditorState,layout:TemplateLayout):EditorState{
  if(inspectJson(layout).length||!templateStructureSchema.safeParse(layout).success)throw new Error('This change is outside the supported template schema.');
  if(canonicalSerialize(layout)===canonicalSerialize(state.present))return state;
  return {past:[...state.past.slice(-49),state.present],present:layout,future:[]};
}
export function undoEditor(state:EditorState):EditorState{if(!state.past.length)return state;return {present:state.past.at(-1)!,past:state.past.slice(0,-1),future:[state.present,...state.future]};}
export function redoEditor(state:EditorState):EditorState{if(!state.future.length)return state;return {present:state.future[0],past:[...state.past,state.present],future:state.future.slice(1)};}
export function blocksIn(layout:TemplateLayout,region:Region){return region==='body'?layout.body:layout.bands[region].blocks;}
export function findBlock(layout:TemplateLayout,id:string):Block|undefined{for(const region of ['header','body','footer'] as const){const walk=(blocks:Block[]):Block|undefined=>{for(const block of blocks){if(block.id===id)return block;if(block.type==='row')for(const col of block.columns){const result=walk(col.blocks);if(result)return result;}}};const result=walk(blocksIn(layout,region));if(result)return result;}}
export function mutateBlock(layout:TemplateLayout,id:string,action:(blocks:Block[],index:number)=>void){const copy=structuredClone(layout);let done=false;const walk=(blocks:Block[])=>{for(let index=0;index<blocks.length;index++){if(blocks[index].id===id){action(blocks,index);done=true;return;}const block=blocks[index];if(block.type==='row')for(const col of block.columns){walk(col.blocks);if(done)return;}}};for(const region of ['header','body','footer'] as const){walk(blocksIn(copy,region));if(done)break;}return copy;}
export function cloneBlock(block:Block):Block{const copy=structuredClone(block);const walk=(b:Block)=>{b.id=crypto.randomUUID();if(b.type==='row')b.columns.forEach(c=>c.blocks.forEach(walk));};walk(copy);return copy;}
