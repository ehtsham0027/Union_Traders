import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { getDatabase, closeDatabase } from '../src/database/knex.js';
import { registerMaster } from '../src/services/master-registration.service.js';
import { DocumentStudioLibrary } from '../src/services/document-studio-library.service.js';
import { referenceInvoiceArtwork, referenceInvoiceLayout, referenceInvoiceStyles, referenceDocumentNames, type ReferenceInvoiceStyle, type ReferenceDocumentKind } from '../src/services/reference-invoice-design.service.js';
import { type Actor } from '../src/services/workflow-policy.service.js';
import { hashTemplate } from '../src/services/document-studio-hash.service.js';

// Explicitly requested firm/design mapping. Uses the installed database configuration.
const mapping: { firm: string; style: ReferenceInvoiceStyle; monogram: string }[] = [
  { firm: 'UMER TRADERS & GENERAL ORDER SUPPLIERS', style: 'green', monogram: 'UT' },
  { firm: 'Four Star And Company', style: 'purple', monogram: 'FS' },
  { firm: 'M/S A.K Associates', style: 'blue', monogram: 'AK' },
];
const apply = process.argv.includes('--apply');
const selectedKinds = (process.argv.find(arg => arg.startsWith('--kinds='))?.slice('--kinds='.length) ?? 'invoices').split(',');
if (!selectedKinds.length || selectedKinds.some(kind => !Object.hasOwn(referenceDocumentNames, kind))) throw new Error('Use --kinds=invoices,bills,delivery-challans (or a subset).');
const documentKinds = [...new Set(selectedKinds)] as ReferenceDocumentKind[];
const output = resolve('../.tmp/invoice-reference-designs');
await mkdir(output, { recursive: true });
try {
  const db = await getDatabase();
  const actor = await db<Actor>('uts_users').where({ active: true, role: 'super_admin' }).first('id', 'name', 'email', 'role', 'active');
  if (!actor) throw new Error('An active Super Admin is required.');
  const library = new DocumentStudioLibrary(db);
  const summary: unknown[] = [];
  for (const entry of mapping) {
    const firmId = await db.transaction(trx => registerMaster(trx, 'firms', { name: entry.firm, email: '', phone: '', address: '', taxNumber: '', logoDataUrl: '', firmIds: [], prices: {} }, actor));
    for (const kind of documentKinds) {
    const expectedName = `${referenceInvoiceStyles[entry.style].name} ${referenceDocumentNames[kind]}`;
    const { policy } = await library.authoringContext(actor, firmId, kind);
    const existing = await db('uts_document_templates').where({ owner_firm_id: firmId, document_kind: kind, name: expectedName }).whereNull('archived_at').first();
    let templateId: string;
    if (existing) templateId = existing.id;
    else {
      // Bills use the exact same owned stationery as the reference invoice.
      const invoice = kind === 'bills' ? await db('uts_document_templates').where({ owner_firm_id: firmId, document_kind: 'invoices', name: `${referenceInvoiceStyles[entry.style].name} Invoice` }).whereNull('archived_at').first() : null;
      const shared = invoice ? JSON.parse(invoice.draft_json).stationery?.first : null;
      const asset = shared ? { id: shared.assetId, sha256: shared.sha256 } : await library.upload(actor, firmId, 'background-pdf', await referenceInvoiceArtwork(entry.style, entry.monogram, kind, policy), 'application/pdf');
      const created = await library.create(actor, firmId, referenceInvoiceLayout(entry.style, asset, kind, policy), randomUUID());
      templateId = created.id;
    }
    const detail = await library.get(actor, templateId);
    const fileKind = kind === 'delivery-challans' ? 'delivery-challan' : kind === 'bills' ? 'bill' : 'invoice';
    const preview = await library.previewLayout(actor, firmId, detail.layout);
    await writeFile(resolve(output, `${entry.style}-${fileKind}.pdf`), preview.bytes);
    await writeFile(resolve(output, `${entry.style}-${fileKind}.json`), JSON.stringify(detail.layout, null, 2));
    const multipage = await library.previewLayout(actor, firmId, detail.layout, 'multipage');
    await writeFile(resolve(output, `${entry.style}-${fileKind}-multipage.pdf`), multipage.bytes);
    const row: Record<string, unknown> = { firm: entry.firm, firmId, kind, templateId, previewPages: preview.pages, multipagePages: multipage.pages };
    if (apply) {
      const draftHash = hashTemplate(detail.layout).sha256;
      const version = detail.versions.find(v => v.validationState === 'render-validated' && v.sha256 === draftHash) ?? await library.publish(actor, templateId, detail.draftRevision!, 'Apply user-provided design reference to this document type', randomUUID());
      const current = (await library.assignments(actor, firmId)).find(a => a.documentKind === kind)!;
      if (current.publishedVersionId !== version.id) await library.assign(actor, firmId, kind, { mode: 'custom', expectedRevision: current.revision, publishedVersionId: version.id, reason: 'Use the matching reference design selected by the user for this firm and document type' }, randomUUID());
      row.versionId = version.id;
      row.assigned = true;
    }
    summary.push(row);
    console.log(JSON.stringify(row));
    }
  }
  await writeFile(resolve(output, 'installation.json'), JSON.stringify(summary, null, 2));
} finally {
  await closeDatabase();
}
