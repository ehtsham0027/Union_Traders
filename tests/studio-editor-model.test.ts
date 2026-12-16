import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialEditor,editorChange,undoEditor,redoEditor,cloneBlock,mutateBlock,findBlock} from '../src/studio/editor-model.ts';
import {syntheticLayout,validateTemplate,kinds} from '../src/document-studio.ts';
test('four-kind editor roundtrip, bounded undo/redo, nested blocks and schema rejection',()=>{
  for(const kind of kinds){const layout=syntheticLayout(kind),first=initialEditor(layout);const changed=structuredClone(layout);changed.body.push({id:'new-text',type:'text',text:'Editor-added content'});const second=editorChange(first,changed);assert.ok(validateTemplate(second.present).success);assert.deepEqual(undoEditor(second).present,layout);assert.deepEqual(redoEditor(undoEditor(second)).present,changed);const removed=mutateBlock(changed,'new-text',(blocks,i)=>blocks.splice(i,1));assert.deepEqual(removed,layout);const copy=cloneBlock(layout.body[0]);assert.notEqual(copy.id,layout.body[0].id);assert.deepEqual({...copy,id:layout.body[0].id},layout.body[0]);assert.equal(findBlock(changed,'new-text')?.type,'text');assert.throws(()=>editorChange(first,{...layout,eval:'bad'} as any));assert.throws(()=>editorChange(first,{...layout,body:[{id:'bad',type:'html',html:'<script/>'}]} as any));}
  let state=initialEditor(syntheticLayout());for(let i=0;i<70;i++)state=editorChange(state,{...state.present,name:`Revision ${i}`});assert.equal(state.past.length,50);const undone=undoEditor(state);assert.equal(editorChange(undone,{...undone.present,name:'New branch'}).future.length,0);
});
