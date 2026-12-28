import { z } from 'zod';
import { templateSchema,v1TemplateStructureSchema,v2TemplateStructureSchema,v3TemplateStructureSchema } from './template-schema.js';
/** Structural JSON Schema is generated, never maintained separately.
 * Whole-tree budgets, registry contexts/formats, required content, geometry,
 * duplicate IDs and caller-supplied financial policy also require validateTemplate.
 */
export function generateTemplateJsonSchema(version:1|2|3=1) { return z.toJSONSchema(version===1?v1TemplateStructureSchema:version===2?v2TemplateStructureSchema:v3TemplateStructureSchema,{target:'draft-2020-12',cycles:'ref',reused:'ref'}); }
export const semanticRules = Object.freeze([
  'Exactly one items table, at most one totals block, unique IDs across every region, at most 200 blocks and nesting depth 4.',
  'Include firm name, title, document number/date, customer, item description and quantity; non-DC layouts include authoritative unit price, tax, line total and all three totals.',
  'Use only registry bindings in permitted contexts/formats. Financial fields are read-only; no formulas, literals substituting for bound totals, or hidden-finance interpolation.',
  'Default DC policy hides prices/tax/totals; an authorized future caller must validate against the captured policy. Templates cannot override policy.',
  'A4 portrait flow layout only in schema v1. Geometry must fit page/region; no fixed positions, executable content, network URLs or unrestricted property traversal.',
  'Asset identities are references only: the app must separately authorize ownership, verify bytes/hashes and renderer compatibility.',
]);
