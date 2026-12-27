import PDFDocument from 'pdfkit';
import { validateTemplate, type TemplateLayout, type Block, type Background } from '../shared/document-studio/index.js';

export type DistinctBillStyle = 'four-star' | 'ak-associates';
export const distinctBillNames = {
  'four-star': 'Four Star Sidebar Bill',
  'ak-associates': 'A.K Corporate Ledger Bill',
} as const;

/** Passive vector artwork; business values are supplied by the print context. */
export async function distinctBillArtwork(style: DistinctBillStyle): Promise<Buffer> {
  const pdf = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const chunks: Buffer[] = [];
  const result = new Promise<Buffer>((resolve, reject) => {
    pdf.on('data', chunk => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
  });
  const rect = (x: number, y: number, w: number, h: number, color: string) => pdf.rect(x, y, w, h).fill(color);
  const line = (x: number, y: number, w: number, color: string, weight = .6) => pdf.moveTo(x, y).lineTo(x + w, y).lineWidth(weight).stroke(color);
  const text = (s: string, x: number, y: number, size: number, color: string) => pdf.font('Helvetica-Bold').fontSize(size).fillColor(color).text(s, x, y, { lineBreak: false });
  // Separate source pages allow continuation artwork to evolve independently.
  for (let page = 0; page < 2; page++) {
    pdf.addPage();
    if (style === 'four-star') {
      rect(0, 0, 178, 841.89, '#F0EBF5');
      rect(178, 0, 417.28, 126, '#351544');
      rect(178, 126, 417.28, 5, '#FF8279');
      rect(32, 32, 64, 64, '#351544');
      text('FS', 42, 48, 27, '#FFFFFF');
      rect(32, 102, 95, 4, '#FF8279');
      text('BILL TO', 32, 293, 9, '#735C7D');
      text('ORDER REFERENCE', 32, 430, 8, '#735C7D');
      text('ITEMS & SERVICES', 202, 156, 10, '#351544');
      line(202, 178, 365, '#351544', 1.2);
      rect(24, 685, 130, 70, '#351544');
      rect(24, 755, 130, 5, '#FF8279');
      line(202, 786, 365, '#D8CCDF');
    } else {
      rect(32, 30, 48, 48, '#164D73');
      text('AK', 39, 43, 22, '#FFFFFF');
      line(32, 100, 531, '#164D73', 1.5);
      rect(32, 116, 531, 44, '#F0F4F7');
      text('BILL TO', 32, 180, 8, '#5C6E7D');
      rect(32, 604, 531, 90, '#F0F4F7');
      rect(386, 604, 177, 90, '#164D73');
      line(32, 720, 531, '#CBD5DD');
      line(32, 803, 531, '#164D73');
    }
  }
  pdf.end();
  return result;
}

export function distinctBillLayout(style: DistinctBillStyle, asset: { id: string; sha256: string }): TemplateLayout {
  const sidebar = style === 'four-star';
  const ink = sidebar ? '#351544' : '#164D73';
  const blocks: Block[] = [];
  const placements: NonNullable<TemplateLayout['design']>['placements'] = [];
  const add = (block: Block, x: number, y: number, width: number, height: number, on: 'first' | 'every' | 'last' = 'every') => {
    blocks.push(block);
    const box = { x, y, width, height };
    placements.push({ blockId: block.id, first: box, ...(on !== 'first' ? { continuation: { ...box } } : {}), on, direction: 'auto' });
  };
  const field = (id: string, binding: Extract<Block, { type: 'field' }>['binding'], x: number, y: number, w: number, h: number, options: Partial<Extract<Block, { type: 'field' }>> = {}, on: 'first' | 'every' | 'last' = 'every') =>
    add({ id, type: 'field', binding, format: 'text', ...options }, x, y, w, h, on);
  const label = (id: string, text: string, x: number, y: number, w: number, color = ink, size = 9, on: 'every' | 'last' = 'last') =>
    add({ id, type: 'text', text, style: { bold: true, fontSize: size, color } }, x, y, w, 18, on);
  if (sidebar) {
    field('firm', 'firm.name', 202, 30, 365, 58, { style: { bold: true, fontSize: 24, color: '#FFFFFF' } });
    field('email', 'firm.email', 202, 98, 230, 18, { empty: 'hide', style: { fontSize: 8, color: '#FFFFFF' } });
    field('phone', 'firm.phone', 438, 98, 130, 18, { empty: 'hide', style: { fontSize: 8, color: '#FFFFFF', align: 'right' } });
    field('title', 'document.title', 32, 142, 122, 48, { style: { fontSize: 36, bold: true, color: ink } });
    field('number', 'document.number', 32, 200, 122, 50, { label: 'No.', style: { fontSize: 9, bold: true, color: ink } });
    field('date', 'document.date', 32, 256, 122, 24, { format: 'date', style: { fontSize: 10 } });
    field('customer', 'customer.name', 32, 316, 122, 98, { style: { fontSize: 12, bold: true, color: ink } });
    field('po', 'purchaseOrder.number', 32, 451, 122, 53, { empty: 'hide', style: { fontSize: 10 } });
    label('subtotal-label', 'SUBTOTAL', 32, 566, 122, '#735C7D', 8);
    field('subtotal', 'totals.subtotal', 32, 589, 122, 32, { format: 'money', style: { fontSize: 12, bold: true } }, 'last');
    label('tax-label', 'TAX', 32, 630, 122, '#735C7D', 8);
    field('tax', 'totals.tax', 32, 651, 122, 28, { format: 'money', style: { fontSize: 11 } }, 'last');
    label('total-label', 'TOTAL DUE', 32, 696, 114, '#FFFFFF', 9);
    field('grand-total', 'totals.grandTotal', 32, 721, 114, 30, { format: 'money', style: { fontSize: 13, bold: true, color: '#FFFFFF' } }, 'last');
    field('remarks', 'document.remarks', 202, 664, 365, 52, { empty: 'hide', style: { fontSize: 9 } }, 'last');
    add({ id: 'authorized', type: 'signature', label: 'Authorized signature / stamp', style: { fontSize: 8, color: ink } }, 360, 732, 207, 45, 'last');
    label('footer-note', 'FOUR STAR  /  BILLING', 202, 798, 300, '#735C7D', 8, 'every');
  } else {
    field('firm', 'firm.name', 96, 30, 314, 42, { style: { bold: true, fontSize: 20, color: ink } });
    field('phone', 'firm.phone', 96, 77, 152, 17, { empty: 'hide', style: { fontSize: 8 } });
    field('email', 'firm.email', 254, 77, 172, 17, { empty: 'hide', style: { fontSize: 8 } });
    field('title', 'document.title', 438, 32, 125, 50, { style: { fontSize: 32, bold: true, color: ink, align: 'right' } });
    field('number', 'document.number', 44, 129, 161, 24, { label: 'Bill', style: { fontSize: 9, bold: true } });
    field('date', 'document.date', 217, 129, 150, 24, { label: 'Date', format: 'date', style: { fontSize: 9 } });
    field('po', 'purchaseOrder.number', 379, 129, 172, 24, { label: 'PO', empty: 'hide', style: { fontSize: 9 } });
    field('customer', 'customer.name', 88, 176, 475, 45, { style: { fontSize: 12, bold: true } });
    label('subtotal-label', 'SUBTOTAL', 46, 620, 145, '#5C6E7D', 8);
    field('subtotal', 'totals.subtotal', 46, 648, 145, 34, { format: 'money', style: { fontSize: 14, bold: true, color: ink } }, 'last');
    label('tax-label', 'TAX', 223, 620, 145, '#5C6E7D', 8);
    field('tax', 'totals.tax', 223, 648, 145, 34, { format: 'money', style: { fontSize: 14, bold: true, color: ink } }, 'last');
    label('total-label', 'AMOUNT PAYABLE', 400, 620, 149, '#FFFFFF', 8);
    field('grand-total', 'totals.grandTotal', 400, 648, 149, 34, { format: 'money', style: { fontSize: 14, bold: true, color: '#FFFFFF' } }, 'last');
    field('remarks', 'document.remarks', 32, 733, 284, 55, { empty: 'hide', style: { fontSize: 9 } }, 'last');
    add({ id: 'authorized', type: 'signature', label: 'For M/S A.K Associates', style: { fontSize: 8, color: ink, align: 'right' } }, 355, 740, 208, 45, 'last');
    label('footer-note', 'A.K ASSOCIATES  /  ACCOUNTS', 32, 815, 350, '#5C6E7D', 7, 'every');
  }
  const columns: Extract<Block, { type: 'itemsTable' }>['columns'] = sidebar ? [
    { binding: 'items[].description', label: 'ITEM / SERVICE', width: 3.1, format: 'text' },
    { binding: 'items[].quantity', label: 'QTY', width: .8, format: 'quantity' },
    { binding: 'items[].unitPrice', label: 'RATE', width: 1.7, format: 'money' },
    { binding: 'items[].taxAmount', label: 'TAX', width: 1.6, format: 'money' },
    { binding: 'items[].lineTotal', label: 'TOTAL', width: 1.8, format: 'money' },
  ] : [
    { binding: 'items[].description', label: 'PARTICULARS', width: 4.1, format: 'text' },
    { binding: 'items[].quantity', label: 'QTY', width: .7, format: 'quantity' },
    { binding: 'items[].unitPrice', label: 'UNIT RATE', width: 1.8, format: 'money' },
    { binding: 'items[].taxAmount', label: 'TAX', width: 1.5, format: 'money' },
    { binding: 'items[].lineTotal', label: 'LINE TOTAL', width: 1.9, format: 'money' },
  ];
  add({ id: 'items', type: 'itemsTable', source: 'items', repeatHeader: true, splitTallRows: true, columns, style: { fontSize: sidebar ? 8 : 9 } }, sidebar ? 202 : 32, sidebar ? 190 : 232, sidebar ? 365 : 531, sidebar ? 450 : 348);
  field('page-number', 'page.number', 526, 815, 37, 16, { label: 'Page', format: 'integer', style: { fontSize: 7, align: 'right' } });
  const pageNumber = blocks.pop()!;
  const background = (sourcePage: number): Background => ({ assetId: asset.id, sha256: asset.sha256, sourcePage, box: { x: 0, y: 0, width: 595.28, height: 841.89 }, crop: { x: 0, y: 0, width: 1, height: 1 }, fit: 'stretch', alignX: 'center', alignY: 'center', rotation: 0, scale: 1, opacity: 1, layer: 'behind', visible: true });
  const layout: TemplateLayout = {
    schema: 'union-traders.document-template', schemaVersion: 3, fieldRegistryVersion: 1,
    name: distinctBillNames[style], documentKind: 'bills',
    page: { size: 'A4', orientation: 'portrait', margins: { top: 20, right: 20, bottom: 8, left: 20 }, headerHeight: 0, footerHeight: 20 },
    theme: { fontFamily: 'Helvetica', fontSize: 9, color: '#20252D', accentColor: sidebar ? '#CBBED4' : '#C5D2DB', spacing: 6 },
    bands: { header: { repeat: 'everyPage', blocks: [] }, footer: { repeat: 'everyPage', blocks: [pageNumber] } },
    body: blocks, design: { version: 1, placements, fields: [], customElements: [], itemColumns: [] },
    stationery: { version: 1, mode: 'full', offset: { x: 0, y: 0 }, first: background(1), continuation: background(2), final: null, overrides: [] },
  };
  const parsed = validateTemplate(layout);
  if (!parsed.success) throw new Error(JSON.stringify(parsed.errors));
  return parsed.data;
}
