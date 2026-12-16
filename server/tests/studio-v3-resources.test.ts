import assert from 'node:assert/strict';
import {test} from 'node:test';
import {PDFDocument} from '@cantoo/pdf-lib';
import {writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {stationeryFixture,mapping,hash} from './studio-v3-fixtures.js';
import {runPdfWorker} from '../src/services/studio-render-runner.service.js';
test('V3 large passive vector backgrounds remain bounded and aggregate overflow is rejected',async()=>{
 const pdf=await PDFDocument.create(),page=pdf.addPage([595.28,841.89]);
 // Real large passive content stream: comments plus visible vector artwork.
 const content=Buffer.concat([Buffer.from('% bounded large stationery\n'.repeat(220000)),Buffer.from('0.1 0.3 0.8 RG 2 w 6 6 583 829 re S\n')]);page.node.set((await import('@cantoo/pdf-lib')).PDFName.of('Contents'),pdf.context.register(pdf.context.stream(content)));
 const large=Buffer.from(await pdf.save({useObjectStreams:false}));assert.ok(large.length>5*1024*1024&&large.length<8*1024*1024);
 const inspected=await runPdfWorker({type:'background-inspect',bytes:large,mediaType:'application/pdf'});assert.equal((inspected.metadata!.pages as unknown[]).length,1);
 const f=await stationeryFixture('bills','A4','portrait',false);f.context.dependencies=f.context.dependencies.filter(d=>!d.role.startsWith('background-'));delete f.images['stationery-pdf'];
 for(const id of ['large-one']){f.images[id]=large;f.context.dependencies.push({identity:id,sha256:hash(large),mediaType:'application/pdf',role:'background-pdf',compatibilityVersion:'1'});}
 f.layout.stationery!.first=mapping('large-one',hash(large),595.28,841.89);f.layout.stationery!.continuation=f.layout.stationery!.final=null;f.context.stationery=structuredClone(f.layout.stationery);
 const positive=await runPdfWorker({type:'custom',...f});assert.ok(positive.bytes.length<20*1024*1024);const parsed=await PDFDocument.load(positive.bytes);assert.equal(parsed.getPageCount(),1);
 const out=resolve(process.env.STUDIO_V3_OUTPUT??'docs/smart-document-studio/samples/phase5b');await mkdir(out,{recursive:true});await writeFile(resolve(out,'large-passive-vector.pdf'),positive.bytes);
 for(const id of ['large-two','large-three']){f.images[id]=large;f.context.dependencies.push({identity:id,sha256:hash(large),mediaType:'application/pdf',role:'background-pdf',compatibilityVersion:'1'});}
 f.layout.stationery!.continuation=mapping('large-two',hash(large),595.28,841.89);f.layout.stationery!.final=mapping('large-three',hash(large),595.28,841.89);f.context.stationery=structuredClone(f.layout.stationery);
 await assert.rejects(()=>runPdfWorker({type:'custom',...f}),{status:422});await writeFile(resolve(out,'large-background-resource-proof.json'),JSON.stringify({result:'PASS',assetBytes:large.length,outputBytes:positive.bytes.length,aggregateRejectedBytes:large.length*3,maxRssKiB:process.resourceUsage().maxRSS,workerOldGenerationMiB:192,workerYoungGenerationMiB:32,timeoutMs:20000,note:'RSS is the peak for this entire isolated test process, including its short-lived workers; this is not host capacity certification.'},null,2));
});
