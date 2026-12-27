import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {chromium} from '@playwright/test';
const base='https://firms.mzpospro.com';
const dir='artifacts/hostinger-ocr-release-deployment/';
const release='artifacts/releases/hostinger-ocr-ipc-20261227/release/';
const results=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
async function get(url,expected){const r=await fetch(base+url,{signal:AbortSignal.timeout(30000),redirect:'error'});const b=Buffer.from(await r.arrayBuffer());if(r.status!==expected)throw Error('Unexpected HTTP '+r.status+' at '+url);return {r,b};}
const health=await get('/api/v1/health',200),h=JSON.parse(health.b);if(h.status!=='ok'||h.installed!==true)throw Error('Health/install status failed');results.push({check:'health',status:200,installed:true});
const install=await get('/api/v1/installation/status',200);if(!JSON.parse(install.b).installed)throw Error('Installer unexpectedly unlocked');results.push({check:'installed state',status:200,installed:true});
const auth=await get('/api/v1/auth/status',200);if(JSON.parse(auth.b).setupRequired!==false)throw Error('Existing administrator not recognized');results.push({check:'existing administrator setup complete',status:200,setup_required:false});
for(const p of ['/api/v1/auth/me','/api/v1/business/records?kind=bills','/api/v1/business/documents/pdf?ids=read-only-check','/api/v1/business/reports/financial?type=summary']){await get(p,401);results.push({check:'unauthenticated access denied',path:p,status:401});}
const html=await get('/',200);if(sha(html.b)!==sha(fs.readFileSync(release+'dist/index.html')))throw Error('Served HTML differs from released file');results.push({check:'frontend HTML exact release bytes',status:200});
const htmlText=html.b.toString();const assets=[...htmlText.matchAll(/(?:src|href)="(\/assets\/[^\"]+)"/g)].map(m=>m[1]);
const pdfWorker=fs.readdirSync(release+'dist/assets').find(n=>/^pdf\.worker.*\.mjs$/.test(n));
if(!pdfWorker)throw Error('Missing PDF worker');assets.push('/assets/'+pdfWorker,'/pdfjs-standard/FoxitFixed.pfb','/favicon.svg');
for(const p of [...new Set(assets)]){const response=await get(p,200);if(sha(response.b)!==sha(fs.readFileSync(release+'dist'+p)))throw Error('Static asset differs: '+p);results.push({check:'static/PDF asset hash',path:p,status:200,exact_release_bytes:true});}
const executable='C:/Program Files/Google/Chrome/Application/chrome.exe';
if(!fs.existsSync(executable))throw Error('Installed Chrome not found');
let browser,browserStatus='NOT_RUN';
try{
 browser=await chromium.launch({executablePath:executable,headless:true});
 const context=await browser.newContext({viewport:{width:1440,height:1000}});const page=await context.newPage();
 const pageErrors=[],failedResources=[];
 page.on('pageerror',e=>pageErrors.push(e.message));
 page.on('requestfailed',r=>failedResources.push({path:new URL(r.url()).pathname,error:r.failure()?.errorText}));
 const navigation=await page.goto(base,{waitUntil:'networkidle',timeout:30000});
 if(navigation.status()!==200)throw Error('Browser navigation HTTP '+navigation.status());
 await page.locator('input[type="password"]').waitFor({timeout:15000});
 const signIn=page.getByRole('button',{name:'Sign in to your account',exact:true});
 await signIn.waitFor({state:'visible',timeout:15000});
 if(await signIn.isDisabled())throw Error('Login action disabled after account-status check');
 await page.screenshot({path:dir+'login-page.png',fullPage:true});
 await page.goto(base+'/#/transactions?tab=transactions',{waitUntil:'networkidle',timeout:30000});
 await page.locator('input[type="password"]').waitFor({timeout:10000});
 if(pageErrors.length||failedResources.length)throw Error('Browser resource/JavaScript failure');
 results.push({check:'real Chrome unauthenticated login page and protected-route login guard',password_field:true,sign_in_button:true,page_errors:pageErrors.length,failed_resources:failedResources.length,no_credentials_entered:true});
 browserStatus='PASS';
 await context.close();
}catch(e){browserStatus='NOT_PASSED';results.push({check:'real Chrome browser acceptance',status:'NOT_PASSED',reason:e.message});}
finally{if(browser)await browser.close();}
const output={status:browserStatus==='PASS'?'PASS':'PARTIAL_BROWSER_NOT_PASSED',utc:new Date().toISOString(),base,checks:results,business_mutations:0,ocr_requests:0,login_submission:false,user_reported_authenticated_acceptance:'Login and listed screens work (user confirmation in conversation)'};
fs.writeFileSync(dir+'read-only-acceptance.json',JSON.stringify(output,null,2)+'\n');console.log(JSON.stringify(output));
