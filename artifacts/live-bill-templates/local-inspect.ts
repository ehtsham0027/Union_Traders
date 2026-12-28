import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {getDatabase,closeDatabase} from '../../server/src/database/knex.js';
import {readAssetBytes} from '../../server/src/services/document-studio-storage.service.js';
import {assetIds} from '../../server/src/services/document-studio-library.service.js';
const output=resolve('../artifacts/live-bill-templates');await mkdir(output,{recursive:true});
try{
 const db=await getDatabase();
 const firms=await db('uts_business_records').where({kind:'firms'}).whereNull('deleted_at');
 const bundle:any={firms:[]};
 for(const firm of firms){
  const assignment=await db('uts_document_template_assignments').where({owner_firm_id:firm.id,document_kind:'bills'}).first();
  if(assignment?.mode!=='custom')throw Error('Local firm does not have an assigned custom bill: '+firm.id);
  const version=await db('uts_document_template_versions').where({id:assignment.version_id}).first();
  if(!version||version.validation_state!=='render-validated')throw Error('Local assigned version is not validated');
  const canonical=JSON.parse(version.canonical_json),layout=canonical.content;
  if(layout.documentKind!=='bills'||layout.page.orientation!=='portrait')throw Error('Expected portrait bill');
  const assets=await db('uts_document_template_assets').whereIn('id',assetIds(layout));
  const exported=[];
  for(const asset of assets){
   const bytes=await readAssetBytes(asset);const filename=asset.id+(asset.media_type==='application/pdf'?'.pdf':asset.media_type==='image/png'?'.png':asset.media_type==='font/ttf'?'.ttf':'.jpg');
   await writeFile(resolve(output,filename),bytes,{flag:'wx',mode:0o600});
   exported.push({id:asset.id,role:asset.role,mediaType:asset.media_type,sha256:asset.sha256,bytes:asset.byte_count,file:filename});
  }
  bundle.firms.push({localFirmId:firm.id,name:JSON.parse(firm.data).name,layout,assets:exported,localVersionId:version.id,localVersionSha256:version.sha256});
 }
 await writeFile(resolve(output,'local-template-bundle.json'),JSON.stringify(bundle,null,2)+'\n',{flag:'wx',mode:0o600});
 console.log(JSON.stringify(bundle.firms.map((f:any)=>({firm:f.name,id:f.localFirmId,template:f.layout.name,schema:f.layout.schemaVersion,assets:f.assets.length})),null,2));
}finally{await closeDatabase();}
