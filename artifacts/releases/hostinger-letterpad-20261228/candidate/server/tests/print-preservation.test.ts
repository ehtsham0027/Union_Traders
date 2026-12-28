import assert from 'node:assert/strict';
import {test} from 'node:test';
import {randomBytes,randomUUID,createCipheriv} from 'node:crypto';
import {mkdtemp,rm,mkdir,writeFile,readFile,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {gzipSync} from 'node:zlib';
import mysql from 'mysql2/promise';
import {PNG} from 'pngjs';
import {syntheticLayout,kinds,type PrintKind} from '../src/shared/document-studio/index.js';
import {pdfText} from './pdf-text.js';

test('H1/H2/H3 and HIST backend: real publication, atomic capture, immutable PDFs and recovery',async t=>{
  const directory=await mkdtemp(join(tmpdir(),'uts-print-')),databaseName=`uts_print_test_${randomBytes(6).toString('hex')}`,restoreName=databaseName+'_restore';
  const credentials={host:process.env.AUTH_TEST_MYSQL_HOST||'localhost',port:Number(process.env.AUTH_TEST_MYSQL_PORT||3306),user:process.env.AUTH_TEST_MYSQL_USER||'root',password:process.env.AUTH_TEST_MYSQL_PASSWORD||'',database:databaseName};
  Object.assign(process.env,{NODE_ENV:'test',PRIVATE_DATA_DIR:directory,PUBLIC_WEB_ROOT:'',APP_ENCRYPTION_KEY:randomBytes(32).toString('hex'),INSTALLATION_SECRET:randomBytes(32).toString('hex')});
  const adminConnection=await mysql.createConnection({...credentials,database:undefined});let server:import('node:http').Server|undefined;const database=await import('../src/database/knex.js');
  try{
    await adminConnection.query(`CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4`);await (await import('../src/services/installation.service.js')).installApplication(credentials);const db=await database.getDatabase();
    const {app}=await import('../src/app.js');server=app.listen(0,'127.0.0.1');await new Promise<void>(r=>server!.once('listening',r));const address=server.address();assert.ok(address&&typeof address!=='string');const base=`http://127.0.0.1:${address.port}/api/v1/`;
    async function request(path:string,cookie='',method='GET',body?:unknown,headers:Record<string,string>={}){const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{}),...headers},...(body===undefined?{}:{body:Buffer.isBuffer(body)?new Uint8Array(body):JSON.stringify(body)})});const bytes=Buffer.from(await response.arrayBuffer());let data:any;try{data=JSON.parse(bytes.toString());}catch{data=null;}return {status:response.status,data,bytes,headers:response.headers,cookie:response.headers.get('set-cookie')?.split(';')[0]||''};}
    const setup=await request('auth/setup','','POST',{name:'Print Admin',email:'print@example.test',password:'Print-test-password-123'},{'X-Installation-Key':process.env.INSTALLATION_SECRET!});assert.equal(setup.status,201);const cookie=setup.cookie;
    const business=(path:string,method='GET',body?:unknown,c=cookie,headers:Record<string,string>={})=>request('business/'+path,c,method,body,headers);
    const studio=(path:string,method='GET',body?:unknown,c=cookie,headers:Record<string,string>={})=>business('document-studio/'+path,method,body,c,headers);
    const actor=await db('uts_users').where({email:'print@example.test'}).first();const firm=(await business('records/firms','POST',{name:'Synthetic Print Firm',address:'Synthetic address'})).data.record;
    const other=(await business('records/firms','POST',{name:'Synthetic Other Firm'})).data.record;
    const payload=(owner=firm)=>({clientRequestId:randomUUID(),firmId:owner.id,firm:owner.name,customer:'Synthetic saved buyer',date:'2026-12-13',po:'',items:[{description:'Approved snapshot work',quantity:'2',price:'10.00',tax:'2.00'}],remarks:'Approved snapshot remarks'});
    const {DocumentStudioLibrary}=await import('../src/services/document-studio-library.service.js'),library=new DocumentStudioLibrary(db);
    const contextService=await import('../src/services/print-context.service.js'),artifact=await import('../src/services/pdf-artifact.service.js');
    const {renderPrintContext}=await import('../src/services/print-dispatcher.service.js');const {savedDocumentPdf}=await import('../src/services/document-print.service.js');
    const {byteHash,assetPath}=await import('../src/services/document-studio-storage.service.js');const foundation=await import('../src/services/print-revision-foundation.service.js');
    const head=(id:string)=>db('uts_document_print_heads').where({document_id:id}).first();
    const history=(id:string)=>studio(`documents/${id}/print-history`);
    const pdf=(id:string,extra='',c=cookie)=>business(`documents/pdf?ids=${id}&inline=true${extra}`,'GET',undefined,c);
    const snapshots=(transactionId:string)=>db('uts_document_print_snapshots').whereIn('document_id',db('uts_transaction_documents').where({transaction_id:transactionId}).select('document_id')).orderBy('document_kind');
    const versions:Record<string,any>={},templates:Record<string,any>={};let saved:any,quote:any,originalBytes:Buffer=Buffer.alloc(0),originalId='',version2:any,logoId='',futureBillId='';
    const pngImage=new PNG({width:12,height:8});pngImage.data.fill(190);const png=PNG.sync.write(pngImage);
    const settings=async()=> (await business(`settings/${firm.id}`)).data.settings;
    const setSettings=async(value:any)=>{assert.equal((await business(`settings/${firm.id}`,'PUT',value)).status,200);};
    await t.test('Standard/Compact/Letterhead retain the original built-in PDF output',async()=>{
      const {renderPdf}=await import('../src/services/pdf.service.js');
      for(const [index,layout] of ['standard','compact','letterhead'].entries()){
        const s=await settings();s.templates.bills={layout,fontFamily:['Helvetica','Times-Roman','Courier'][index],header:'Synthetic built-in header',footer:'Synthetic built-in terms'};await setSettings(s);
        const created=await business('records/bills','POST',payload());assert.equal(created.status,201,JSON.stringify(created.data));
        const h=await head(created.data.record.id),before=await db('uts_document_pdf_artifacts').where({snapshot_id:h.original_snapshot_id}).first();assert.equal(before.state,'pending');assert.equal(h.original_snapshot_id,h.latest_snapshot_id);
        const rendered=await pdf(created.data.record.id);assert.equal(rendered.status,200,JSON.stringify(rendered.data));
        const prior=await renderPdf([{kind:'bills',data:created.data.record,firm,settings:s}]);assert.equal(pdfText(prior),pdfText(rendered.bytes));
        const c=await contextService.loadPrintContext(db,h.original_snapshot_id);assert.equal(c.rendering.mode,'legacy');assert.equal(c.rendering.mode==='legacy'&&c.rendering.builtinLayoutId,layout);
        if(process.env.STUDIO_SAMPLE_OUTPUT){await mkdir(process.env.STUDIO_SAMPLE_OUTPUT,{recursive:true});await writeFile(join(process.env.STUDIO_SAMPLE_OUTPUT,`${layout}-baseline-original.pdf`),prior);await writeFile(join(process.env.STUDIO_SAMPLE_OUTPUT,`${layout}-baseline-preserved.pdf`),rendered.bytes);}
      }
    });
    await t.test('real authoritative publication validates all four kinds and activates only explicit operational versions',async()=>{
      const uploaded=await studio('assets','POST',png,cookie,{'Content-Type':'image/png','X-Firm-Id':firm.id,'X-Asset-Role':'image'});assert.equal(uploaded.status,201);logoId=uploaded.data.id;
      for(const kind of kinds){
        const layout=syntheticLayout(kind);layout.body.unshift({id:'version-marker',type:'text',text:`CUSTOM-${kind}-V1`});layout.body.push({id:'private-image',type:'image',source:{type:'asset',assetId:logoId},width:30,height:20,fit:'contain'});
        const created=await studio('templates','POST',{firmId:firm.id,layout});assert.equal(created.status,201);templates[kind]=created.data;
        const publish=()=>studio(`templates/${created.data.id}/publish`,'POST',{expectedRevision:1,reason:'Synthetic rendering acceptance'},cookie,{'Idempotency-Key':`publish-${kind}-version-key`});
        const attempts=kind==='bills'?await Promise.all([publish(),publish()]):[await publish()],published=attempts[0];assert.ok(attempts.every(a=>a.status===201),JSON.stringify(attempts.map(a=>a.data)));assert.ok(attempts.every(a=>a.data.id===published.data.id));assert.equal((await db('uts_document_template_versions').where({template_id:created.data.id})).length,1,'concurrent keyed publication creates one operational version');assert.equal(published.data.validationState,'render-validated');versions[kind]=published.data;
        assert.equal((await db('uts_document_template_assignments').where({owner_firm_id:firm.id,document_kind:kind})).length,0,'publication never moves assignment');
        assert.equal((await studio(`assignments/${firm.id}/${kind}`,'PUT',{mode:'custom',expectedRevision:0,publishedVersionId:published.data.id,reason:'Explicit synthetic activation'})).status,200);
        const retried=await studio(`templates/${created.data.id}/publish`,'POST',{expectedRevision:1,reason:'Synthetic rendering acceptance'},cookie,{'Idempotency-Key':`publish-${kind}-version-key`});assert.deepEqual(retried.data,published.data);
      }
      const capabilities=(await studio('capabilities')).data;assert.equal(capabilities.publication,true);assert.equal(capabilities.customAssignmentActivation,true);
    });
    await t.test('atomic exactly-three first saves, independent quotation capture and commercial idempotency',async()=>{
      const input={...payload(),clientRequestId:'print-transaction-key-0001'};const created=await business('records/bills','POST',input);assert.equal(created.status,201,JSON.stringify(created.data));saved=created.data.record;
      const first=await snapshots(saved.transactionId);assert.equal(first.length,3);const headIds=[];
      for(const snapshot of first){const h=await head(snapshot.document_id);headIds.push(h.original_snapshot_id);assert.equal(h.original_snapshot_id,h.latest_snapshot_id);assert.equal(h.revision,1);const context=await contextService.loadPrintContext(db,snapshot.id);assert.equal(context.provenance.captureKind,'first-save');assert.equal(context.rendering.mode,'custom');assert.equal(context.rendering.mode==='custom'&&context.rendering.publishedVersionId,versions[snapshot.document_kind].id);assert.equal(context.totals.grandTotal,'22.00');assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:snapshot.id}).first()).state,'pending');}
      const retry=await business('records/bills','POST',input);assert.equal(retry.data.record.id,saved.id);assert.deepEqual((await snapshots(saved.transactionId)).map(s=>s.id).sort(),headIds.sort());
      const quoted=await business('records/quotations','POST',{...payload(),clientRequestId:'print-quotation-key-0001'});assert.equal(quoted.status,201);quote=quoted.data.record;const qHead=await head(quote.id);assert.equal(qHead.revision,1);assert.equal((await business('records/quotations','POST',{...payload(),clientRequestId:'print-quotation-key-0001'})).data.record.id,quote.id);assert.deepEqual(await head(quote.id),qHead);
      const converted=await business(`quotations/${quote.id}/convert`,'POST',{clientRequestId:randomUUID()});assert.equal(converted.status,201,JSON.stringify(converted.data));assert.equal((await snapshots(converted.data.record.transactionId)).length,3);assert.deepEqual(await head(quote.id),qHead,'conversion preserves quote original');
      const output=await pdf(saved.id);assert.equal(output.status,200,JSON.stringify(output.data));originalBytes=output.bytes;originalId=(await head(saved.id)).original_snapshot_id;assert.ok(pdfText(originalBytes).includes('CUSTOM-bills-V1'));
      const dc=await pdf(saved.deliveryChallanId);assert.equal(dc.status,200);assert.ok(!pdfText(dc.bytes).includes('PKR'),'DC stays financially hidden');
    });
    await t.test('new version and assignment never rebind an old pending or ready document',async()=>{
      const template=(await studio(`templates/${templates.bills.id}`)).data,layout=template.layout;layout.body.find((b:any)=>b.id==='version-marker').text='CUSTOM-bills-V2';
      assert.equal((await studio(`templates/${template.id}/draft`,'PUT',{expectedRevision:1,layout})).status,200);
      const published=await studio(`templates/${template.id}/publish`,'POST',{expectedRevision:2,reason:'New independent version'});assert.equal(published.status,201);version2=published.data;
      assert.equal((await studio(`assignments/${firm.id}/bills`,'PUT',{mode:'custom',expectedRevision:1,publishedVersionId:version2.id,reason:'New saves only'})).status,200);
      assert.deepEqual((await pdf(saved.id)).bytes,originalBytes);
      const invoice=await pdf(saved.invoiceId);assert.equal(invoice.status,200);assert.ok(pdfText(invoice.bytes).includes('CUSTOM-invoices-V1'));
      const created=await business('records/bills','POST',payload());assert.equal(created.status,201);futureBillId=created.data.record.id;const c=await contextService.loadPrintContext(db,(await head(created.data.record.id)).original_snapshot_id);assert.equal(c.rendering.mode==='custom'&&c.rendering.publishedVersionId,version2.id);
      const combined=await business(`documents/pdf?ids=${saved.id},${saved.invoiceId},${saved.deliveryChallanId}&inline=true`);assert.equal(combined.status,200);assert.ok(pdfText(combined.bytes).includes('CUSTOM-bills-V1'));assert.deepEqual((await pdf(saved.id)).bytes,originalBytes);
    });
    await t.test('ordinary transaction and presentation edits inherit pinned branding/configuration and original pointer',async()=>{
      const s=await settings();s.decimalPlaces=0;s.templates.bills.footer='Changed live footer';await setSettings(s);assert.equal((await business(`records/${firm.id}`,'PATCH',{name:'Changed live firm',address:'Changed live address',logoDataUrl:`data:image/png;base64,${png.toString('base64')}`})).status,200);
      const edited=await business(`records/${saved.id}`,'PATCH',{...payload(),version:1,customer:'Explicitly edited buyer',items:[{description:'Explicitly edited approved work',quantity:'1',price:'11.00',tax:'1.00'}]});assert.equal(edited.status,200,JSON.stringify(edited.data));
      for(const row of await snapshots(saved.transactionId)){const c=await contextService.loadPrintContext(db,row.id);if(row.print_revision===2){assert.equal(c.firm.name,'Synthetic Print Firm');assert.equal(c.format.currency,'PKR');assert.equal(c.totals.grandTotal,'12.00');assert.equal(c.customer.name,'Explicitly edited buyer');}}
      const h=await head(saved.id);assert.equal(h.revision,2);assert.equal(h.original_snapshot_id,originalId);
      assert.equal((await business(`records/${saved.id}/presentation`,'PATCH',{number:'PRINT-PRESENTATION-001',remarks:'Explicit presentation revision'})).status,200);
      assert.equal((await head(saved.id)).revision,3);assert.equal((await head(saved.id)).original_snapshot_id,originalId);
      assert.deepEqual((await pdf(saved.id,'&selection=original')).bytes,originalBytes);const latest=await pdf(saved.id);assert.equal(latest.status,200);const text=pdfText(latest.bytes);assert.ok(text.includes('CUSTOM-bills-V1')&&text.includes('Explicit presentation revision')&&text.includes('PKR')&&!text.includes('Changed live firm'));
      assert.deepEqual((await studio(`documents/${saved.id}/print-revisions/1/pdf?inline=true`)).bytes,originalBytes);assert.deepEqual((await studio(`documents/${saved.id}/pdf?selection=original&inline=true`)).bytes,originalBytes);
      const exactIds=[originalId,(await head(saved.invoiceId)).latest_snapshot_id];
      assert.equal((await business(`documents/pdf?ids=${saved.id},${saved.invoiceId}&snapshotIds=${exactIds.join(',')}&inline=true`)).status,200);
      assert.equal((await business(`documents/pdf?ids=${saved.id},${saved.invoiceId}&snapshotId=${originalId}&inline=true`)).status,422);
      assert.equal((await pdf(saved.id,`&selection=original&snapshotId=${(await head(saved.id)).latest_snapshot_id}`)).status,409);
      const editedPreview=await business(`editor/preview?kind=bills&documentId=${saved.id}`,'POST',{...payload(),customer:'Unsaved edited buyer',items:[{description:'Unsaved edit',quantity:'1',price:'99.00',tax:'0.00'}]});assert.equal(editedPreview.status,200);assert.ok(pdfText(editedPreview.bytes).includes('CUSTOM-bills-V1'));assert.ok(pdfText(editedPreview.bytes).includes('Synthetic Print Firm'));assert.ok(!pdfText(editedPreview.bytes).includes('Changed live firm'));
    });
    await t.test('inconsistent saved financial projections fail rather than being silently repaired',async()=>{
      const record=await db('uts_business_records').where({id:saved.id}).first(),original=record.data,before=await head(saved.id),data=JSON.parse(original);data.amount='999.00';await db('uts_business_records').where({id:saved.id}).update({data:JSON.stringify(data)});
      try{const result=await business(`records/${saved.id}/presentation`,'PATCH',{remarks:'Attempted edit on inconsistent source'});assert.equal(result.status,422);assert.deepEqual(await head(saved.id),before);assert.equal(JSON.parse((await db('uts_business_records').where({id:saved.id}).first()).data).amount,'999.00','application did not repair financial values');}finally{await db('uts_business_records').where({id:saved.id}).update({data:original});}
    });
    await t.test('snapshot and pending-row failures roll back documents, numbers and every capture atomically',async()=>{
      const tables=['uts_transactions','uts_business_records','uts_document_numbers','uts_document_print_heads','uts_document_print_snapshots','uts_document_pdf_artifacts'];
      for(const [table,condition] of [['uts_document_print_snapshots',"IF NEW.document_kind = 'invoices' THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic snapshot failure'; END IF;"],['uts_document_pdf_artifacts',"SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Synthetic pending failure';"]]){
        const before=await Promise.all(tables.map(name=>db(name).count({n:'*'}).first()));await db.raw(`CREATE TRIGGER uts_print_test_failure BEFORE INSERT ON ${table} FOR EACH ROW BEGIN ${condition} END`);
        try{assert.equal((await business('records/bills','POST',payload())).status,500);}finally{await db.raw('DROP TRIGGER uts_print_test_failure');}
        assert.deepEqual(await Promise.all(tables.map(name=>db(name).count({n:'*'}).first())),before);
      }
    });
    await t.test('publication detects draft changes after actual validation starts and rejects impossible geometry',async()=>{
      const created=await library.create(actor,firm.id,syntheticLayout());const pending=library.publish(actor,created.id,1,'Concurrent publication');
      let started=false;for(let i=0;i<100;i++){if(await db('uts_audit_events').where({event_type:'studio.publication_validation_started',summary:`studio.publication_validation_started: ${created.id}`}).first()){started=true;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(started);
      const changed=syntheticLayout();changed.name='Changed while rendering';await library.save(actor,created.id,1,changed);await assert.rejects(()=>pending,{status:409});assert.equal((await db('uts_document_template_versions').where({template_id:created.id})).length,0);
      const impossible=syntheticLayout();impossible.body.push({id:'unplaceable-row',type:'row',columns:[{width:1,blocks:[{id:'huge-text',type:'text',text:'line\n'.repeat(700)}]}]});const bad=await library.create(actor,firm.id,impossible);await assert.rejects(()=>library.publish(actor,bad.id,1,'Impossible geometry'),(error:any)=>error.status===422&&Object.keys(error.fields).length>0);
      const dc=await library.create(actor,firm.id,syntheticLayout('delivery-challans')),preferences=await settings(),policyRace=library.publish(actor,dc.id,1,'Policy race');
      let observed=false;for(let i=0;i<100;i++){if(await db('uts_audit_events').where({event_type:'studio.publication_validation_started',summary:`studio.publication_validation_started: ${dc.id}`}).first()){observed=true;break;}await new Promise(r=>setTimeout(r,20));}assert.ok(observed);
      try{await setSettings({...preferences,templates:{...preferences.templates,'delivery-challans':{showPrice:true}}});await assert.rejects(()=>policyRace,{status:409});}finally{await setSettings(preferences);}
    });
    await t.test('assignment-set and settings/firm locks serialize with atomic first-save capture',async()=>{
      const copied=await library.copy(actor,templates.bills.id,other.id,'Other firm custom');const published=await library.publish(actor,copied.id,1,'Other firm validation');
      const [assigned,created]=await Promise.all([library.assign(actor,other.id,'bills',{mode:'custom',expectedRevision:0,publishedVersionId:published.id,reason:'Race first save'}),business('records/bills','POST',payload(other))]);assert.equal(assigned.mode,'custom');assert.equal(created.status,201);
      const rows=await snapshots(created.data.record.transactionId);assert.equal(rows.length,3);assert.ok(rows.every(r=>r.assignment_provenance===rows[0].assignment_provenance));
      const b=rows.find(r=>r.document_kind==='bills')!,c=await contextService.loadPrintContext(db,b.id),assignment=JSON.parse(b.assignment_provenance).find((r:any)=>r.document_kind==='bills');assert.equal(c.rendering.mode,assignment?.mode??'legacy');
      const raced=await Promise.all([business(`records/${other.id}`,'PATCH',{name:'Raced firm name',address:'Raced firm address'}),business('records/bills','POST',payload(other))]);assert.equal(raced[0].status,200);assert.equal(raced[1].status,201);
      const contexts=await Promise.all((await snapshots(raced[1].data.record.transactionId)).map(r=>contextService.loadPrintContext(db,r.id)));assert.ok(contexts.every(c=>c.firm.name===contexts[0].firm.name&&c.firm.address===contexts[0].firm.address));
      const preferences=(await business(`settings/${other.id}`)).data.settings;
      const [updated,concurrent]=await Promise.all([business(`settings/${other.id}`,'PUT',{...preferences,decimalPlaces:0}),business('records/bills','POST',payload(other))]);assert.equal(updated.status,200);assert.equal(concurrent.status,201);
      const captures=await Promise.all((await snapshots(concurrent.data.record.transactionId)).map(r=>contextService.loadPrintContext(db,r.id)));assert.ok(captures.every(c=>c.format.currency===captures[0].format.currency));assert.equal(captures[0].format.currency,'PKR');assert.ok([0,2].includes(captures[0].format.moneyPlaces));
    });
    await t.test('concurrent materialization uses one durable attempt and returns identical ready bytes',async()=>{
      const sid=(await head(quote.id)).original_snapshot_id;const result=await Promise.all([artifact.materializeArtifact(db,sid,actor),artifact.materializeArtifact(db,sid,actor)]);assert.ok(result.some(r=>r.state==='ready'));assert.ok(result.some(r=>r.state==='pending'));
      assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).first()).attempt_count,1);const ready=await artifact.materializeArtifact(db,sid,actor);assert.equal(ready.state,'ready');if(ready.state==='ready')assert.deepEqual((await pdf(quote.id)).bytes,ready.bytes);
    });
    await t.test('expired leases, stale fencing and interrupted promotion never replace the winning artifact',async()=>{
      const created=await business('records/quotations','POST',payload()),id=created.data.record.id,sid=(await head(id)).original_snapshot_id;
      const first=await artifact.claimArtifact(db,sid);assert.equal(first.state,'claimed');if(first.state!=='claimed')return;
      const rendered=await renderPrintContext(db,await contextService.loadPrintContext(db,sid));const oldStored=await artifact.storeArtifact(sid,first.token,rendered.bytes); // crash after promotion, before ready
      await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).update({lease_expires_at:new Date(Date.now()-1000)});
      const next=await artifact.claimArtifact(db,sid);assert.equal(next.state,'claimed');if(next.state!=='claimed')return;
      assert.equal(await artifact.commitArtifact(db,first.row.id,first.token,oldStored,rendered.pages),0);
      const nextStored=await artifact.storeArtifact(sid,next.token,rendered.bytes);assert.equal(await artifact.commitArtifact(db,next.row.id,next.token,nextStored,rendered.pages),1);
      assert.notEqual(oldStored.storage_key,nextStored.storage_key);assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).first()).storage_key,nextStored.storage_key);
      assert.deepEqual((await pdf(id)).bytes,rendered.bytes);assert.equal((await head(id)).revision,1);assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).first()).attempt_count,2);
      await assert.rejects(()=>artifact.storeArtifact(sid,next.token,rendered.bytes),'exclusive promotion must not replace existing ready bytes');
    });
    await t.test('storage failure and missing dependencies are durable; explicit retry never repeats commercial save',async()=>{
      const created=await business('records/quotations','POST',payload()),id=created.data.record.id,sid=(await head(id)).original_snapshot_id;
      await mkdir(join(directory,'studio-pdfs'),{recursive:true});const collision=join(directory,'studio-pdfs',sid);await writeFile(collision,'Synthetic storage obstruction');
      await assert.rejects(()=>artifact.materializeArtifact(db,sid,actor));assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).first()).state,'failed');assert.equal((await pdf(id)).status,422);
      await unlink(collision);const retry=await studio(`documents/${id}/materialize`,'POST',{retry:true});assert.equal(retry.status,200,JSON.stringify(retry.data));assert.equal((await head(id)).revision,1);assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid}).first()).attempt_count,2);
      const another=await business('records/quotations','POST',payload()),sid2=(await head(another.data.record.id)).original_snapshot_id,asset=await db('uts_document_template_assets').where({id:logoId}).first(),path=assetPath(asset.storage_key),bytes=await readFile(path);await unlink(path);
      try{await assert.rejects(()=>artifact.materializeArtifact(db,sid2,actor));assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:sid2}).first()).state,'failed');}finally{await writeFile(path,bytes,{flag:'wx'});}
      assert.equal((await studio(`documents/${another.data.record.id}/materialize`,'POST',{retry:true})).status,200);assert.equal((await head(another.data.record.id)).revision,1);
      const unsupported=await business('records/quotations','POST',payload()),unsupportedSid=(await head(unsupported.data.record.id)).original_snapshot_id;
      await db('uts_document_pdf_artifacts').where({snapshot_id:unsupportedSid}).update({engine_version:'unsupported-engine-test'});await assert.rejects(()=>artifact.materializeArtifact(db,unsupportedSid,actor),{status:422});assert.equal((await db('uts_document_pdf_artifacts').where({snapshot_id:unsupportedSid}).first()).state,'failed');
      await db('uts_document_pdf_artifacts').where({snapshot_id:unsupportedSid}).update({engine_version:'studio-pdfkit-v1'});assert.equal((await studio(`documents/${unsupported.data.record.id}/materialize`,'POST',{retry:true})).status,200);
    });
    await t.test('ready bytes are immutable after renderer/template changes and corruption never triggers regeneration',async()=>{
      const row=await db('uts_document_pdf_artifacts').where({snapshot_id:originalId}).first(),path=artifact.artifactPath(row.storage_key),bytes=await readFile(path),attempts=row.attempt_count;
      await writeFile(path,'Synthetic corruption');try{assert.equal((await pdf(saved.id,'&selection=original')).status,409);assert.equal((await db('uts_document_pdf_artifacts').where({id:row.id}).first()).state,'ready');assert.equal((await db('uts_document_pdf_artifacts').where({id:row.id}).first()).attempt_count,attempts);}finally{await writeFile(path,bytes);}
      await unlink(path);try{assert.equal((await pdf(saved.id,'&selection=original')).status,409);}finally{await writeFile(path,bytes,{flag:'wx'});}
      await db('uts_document_pdf_artifacts').where({id:row.id}).update({engine_version:'future-engine-test'});assert.deepEqual((await pdf(saved.id,'&selection=original')).bytes,originalBytes);await db('uts_document_pdf_artifacts').where({id:row.id}).update({engine_version:row.engine_version});
      assert.equal((await studio(`assets/${logoId}`,'DELETE')).status,409);
    });
    await t.test('retention, restoration and cross-firm current authorization protect history and direct snapshot IDs',async()=>{
      const before=await history(saved.id);assert.equal(before.status,200);assert.equal(before.data.originalSnapshotId,originalId);
      assert.equal((await business(`records/${saved.id}`,'DELETE')).status,200);assert.equal((await business(`records/${saved.id}/permanent`,'DELETE')).status,409);assert.equal((await business(`records/${saved.id}/restore`,'POST')).status,200);assert.deepEqual((await history(saved.id)).data,before.data);assert.deepEqual((await pdf(saved.id,'&selection=original')).bytes,originalBytes);
      assert.equal((await business('users','POST',{name:'Other Reader',email:'other-reader-print@example.test',password:'Reader-print-password-123',role:'employee',active:true,firms:[{firmId:other.id,permissions:['read','print']}]})).status,201);const reader=(await request('auth/login','','POST',{email:'other-reader-print@example.test',password:'Reader-print-password-123'})).cookie;
      assert.equal((await pdf(saved.id,'',reader)).status,403);assert.equal((await studio(`documents/${saved.id}/print-history`,'GET',undefined,reader)).status,403);assert.equal((await studio(`documents/${saved.id}/materialize`,'POST',{snapshotId:originalId},reader)).status,403);
      assert.equal((await pdf(quote.id,`&snapshotId=${originalId}`)).status,404);assert.equal((await pdf(saved.id,'','')).status,401);
    });
    await t.test('explicit backend reapplication/baseline foundations preserve values and never invent an original',async()=>{
      const rev=(await head(saved.id)).revision;await assert.rejects(()=>foundation.previewReapplication(db,actor,saved.id,version2.id,rev,''),{status:422});
      const plan=await foundation.previewReapplication(db,actor,saved.id,version2.id,rev,'Explicit tested reapplication');await assert.rejects(()=>foundation.applyExplicitReapplication(db,actor,saved.id,version2.id,rev,'Explicit tested reapplication',plan.confirmationHash,false),{status:422});
      await assert.rejects(()=>foundation.applyExplicitReapplication(db,actor,saved.id,version2.id,rev,'Changed reason',plan.confirmationHash,true),{status:409});
      const applied=await foundation.applyExplicitReapplication(db,actor,saved.id,version2.id,rev,'Explicit tested reapplication',plan.confirmationHash,true);assert.equal(applied.printRevision,rev+1);assert.equal((await head(saved.id)).original_snapshot_id,originalId);assert.deepEqual((await pdf(saved.id,'&selection=original')).bytes,originalBytes);assert.ok(pdfText((await pdf(saved.id)).bytes).includes('CUSTOM-bills-V2'));
      const id=randomUUID(),data={...payload(),items:[{description:'Synthetic pre-Studio quote',quantity:'1',price:'10.00',tax:'0.00',lineTotal:'10.00'}],number:'PRE-STUDIO-TEST',status:'Draft',subtotal:'10.00',taxTotal:'0.00',amount:'10.00'};
      await db('uts_business_records').insert({id,kind:'quotations',data:JSON.stringify(data)});await db('uts_quotations').insert({id,firm_id:firm.id,number:data.number,date:data.date,grand_total:'10.00'});await db('uts_quotation_lines').insert({quotation_id:id,position:0,description:data.items[0].description,quantity:'1',unit_price:'10.00',tax_amount:'0.00'});const [recordId]=await db('uts_record_versions').insert({record_id:id,version:1,snapshot:JSON.stringify(data),actor_id:actor.id,action:'prior-testing-fixture'});
      const compatible=await pdf(id);assert.equal(compatible.status,200);assert.equal(compatible.headers.get('X-Print-Preservation'),'compatibility-appearance-unknown');assert.equal((await pdf(id,'&selection=original')).status,409);assert.equal(await head(id),undefined);
      await assert.rejects(()=>foundation.captureExplicitBaseline(db,actor,id,'stale','Explicit baseline'),{status:409});const baseline=await foundation.captureExplicitBaseline(db,actor,id,String(recordId),'Explicit synthetic baseline');const h=await head(id);assert.equal(h.original_snapshot_id,null);assert.equal(h.baseline_snapshot_id,baseline.snapshotId);const c=await contextService.loadPrintContext(db,baseline.snapshotId);assert.equal(c.provenance.historicalAppearanceUnknown,true);assert.equal(c.provenance.captureKind,'legacy-baseline');assert.equal((await pdf(id,`&selection=original&snapshotId=${baseline.snapshotId}`)).status,409);await assert.rejects(()=>foundation.captureExplicitBaseline(db,actor,id,String(recordId),'Duplicate baseline'),{status:409});
    });
    await t.test('catalogue/customer edits and template archive cannot alter pending or ready preserved output',async()=>{
      const customer=await db('uts_business_records').where({kind:'customers'}).first(),product=await db('uts_business_records').where({kind:'products'}).first();
      assert.equal((await business(`records/${customer.id}`,'PATCH',{name:'Changed catalogue buyer'})).status,200);assert.equal((await business(`records/${product.id}`,'PATCH',{name:'Changed live catalogue work',price:999999})).status,200);
      assert.equal((await studio(`assignments/${firm.id}/bills`,'PUT',{mode:'legacy',expectedRevision:2,reason:'Retain archived history'})).status,200);
      assert.equal((await studio(`templates/${templates.bills.id}/archive`,'POST',{expectedMetadataRevision:1,reason:'Archive without historical rebind'})).status,200);
      assert.deepEqual((await pdf(saved.id,'&selection=original')).bytes,originalBytes);const pendingOutput=await pdf(futureBillId);assert.equal(pendingOutput.status,200);const text=pdfText(pendingOutput.bytes);assert.ok(text.includes('CUSTOM-bills-V2')&&text.includes('Synthetic saved buyer')&&text.includes('Approved snapshot work')&&!text.includes('999,999'));
    });
    await t.test('v4 encrypted recovery preserves contexts, heads, artifacts, bytes and clears restored leases',async()=>{
      const leaseDoc=await business('records/quotations','POST',payload()),leaseSid=(await head(leaseDoc.data.record.id)).original_snapshot_id;await artifact.claimArtifact(db,leaseSid);
      const failedDoc=await business('records/quotations','POST',payload()),failedSid=(await head(failedDoc.data.record.id)).original_snapshot_id;await db('uts_document_pdf_artifacts').where({snapshot_id:failedSid}).update({state:'failed',error_code:'RENDER_FAILED'});
      const {createBackup,readBackup,restoreBackup}=await import('../src/services/backup.service.js');const backup=await createBackup(db),archive=await readBackup(backup.file);assert.equal(archive.format,'uts-full-backup-v4');assert.ok(archive.files.some(f=>f.name.startsWith('studio-pdfs/')));
      await adminConnection.query(`CREATE DATABASE \`${restoreName}\` CHARACTER SET utf8mb4`);const restored=database.createDatabaseClient({...credentials,database:restoreName}),root=join(directory,'restored');
      try{
        await restoreBackup(restored,backup.file,root);
        for(const table of ['uts_document_print_snapshots','uts_document_print_heads','uts_document_print_snapshot_assets'])assert.deepEqual(await restored(table).orderByRaw('1'),await db(table).orderByRaw('1'));
        const lease=await restored('uts_document_pdf_artifacts').where({snapshot_id:leaseSid}).first();assert.equal(lease.state,'pending');assert.equal(lease.lease_token,null);assert.equal(lease.lease_expires_at,null);assert.equal((await restored('uts_document_pdf_artifacts').where({snapshot_id:failedSid}).first()).state,'failed');
        for(const row of await restored('uts_document_pdf_artifacts').where({state:'ready'}))assert.equal(byteHash(await readFile(artifact.artifactPath(row.storage_key,root))),row.pdf_sha256);
        await restored('uts_document_template_assignments').where({owner_firm_id:firm.id}).update({mode:'legacy',version_id:null});
        const {env}=await import('../src/config/env.js'),previous=env.PRIVATE_DATA_DIR;env.PRIVATE_DATA_DIR=root;try{const result=await savedDocumentPdf(restored,actor,saved.id,'print','original');assert.equal(result.state,'ready');if(result.state==='ready')assert.deepEqual(result.bytes,originalBytes);}finally{env.PRIVATE_DATA_DIR=previous;}
      }finally{await restored.destroy();await adminConnection.query(`DROP DATABASE \`${restoreName}\``);}
      // Genuine supported v3 envelope, with a bounded synthetic table/file fixture.
      const old={format:'uts-full-backup-v3',createdAt:new Date().toISOString(),tables:[{name:'uts_v3_fixture',schema:'CREATE TABLE uts_v3_fixture (id INT PRIMARY KEY)',columns:{id:{type:'int'}},rows:[{id:1}]}],files:[]};const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(process.env.APP_ENCRYPTION_KEY!,'hex'),iv),bytes=Buffer.concat([cipher.update(gzipSync(Buffer.from(JSON.stringify(old)))),cipher.final()]),file=join(directory,'v3-fixture.enc');await writeFile(file,JSON.stringify({format:'uts-encrypted-backup-v3',algorithm:'aes-256-gcm',iv:iv.toString('base64'),authTag:cipher.getAuthTag().toString('base64'),ciphertext:bytes.toString('base64')}));assert.equal((await readBackup(file)).format,'uts-full-backup-v3');
      await adminConnection.query(`CREATE DATABASE \`${restoreName}\` CHARACTER SET utf8mb4`);const oldTarget=database.createDatabaseClient({...credentials,database:restoreName});try{await restoreBackup(oldTarget,file,join(directory,'v3-restored'));assert.deepEqual(await oldTarget('uts_v3_fixture'),[{id:1}]);}finally{await oldTarget.destroy();await adminConnection.query(`DROP DATABASE \`${restoreName}\``);}
    });
  }finally{if(server)await new Promise<void>((r,j)=>server!.close(e=>e?j(e):r()));await database.closeDatabase();await adminConnection.query(`DROP DATABASE IF EXISTS \`${restoreName}\``);await adminConnection.query(`DROP DATABASE IF EXISTS \`${databaseName}\``);await adminConnection.end();await rm(directory,{recursive:true,force:true});}
});
