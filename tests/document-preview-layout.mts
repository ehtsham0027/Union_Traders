import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {createServer} from 'vite';
import {chromium} from '@playwright/test';

// Real Modal, editor tabs and application CSS; no API or business database.
const server=await createServer({server:{host:'127.0.0.1',port:5297,strictPort:true},plugins:[{
 name:'synthetic-preview-layout',
 configureServer(vite){vite.middlewares.use('/__preview_layout',async (_req,res)=>{res.setHeader('Content-Type','text/html');res.end(await vite.transformIndexHtml('/__preview_layout','<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><div id="root"></div><script type="module" src="/@id/virtual:preview-layout"></script></body></html>'));});},
 resolveId(id){if(id==='virtual:preview-layout')return '\0virtual:preview-layout';},
 load(id){if(id==='\0virtual:preview-layout')return `
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {Modal} from '/src/components/Modal.tsx';
  import '/src/styles.css'; import '/src/pages/DocumentEditor.css';
  function Fixture(){const [open,setOpen]=React.useState(true);return React.createElement(React.Fragment,null,
   React.createElement('button',{onClick:()=>setOpen(true)},'Open preview'),
   React.createElement(Modal,{open,onClose:()=>setOpen(false),title:'Bill preview - unsaved',subtitle:'Synthetic paper firm: Letter-pad preview: details only. No document numbers are consumed.',size:'xl',className:'editor-preview-modal',headerActions:React.createElement('div',{className:'editor-preview-tabs'},...['Bill','Invoice','Delivery Challan'].map((name,i)=>React.createElement('button',{key:name,'aria-pressed':i===0},name)))},
    React.createElement('iframe',{className:'document-preview-frame',title:'Synthetic PDF preview',srcDoc:'<!doctype html><p>Synthetic document only</p>'})));}
  createRoot(document.getElementById('root')).render(React.createElement(Fixture));
 `;}
}]});
let browser;
try{
 await server.listen();
 browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
 const page=await browser.newPage();page.on('pageerror',error=>console.error(error.message));
 await mkdir('artifacts/preview-layout',{recursive:true});
 for(const viewport of [{width:1366,height:768},{width:1920,height:1080},{width:1024,height:568},{width:390,height:844}]){
  await page.setViewportSize(viewport);
  await page.goto(server.resolvedUrls!.local[0]+'__preview_layout',{waitUntil:'domcontentloaded'});
  await page.getByRole('dialog').waitFor();await page.waitForTimeout(300);
  const bounds=await page.evaluate(()=>{
   const modal=document.querySelector<HTMLElement>('.modal')!,body=modal.querySelector<HTMLElement>('.modal-body')!,frame=modal.querySelector<HTMLIFrameElement>('iframe')!,tabs=modal.querySelector<HTMLElement>('.editor-preview-tabs')!;
   const m=modal.getBoundingClientRect(),f=frame.getBoundingClientRect(),t=tabs.getBoundingClientRect();
   return {modalTop:m.top,modalBottom:m.bottom,frameTop:f.top,frameBottom:f.bottom,frameHeight:f.height,tabsBottom:t.bottom,bodyOverflow:body.scrollHeight-body.clientHeight,tabsInHeader:!!tabs.closest('.modal-head'),tabsInBody:!!body.querySelector('.editor-preview-tabs')};
  });
  console.log(JSON.stringify({viewport,...bounds}));
  assert.equal(bounds.tabsInHeader,true);assert.equal(bounds.tabsInBody,false);
  assert.ok(bounds.frameTop<=190,'Preview controls must not push the document down');
  assert.ok(bounds.frameHeight>=viewport.height-225,'Document must use the remaining viewport height');
  assert.ok(bounds.bodyOverflow<=1,'Preview must not have an outer vertical scrollbar');
  assert.ok(bounds.frameTop>=bounds.tabsBottom && bounds.frameTop-bounds.tabsBottom<=30,'Tabs must sit directly above the document');
  assert.ok(bounds.modalTop>=0&&bounds.modalBottom<=viewport.height&&bounds.frameBottom<=bounds.modalBottom,'All controls and frame fit the viewport');
  await page.screenshot({path:`artifacts/preview-layout/${viewport.width}x${viewport.height}.png`});
  await page.getByRole('button',{name:'Bill',exact:true}).focus();
  await page.keyboard.press('Shift+Tab');assert.equal(await page.getByRole('button',{name:'Close dialog',exact:true}).evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('button',{name:'Bill',exact:true}).evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Escape');await page.getByRole('dialog').waitFor({state:'detached'});
 }
 console.log('PASS: compact preview at desktop, short and mobile sizes; no outer scroll; focus trap and Escape preserved');
}finally{await browser?.close();await server.close();}
