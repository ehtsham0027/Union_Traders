import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {writeFileSync} from 'node:fs';
const browser=await chromium.launch({headless:true,channel:process.env.PLAYWRIGHT_CHANNEL||'chrome'});
const results=[];
try {
 const page=await browser.newPage({reducedMotion:'reduce'});
 for(const [width,height] of [[1920,875],[1280,583],[375,667]]){
  await page.setViewportSize({width,height});
  const response=await page.goto('https://firms.mzpospro.com/',{waitUntil:'networkidle'});
  assert.equal(response.status(),200);
  await page.getByRole('button',{name:'Sign in to your account',exact:true}).waitFor();
  await page.waitForTimeout(1000);
  const measure=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollHeight:document.documentElement.scrollHeight,scrollWidth:document.documentElement.scrollWidth,buttonBottom:document.querySelector('.ut-login-submit').getBoundingClientRect().bottom,footerBottom:document.querySelector('.ut-login-panel-footer').getBoundingClientRect().bottom,css:[...document.querySelectorAll('link[rel="stylesheet"]')].map(x=>x.getAttribute('href'))}));
  assert.ok(measure.css.some(s=>s.includes('index-B0tL_YXQ.css')),'New release CSS served');
  assert.ok(measure.scrollHeight<=height+1,'No vertical page scroll');assert.ok(measure.scrollWidth<=width,'No horizontal page scroll');
  assert.ok(measure.buttonBottom<=height&&measure.footerBottom<=height+1,'Form and footer fit viewport');
  results.push({status:'PASS',...measure});
  await page.screenshot({path:`artifacts/hostinger-login-deployment/live-${width}x${height}.png`});
 }
 const health=await page.request.get('https://firms.mzpospro.com/api/v1/health');assert.equal(health.status(),200);
 const result={status:'PASS',checked_utc:new Date().toISOString(),viewports:results,health:await health.json(),login_submitted:false,uploads_or_business_writes:false};
 writeFileSync('artifacts/hostinger-login-deployment/live-acceptance.json',JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{await browser.close();}
