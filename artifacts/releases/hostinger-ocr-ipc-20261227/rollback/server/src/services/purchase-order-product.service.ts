import { normalizeOcr } from '../shared/ocr.js';

const normalizedName = (value: unknown) => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();

/** Saved product IDs take precedence over names, which may have changed. */
export function purchaseOrderContainsProduct(
  source: { result: string; review_data?: string | null; bill_id?: string | null; purchase_order_data?: string | null },
  product: { id: string; name: string },
): boolean {
  const review = source.review_data ? JSON.parse(source.review_data) : null;
  const saved = source.purchase_order_data ? JSON.parse(source.purchase_order_data) : null;
  // A converted PO retains its reviewed line snapshot. For an unfinished PO,
  // a saved review supersedes OCR even when its items have invalid amounts.
  const items = source.bill_id && Array.isArray(saved?.items) ? saved.items
    : Array.isArray(review?.items) ? review.items
    : normalizeOcr(JSON.parse(source.result)).items;
  return items.some((item: { itemId?: string | null; description?: string }) => item.itemId
    ? item.itemId === product.id
    : !!normalizedName(product.name) && normalizedName(item.description) === normalizedName(product.name));
}
