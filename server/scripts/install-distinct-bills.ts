import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { getDatabase, closeDatabase } from '../src/database/knex.js';
import { DocumentStudioLibrary } from '../src/services/document-studio-library.service.js';
import { distinctBillArtwork, distinctBillLayout, distinctBillNames, type DistinctBillStyle } from '../src/services/distinct-bill-design.service.js';
import { hashTemplate } from '../src/services/document-studio-hash.service.js';
import type { Actor } from '../src/services/workflow-policy.service.js';

const apply = process.argv.includes('--apply');
const output = resolve('../artifacts/bill-redesign');
const mapping: { name: string; style: DistinctBillStyle }[] = [
  { name: 'Four Star And Company', style: 'four-star' },
  { name: 'M/S A.K Associates', style: 'ak-associates' },
];
await mkdir(output, { recursive: true });
try {
  const db = await getDatabase();
  const actor = await db<Actor>('uts_users').where({ active: true, role: 'super_admin' }).first('id', 'name', 'email', 'role', 'active');
  if (!actor) throw new Error('An active administrator is required.');
  const library = new DocumentStudioLibrary(db);
  const firms = await db('uts_business_records').where({ kind: 'firms' }).whereNull('deleted_at');
  // Prepare every layout before assigning any of them. Existing templates and
  // saved document print revisions remain available for historical printing.
  const prepared: { firmId: string; templateId: string; revision: number; versionId?: string; style: DistinctBillStyle }[] = [];
  const before = await db('uts_document_template_assignments').where({ document_kind: 'bills' });
  const backup = resolve(output, `assignments-before-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await writeFile(backup, JSON.stringify(before, null, 2));
  for (const entry of mapping) {
    const firm = firms.find(row => JSON.parse(row.data).name === entry.name);
    if (!firm) throw new Error(`Firm not found: ${entry.name}`);
    const existing = await db('uts_document_templates').where({ owner_firm_id: firm.id, document_kind: 'bills', name: distinctBillNames[entry.style] }).whereNull('archived_at').first();
    let templateId = existing?.id as string | undefined;
    if (!templateId) {
      const artwork = await distinctBillArtwork(entry.style);
      await writeFile(resolve(output, `${entry.style}-artwork.pdf`), artwork);
      const asset = await library.upload(actor, firm.id, 'background-pdf', artwork, 'application/pdf');
      templateId = (await library.create(actor, firm.id, distinctBillLayout(entry.style, asset), randomUUID())).id;
    }
    let detail = await library.get(actor, templateId);
    const background = detail.layout.stationery!.first!;
    const desired = distinctBillLayout(entry.style, { id: background.assetId, sha256: background.sha256 });
    if (hashTemplate(desired).sha256 !== hashTemplate(detail.layout).sha256) {
      await library.save(actor, templateId, detail.draftRevision!, desired, randomUUID());
      detail = await library.get(actor, templateId);
    }
    await writeFile(resolve(output, `${entry.style}.json`), JSON.stringify(detail.layout, null, 2));
    const pages: Record<string, number> = {};
    for (const profile of ['short', 'multipage']) {
      const preview = await library.previewLayout(actor, firm.id, detail.layout, profile);
      await writeFile(resolve(output, `${entry.style}-${profile}.pdf`), preview.bytes);
      pages[profile] = preview.pages;
    }
    prepared.push({ firmId: firm.id, templateId, revision: detail.draftRevision!, style: entry.style });
    console.log(JSON.stringify({ firm: entry.name, templateId, pages, phase: 'previewed' }));
  }
  if (apply) {
    for (const item of prepared) {
      const detail = await library.get(actor, item.templateId);
      const hash = hashTemplate(detail.layout).sha256;
      const version = detail.versions.find(v => v.validationState === 'render-validated' && v.sha256 === hash)
        ?? await library.publish(actor, item.templateId, item.revision, 'Structurally distinct portrait A4 bill requested by the user', randomUUID());
      item.versionId = version.id;
    }
    // Both publications must pass real short, multipage and tall-row rendering
    // before updating either current assignment.
    await db.transaction(async trx => {
      const transactionalLibrary = new DocumentStudioLibrary(trx);
      for (const item of prepared) {
        const previous = before.find(a => a.owner_firm_id === item.firmId);
        await transactionalLibrary.assign(actor, item.firmId, 'bills', {
          mode: 'custom', expectedRevision: previous?.revision ?? 0,
          publishedVersionId: item.versionId,
          reason: 'Apply distinct portrait A4 bill design; retain Umer Traders green format',
        }, randomUUID());
      }
    });
  }
  await writeFile(resolve(output, 'installation.json'), JSON.stringify({ applied: apply, backup, templates: prepared }, null, 2));
  console.log(JSON.stringify({ applied: apply, templates: prepared }));
} finally {
  await closeDatabase();
}
