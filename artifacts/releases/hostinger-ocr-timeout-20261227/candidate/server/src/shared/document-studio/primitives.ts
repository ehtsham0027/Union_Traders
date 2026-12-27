import { z } from 'zod';

export const SUPPORTED_SCHEMA_VERSIONS = [1,2,3] as const;
export const CURRENT_SCHEMA_VERSION = 3 as const;
// Retained default identity for legacy consumers; explicit v2 authoring uses 2.
export const VERSIONS = Object.freeze({ schema: 1, registry: 1, printContract: 1, serialization: 1 } as const);
export const kinds = ['bills', 'invoices', 'delivery-challans', 'quotations'] as const;
export const kindSchema = z.enum(kinds);
export type PrintKind = z.infer<typeof kindSchema>;
export const idSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
export const hashSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const fontSchema = z.enum(['Helvetica', 'Times-Roman', 'Courier']);
export const colorSchema = z.string().regex(/^#[a-fA-F0-9]{6}$/);
export const textSchema = z.string().max(4000).refine(s => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s));
export const labelSchema = textSchema.max(120);
export const policySchema = z.strictObject({ showPrices: z.boolean(), showTax: z.boolean(), showTotals: z.boolean() });
export type FinancialPolicy = z.infer<typeof policySchema>;
export const defaultPolicy = (kind: PrintKind): FinancialPolicy => ({ showPrices: kind !== 'delivery-challans', showTax: kind !== 'delivery-challans', showTotals: kind !== 'delivery-challans' });
export const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => {
  const parsed = new Date(value); return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
});
export const timestampSchema = z.iso.datetime();
export const decimalSchema = (scale: number, maximum: bigint) => z.string().regex(new RegExp(`^(0|[1-9]\\d*)(\\.\\d{1,${scale}})?$`)).max(32).refine(value => {
  if (value.length > 32 || !/^\d+(\.\d+)?$/.test(value)) return false;
  const [integer, fraction = ''] = value.split('.');
  return BigInt(integer + fraction) <= maximum * 10n ** BigInt(fraction.length);
});
export const moneySchema = decimalSchema(2, 1000000000000n);
export const quantitySchema = decimalSchema(6, 1000000000n);
export const rateSchema = decimalSchema(6, 100n);

export const errorMessages = {
  INVALID_JSON: 'Use a valid JSON document.', INVALID_STRUCTURE: 'The structure or value is unsupported.',
  UNSUPPORTED_VERSION: 'Use a supported contract version.', UNSAFE_INPUT: 'Only passive plain JSON data is allowed.',
  RESOURCE_LIMIT: 'The document exceeds a supported resource limit.', DUPLICATE_ID: 'Element identities must be unique.',
  INVALID_BINDING: 'Select an allowed binding in this context.', INVALID_FORMAT: 'Select a compatible field format.',
  FINANCIAL_POLICY: 'This financial field is hidden by the print policy.', MISSING_CONTENT: 'Required document content is missing.',
  INVALID_GEOMETRY: 'Content must fit its page region.', INVALID_PROVENANCE: 'Print revision provenance is inconsistent.',
  DEPENDENCY_MISMATCH: 'An immutable dependency is missing or inconsistent.', AUTHORITATIVE_MISMATCH: 'Print values differ from authoritative values.',
  INHERITANCE_MISMATCH: 'Ordinary revisions must retain their pinned presentation.',
} as const;
export type ValidationCode = keyof typeof errorMessages;
export type ValidationIssue = { code: ValidationCode; path: string; message: string; blockId?: string };
export type ValidationResult<T> = { success: true; data: T } | { success: false; errors: ValidationIssue[] };
export const issue = (code: ValidationCode, path = '$', blockId?: string): ValidationIssue => ({ code, path, message: errorMessages[code], ...(blockId ? { blockId } : {}) });
export const canonicalPath = (parts: readonly PropertyKey[]) => '$' + parts.map(p => typeof p === 'number' ? `[${p}]` : `.${String(p)}`).join('');
export const pathParts = (path: string): (string|number)[] => [...path.matchAll(/\.([A-Za-z]+)|\[(\d+)\]/g)].map(m=>m[1]??Number(m[2]));
export const zodIssues = (error: z.ZodError): ValidationIssue[] => error.issues.slice(0, 100).map(e => {
  const custom = 'params' in e ? e.params as { studioCode?: ValidationCode; blockId?: string } : undefined;
  const version = e.path.some(p => ['schemaVersion', 'fieldRegistryVersion', 'contractVersion', 'serializationVersion'].includes(String(p)));
  return issue(custom?.studioCode || (version ? 'UNSUPPORTED_VERSION' : e.code === 'too_big' ? 'RESOURCE_LIMIT' : 'INVALID_STRUCTURE'), canonicalPath(e.path), custom?.blockId);
});

/** Preflight before recursive Zod parsing; does not invoke accessors or follow prototypes. */
export function inspectJson(value: unknown, maxBytes = 262144): ValidationIssue[] {
  const stack = [{ value, depth: 0 }], seen = new Set<object>(); let count = 0;
  while (stack.length) {
    const entry = stack.pop()!;
    if (++count > 30000 || entry.depth > 32) return [issue('RESOURCE_LIMIT')];
    const item = entry.value;
    if (item === null || typeof item === 'string' || typeof item === 'boolean') continue;
    if (typeof item === 'number') { if (!Number.isFinite(item)) return [issue('UNSAFE_INPUT')]; continue; }
    if (typeof item !== 'object') return [issue('UNSAFE_INPUT')];
    if (seen.has(item)) return [issue('UNSAFE_INPUT')];
    seen.add(item);
    if (Array.isArray(item) && Object.keys(item).length !== item.length) return [issue('UNSAFE_INPUT')];
    if ((!Array.isArray(item) && Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null) || Object.getOwnPropertySymbols(item).length) return [issue('UNSAFE_INPUT')];
    for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(item))) {
      if (Array.isArray(item) && key === 'length') continue;
      if (['__proto__', 'constructor', 'prototype'].includes(key) || !('value' in descriptor) || !descriptor.enumerable || (Array.isArray(item) && !/^(0|[1-9]\d*)$/.test(key))) return [issue('UNSAFE_INPUT')];
      stack.push({ value: descriptor.value, depth: entry.depth + 1 });
    }
  }
  try { if (new TextEncoder().encode(JSON.stringify(value)).length > maxBytes) return [issue('RESOURCE_LIMIT')]; }
  catch { return [issue('UNSAFE_INPUT')]; }
  return [];
}
export function parseJsonInput(input: string): ValidationResult<unknown> {
  if (new TextEncoder().encode(input).length > 262144) return { success: false, errors: [issue('RESOURCE_LIMIT')] };
  try { const data: unknown = JSON.parse(input); const errors = inspectJson(data); return errors.length ? { success: false, errors } : { success: true, data }; }
  catch { return { success: false, errors: [issue('INVALID_JSON')] }; }
}
