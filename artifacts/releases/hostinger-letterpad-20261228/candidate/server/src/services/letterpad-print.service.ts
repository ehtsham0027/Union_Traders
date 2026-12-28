import type { Knex } from 'knex';
import { letterpadMarginsSchema } from '../shared/letterpad.js';
import type { PrintContext, PrintKind } from '../shared/document-studio/index.js';
import { checkedContext } from './print-context.service.js';
import { runPdfWorker } from './studio-render-runner.service.js';
import { WorkflowError } from './workflow-policy.service.js';

// Paper choice is an output preference, never a rewrite of retained print history.
// Call only after the caller has authorized this document and its owning firm.
export async function letterpadOptions(db: Knex, firmId: string, kind: PrintKind) {
  const row = await db('uts_firm_settings').where({ firm_id: firmId }).first();
  const template = (row ? JSON.parse(row.data) : {}).templates?.[kind];
  if (!template?.printMedium || template.printMedium === 'designed') return null;
  if (template.printMedium !== 'preprinted') throw new WorkflowError('Invalid print paper setting. Review the firm settings.', 422);
  const parsed = letterpadMarginsSchema.safeParse(template.letterpadMargins ?? {});
  if (!parsed.success) throw new WorkflowError('Invalid letter-pad margins. Review the firm settings.', 422);
  return parsed.data;
}

export async function letterpadPdf(context: PrintContext, margins: unknown) {
  const checked = checkedContext(context);
  const parsed = letterpadMarginsSchema.safeParse(margins);
  if (!parsed.success) throw new WorkflowError('Invalid letter-pad margins.', 422);
  return runPdfWorker({ type: 'letterpad', context: checked, margins: parsed.data });
}
