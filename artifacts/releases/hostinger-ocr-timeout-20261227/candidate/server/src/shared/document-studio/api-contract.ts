import {stationerySchema,backgrounds,rendererForSchema} from './stationery.js';
import { z } from 'zod';
import { idSchema,kindSchema,hashSchema,policySchema,textSchema,errorMessages } from './primitives.js';
import { templateSchema } from './template-schema.js';

export const versionIdentitySchema=z.strictObject({schemaVersion:z.union([z.literal(1),z.literal(2),z.literal(3)]),fieldRegistryVersion:z.literal(1),contractVersion:z.literal(1),serializationVersion:z.literal(1),draftRevision:z.number().int().positive(),publishedVersionId:idSchema.nullable(),publishedVersionOrdinal:z.number().int().positive().nullable(),rendererVersion:z.enum(['legacy-pdfkit-v1','legacy-pdfkit-v2','studio-pdfkit-v1','studio-pdfkit-v2','studio-pdfkit-v3'])}).refine(v=>(v.publishedVersionId===null)===(v.publishedVersionOrdinal===null)&&(v.rendererVersion.startsWith('legacy-')?v.schemaVersion===1:v.rendererVersion===rendererForSchema(v.schemaVersion)));
const reasonSchema=textSchema.max(500).regex(/\S/);
export const assignmentRequestSchema=z.discriminatedUnion('mode',[
  z.strictObject({mode:z.literal('legacy'),expectedRevision:z.number().int().nonnegative(),reason:reasonSchema}),
  z.strictObject({mode:z.literal('custom'),expectedRevision:z.number().int().nonnegative(),publishedVersionId:idSchema,reason:reasonSchema}),
]);
export const draftSaveRequestSchema=z.strictObject({expectedRevision:z.number().int().positive(),layout:templateSchema});
export const promptRequestSchema=z.strictObject({firmId:idSchema,documentKind:kindSchema,schemaVersion:z.union([z.literal(1),z.literal(2),z.literal(3)]),instructions:textSchema.regex(/\S/)});
export const validationIssueSchema=z.strictObject({code:z.enum(Object.keys(errorMessages) as [keyof typeof errorMessages,...(keyof typeof errorMessages)[]]),path:z.string().max(512),message:z.string().max(4000).optional(),blockId:idSchema.optional()});
export const repairPromptRequestSchema=z.strictObject({documentKind:kindSchema,schemaVersion:z.union([z.literal(1),z.literal(2),z.literal(3)]),errors:z.array(validationIssueSchema).min(1).max(100)});
export const assetManifestSchema=z.strictObject({assetId:idSchema,role:z.enum(['logo','image','stamp','signature','background-pdf','background-image','font']),mediaType:z.enum(['image/png','image/jpeg','application/pdf','font/ttf']),sha256:hashSchema,byteLength:z.number().int().positive().max(8388608),width:z.number().int().min(0).max(4096),height:z.number().int().min(0).max(4096)});
export const importRequestSchema=z.strictObject({firmId:idSchema,layout:templateSchema,assetMap:z.record(idSchema,idSchema).optional(),assets:z.array(assetManifestSchema).max(200).optional()});
export const reapplyRequestSchema=z.strictObject({expectedPrintRevision:z.number().int().positive(),publishedVersionId:idSchema,reason:reasonSchema,confirmationToken:idSchema,confirmed:z.literal(true)});
export const hashIdentitySchema=z.strictObject({algorithm:z.literal('sha256'),serializationVersion:z.literal(1),contentType:z.enum(['template','print-context']),sha256:hashSchema});
export const artifactStateSchema=z.discriminatedUnion('state',[
  z.strictObject({state:z.literal('pending'),snapshotId:idSchema,attempt:z.number().int().nonnegative()}),
  z.strictObject({state:z.literal('failed'),snapshotId:idSchema,attempt:z.number().int().positive(),errorCode:z.enum(['RENDER_FAILED','DEPENDENCY_UNAVAILABLE','STORAGE_FAILED'])}),
  z.strictObject({state:z.literal('ready'),snapshotId:idSchema,attempt:z.number().int().positive(),sha256:hashSchema,byteLength:z.number().int().positive()}),
]);
export const templateValidationRequestSchema=z.strictObject({layout:templateSchema,policy:policySchema});
export type DraftSaveRequest=z.infer<typeof draftSaveRequestSchema>;
export type PromptRequest=z.infer<typeof promptRequestSchema>;
export type RepairPromptRequest=z.infer<typeof repairPromptRequestSchema>;
export type ArtifactState=z.infer<typeof artifactStateSchema>;
export const materializeRequestSchema=z.strictObject({selection:z.enum(['original','latest']).default('latest'),snapshotId:idSchema.optional(),purpose:z.enum(['print','export']).default('print'),retry:z.boolean().default(false)});
export type MaterializeRequest=z.input<typeof materializeRequestSchema>;
export type PrintRevisionMetadata={snapshotId:string;printRevision:number;captureKind:string;templateVersionId:string|null;contextHash:string;capturedAt:string;historicalAppearanceUnknown:boolean;artifactId:string;state:'pending'|'ready'|'failed';attempts:number;pages:number|null;errorCode:string|null;sha256:string|null;rendererVersion:string;templateName:string;templateOrdinal:number|null;templateHash:string};
export type PrintHistoryResponse={documentId:string;originalSnapshotId:string|null;latestSnapshotId:string|null;baselineSnapshotId:string|null;preservation:'preserved'|'compatibility-appearance-unknown';revisions:PrintRevisionMetadata[]};
