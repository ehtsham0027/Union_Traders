import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const dir='artifacts/letterpad-deploy',meta=JSON.parse(fs.readFileSync(dir+'/package.json','utf8'));
const manifest=JSON.parse(fs.readFileSync(meta.package+'.manifest.json','utf8'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const assets=[];
for(const path of ['dist/index.html',...manifest.files.filter(x=>/^dist\/assets\/index-.*\.(js|css)$/.test(x.path)).map(x=>x.path)]){
 const url='https://firms.mzpospro.com'+(path==='dist/index.html'?'/':path.slice(4));
 const response=await fetch(url,{signal:AbortSignal.timeout(20000),headers:{'Cache-Control':'no-cache'}});
 assert.equal(response.status,200,url);const body=Buffer.from(await response.arrayBuffer());
 assert.equal(hash(body),manifest.files.find(f=>f.path===path).sha256,path);
 if(path.endsWith('.js')){
  const script=body.toString('utf8');
  assert.ok(script.includes('Preprinted letter pad')&&script.includes('Plain paper'),'Printing choices are in the served GUI bundle');
  assert.ok(!script.includes('Open Firms')&&!script.includes('Firm profiles'),'Duplicate Firms panel is absent');
 }
 assets.push({path,http:response.status,sha256:hash(body),matches_release:true});
}
const response=await fetch('https://firms.mzpospro.com/api/v1/health',{signal:AbortSignal.timeout(20000)});
assert.equal(response.status,200);const health=await response.json();assert.equal(health.status,'ok');assert.equal(health.installed,true);
const unauthorized=await fetch('https://firms.mzpospro.com/api/v1/business/records?kind=customers',{signal:AbortSignal.timeout(20000)});
assert.equal(unauthorized.status,401,'Unauthenticated business-data access remains denied');
const result={status:'PASS',utc:new Date().toISOString(),assets,health,unauthenticated_business_api:401};
fs.writeFileSync(dir+'/public-verification.json',JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
const raw=JSON.parse(execFileSync('C:/Tools/Hostinger/hostinger.exe',['hosting','nodejs','runtime-logs','firms.mzpospro.com','--period','1h','--limit','300','--no-input','--format','json'],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:30000}));
const build=JSON.parse(fs.readFileSync(dir+'/build-state.json','utf8'));
const entries=(raw.logs||raw.data?.logs||[]).filter(x=>x.timestamp>=build.updated_at).map(x=>{
 const text=typeof x.message==='string'?x.message:JSON.stringify(x.message);
 const classification=/stdio_ready|stdio.*ready|ready.*stdio/i.test(text)?'stdio_ready':/API listening|API running|server started|API started|union-traders-api.*listening/i.test(text)?'api_started':/API error|API request failed/i.test(text)?'generic_api_error':/migration/i.test(text)?'migration_log':/SIGTERM|shutdown/i.test(text)?'shutdown':'other';
 return {timestamp:x.timestamp,level:x.level,classification};
});
const logs={last_deployed_at:raw.last_deployed_at,entries,stdio_ready:entries.some(x=>x.classification==='stdio_ready'),errors:entries.filter(x=>x.level==='ERROR').length};
fs.writeFileSync(dir+'/runtime-summary.json',JSON.stringify(logs,null,2)+'\n');console.log(JSON.stringify(logs));
