import {stationerySchema,backgrounds,rendererForSchema} from './stationery.js';
import { z } from 'zod';
import {customSnapshotSchema} from './fixed-design.js';
import { idSchema, hashSchema, kindSchema, fontSchema, colorSchema, textSchema, labelSchema, dateSchema, timestampSchema, moneySchema, quantitySchema, rateSchema, policySchema, inspectJson, issue, zodIssues, pathParts, type ValidationResult } from './primitives.js';

const legacySettingsSchema = z.strictObject({
  layout: z.enum(['standard','compact','letterhead']), fontFamily:fontSchema, accentColor:colorSchema,
  showPrice:z.boolean(),showTax:z.boolean(),showTotals:z.boolean(),showQuantity:z.boolean(),showPo:z.boolean(),showRemarks:z.boolean(),
  showReceivedBy:z.boolean(),showAuthorizedBy:z.boolean(), header:textSchema,footer:textSchema,receivedByLabel:labelSchema,authorizedByLabel:labelSchema,
});
export const renderingSchema = z.discriminatedUnion('mode',[
  z.strictObject({ mode:z.literal('legacy'),legacySettings:legacySettingsSchema,builtinLayoutId:z.enum(['standard','compact','letterhead']),layoutHash:hashSchema,rendererVersion:z.enum(['legacy-pdfkit-v1','legacy-pdfkit-v2']),templateSchemaVersion:z.literal(1) }),
  z.strictObject({ mode:z.literal('custom'),publishedVersionId:idSchema,publishedVersionOrdinal:z.number().int().positive(),templateName:labelSchema.min(1),templateHash:hashSchema,rendererVersion:z.enum(['studio-pdfkit-v1','studio-pdfkit-v2','studio-pdfkit-v3']),templateSchemaVersion:z.union([z.literal(1),z.literal(2),z.literal(3)]) }),
]);
export const authoritativeValuesSchema = z.strictObject({
  items:z.array(z.strictObject({ description:textSchema.max(2000).min(1),quantity:quantitySchema,unitPrice:moneySchema,taxRate:rateSchema.nullable(),taxAmount:moneySchema,lineTotal:moneySchema })).min(1).max(1000),
  totals:z.strictObject({ subtotal:moneySchema,tax:moneySchema,grandTotal:moneySchema }),
});
export const printContextStructureSchema = z.strictObject({
  contractVersion:z.literal(1),fieldRegistryVersion:z.literal(1),mode:z.enum(['draft','saved']),
  provenance:z.strictObject({ firmId:idSchema,documentId:idSchema.nullable(),transactionId:idSchema.nullable(),recordSnapshotId:idSchema.nullable(),printSnapshotId:idSchema.nullable(),originalPrintSnapshotId:idSchema.nullable(),printRevision:z.number().int().positive().nullable(),capturedAt:timestampSchema,historicalAppearanceUnknown:z.boolean(),captureKind:z.enum(['draft','first-save','edit','reapply','legacy-baseline']),parentPrintSnapshotId:idSchema.nullable(),reason:textSchema.max(500).nullable() }),
  document:z.strictObject({ kind:kindSchema,title:labelSchema.min(1),number:textSchema.max(180).min(1),date:dateSchema,status:labelSchema.min(1),remarks:textSchema }),
  firm:z.strictObject({ name:textSchema.max(255).min(1),address:textSchema.max(2000).nullable(),phone:textSchema.max(80).nullable(),email:textSchema.max(254).nullable(),taxNumber:labelSchema.nullable(),gstNumber:labelSchema.nullable().optional(),logo:z.strictObject({assetId:idSchema,sha256:hashSchema}).nullable() }),
  customer:z.strictObject({name:textSchema.max(255).min(1)}),purchaseOrder:z.strictObject({number:textSchema.max(255).nullable(),date:dateSchema.nullable()}),
  ...authoritativeValuesSchema.shape,
  format:z.strictObject({currency:z.string().regex(/^[A-Z]{3}$/),moneyPlaces:z.union([z.literal(0),z.literal(1),z.literal(2)]),locale:z.literal('en-PK'),timezone:z.string().max(80).refine(v=>{try{new Intl.DateTimeFormat('en',{timeZone:v});return true;}catch{return false;}})}),
  policy:policySchema,
  presentation:z.strictObject({header:textSchema,footer:textSchema,receivedByLabel:labelSchema,authorizedByLabel:labelSchema}),
  dependencies:z.array(z.strictObject({identity:idSchema,sha256:hashSchema,role:z.enum(['logo','image','stamp','signature','background-pdf','background-image','font','builtin-font']),mediaType:z.enum(['image/png','image/jpeg','application/pdf','application/x-pdfkit-builtin-font','font/ttf']),compatibilityVersion:z.literal('1')})).max(20),
  rendering:renderingSchema,stationery:stationerySchema.optional(),customFields:customSnapshotSchema.optional(),
});
export type PrintContext = z.infer<typeof printContextStructureSchema>;
function semantics(value: PrintContext) {
  const errors: ReturnType<typeof issue>[] = [], p=value.provenance;
  if (value.mode==='draft') {
    if (p.captureKind!=='draft'||p.documentId!==null||p.printSnapshotId!==null||p.originalPrintSnapshotId!==null||p.printRevision!==null||p.parentPrintSnapshotId!==null||p.recordSnapshotId!==null||p.historicalAppearanceUnknown) errors.push(issue('INVALID_PROVENANCE','$.provenance'));
  } else {
    if (!p.documentId||!p.printSnapshotId||p.printRevision===null||p.captureKind==='draft') errors.push(issue('INVALID_PROVENANCE','$.provenance'));
    if (p.captureKind==='first-save'&&(p.printRevision!==1||p.parentPrintSnapshotId!==null||p.originalPrintSnapshotId!==p.printSnapshotId||p.historicalAppearanceUnknown)) errors.push(issue('INVALID_PROVENANCE','$.provenance'));
    if (p.captureKind==='legacy-baseline'&&(p.printRevision!==1||p.parentPrintSnapshotId!==null||p.originalPrintSnapshotId!==null||!p.historicalAppearanceUnknown||value.rendering.mode!=='legacy')) errors.push(issue('INVALID_PROVENANCE','$.provenance'));
    if (['edit','reapply'].includes(p.captureKind)&&(!p.parentPrintSnapshotId||p.parentPrintSnapshotId===p.printSnapshotId||(p.printRevision??0)<2||p.historicalAppearanceUnknown!==(p.originalPrintSnapshotId===null))) errors.push(issue('INVALID_PROVENANCE','$.provenance'));
    if (['reapply','legacy-baseline'].includes(p.captureKind)&&!p.reason?.trim()) errors.push(issue('INVALID_PROVENANCE','$.provenance.reason'));
  }
  if(value.rendering.mode==='custom'&&value.rendering.rendererVersion!==rendererForSchema(value.rendering.templateSchemaVersion))errors.push(issue('DEPENDENCY_MISMATCH','$.rendering'));
  const isV3=value.rendering.mode==='custom'&&value.rendering.templateSchemaVersion===3;
  if(isV3!==!!value.stationery)errors.push(issue('DEPENDENCY_MISMATCH','$.stationery'));
  for(const b of backgrounds(value.stationery))if(!value.dependencies.some(d=>d.identity===b.assetId&&d.sha256===b.sha256&&d.role.startsWith('background-')))errors.push(issue('DEPENDENCY_MISMATCH','$.stationery'));
  const ids=new Set<string>();
  for(const dep of value.dependencies){
    if(ids.has(dep.identity))errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies')); ids.add(dep.identity);
    if((dep.role==='builtin-font')!==(dep.mediaType==='application/x-pdfkit-builtin-font'))errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
    if((dep.role==='font')!==(dep.mediaType==='font/ttf'))errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
    if((dep.role==='background-pdf')!==(dep.mediaType==='application/pdf')||dep.role==='background-image'&&!['image/png','image/jpeg'].includes(dep.mediaType)||dep.role.startsWith('background-')&&!isV3)errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
    if(dep.role==='builtin-font'&&!fontSchema.safeParse(dep.identity).success)errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
  }
  if(value.firm.logo&&!value.dependencies.some(d=>d.identity===value.firm.logo!.assetId&&d.sha256===value.firm.logo!.sha256&&d.role==='logo'))errors.push(issue('DEPENDENCY_MISMATCH','$.firm.logo'));
  if(!value.dependencies.some(d=>d.role==='builtin-font'))errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
  if(value.rendering.mode==='legacy'){
    const settings=value.rendering.legacySettings;
    if(!value.dependencies.some(d=>d.role==='builtin-font'&&d.identity===settings.fontFamily))errors.push(issue('DEPENDENCY_MISMATCH','$.dependencies'));
    if(settings.layout!==value.rendering.builtinLayoutId||settings.header!==value.presentation.header||settings.footer!==value.presentation.footer||settings.receivedByLabel!==value.presentation.receivedByLabel||settings.authorizedByLabel!==value.presentation.authorizedByLabel)errors.push(issue('DEPENDENCY_MISMATCH','$.rendering'));
    if(value.document.kind==='delivery-challans'&&(settings.showPrice!==value.policy.showPrices||settings.showTax!==value.policy.showTax||settings.showTotals!==value.policy.showTotals))errors.push(issue('DEPENDENCY_MISMATCH','$.policy'));
  }
  if(value.document.kind==='quotations'&&p.transactionId!==null)errors.push(issue('INVALID_PROVENANCE','$.provenance.transactionId'));
  if(value.mode==='saved'&&value.document.kind!=='quotations'&&!p.transactionId)errors.push(issue('INVALID_PROVENANCE','$.provenance.transactionId'));
  return errors;
}
export const printContextSchema=printContextStructureSchema.superRefine((value,ctx)=>{
  for(const error of semantics(value))ctx.addIssue({code:'custom',message:error.message,params:{studioCode:error.code},path:pathParts(error.path)});
});
export function validatePrintContext(input:unknown):ValidationResult<PrintContext>{
  const unsafe=inspectJson(input,8*1024*1024);if(unsafe.length)return{success:false,errors:unsafe};
  const parsed=printContextStructureSchema.safeParse(input);if(!parsed.success)return{success:false,errors:zodIssues(parsed.error)};
  const errors=semantics(parsed.data);return errors.length?{success:false,errors}:{success:true,data:parsed.data};
}
/** Comparison only: never calculate, round, mutate or repair commercial values. */
export function validateAuthoritativeValues(context:unknown,authoritative:unknown):ValidationResult<PrintContext>{
  const parsed=validatePrintContext(context);if(!parsed.success)return parsed;
  const unsafe=inspectJson(authoritative,8*1024*1024);if(unsafe.length)return{success:false,errors:unsafe};
  const source=authoritativeValuesSchema.safeParse(authoritative);if(!source.success)return{success:false,errors:zodIssues(source.error)};
  const errors:ReturnType<typeof issue>[]=[];
  for(const key of ['subtotal','tax','grandTotal'] as const)if(parsed.data.totals[key]!==source.data.totals[key])errors.push(issue('AUTHORITATIVE_MISMATCH',`$.totals.${key}`));
  if(parsed.data.items.length!==source.data.items.length)errors.push(issue('AUTHORITATIVE_MISMATCH','$.items'));
  else parsed.data.items.forEach((item,i)=>{for(const key of Object.keys(item) as (keyof typeof item)[])if(item[key]!==source.data.items[i][key])errors.push(issue('AUTHORITATIVE_MISMATCH',`$.items[${i}].${key}`));});
  return errors.length?{success:false,errors}:{success:true,data:parsed.data};
}
export function validateRevisionInheritance(previous:unknown,next:unknown):ValidationResult<PrintContext>{
  const a=validatePrintContext(previous),b=validatePrintContext(next);if(!a.success)return a;if(!b.success)return b;
  const p=a.data,n=b.data,errors:ReturnType<typeof issue>[]=[];
  if(p.mode!=='saved'||n.mode!=='saved'||!['edit','reapply'].includes(n.provenance.captureKind)||p.provenance.firmId!==n.provenance.firmId||p.provenance.documentId!==n.provenance.documentId||p.document.kind!==n.document.kind||p.provenance.transactionId!==n.provenance.transactionId||p.provenance.printSnapshotId!==n.provenance.parentPrintSnapshotId||n.provenance.printRevision!==(p.provenance.printRevision??0)+1||p.provenance.originalPrintSnapshotId!==n.provenance.originalPrintSnapshotId||p.provenance.historicalAppearanceUnknown!==n.provenance.historicalAppearanceUnknown)errors.push(issue('INVALID_PROVENANCE','$.provenance'));
  if(p.customFields&&n.customFields&&JSON.stringify(p.customFields.firm)!==JSON.stringify(n.customFields.firm))errors.push(issue('INHERITANCE_MISMATCH','$.customFields'));
  if(n.provenance.captureKind==='reapply'&&JSON.stringify(p.customFields)!==JSON.stringify(n.customFields))errors.push(issue('AUTHORITATIVE_MISMATCH','$.customFields'));
  // These strict schema objects have fixed property order after parsing.
  const pinned=['firm','format','policy','presentation'] as const;
  for(const key of pinned)if(JSON.stringify(p[key])!==JSON.stringify(n[key]))errors.push(issue('INHERITANCE_MISMATCH',`$.${key}`));
  if(n.provenance.captureKind==='edit')for(const key of ['rendering','dependencies','stationery'] as const)if(JSON.stringify(p[key])!==JSON.stringify(n[key]))errors.push(issue('INHERITANCE_MISMATCH',`$.${key}`));
  if(n.provenance.captureKind==='reapply'){
    for(const key of ['document','customer','purchaseOrder','items','totals'] as const)if(JSON.stringify(p[key])!==JSON.stringify(n[key]))errors.push(issue('AUTHORITATIVE_MISMATCH',`$.${key}`));
  }
  return errors.length?{success:false,errors}:{success:true,data:n};
}
