import { createHash } from 'node:crypto';
import { serializeTemplate,serializePrintContext } from '../shared/document-studio/canonical.js';
export function hashTemplate(input:unknown){return{algorithm:'sha256' as const,serializationVersion:1 as const,contentType:'template' as const,sha256:createHash('sha256').update(serializeTemplate(input),'utf8').digest('hex')};}
export function hashPrintContext(input:unknown){return{algorithm:'sha256' as const,serializationVersion:1 as const,contentType:'print-context' as const,sha256:createHash('sha256').update(serializePrintContext(input),'utf8').digest('hex')};}
