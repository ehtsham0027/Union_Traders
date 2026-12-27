import PDFDocument from 'pdfkit';
import { validateTemplate, defaultPolicy, visibleField, type FinancialPolicy, type TemplateLayout, type Block, type Background } from '../shared/document-studio/index.js';

export const referenceInvoiceStyles = {
  green: { name: 'Heritage Green', ink: '#173F24', light: '#E3EBDD', accent: '#173F24', font: 'Times-Roman' },
  purple: { name: 'Creative Purple & Coral', ink: '#3E104F', light: '#EEE7F5', accent: '#FF8279', font: 'Helvetica' },
  blue: { name: 'Modern Blue', ink: '#124D8D', light: '#E0EEFC', accent: '#368CE0', font: 'Helvetica' },
} as const;
export type ReferenceInvoiceStyle = keyof typeof referenceInvoiceStyles;
export const referenceDocumentNames = { invoices: 'Invoice', bills: 'Bill', 'delivery-challans': 'Delivery Challan' } as const;
export type ReferenceDocumentKind = keyof typeof referenceDocumentNames;

/** Passive vector stationery: no sample customer, financial, bank or signature data. */
export async function referenceInvoiceArtwork(style: ReferenceInvoiceStyle, monogram: string, kind: ReferenceDocumentKind = 'invoices', policy: FinancialPolicy = defaultPolicy(kind)): Promise<Buffer> {
  const s = referenceInvoiceStyles[style];
  const dc = kind === 'delivery-challans';
  const pdf = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false, compress: true });
  const chunks: Buffer[] = [];
  const completed = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', chunk => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const box = (x: number, y: number, w: number, h: number, fill: string) => pdf.rect(x, y, w, h).fill(fill);
  const line = (x: number, y: number, w: number, color: string = s.ink, weight = .6) => pdf.moveTo(x, y).lineTo(x + w, y).lineWidth(weight).stroke(color);
  const text = (value: string, x: number, y: number, size = 10, color: string = s.ink, font = 'Helvetica-Bold') => pdf.font(font).fontSize(size).fillColor(color).text(value, x, y, { width: 530, lineBreak: false });
  // Page 1 is the first-page artwork; page 2 is used on all continuation pages.
  for (const continuation of [false, true]) {
    pdf.addPage();
    if (style === 'green') {
      text(monogram, 24, 25, 34, s.ink, 'Times-Bold');
      pdf.moveTo(83, 24).lineTo(83, 93).lineWidth(.7).stroke(s.ink);
      line(24, 110, 547, s.ink, 1.8);
    } else if (style === 'purple') {
      box(24, 29, 54, 54, s.ink);
      pdf.save().moveTo(59, 29).lineTo(78, 29).lineTo(78, 83).lineTo(41, 83).closePath().fill(s.accent).restore();
      text(monogram, 29, 46, 22, '#FFFFFF');
      line(24, 110, 547, s.ink, .7);
    } else {
      pdf.save().moveTo(24, 35).lineTo(77, 35).lineTo(65, 48).lineTo(37, 48).closePath().fill(s.accent).restore();
      pdf.save().moveTo(38, 53).lineTo(59, 53).lineTo(38, 81).closePath().fill(s.ink).restore();
      line(24, 110, 547, s.accent, .8);
    }
    if (!continuation) {
      if (style === 'purple') {
        box(24, 218, 275, 6, s.accent);
        for (const y of [138, 172, 206]) {
          box(347, y, 224, 28, s.light);
          box(347, y, 4, 28, s.accent);
        }
      } else line(26, 214, style === 'green' ? 100 : 147, s.accent, 1.8);
      box(24, 252, 260, 25, style === 'green' ? s.ink : s.light);
      text(dc ? 'DELIVER TO' : 'BILL TO', 34, 259, 11, style === 'green' ? '#FFFFFF' : s.ink, style === 'green' ? 'Times-Bold' : 'Helvetica-Bold');
      if (style === 'green') {
        box(310, 252, 261, 25, s.light);
        text('PROJECT DETAILS', 320, 259, 11, s.ink, 'Times-Bold');
      }
    }
    // The item renderer owns all rows, wrapping, totals and pagination.
    box(24, continuation ? 140 : 350, 547, 29, s.light);
    line(24, continuation ? 139 : 349, 547, s.ink, .8);
    if (!dc || policy.showTotals) {
      line(317, 633, 254, s.ink, .4);
      box(310, 665, 261, 31, style === 'blue' ? s.light : s.ink);
      if (style === 'purple') box(433, 665, 138, 31, s.accent);
    }
    box(24, 710, 260, 98, s.light);
    line(24, 819, 547, s.accent, style === 'green' ? 1.7 : .7);
  }
  pdf.end();
  return completed;
}

export function referenceInvoiceLayout(style: ReferenceInvoiceStyle, asset: { id: string; sha256: string }, kind: ReferenceDocumentKind = 'invoices', policy: FinancialPolicy = defaultPolicy(kind)): TemplateLayout {
  const s = referenceInvoiceStyles[style];
  const dc = kind === 'delivery-challans';
  const effectivePolicy = dc ? policy : defaultPolicy(kind);
  const blocks: Block[] = [];
  const placements: NonNullable<TemplateLayout['design']>['placements'] = [];
  const add = (block: Block, x: number, y: number, width: number, height: number, on: 'first' | 'every' | 'last' = 'first', nextY = y) => {
    blocks.push(block);
    placements.push({ blockId: block.id, first: { x, y, width, height }, ...(on !== 'first' ? { continuation: { x, y: nextY, width, height } } : {}), on, direction: 'auto' });
  };
  const field = (id: string, binding: Extract<Block, { type: 'field' }>['binding'], x: number, y: number, width: number, height: number, options: Partial<Extract<Block, { type: 'field' }>> = {}, on: 'first' | 'every' | 'last' = 'first') =>
    add({ id, type: 'field', binding, format: 'text', ...options }, x, y, width, height, on);
  field('firm', 'firm.name', 94, 26, 477, 55, { style: { bold: true, fontSize: style === 'green' ? 21 : 22, color: s.ink } }, 'every');
  field('email', 'firm.email', 94, 85, 300, 18, { empty: 'hide', style: { fontSize: 8 } }, 'every');
  field('phone', 'firm.phone', 400, 85, 171, 18, { empty: 'hide', style: { fontSize: 8, align: 'right' } }, 'every');
  field('title', 'document.title', 24, 143, 285, 65, { style: { fontSize: dc ? 27 : 36, bold: true, color: s.ink } });
  field('number', 'document.number', 352, 144, 215, 25, { label: dc ? 'Challan no.' : kind === 'bills' ? 'Bill no.' : 'Invoice no.', style: { fontSize: 9, bold: true } });
  field('date', 'document.date', 352, 178, 215, 23, { label: dc ? 'Delivery date' : 'Issue date', format: 'date', style: { fontSize: 9 } });
  if (dc) field('po', 'purchaseOrder.number', 352, 212, 215, 23, { label: 'PO no.', empty: 'hide', style: { fontSize: 9 } });
  field('customer', 'customer.name', 30, 285, 250, 52, { style: { fontSize: 13, bold: true } });
  add({ id: 'items', type: 'itemsTable', source: 'items', repeatHeader: true, splitTallRows: true, style: { fontSize: 9 }, columns: [
    { binding: 'items[].description', label: dc ? 'Description of goods' : style === 'purple' ? 'SERVICES / ITEMS' : 'Description', width: 4.2, format: 'text' },
    { binding: 'items[].unitPrice', label: 'Unit price', width: 1.7, format: 'money' },
    { binding: 'items[].quantity', label: 'Qty', width: .7, format: 'quantity' },
    { binding: 'items[].taxAmount', label: 'Tax', width: 1.6, format: 'money' },
    { binding: 'items[].lineTotal', label: 'Amount', width: 1.8, format: 'money' },
  ].filter(column => visibleField(column.binding as Extract<Block, { type: 'field' }>['binding'], effectivePolicy)) as Extract<Block, { type: 'itemsTable' }>['columns'] }, 24, 350, 547, dc && !effectivePolicy.showTotals && !effectivePolicy.showTax ? 335 : 240, 'every', 140);
  placements[placements.length - 1].continuation!.height = dc && !effectivePolicy.showTotals && !effectivePolicy.showTax ? 545 : 450;
  const label = (id: string, text: string, x: number, y: number, width: number, color: string = s.ink, fontSize = 10) =>
    add({ id, type: 'text', text, style: { bold: true, fontSize, color } }, x, y, width, 20, 'last');
  if (effectivePolicy.showTotals) {
    label('subtotal-label', 'Subtotal', 320, 612, 78);
    label('total-label', dc ? 'TOTAL' : 'TOTAL DUE', 316, 673, 111, style === 'blue' ? s.ink : '#FFFFFF', 11);
    field('subtotal', 'totals.subtotal', 402, 611, 165, 22, { format: 'money', style: { fontSize: 11, align: 'right' } }, 'last');
    field('total', 'totals.grandTotal', 430, 672, 137, 22, { format: 'money', style: { fontSize: 12, bold: true, align: 'right', color: style === 'green' ? '#FFFFFF' : style === 'purple' ? '#24122D' : s.ink } }, 'last');
  }
  if (effectivePolicy.showTax) {
    label('tax-label', 'Tax', 320, 639, 78);
    field('tax', 'totals.tax', 402, 638, 165, 22, { format: 'money', style: { fontSize: 11, align: 'right' } }, 'last');
  }
  label('payment-heading', dc ? 'DELIVERY DETAILS' : 'PAYMENT INFORMATION', 32, 717, 245);
  label('terms-heading', dc ? 'RECEIPT ACKNOWLEDGEMENT' : 'TERMS', 317, 717, 245);
  add({ id: 'signature', type: 'signature', label: dc ? 'Receiver signature / stamp' : 'Authorized signatory', style: { fontSize: 8, align: 'center', color: s.ink } }, 350, 768, 215, 43, 'last');
  field('page-number', 'page.number', 537, 823, 32, 15, { format: 'integer', style: { fontSize: 7, align: 'right' } }, 'every');
  const pageNumber = blocks.pop()!;
  const fields: NonNullable<TemplateLayout['design']>['fields'] = [
    ...(dc ? [
      ['deliveredBy', 'Delivered by', 'document', 'text'], ['vehicleNumber', 'Vehicle no.', 'document', 'text'], ['receivedBy', 'Name', 'document', 'text'],
    ] : [
      ['bankName', 'Bank', 'firm', 'text'], ['accountName', 'Account name', 'firm', 'text'], ['accountNumber', 'Account no.', 'firm', 'text'],
      ['paymentTerms', 'Terms', 'firm', 'text'], ['dueDate', 'Due date', 'document', 'date'],
    ]),
    ...(style === 'green' ? [['projectName', 'Project', 'document', 'text'], ['projectLocation', 'Location', 'document', 'text']] : []),
  ].map(([id, label, scope, type]) => ({ id, label, scope, type, required: false, default: null, choices: [] })) as NonNullable<TemplateLayout['design']>['fields'];
  const customElements: NonNullable<TemplateLayout['design']>['customElements'] = [];
  const custom = (id: string, x: number, y: number, width: number, height: number, on: 'first' | 'last') => {
    const rect = { x, y, width, height };
    customElements.push({ id: `${id}-value`, fieldId: id, first: rect, ...(on === 'last' ? { continuation: { ...rect } } : {}), on, direction: 'auto' });
  };
  if (dc) {
    custom('deliveredBy', 32, 738, 245, 20, 'last');
    custom('vehicleNumber', 32, 760, 245, 28, 'last');
    custom('receivedBy', 317, 738, 250, 29, 'last');
  } else {
    custom('bankName', 32, 738, 245, 20, 'last');
    custom('accountName', 32, 759, 245, 28, 'last');
    custom('accountNumber', 32, 789, 245, 18, 'last');
    custom('paymentTerms', 317, 738, 250, 29, 'last');
    custom('dueDate', 352, 212, 215, 23, 'first');
  }
  if (style === 'green') { custom('projectName', 317, 285, 249, 23, 'first'); custom('projectLocation', 317, 310, 249, 23, 'first'); }
  const background = (sourcePage: number): Background => ({ assetId: asset.id, sha256: asset.sha256, sourcePage, box: { x: 0, y: 0, width: 595.28, height: 841.89 }, crop: { x: 0, y: 0, width: 1, height: 1 }, fit: 'stretch', alignX: 'center', alignY: 'center', rotation: 0, scale: 1, opacity: 1, layer: 'behind', visible: true });
  const layout: TemplateLayout = {
    schema: 'union-traders.document-template', schemaVersion: 3, fieldRegistryVersion: 1,
    name: `${s.name} ${referenceDocumentNames[kind]}`, documentKind: kind,
    page: { size: 'A4', orientation: 'portrait', margins: { top: 20, right: 20, bottom: 3, left: 20 }, headerHeight: 90, footerHeight: 20 },
    theme: { fontFamily: s.font, fontSize: 9, color: '#20252D', accentColor: s.ink, spacing: 8 },
    bands: { header: { repeat: 'everyPage', blocks: [] }, footer: { repeat: 'everyPage', blocks: [pageNumber] } }, body: blocks,
    design: { version: 1, placements, fields, customElements, itemColumns: [] },
    stationery: { version: 1, mode: 'full', offset: { x: 0, y: 0 }, first: background(1), continuation: background(2), final: null, overrides: [] },
  };
  const result = validateTemplate(layout, effectivePolicy);
  if (!result.success) throw new Error(JSON.stringify(result.errors));
  return result.data;
}
