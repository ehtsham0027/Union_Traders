import {formatDate} from '../shared/date-display.js';
import PDFDocument from 'pdfkit';
import { Decimal } from 'decimal.js';
import { validatePrintContext, type PrintContext } from '../shared/document-studio/index.js';
import { letterpadMarginsSchema } from '../shared/letterpad.js';
import { RENDER_LIMITS, supported } from './studio-flow-renderer.service.js';
import { WorkflowError } from './workflow-policy.service.js';

/** Body-only output for physical stationery. No assets, firm branding or
 * arbitrary template/header/footer text are rendered. Stored originals are untouched. */
export async function renderLetterpad(input: PrintContext, margins: unknown): Promise<Buffer> {
  const parsed = validatePrintContext(input), paper = letterpadMarginsSchema.safeParse(margins);
  if (!parsed.success || !paper.success) throw new WorkflowError('Invalid letter-pad print data or margins.', 422);
  const c = parsed.data, mm = 72 / 25.4;
  const left = paper.data.left * mm, top = paper.data.top * mm;
  const right = 595.28 - paper.data.right * mm, bottom = 841.89 - paper.data.bottom * mm;
  const width = right - left;
  const normal = c.rendering.mode === 'legacy' ? c.rendering.legacySettings.fontFamily : 'Helvetica';
  const bold = normal === 'Times-Roman' ? 'Times-Bold' : normal === 'Courier' ? 'Courier-Bold' : 'Helvetica-Bold';
  const flags = c.rendering.mode === 'legacy' ? c.rendering.legacySettings : null;
  const pdf = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, bufferPages: true,
    info: { Title: `${c.document.title} ${c.document.number} - preprinted paper copy` } });
  const chunks: Buffer[] = []; let bytes = 0, characters = 0;
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', chunk => { bytes += chunk.length; if (bytes > RENDER_LIMITS.bytes) { pdf.destroy(new Error('PDF byte limit.')); return; } chunks.push(chunk); });
    pdf.on('error', reject); pdf.on('end', () => resolve(Buffer.concat(chunks)));
  });
  // Attach rejection immediately, including errors raised during synchronous layout.
  void done.catch(() => {});
  let y = top, pages = 0;
  const clean = (value: string) => {
    characters += value.length;
    if (characters > RENDER_LIMITS.characters) throw new WorkflowError('Letter-pad character budget exceeded.', 422);
    return supported(value, 'letterpad');
  };
  const money = (value: string) => {
    // Format authoritative DECIMAL strings; never recompute totals or use Number.
    const [whole, fraction] = new Decimal(value).toFixed(c.format.moneyPlaces).split('.');
    return `${c.format.currency} ${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}${fraction === undefined ? '' : '.' + fraction}`;
  };
  const wrap = (value: string, available: number, size = 9, strong = false) => {
    pdf.font(strong ? bold : normal).fontSize(size);
    const lines: string[] = []; let line = '';
    for (const char of clean(value)) {
      if (char === '\n') { lines.push(line); line = ''; continue; }
      if (line && pdf.widthOfString(line + char) > available) { lines.push(line); line = ''; }
      line += char;
    }
    lines.push(line); return lines;
  };
  const draw = (value: string, x: number, at: number, available: number, size = 9, strong = false) => {
    pdf.font(strong ? bold : normal).fontSize(size).fillColor('#111111');
    if (pdf.widthOfString(value) > available + .01) throw new WorkflowError('Letter-pad text exceeds its column.', 422);
    // Lines are already measured. Supplying width re-enables PDFKit wrapping,
    // even with lineBreak:false, and can silently draw a second line in the footer.
    pdf.text(value, x, at, { lineBreak: false });
  };
  const newPage = () => {
    if (++pages > RENDER_LIMITS.pages) throw new WorkflowError('Letter-pad page limit exceeded.', 422);
    pdf.addPage(); y = top;
  };
  const paragraph = (value: string, size = 9, strong = false) => {
    const height = size * 1.5;
    for (const line of wrap(value, width, size, strong)) {
      if (y + height > bottom) newPage();
      draw(line, left, y, width, size, strong); y += height;
    }
    y += 5;
  };
  const columns = [
    { label: 'Description', weight: 5 },
    ...(flags?.showQuantity === false ? [] : [{ label: 'Qty', weight: 1 }]),
    ...(c.policy.showPrices ? [{ label: 'Unit price', weight: 2 }] : []),
    ...(c.policy.showTax ? [{ label: 'Tax', weight: 2 }] : []),
    ...(c.policy.showTotals ? [{ label: 'Amount', weight: 2 }] : []),
  ];
  const weight = columns.reduce((sum, column) => sum + column.weight, 0);
  const widths = columns.map(column => width * column.weight / weight);
  const tableHeader = () => {
    let x = left; columns.forEach((column, i) => { draw(column.label, x + 3, y + 4, widths[i] - 6, 8, true); x += widths[i]; });
    pdf.moveTo(left, y + 19).lineTo(right, y + 19).lineWidth(.5).strokeColor('#777777').stroke(); y += 24;
  };
  try {
    newPage();
    paragraph(`${c.document.title}: ${c.document.number}`, 14, true);
    paragraph(`Date: ${formatDate(c.document.date)}`);
    paragraph(`Customer: ${c.customer.name}`);
    if (flags?.showPo !== false && c.purchaseOrder.number) paragraph(`PO: ${c.purchaseOrder.number}${c.purchaseOrder.date ? ' / ' + formatDate(c.purchaseOrder.date) : ''}`);
    if (y + 40 > bottom) newPage();
    tableHeader();
    for (const item of c.items) {
      const values = [item.description,
        ...(flags?.showQuantity === false ? [] : [item.quantity]),
        ...(c.policy.showPrices ? [money(item.unitPrice)] : []),
        ...(c.policy.showTax ? [(item.taxRate ? item.taxRate + '% / ' : '') + money(item.taxAmount)] : []),
        ...(c.policy.showTotals ? [money(item.lineTotal)] : []),
      ];
      const lines = values.map((value, i) => wrap(value, widths[i] - 6));
      const count = Math.max(...lines.map(value => value.length)); let offset = 0;
      while (offset < count) {
        if (y + 22 > bottom) { newPage(); tableHeader(); }
        const take = Math.min(count - offset, Math.floor((bottom - y - 8) / 14));
        if (take < 1) throw new WorkflowError('Letter-pad table cannot fit within its margins.', 422);
        let x = left;
        lines.forEach((cell, i) => { cell.slice(offset, offset + take).forEach((line, j) => draw(line, x + 3, y + 3 + j * 14, widths[i] - 6)); x += widths[i]; });
        y += take * 14 + 8; offset += take;
        pdf.moveTo(left, y - 2).lineTo(right, y - 2).lineWidth(.3).strokeColor('#aaaaaa').stroke();
      }
    }
    y += 8;
    if (c.policy.showTotals) {
      if (y + 60 > bottom) newPage();
      paragraph('Subtotal: ' + money(c.totals.subtotal));
      if (c.policy.showTax) paragraph('Tax: ' + money(c.totals.tax));
      paragraph('Grand total: ' + money(c.totals.grandTotal), 10, true);
    }
    if (flags?.showRemarks !== false && c.document.remarks) paragraph(c.document.remarks);
    if (flags?.showReceivedBy) paragraph('________________   ' + c.presentation.receivedByLabel);
    if (flags?.showAuthorizedBy) paragraph('________________   ' + c.presentation.authorizedByLabel);
    pdf.end(); return await done;
  } catch (error) { pdf.destroy(); throw error; }
}
