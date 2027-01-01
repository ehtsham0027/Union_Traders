import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {akInvoiceLayout} from '../src/services/ak-invoice-design.service.js';
import {DocumentStudioLibrary} from '../src/services/document-studio-library.service.js';
import {hashTemplate} from '../src/services/document-studio-hash.service.js';
import {getDatabase,closeDatabase} from '../src/database/knex.js';

// Run from server/ so dotenv and relative private paths use the normal server environment.
// Default exports passive layout JSON only.
// --apply publishes and assigns only the explicitly identified A.K. Invoice.
const apply=process.argv.includes('--apply');
const output=fileURLToPath(new URL('../../artifacts/ak-invoice/',import.meta.url));
await mkdir(output,{recursive:true});
const layout=akInvoiceLayout(),hash=hashTemplate(layout).sha256;
await writeFile(resolve(output,'template.json'),JSON.stringify(layout,null,2)+'\n');
if(!apply)console.log(JSON.stringify({applied:false,layout:resolve(output,'template.json'),sha256:hash}));
else try{
 const db=await getDatabase();
 const actor=await db('uts_users').where({role:'super_admin',active:true}).first();
 if(!actor)throw new Error('An active Super Admin is required.');
 const firms=await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at');
 const matches=firms.filter(f=>JSON.parse(f.data).name.replace(/[^a-z0-9]/gi,'').toLowerCase()==='msakassociates');
 if(matches.length!==1)throw new Error('Expected exactly one active M/S A.K. Associates firm.');
 const firm=matches[0],library=new DocumentStudioLibrary(db);
 const prior=await db('uts_document_template_assignments').where({owner_firm_id:firm.id,document_kind:'invoices'}).first();
 const backup=resolve(output,`assignment-before-${Date.now()}.json`);
 await writeFile(backup,JSON.stringify(prior??null,null,2)+'\n',{flag:'wx',mode:0o600});
 const existing=await db('uts_document_templates').where({owner_firm_id:firm.id,document_kind:'invoices',name:layout.name}).whereNull('archived_at').first();
 const templateId=existing?.id??(await library.create(actor,firm.id,layout,randomUUID())).id;
 let detail=await library.get(actor,templateId);
 if(hashTemplate(detail.layout).sha256!==hash){
  const flag=process.argv.indexOf('--expected-draft-hash');
  if(flag<0||process.argv[flag+1]!==hashTemplate(detail.layout).sha256)throw new Error('Existing draft differs. Review it and supply --expected-draft-hash before updating.');
  await library.save(actor,templateId,detail.draftRevision!,layout,randomUUID());
  detail=await library.get(actor,templateId);
 }
 const version=detail.versions.find(v=>v.sha256===hash&&v.validationState==='render-validated')
  ??await library.publish(actor,templateId,detail.draftRevision!,'Reference-inspired A.K. Invoice using supported fields only',randomUUID());
 const preview=await library.previewLayout(actor,firm.id,layout,'short');
 await writeFile(resolve(output,'installed-preview.pdf'),preview.bytes);
 if(prior?.version_id!==version.id||prior?.mode!=='custom')await library.assign(actor,firm.id,'invoices',{
  mode:'custom',expectedRevision:prior?.revision??0,publishedVersionId:version.id,
  reason:'Apply monochrome A4 Invoice to A.K. only; preserve Bill letter-pad settings and saved print history',
 },randomUUID());
 const result={applied:true,firmId:firm.id,templateId,versionId:version.id,sha256:hash,backup,settingsChanged:false};
 await writeFile(resolve(output,'installation.json'),JSON.stringify(result,null,2)+'\n');
 console.log(JSON.stringify(result));
}finally{await closeDatabase();}
