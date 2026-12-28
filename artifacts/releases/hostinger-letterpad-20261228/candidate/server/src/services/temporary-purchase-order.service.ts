import {authorizeRetainedSource} from './purchase-order-authorization.service.js';
import { createHash, randomBytes } from 'node:crypto';
import { mkdir, writeFile, unlink } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Knex } from 'knex';
import { privateDataDirectory } from './database-config.service.js';
import { nextRecordId } from './record-id.service.js';
import { extractPurchaseOrder, OcrError } from './ocr.service.js';
import { permit, WorkflowError, audit, type Actor, type Data } from './workflow-policy.service.js';

type DB = Knex | Knex.Transaction;
type TemporaryPurchaseOrder = {
  id: string; file_name: string; pdf: Buffer; checksum: string; created_by: number;
  firm_id: string | null; result: string; review_data: string | null;
  state: string; error_message: string | null; expiresAt: number;
  bill_id: null; po_record_id: null; retaining?: boolean;
};
const uploads = new Map<string, TemporaryPurchaseOrder>();
const lifetime = 2 * 60 * 60 * 1000;
const memoryLimit = 128 * 1024 * 1024;
function prune() { for (const [id, row] of uploads) if (row.expiresAt <= Date.now() && row.state !== 'Processing' && !row.retaining) uploads.delete(id); }
const timer = setInterval(prune, 60_000); timer.unref();
function usedMemory() { return [...uploads.values()].reduce((sum, row) => sum + row.pdf.length + Buffer.byteLength(row.result) + Buffer.byteLength(row.review_data || ''), 0); }

export async function temporaryPurchaseOrder(db: DB, id: string, actor: Actor, action = 'read') {
  prune();
  const row = uploads.get(id);
  if (!row) return null;
  if (row.created_by !== actor.id && actor.role !== 'super_admin') throw new WorkflowError('Purchase order not found.', 404);
  if (row.firm_id) await permit(db, actor, row.firm_id, action);
  return row;
}
export const temporaryResponse = (row: TemporaryPurchaseOrder) => ({
  id: row.id, fileName: row.file_name, firmId: row.firm_id, result: JSON.parse(row.result),
  review: row.review_data ? JSON.parse(row.review_data) : null, state: row.state,
  size: row.pdf.length, temporary: true, expiresAt: new Date(row.expiresAt).toISOString(),
});

export async function stagePurchaseOrder(db: Knex, pdf: Buffer, fileName: string, actor: Actor, firmId: string) {
  prune();
  const checksum = createHash('sha256').update(pdf).digest('hex');
  // Previously saved attachments still participate in duplicate prevention.
  const identity = await db('uts_upload_identities').where({ checksum }).first();
  const saved = identity?.extraction_id ? await db('uts_ocr_extractions').where({ id: identity.extraction_id }).first() : null;
  if (saved) {
    await authorizeRetainedSource(db,saved,actor,'ocr');
    if (saved.firm_id) await permit(db, actor, saved.firm_id, 'ocr');
    else if (actor.role !== 'super_admin' && saved.created_by !== actor.id) throw new WorkflowError('This file is already retained by another user.', 409);
    return { id: saved.id, fileName: saved.file_name, firmId: saved.firm_id, result: JSON.parse(saved.result), state: saved.state, billId: saved.bill_id, size: pdf.length };
  }
  const previous = [...uploads.values()].find(row => row.created_by === actor.id && row.firm_id === (firmId || null) && row.checksum === checksum);
  if (previous) return temporaryResponse(previous);
  if (uploads.size >= 64 || usedMemory() + pdf.length > memoryLimit) throw new WorkflowError('Temporary upload capacity is full. Save or discard an existing upload and retry.', 503);
  const row: TemporaryPurchaseOrder = { id: `TMP-${randomBytes(16).toString('hex')}`, file_name: fileName, pdf: Buffer.from(pdf), checksum, created_by: actor.id, firm_id: firmId || null, result: '{}', review_data: null, state: 'Uploaded', error_message: null, expiresAt: Date.now() + lifetime, bill_id: null, po_record_id: null };
  uploads.set(row.id, row);
  return temporaryResponse(row);
}

export async function processTemporaryPurchaseOrder(db: Knex, id: string, actor: Actor, retry: boolean) {
  const row = await temporaryPurchaseOrder(db, id, actor, 'ocr');
  if (!row) return null;
  if (row.retaining || row.state === 'Processing') throw new WorkflowError('This PDF is already processing or being saved. Retry shortly.', 409);
  if (!retry && row.state === 'Review Required') return temporaryResponse(row);
  row.state = 'Processing';
  try {
    const result = JSON.stringify(await extractPurchaseOrder(row.pdf, row.file_name));
    if (usedMemory() - Buffer.byteLength(row.result) + Buffer.byteLength(result) > memoryLimit) throw new WorkflowError('Temporary OCR capacity is full. Save or discard another upload and retry.', 503);
    row.result = result; row.state = 'Review Required'; row.error_message = null; row.expiresAt = Date.now() + lifetime;
    return temporaryResponse(row);
  } catch (error) {
    row.state = 'Failed'; row.error_message = error instanceof OcrError ? error.message : 'PDF processing failed. Retry in the editor.';
    throw error;
  }
}

/** Called only inside the document save transaction; rollback keeps the upload retryable. */
export async function retainTemporaryPurchaseOrder(trx: Knex.Transaction, data: Data, actor: Actor) {
  if (!data.sourceExtractionId) return;
  const row = await temporaryPurchaseOrder(trx, data.sourceExtractionId, actor);
  if (!row) return; // Existing retained attachment, or validated separately as missing.
  if (row.state === 'Processing' || row.retaining) throw new WorkflowError('Wait for the attached PDF to finish processing or saving.', 409);
  if (row.firm_id && row.firm_id !== data.firmId) throw new WorkflowError('The attached PO belongs to a different firm.');
  row.retaining = true;
  let path: string | undefined;
  // Retention and file ownership follow the enclosing transaction outcome.
  void trx.executionPromise.then(() => { uploads.delete(row.id); }, async () => {
    row.retaining = false;
    if (path) await unlink(resolve(privateDataDirectory(), path)).catch(() => {});
  });
  await trx('uts_upload_identities').insert({ checksum: row.checksum }).onConflict('checksum').merge({ checksum: trx.raw('checksum') });
  const identity = await trx('uts_upload_identities').where({ checksum: row.checksum }).forUpdate().first();
  if (identity.extraction_id) throw new WorkflowError('This PDF already belongs to a saved document. Reopen that document instead.', 409);
  await mkdir(resolve(privateDataDirectory(), 'uploads'), { recursive: true, mode: 0o700 });
  path = `uploads/${randomBytes(24).toString('hex')}.pdf`;
  await writeFile(resolve(privateDataDirectory(), path), row.pdf, { flag: 'wx', mode: 0o600 });
  const poRecordId = await nextRecordId(trx, 'purchase-orders');
  await trx('uts_business_records').insert({ id: poRecordId, kind: 'purchase-orders', data: JSON.stringify({ sourceExtractionId: row.id, fileName: row.file_name, firmId: data.firmId, firm: data.firm, number: data.po, po: data.po, date: data.poDate || data.date, customer: data.customer, items: data.items, amount: data.amount, status: 'Retained' }) });
  await trx('uts_ocr_extractions').insert({ id: row.id, po_record_id: poRecordId, file_name: row.file_name, result: row.result, review_data: row.review_data, created_by: row.created_by, file_path: path, checksum: row.checksum, firm_id: data.firmId, state: row.state, po_number: data.po || null, po_date: data.poDate || null, customer: data.customer, estimated_total: data.amount });
  await trx('uts_upload_identities').where({ checksum: row.checksum }).update({ extraction_id: row.id });
  await audit(trx, actor, 'ocr.retained_on_document_save', row.id, { firmId: data.firmId });
}

export async function discardTemporaryPurchaseOrder(db: DB, id: string, actor: Actor) {
  const row = await temporaryPurchaseOrder(db, id, actor);
  if (row?.retaining || row?.state === 'Processing') throw new WorkflowError('Wait for PDF processing or saving to finish.', 409);
  if (row) uploads.delete(row.id);
}

export async function reviewTemporaryPurchaseOrder(db: DB, id: string, actor: Actor, review: Data) {
  const row = await temporaryPurchaseOrder(db, id, actor, 'edit');
  if (!row) return false;
  if (row.state !== 'Review Required' || row.retaining) throw new WorkflowError('Wait for OCR processing or saving to finish.', 409);
  const encoded = JSON.stringify(review);
  if (usedMemory() - Buffer.byteLength(row.review_data || '') + Buffer.byteLength(encoded) > memoryLimit) throw new WorkflowError('Temporary review capacity is full. Save or discard another upload and retry.', 503);
  row.review_data = encoded; row.expiresAt = Date.now() + lifetime;
  return true;
}
