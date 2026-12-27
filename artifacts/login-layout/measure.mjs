import { chromium } from '@playwright/test';
const browser=await chromium.launch({headless:true,channel:"chrome"});
try {
 const page=await browser.newPage({reducedMotion:'reduce'});
 await page.route('**/api/v1/**',route=>{
  const path=new URL(route.request().url()).pathname;
  return route.fulfill({status:path.endsWith('/auth/me')?401:200,contentType:'application/json',body:JSON.stringify(path.endsWith('/installation/status')?{installed:true}:path.endsWith('/auth/status')?{setupRequired:false}:{error:'Not authenticated'})});
 });
 for(const [width,height] of [[1920,875],[1280,583],[1366,768],[1024,600],[390,844],[375,667]]){
  await page.setViewportSize({width,height});await page.goto('http://127.0.0.1:5197/');await page.getByRole('button',{name:'Sign in to your account',exact:true}).waitFor();await page.waitForTimeout(800);
  console.log(JSON.stringify(await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,buttonBottom:document.querySelector('.ut-login-submit').getBoundingClientRect().bottom}))));
 }
}finally{await browser.close();}

