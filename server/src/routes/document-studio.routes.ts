import {customFieldDefinitions} from '../services/studio-custom-fields.service.js';
import {pdfDisposition} from '../shared/pdf-filename.js';
import express, { Router, type Request, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { getDatabase } from '../database/knex.js';
import { DocumentStudioLibrary, parseLibraryInput } from '../services/document-studio-library.service.js';
import { admin, WorkflowError } from '../services/workflow-policy.service.js';
import { canonicalSerialize } from '../shared/document-studio/canonical.js';
import {materializeRequestSchema} from '../shared/document-studio/api-contract.js';
import {printHistory,authorizedDocument,selectPrintSnapshot,savedDocumentPdf} from '../services/document-print.service.js';
import {materializeArtifact} from '../services/pdf-artifact.service.js';
import {createStudioPlan,getStudioPlan,previewStudioPlan,confirmStudioPlan} from '../services/studio-plan.service.js';
import {fixtureProfileSchema,planRequestSchema,planConfirmSchema,importInspectionSchema,promptRequestSchema,repairPromptRequestSchema,buildTemplatePrompt,buildRepairPrompt,validateTemplate,templateSchema} from '../shared/document-studio/index.js';
import { assignmentRequestSchema, draftSaveRequestSchema, libraryCreateSchema, libraryCopySchema, libraryArchiveSchema, libraryFromVersionSchema, libraryVersionSchema, libraryCapabilities, kindSchema, idSchema, fieldRegistry, generateTemplateJsonSchema } from '../shared/document-studio/index.js';

const router=Router();
const handle=(fn:(req:Request,res:Response,service:DocumentStudioLibrary)=>Promise<void>)=>(req:Request,res:Response,next:NextFunction)=>{
  void getDatabase().then(db=>fn(req,res,new DocumentStudioLibrary(db))).catch(next);
};
const key=(req:Request)=>req.get('Idempotency-Key');
const id=(input:unknown)=>parseLibraryInput(idSchema,input);
router.get('/capabilities',handle(async(_req,res)=>{res.json(libraryCapabilities);}));
router.get(['/documents/:documentId/print-history','/documents/:documentId/print-revisions'],handle(async(req,res)=>{
  res.json(await printHistory(await getDatabase(),res.locals.actor,id(req.params.documentId)));
}));
router.get(['/documents/:documentId/pdf','/documents/:documentId/print-revisions/:revision/pdf'],handle(async(req,res)=>{
  const db=await getDatabase(),documentId=id(req.params.documentId),purpose=req.query.inline==='true'?'print':'export';await authorizedDocument(db,res.locals.actor,documentId,purpose);
  let snapshotId=typeof req.query.snapshotId==='string'?id(req.query.snapshotId):undefined;
  if(req.params.revision){const revision=parseLibraryInput(z.coerce.number().int().positive(),req.params.revision);const snapshot=await db('uts_document_print_snapshots').where({document_id:documentId,print_revision:revision}).first();if(!snapshot)throw new WorkflowError('Print revision not found.',404);snapshotId=snapshot.id;}
  const result=await savedDocumentPdf(db,res.locals.actor,documentId,purpose,String(req.query.selection??'latest'),snapshotId);
  if(result.state==='failed')throw new WorkflowError('PDF generation failed. Explicitly retry materialization after restoring dependencies.',422);
  if(result.state==='pending'){res.setHeader('Retry-After','2');res.status(202).json({state:'pending',snapshotId:result.snapshotId,artifactId:result.artifactId});return;}
  res.setHeader('X-Print-Preservation',result.preservation);res.setHeader('Content-Disposition',pdfDisposition(result.fileName,purpose==='print'));res.type('application/pdf').send(result.bytes);
}));
router.post('/documents/:documentId/materialize',handle(async(req,res)=>{
  const input=parseLibraryInput(materializeRequestSchema,req.body);
  const db=await getDatabase(),documentId=id(req.params.documentId);await authorizedDocument(db,res.locals.actor,documentId,input.purpose);
  const selected=await selectPrintSnapshot(db,documentId,input.selection,input.snapshotId);if(!selected)throw new WorkflowError('This compatibility record has no preserved artifact. No automatic baseline was created.',409);
  const result=await materializeArtifact(db,selected.id,res.locals.actor,input.retry,input.purpose);
  if(result.state==='failed'){res.status(422).json({code:'ARTIFACT_FAILED',error:'PDF generation failed. Restore dependencies and explicitly retry this artifact.',fields:{snapshotId:selected.id,artifactId:result.artifactId}});return;}
  if(result.state==='pending')res.setHeader('Retry-After','2');
  res.status(result.state==='pending'?202:200).json({state:result.state,artifactId:result.artifactId,snapshotId:selected.id});
}));
router.get('/custom-fields',handle(async(req,res)=>{const i=parseLibraryInput(z.strictObject({firmId:idSchema,documentKind:kindSchema,documentId:idSchema.optional()}),req.query);res.json(await customFieldDefinitions(await getDatabase(),res.locals.actor,i.firmId,i.documentKind,i.documentId));}));
router.get('/templates/:id/firm-fields',handle(async(req,res,s)=>{admin(res.locals.actor);res.json(await s.getFirmFields(res.locals.actor,id(req.params.id)));}));
router.put('/templates/:id/firm-fields',handle(async(req,res,s)=>{admin(res.locals.actor);res.json(await s.setFirmFields(res.locals.actor,id(req.params.id),req.body));}));
router.get('/fields',handle(async(_req,res)=>{res.json({fields:fieldRegistry});}));
router.get('/schema',handle(async(req,res)=>{const version=parseLibraryInput(z.coerce.number().pipe(z.union([z.literal(1),z.literal(2),z.literal(3)])).default(1),req.query.version);res.json(generateTemplateJsonSchema(version));}));
router.get('/authoring-context',handle(async(req,res,s)=>{
  admin(res.locals.actor);const q=parseLibraryInput(z.strictObject({firmId:idSchema,documentKind:kindSchema}),req.query);res.json(await s.authoringContext(res.locals.actor,q.firmId,q.documentKind));
}));
router.post('/preview',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(z.strictObject({firmId:idSchema,layout:templateSchema,profile:fixtureProfileSchema.default('short')}),req.body);const result=await s.previewLayout(res.locals.actor,i.firmId,i.layout,i.profile);res.setHeader('X-PDF-Pages',String(result.pages));res.type('application/pdf').send(result.bytes);
}));
router.post('/prompts',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(promptRequestSchema,req.body);await s.authoringContext(res.locals.actor,i.firmId,i.documentKind);res.json({prompt:buildTemplatePrompt(i)});
}));
router.post('/imports/validate',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(importInspectionSchema,req.body),context=await s.authoringContext(res.locals.actor,i.firmId,i.documentKind);
  let candidate;try{candidate=JSON.parse(i.candidateJson);}catch{res.json({success:false,errors:[{code:'INVALID_JSON',path:'$',message:'Enter a plain JSON object.'}]});return;}
  const result=validateTemplate(candidate?.layout??candidate,context.policy);res.json(result);
}));
router.post('/repair-prompts',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(z.strictObject({firmId:idSchema,request:repairPromptRequestSchema}),req.body);await s.authoringContext(res.locals.actor,i.firmId,i.request.documentKind);res.json({prompt:buildRepairPrompt(i.request)});
}));
router.post('/plans',handle(async(req,res)=>{admin(res.locals.actor);res.status(201).json(await createStudioPlan(await getDatabase(),res.locals.actor,parseLibraryInput(planRequestSchema,req.body),key(req)??''));}));
router.get('/plans/:planId',handle(async(req,res)=>{res.json(await getStudioPlan(await getDatabase(),res.locals.actor,id(req.params.planId)));}));
router.post('/plans/:planId/resume',handle(async(req,res)=>{res.json(await getStudioPlan(await getDatabase(),res.locals.actor,id(req.params.planId)));}));
router.get('/plans/:planId/items/:itemId/preview',handle(async(req,res)=>{res.type('application/pdf').send(await previewStudioPlan(await getDatabase(),res.locals.actor,id(req.params.planId),id(req.params.itemId)));}));
router.post('/plans/:planId/confirm',handle(async(req,res)=>{const i=parseLibraryInput(planConfirmSchema,req.body);res.json(await confirmStudioPlan(await getDatabase(),res.locals.actor,id(req.params.planId),i.itemId,i.confirmationToken));}));
router.get('/templates',handle(async(req,res,s)=>{
  const q=parseLibraryInput(z.strictObject({firmId:idSchema,documentKind:kindSchema.optional(),page:z.coerce.number().int().min(1).max(100000).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(25)}),req.query);
  res.json(await s.list(res.locals.actor,q.firmId,q.documentKind,q.page,q.pageSize));
}));
for(const path of ['/templates','/imports'])router.post(path,handle(async(req,res,s)=>{
  admin(res.locals.actor);const input=parseLibraryInput(libraryCreateSchema,req.body);
  res.status(201).json(await s.create(res.locals.actor,input.firmId,input.layout,key(req),input.assetMap,input.assets));
}));
router.get('/templates/:id',handle(async(req,res,s)=>{res.json(await s.get(res.locals.actor,id(req.params.id)));}));
router.put('/templates/:id/draft',handle(async(req,res,s)=>{
  admin(res.locals.actor);const input=parseLibraryInput(draftSaveRequestSchema,req.body);
  res.json(await s.save(res.locals.actor,id(req.params.id),input.expectedRevision,input.layout,key(req)));
}));
router.post('/templates/:id/validate',handle(async(req,res,s)=>{
  admin(res.locals.actor);const input=parseLibraryInput(z.strictObject({expectedRevision:z.number().int().positive()}),req.body);
  res.json(await s.validate(res.locals.actor,id(req.params.id),input.expectedRevision));
}));
router.post('/templates/:id/publish',handle(async(req,res,s)=>{
  admin(res.locals.actor);const input=parseLibraryInput(libraryVersionSchema,req.body);
  res.status(201).json(await s.publish(res.locals.actor,id(req.params.id),input.expectedRevision,input.reason,key(req)));
}));
router.post('/templates/:id/upgrade-v3',handle(async(req,res,s)=>{admin(res.locals.actor);const i=parseLibraryInput(z.strictObject({expectedRevision:z.number().int().positive()}),req.body);res.status(201).json(await s.upgrade(res.locals.actor,id(req.params.id),i.expectedRevision,key(req),3));}));
router.post('/templates/:id/upgrade-v2',handle(async(req,res,s)=>{admin(res.locals.actor);const i=parseLibraryInput(z.strictObject({expectedRevision:z.number().int().positive()}),req.body);res.status(201).json(await s.upgrade(res.locals.actor,id(req.params.id),i.expectedRevision,key(req)));}));
router.post('/templates/:id/draft-from-version',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(libraryFromVersionSchema,req.body);
  res.json(await s.fromVersion(res.locals.actor,id(req.params.id),i.publishedVersionId,i.expectedRevision,key(req)));
}));
router.post('/templates/:id/archive',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(libraryArchiveSchema,req.body);
  res.json(await s.archive(res.locals.actor,id(req.params.id),i.expectedMetadataRevision,i.reason,key(req)));
}));
router.post('/templates/:id/copy',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(libraryCopySchema,req.body);
  res.status(201).json(await s.copy(res.locals.actor,id(req.params.id),i.destinationFirmId,i.name,key(req)));
}));
router.get('/templates/:id/export',handle(async(req,res,s)=>{
  admin(res.locals.actor);res.type('application/json').send(canonicalSerialize(await s.export(res.locals.actor,id(req.params.id))));
}));
router.get('/templates/:id/versions/:versionId/export',handle(async(req,res,s)=>{
  admin(res.locals.actor);res.type('application/json').send(canonicalSerialize(await s.export(res.locals.actor,id(req.params.id),id(req.params.versionId))));
}));
router.get('/assignments',handle(async(req,res,s)=>{
  const i=parseLibraryInput(z.strictObject({firmId:idSchema}),req.query);res.json({assignments:await s.assignments(res.locals.actor,i.firmId)});
}));
router.put('/assignments/:firmId/:kind',handle(async(req,res,s)=>{
  admin(res.locals.actor);const i=parseLibraryInput(assignmentRequestSchema,req.body);
  res.json(await s.assign(res.locals.actor,id(req.params.firmId),parseLibraryInput(kindSchema,req.params.kind),i,key(req)));
}));
// Session authentication already ran in the parent router. Bound body before decoding.
router.post('/assets',(req,res,next)=>{
  try{admin(res.locals.actor);if(!['image/png','image/jpeg','font/ttf','application/pdf'].includes(req.get('Content-Type')??''))throw new WorkflowError('Only PNG and JPEG images are supported.',415);next();}catch(error){next(error);}
},express.raw({type:['image/png','image/jpeg','font/ttf','application/pdf'],limit:'8mb'}),handle(async(req,res,s)=>{
  if(!Buffer.isBuffer(req.body))throw new WorkflowError('Send PNG or JPEG bytes.',415);
  res.status(201).json(await s.upload(res.locals.actor,id(req.get('X-Firm-Id')),id(req.get('X-Asset-Role')),req.body,req.get('Content-Type')!));
}));
router.get('/assets/:id',handle(async(req,res,s)=>{
  const result=await s.asset(res.locals.actor,id(req.params.id));res.setHeader('X-Content-Type-Options','nosniff');res.type(result.mediaType).send(result.bytes);
}));
router.delete('/assets/:id',handle(async(req,res,s)=>{admin(res.locals.actor);res.json(await s.removeAsset(res.locals.actor,id(req.params.id)));}));
router.use((error:unknown,_req:Request,res:Response,next:NextFunction)=>{
  if((error as {type?:string})?.type==='entity.too.large'){res.status(413).json({error:'Studio uploads must be at most 8 MiB; images and fonts remain limited to 2 MiB.'});return;}next(error);
});
export default router;
