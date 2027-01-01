import {z} from 'zod';
import {letterpadMarginsSchema} from './letterpad.js';

export const commercialTableRowsSchema=z.strictObject({minimumRows:z.number().int().min(1).max(30),rowHeightMm:z.number().finite().min(6).max(12)});

export const commercialGridOptionsSchema=z.strictObject({
 version:z.literal(1),preprinted:z.boolean(),margins:letterpadMarginsSchema,
 billNumber:z.string().trim().min(1).max(180).nullable(),
 tableRows:commercialTableRowsSchema.optional(),
 headerStyle:z.enum(['bordered','reference','umer']).default('bordered'),
 sectionedTaxes:z.boolean().default(false),
 umerSections:z.boolean().default(false),
 fourStarSections:z.boolean().default(false),
 lineMeta:z.array(z.object({section:z.enum(['items','works']),taxInclusive:z.boolean()})).max(1000).optional(),
});
export type CommercialGridOptions=z.infer<typeof commercialGridOptionsSchema>;
