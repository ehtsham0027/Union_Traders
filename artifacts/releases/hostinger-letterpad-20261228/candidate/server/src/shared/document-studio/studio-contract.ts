import {z} from 'zod';
import {idSchema,kindSchema} from './primitives.js';
export const fixtureProfileSchema=z.enum(['short','multipage','long-description']);
export const planRequestSchema=z.strictObject({firmId:idSchema,operation:z.enum(['baseline','reapply']),reason:z.string().trim().min(1).max(500),documents:z.array(z.strictObject({documentId:idSchema,publishedVersionId:idSchema.optional()})).min(1).max(20)}).superRefine((v,c)=>{if(new Set(v.documents.map(d=>d.documentId)).size!==v.documents.length)c.addIssue({code:'custom',message:'Select distinct documents.'});if(v.operation==='reapply'&&v.documents.some(d=>!d.publishedVersionId))c.addIssue({code:'custom',message:'Select an exact version for every document.'});if(v.operation==='baseline'&&v.documents.some(d=>d.publishedVersionId))c.addIssue({code:'custom',message:'Baseline uses the current built-in appearance.'});});
export const planConfirmSchema=z.strictObject({itemId:idSchema,confirmationToken:z.string().regex(/^[a-f0-9]{64}$/),confirmed:z.literal(true)});
export type PlanRequest=z.infer<typeof planRequestSchema>;
export type StudioPlan={id:string;firmId:string;operation:'baseline'|'reapply';reason:string;expiresAt:string;items:{id:string;documentId:string;state:'pending'|'confirmed'|'conflict';pageCount:number;previewSha256:string;confirmationToken:string;reviewed:boolean;snapshotId:string|null;error:string|null}[]};
export const importInspectionSchema=z.strictObject({firmId:idSchema,documentKind:kindSchema,candidateJson:z.string().max(262144)});
