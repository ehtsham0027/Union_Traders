import { inspectJson } from './primitives.js';
import { validateTemplate } from './template-schema.js';
import { validatePrintContext } from './print-contract.js';

/** v1: JSON strings unchanged, arrays ordered, keys sorted by UTF-16 code units;
 * JSON number encoding, -0 encoded as 0, no whitespace, UTF-8 bytes, no NFC normalization.
 * Shared with the browser; SHA-256 lives in the server-only hash service. */
export function canonicalSerialize(value: unknown): string {
  if (inspectJson(value, 8 * 1024 * 1024).length) throw new Error('Unsafe or oversized canonical JSON.');
  const write = (item: unknown): string => {
    if(item===null||typeof item==='string'||typeof item==='number'||typeof item==='boolean')return JSON.stringify(item);
    if(Array.isArray(item))return '['+item.map(write).join(',')+']';
    if(typeof item==='object')return '{'+Object.keys(item).sort().map(key=>JSON.stringify(key)+':'+write((item as Record<string,unknown>)[key])).join(',')+'}';
    throw new Error('Unsupported canonical value.');
  };
  return write(value);
}
export function serializeTemplate(input: unknown): string {
  // Content hashing permits policy-gated DC fields; authorization must supply its
  // actual captured policy to validateTemplate before publication/rendering.
  const parsed = validateTemplate(input,{ showPrices:true,showTax:true,showTotals:true });
  if (!parsed.success) throw new Error('Invalid canonical template.');
  return canonicalSerialize({ serializationVersion:1,contentType:'template',content:parsed.data });
}
export function serializePrintContext(input: unknown): string {
  const parsed = validatePrintContext(input);
  if (!parsed.success) throw new Error('Invalid canonical print context.');
  return canonicalSerialize({ serializationVersion:1,contentType:'print-context',content:parsed.data });
}
