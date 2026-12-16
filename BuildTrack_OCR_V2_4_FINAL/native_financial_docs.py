"""Native-table parsers for Punjab e-Procurement quoted-price and comparative PDFs.

These documents are usually digitally generated PDFs with selectable text. The
parser uses the PDF's native table/text layer first (more accurate than OCR),
while the existing Tesseract purchase-order path remains unchanged. All outputs
remain review-only; no financial posting is authorized by this module.
"""
from __future__ import annotations

import re
from collections import OrderedDict
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

MONEY_QUANT = Decimal("0.01")

QUOTE_HEADERS = [
    "item_category", "item", "unit", "pack_size", "price", "quantity",
    "amount", "tax_percent", "tax_inclusive_amount", "delivery_date",
]
COMPARATIVE_HEADERS = [
    "supplier_name", "item_category", "pa_specification", "supplier_specification",
    "unit", "pack_size", "quantity", "price", "amount", "tax_percent",
    "tax_inclusive_amount", "supplier_total_tax_inclusive_amount", "delivery_date",
    "quoted_delivery_date", "contract_awarded", "non_responsive", "non_responsive_reason",
]


def _clean(value: Any) -> str:
    return " ".join(str(value or "").replace("\u00a0", " ").split()).strip()


def _norm(value: Any) -> str:
    return re.sub(r"[^a-z0-9]+", " ", _clean(value).lower()).strip()


def _decimal(value: Any) -> str | None:
    text = _clean(value)
    if not text or text in {"-", "—", "–", "n/a", "na"}:
        return None
    text = re.sub(r"(?i)\b(?:PKR|Rs)\.?\s*", "", text)
    text = text.replace(",", "").replace(" ", "")
    if not re.fullmatch(r"\d+(?:\.\d+)?", text):
        return None
    try:
        return format(Decimal(text).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP), "f")
    except InvalidOperation:
        return None



def _number(value: Any) -> str | None:
    """Parse a non-currency quantity/pack size without adding trailing decimals."""
    text = _clean(value).replace(",", "")
    if not text or not re.fullmatch(r"\d+(?:\.\d+)?", text):
        return None
    try:
        number = Decimal(text)
        if number == number.to_integral_value():
            return str(int(number))
        return format(number.normalize(), "f")
    except InvalidOperation:
        return None


def _percent(value: Any) -> str | None:
    text = _clean(value).replace("%", "").replace(",", "")
    if not text or not re.fullmatch(r"\d+(?:\.\d+)?", text):
        return None
    try:
        return format(Decimal(text).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP), "f")
    except InvalidOperation:
        return None


def _date(value: Any, year_hint: str | None = None) -> tuple[str | None, str | None]:
    raw = _clean(value)
    if not raw:
        return None, None
    raw = raw.replace(",", " ")
    raw = _clean(raw)
    patterns = ("%d %b %Y", "%d %B %Y", "%d %b %y", "%d %B %y")
    match = re.search(r"\b(\d{1,2})\s+([A-Za-z]{3,9})\s*(\d{2,4})?\b", raw)
    if not match:
        return None, raw
    day, month, year = match.groups()
    year = year or year_hint
    if not year:
        return None, raw
    if len(year) == 2:
        year = "20" + year
    candidate = f"{day} {month} {year}"
    for fmt in patterns:
        try:
            parsed = datetime.strptime(candidate, fmt)
            return parsed.date().isoformat(), raw
        except ValueError:
            continue
    return None, raw


def _header_kind(row: list[Any]) -> str | None:
    cells = [_norm(x) for x in row]
    joined = " | ".join(cells)
    if len(cells) >= 16 and "supplier name" in joined and "contract awarded" in joined and "non responsive" in joined:
        if "pa specification" in joined and "supplier specification" in joined:
            return "comparative_statement"
    if len(cells) == 10 and "item product" in joined and "specification" in joined and "unit price" in joined and "tax inclusive" in joined and "delivery date" in joined:
        if "supplier name" not in joined and "quoted delivery" not in joined:
            return "quoted_price"
    return None


def _first_table(page):
    try:
        tables = page.extract_tables()
    except Exception:
        return None
    candidates = [t for t in (tables or []) if t and max((len(r) for r in t if r), default=0) >= 8]
    return max(candidates, key=lambda t: len(t)) if candidates else None


def _metadata(doc_type: str, text: str) -> dict[str, Any]:
    lines = [_clean(x) for x in (text or "").splitlines() if _clean(x)]
    meta: dict[str, Any] = {}
    if doc_type == "comparative_statement":
        for key, pattern in (
            ("office_name", r"Office\s+Name\s*:\s*(.+)"),
            ("activity_no", r"Activity\s+No\s*:\s*([A-Z0-9-]+)"),
            ("activity_name", r"Activity\s+Name\s*:\s*(.+)"),
        ):
            m = re.search(pattern, text or "", re.I)
            meta[key] = _clean(m.group(1)) if m else None
    else:
        # The quoted-price PDF supplied for this project prints the office name
        # as the first standalone line and has no visible supplier/quotation ID.
        meta["office_name"] = lines[0] if lines else None
        meta["supplier_name"] = None
        meta["quotation_reference"] = None
    return meta


def _make_evidence(value: Any, page_no: int, row_no: int, source: str = "native_pdf_table") -> dict[str, Any]:
    return {
        "value": value,
        "method": source,
        "source_page": page_no,
        "source_table_row": row_no,
        "review_required": value is None,
        "candidates": ([{"value": value, "source": source, "page": page_no, "row": row_no}] if value is not None else []),
    }


def _is_continuation_row(cells: list[str], doc_type: str) -> bool:
    if not cells or not cells[0]:
        return False
    if doc_type != "comparative_statement":
        return False
    # In the supplied e-Procurement PDF, a supplier name wraps across the page
    # boundary; the continuation row contains only the remainder plus year text.
    item_columns = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 14, 15, 16]
    return not any(cells[i] for i in item_columns if i < len(cells)) and bool(re.search(r"[A-Za-z]", cells[0]))


def _row_has_item(cells: list[str], doc_type: str) -> bool:
    if doc_type == "quoted_price":
        return any(cells[i] for i in (1, 4, 5, 6) if i < len(cells))
    return any(cells[i] for i in (2, 6, 7, 8) if i < len(cells))


def _native_financial_document(pdf):
    """Return a complete quote/comparative result, or None if not this document type."""
    detected_type = None
    first_header = None
    first_header_page = None
    first_header_row = None
    page_tables = []

    for page in pdf.pages:
        table = _first_table(page)
        page_tables.append(table)
        if detected_type is None and table:
            for ri, row in enumerate(table[:4]):
                kind = _header_kind(row)
                if kind:
                    detected_type, first_header, first_header_page, first_header_row = kind, row, page.page_number, ri
                    break

    if detected_type is None or first_header is None:
        return None

    expected_cols = 10 if detected_type == "quoted_price" else 17
    headers = QUOTE_HEADERS if detected_type == "quoted_price" else COMPARATIVE_HEADERS
    all_rows: list[dict[str, Any]] = []
    page_info = []
    field_evidence: dict[str, Any] = {}
    year_hint = None
    first_text = pdf.pages[0].extract_text() or ""
    year_matches = re.findall(r"\b(20\d{2})\b", first_text)
    if year_matches:
        year_hint = year_matches[0]

    supplier_partial: str | None = None
    supplier_current: str | None = None
    continuation_events = []

    for page_index, (page, table) in enumerate(zip(pdf.pages, page_tables), start=1):
        page_start = len(all_rows)
        if not table:
            page_info.append({"page": page.page_number, "type": detected_type + "_continuation", "method": "native_pdf_table", "row_indices": []})
            continue
        page_rows_added = []
        for local_ri, raw_row in enumerate(table):
            cells = [_clean(x) for x in (raw_row or [])]
            if len(cells) < expected_cols:
                cells += [""] * (expected_cols - len(cells))
            elif len(cells) > expected_cols:
                cells = cells[:expected_cols]

            if _header_kind(raw_row or []) == detected_type:
                continue
            if not any(cells):
                continue

            if detected_type == "comparative_statement" and _is_continuation_row(cells, detected_type):
                continuation = cells[0]
                if supplier_partial and supplier_partial.endswith("&"):
                    supplier_full = _clean(supplier_partial + " " + continuation)
                    for existing in all_rows:
                        if existing.get("supplier_name") == supplier_partial:
                            existing["supplier_name"] = supplier_full
                    continuation_events.append({"page": page.page_number, "continued_supplier": supplier_full})
                    supplier_current = supplier_full
                    supplier_partial = None
                continue

            if not _row_has_item(cells, detected_type):
                continue

            if detected_type == "quoted_price":
                item_category, item, unit, pack_size, price, quantity, amount, tax_pct, inclusive, delivery = cells
                delivery_iso, delivery_raw = _date(delivery, year_hint)
                price_v = _decimal(price); qty_v = _decimal(quantity); amount_v = _decimal(amount)
                tax_pct_v = _percent(tax_pct); inclusive_v = _decimal(inclusive)
                tax_amount = None
                if amount_v is not None and tax_pct_v is not None:
                    tax_amount = format((Decimal(amount_v) * Decimal(tax_pct_v) / Decimal(100)).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP), "f")
                row = {
                    "description": item_category or None,
                    "item_category": item_category or None,
                    "item": item or None,
                    "unit": unit or None,
                    "pack_size": _number(pack_size),
                    "price": price_v,
                    "quantity": _number(quantity),
                    "amount": amount_v,
                    "tax_percent": tax_pct_v,
                    "tax": tax_amount,
                    "tax_amount": tax_amount,
                    "tax_inclusive_amount": inclusive_v,
                    "delivery_date": delivery_iso,
                    "delivery_date_text": delivery_raw or delivery or None,
                    "supplier_name": None,
                }
                field_map = {
                    "description": item_category or None, "item": item or None, "unit": unit or None,
                    "pack_size": row["pack_size"], "price": price_v, "quantity": qty_v,
                    "amount": amount_v, "tax_percent": tax_pct_v, "tax_inclusive_amount": inclusive_v,
                    "delivery_date": delivery_iso,
                }
            else:
                (supplier, item_category, pa_spec, supplier_spec, unit, pack_size, quantity,
                 price, amount, tax_pct, inclusive, supplier_total, delivery, quoted_delivery,
                 awarded, nonresponsive, nonresponsive_reason) = cells
                supplier = _clean(supplier)
                if supplier:
                    supplier_current = supplier
                    if supplier.endswith("&"):
                        supplier_partial = supplier
                    elif supplier_partial and supplier != supplier_partial:
                        supplier_partial = None
                else:
                    supplier = supplier_current or ""
                delivery_iso, delivery_raw = _date(delivery, year_hint)
                quoted_iso, quoted_raw = _date(quoted_delivery, year_hint)
                price_v = _decimal(price); qty_v = _decimal(quantity); amount_v = _decimal(amount)
                tax_pct_v = _percent(tax_pct); inclusive_v = _decimal(inclusive)
                supplier_total_v = _decimal(supplier_total)
                tax_amount = None
                if amount_v is not None and tax_pct_v is not None:
                    tax_amount = format((Decimal(amount_v) * Decimal(tax_pct_v) / Decimal(100)).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP), "f")
                row = {
                    "supplier_name": supplier or None,
                    "description": item_category or None,
                    "item_category": item_category or None,
                    "pa_specification": pa_spec or None,
                    "item": pa_spec or None,
                    "supplier_specification": supplier_spec or None,
                    "unit": unit or None,
                    "pack_size": _number(pack_size),
                    "quantity": _number(quantity),
                    "price": price_v,
                    "amount": amount_v,
                    "tax_percent": tax_pct_v,
                    "tax": tax_amount,
                    "tax_amount": tax_amount,
                    "tax_inclusive_amount": inclusive_v,
                    "supplier_total_tax_inclusive_amount": supplier_total_v,
                    "delivery_date": delivery_iso,
                    "delivery_date_text": delivery_raw or delivery or None,
                    "quoted_delivery_date": quoted_iso,
                    "quoted_delivery_date_text": quoted_raw or quoted_delivery or None,
                    "contract_awarded": awarded or None,
                    "non_responsive": nonresponsive or None,
                    "non_responsive_reason": nonresponsive_reason or None,
                }
                field_map = {k: row.get(k) for k in (
                    "supplier_name", "item_category", "pa_specification", "supplier_specification",
                    "unit", "pack_size", "quantity", "price", "amount", "tax_percent",
                    "tax_inclusive_amount", "supplier_total_tax_inclusive_amount", "delivery_date",
                    "quoted_delivery_date", "contract_awarded", "non_responsive", "non_responsive_reason",
                )}

            global_index = len(all_rows)
            all_rows.append(row)
            page_rows_added.append(global_index)
            for field, value in field_map.items():
                field_evidence[f"{global_index}.{field}"] = _make_evidence(value, page.page_number, local_ri)

        page_info.append({
            "page": page.page_number,
            "type": detected_type if page_index == 1 else detected_type + "_continuation",
            "method": "native_pdf_table",
            "row_indices": page_rows_added,
            "row_count": len(page_rows_added),
        })

    if not all_rows:
        return None

    first_page_text = pdf.pages[0].extract_text() or ""
    metadata = _metadata(detected_type, first_page_text)
    if detected_type == 'comparative_statement':
        metadata['matching_reference'] = metadata.get('activity_no')
    metadata_evidence = {k: _make_evidence(v, 1, 0, "native_pdf_text") for k, v in metadata.items()}

    validation: dict[str, bool] = {}
    for i, row in enumerate(all_rows, start=1):
        qty = row.get("quantity"); price = row.get("price"); amount = row.get("amount")
        validation[f"row_{i}_quantity_times_price"] = bool(qty is not None and price is not None and amount is not None and Decimal(qty) * Decimal(price) == Decimal(amount))
        inclusive = row.get("tax_inclusive_amount"); pct = row.get("tax_percent")
        if amount is not None and pct is not None and inclusive is not None:
            expected = (Decimal(amount) * (Decimal(1) + Decimal(pct) / Decimal(100))).quantize(MONEY_QUANT, rounding=ROUND_HALF_UP)
            validation[f"row_{i}_tax_inclusive_amount"] = expected == Decimal(inclusive)
        else:
            validation[f"row_{i}_tax_inclusive_amount"] = False

    supplier_summaries = []
    totals: dict[str, Any] = {}
    if detected_type == "quoted_price":
        subtotal = sum((Decimal(r["amount"]) for r in all_rows if r.get("amount") is not None), Decimal(0))
        tax_total = sum((Decimal(r["tax_amount"]) for r in all_rows if r.get("tax_amount") is not None), Decimal(0))
        inclusive_total = sum((Decimal(r["tax_inclusive_amount"]) for r in all_rows if r.get("tax_inclusive_amount") is not None), Decimal(0))
        totals = {
            "subtotal": format(subtotal.quantize(MONEY_QUANT), "f"),
            "tax_total": format(tax_total.quantize(MONEY_QUANT), "f"),
            "grand_total": format(inclusive_total.quantize(MONEY_QUANT), "f"),
            "source": "calculated_from_line_items_not_printed_as_document_totals",
        }
    else:
        groups: OrderedDict[str, list[dict[str, Any]]] = OrderedDict()
        for row in all_rows:
            name = row.get("supplier_name") or "Unknown supplier"
            groups.setdefault(name, []).append(row)
        for supplier_name, rows in groups.items():
            calculated = sum((Decimal(r["tax_inclusive_amount"]) for r in rows if r.get("tax_inclusive_amount") is not None), Decimal(0))
            printed_values = [r["supplier_total_tax_inclusive_amount"] for r in rows if r.get("supplier_total_tax_inclusive_amount") is not None]
            printed = printed_values[-1] if printed_values else None
            total_valid = (printed is not None and calculated == Decimal(printed)) if printed is not None else False
            supplier_summaries.append({
                "supplier_name": supplier_name,
                "item_count": len(rows),
                "calculated_tax_inclusive_total": format(calculated.quantize(MONEY_QUANT), "f"),
                "printed_tax_inclusive_total": printed,
                "printed_total_matches_line_items": total_valid,
                "contract_awarded": next((r.get("contract_awarded") for r in rows if r.get("contract_awarded")), None),
                "non_responsive": next((r.get("non_responsive") for r in rows if r.get("non_responsive")), None),
                "non_responsive_reason": next((r.get("non_responsive_reason") for r in rows if r.get("non_responsive_reason")), None),
            })
            validation[f"supplier_total_{len(supplier_summaries)}_matches_line_items"] = total_valid
        totals = {"supplier_count": len(supplier_summaries), "line_item_count": len(all_rows), "note": "Supplier totals are validated separately; do not add competing supplier quotations together as one expense."}

    issues = []
    metadata_missing_from_source = []
    for key, value in metadata.items():
        if value is None:
            if detected_type == "quoted_price" and key in ("supplier_name", "quotation_reference"):
                metadata_missing_from_source.append(key)
                issues.append(f"Not printed in source: {key}; enter or confirm separately.")
            else:
                issues.append(f"Missing metadata: {key}")
    for key, passed in validation.items():
        if not passed:
            issues.append(f"Failed validation: {key}")
    issues.append("Human review required before financial use; native PDF extraction is not authorization to post.")

    document = {
        "type": detected_type,
        "metadata": metadata,
        "metadata_missing_from_source": metadata_missing_from_source,
        "metadata_evidence": metadata_evidence,
        "rows": all_rows,
        "totals": totals,
        "supplier_summaries": supplier_summaries,
        "validation": validation,
        "field_evidence": field_evidence,
        "issues": issues,
        "manual_review_required": True,
        "method": "native_pdf_tables",
        "source_pages": [p.page_number for p in pdf.pages],
        "continuation_events": continuation_events,
        "row_count": len(all_rows),
        "layout_schema": "quoted_price_10_column" if detected_type == "quoted_price" else "comparative_statement_17_column",
    }
    return document, page_info


def process_native_financial_pdf(path):
    """Open and parse a native quoted-price/comparative PDF; return None otherwise."""
    import pdfplumber
    with pdfplumber.open(path) as pdf:
        if not pdf.pages:
            return None
        if len(pdf.pages) > 30:
            raise ValueError("PDF must have 1–30 pages")
        parsed = _native_financial_document(pdf)
        if parsed is None:
            return None
        document, pages = parsed
        return {
            "engine_version": "2.4.0",
            "file": getattr(path, "name", str(path).split("/")[-1]),
            "pages": pages,
            "document": document,
            "elapsed_seconds": None,
            "manual_review_required": True,
            "auto_post_allowed": False,
        }
