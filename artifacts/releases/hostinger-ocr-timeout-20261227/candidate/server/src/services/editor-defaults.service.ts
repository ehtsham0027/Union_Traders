import type {Knex} from 'knex';
import {documentPrefixes,previewNumber} from './numbering.service.js';
import {permit,WorkflowError,type Actor} from './workflow-policy.service.js';
import {permitModule,recordModule} from './module-permissions.service.js';

// An explicit allowlist: billing needs formatting, tax and the next display number,
// never saved template configuration or administrative settings.
export async function editorDefaults(db:Knex,actor:Actor,firmId:string,kind:string){
  if(!Object.hasOwn(documentPrefixes,kind))throw new WorkflowError('Choose a document kind.');
  await permitModule(db,actor,recordModule(kind));await permit(db,actor,firmId);
  if(!await db('uts_business_records').where({id:firmId,kind:'firms'}).whereNull('deleted_at').first())throw new WorkflowError('Firm not found.',404);
  const row=await db('uts_firm_settings').where({firm_id:firmId}).first();
  const saved=row?JSON.parse(row.data):{};
  const settings={defaultTaxRate:saved.defaultTaxRate??0,currency:saved.currency??'PKR',decimalPlaces:saved.decimalPlaces??2,timezone:saved.timezone??'Asia/Karachi'};
  const kinds=kind==='quotations'?['quotations']:['bills','invoices','delivery-challans'];
  const numbering=[];
  for(const selected of kinds){
    const sequence=await db('uts_numbering_settings').where({firm_id:firmId,kind:selected}).first()??{prefix:documentPrefixes[selected],suffix:'',padding:6,next_number:1,annual_reset:false};
    numbering.push({kind:selected,nextNumber:await previewNumber(db,firmId,selected,sequence,settings.timezone)});
  }
  return {...settings,numbering};
}
