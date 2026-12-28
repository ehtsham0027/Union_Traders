"""Conservative post-processing for Punjab e-Procurement purchase orders.

This module does not invent source text. It normalizes a narrow set of common OCR
confusions, derives arithmetic fields only when the source values reconcile exactly,
and records every derived/corrected value for human review.
"""
from __future__ import annotations

import re
from datetime import datetime
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Any

CENT = Decimal("0.01")


def _clean(value: Any) -> str:
    return " ".join(str(value or "").replace("\u00a0", " ").split()).strip()


def _dec(value: Any) -> Decimal | None:
    text = _clean(value)
    if not text:
        return None
    text = re.sub(r"(?i)\b(?:PKR|Rs)\.?\s*", "", text).replace(",", "").replace(" ", "")
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", text):
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        return None


def _money(value: Decimal) -> str:
    return format(value.quantize(CENT, rounding=ROUND_HALF_UP), ".2f")


def _quantity(value: Decimal) -> str:
    if value == value.to_integral_value():
        return str(int(value))
    return format(value.normalize(), "f")


def _normalize_date(raw: Any) -> tuple[str | None, str | None, bool]:
    """Return display date, ISO date, and whether OCR glyph correction was used."""
    text = _clean(raw)
    if not text:
        return None, None, False
    corrected = text
    # In these table/header dates, Tesseract commonly reads the two digits 11 as ll/Il.
    corrected = re.sub(
        r"(?i)\b([A-Za-z]{3,9})\s+([lI]{1,2})(?=\s*,?\s+20\d{2}\b)",
        r"\1 11",
        corrected,
    )
    corrected = re.sub(
        r"(?i)\b([lI]{1,2})\s+([A-Za-z]{3,9})(?=\s*,?\s+20\d{2}\b)",
        r"11 \2",
        corrected,
    )
    used_correction = corrected != text
    normalized = re.sub(r"\s+", " ", corrected.replace(",", " ")).strip()
    patterns = (
        (r"\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(20\d{2})\b", True),
        (r"\b([A-Za-z]{3,9})\s+(\d{1,2})\s+(20\d{2})\b", False),
    )
    for pattern, day_first in patterns:
        match = re.search(pattern, normalized)
        if not match:
            continue
        a, b, year = match.groups()
        candidate = f"{a} {b} {year}" if day_first else f"{b} {a} {year}"
        parsed = None
        for fmt in ("%d %b %Y", "%d %B %Y"):
            try:
                parsed = datetime.strptime(candidate, fmt).date()
                break
            except ValueError:
                pass
        if parsed:
            return parsed.strftime("%d %b, %Y"), parsed.isoformat(), used_correction
    return None, None, used_correction


def _evidence(doc: dict[str, Any], key: str, value: Any, method: str,
              raw_value: Any = None, review_required: bool = True,
              resolution: dict[str, Any] | None = None) -> None:
    evidence = doc.setdefault("field_evidence", {}).setdefault(key, {"candidates": []})
    if raw_value is not None:
        evidence.setdefault("raw_value", raw_value)
    evidence.update({"value": value, "method": method, "review_required": review_required})
    if resolution:
        evidence["resolution"] = resolution
    if value is not None and not evidence.get("candidates"):
        evidence["candidates"] = [{"value": value, "source": method}]


def finalize_purchase_order(doc: dict[str, Any]) -> dict[str, Any]:
    """Normalize/reconcile a PO document, preserving provenance and review flags."""
    if not isinstance(doc, dict) or doc.get("type") != "purchase_order":
        return doc

    warnings: list[str] = []
    normalized_date_fields: list[str] = []
    calculated_tax_fields = False
    metadata = doc.setdefault("metadata", {})
    metadata_evidence = doc.setdefault("metadata_evidence", {})

    # Add ISO companion fields while retaining the original display fields.
    for field in ("po_date", "validity_date"):
        raw = metadata.get(field)
        display, iso, corrected = _normalize_date(raw)
        if iso:
            metadata[field + "_iso"] = iso
            if corrected and display:
                metadata[field + "_ocr"] = raw
                metadata[field] = display
                ev = metadata_evidence.get(field, {})
                ev.update({
                    "raw_value": raw, "value": display,
                    "method": "ocr_confusable_digit_normalization",
                    "review_required": False,
                    "resolution": {"type": "l_or_i_to_digit_1_in_date", "iso_date": iso},
                })
                metadata_evidence[field] = ev
                normalized_date_fields.append(field)
        elif raw:
            warnings.append(f"Could not normalize {field}; manual date review required.")

    if metadata.get("po_number"):
        metadata["matching_reference"] = metadata["po_number"]

    rows = doc.setdefault("rows", [])
    field_evidence = doc.setdefault("field_evidence", {})
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        row["row_number"] = index + 1

        # Normalize both PO date columns and retain the unmodified OCR text.
        for field in ("delivery_date", "quoted_delivery_date"):
            raw = row.get(field)
            display, iso, corrected = _normalize_date(raw)
            if iso:
                row[field + "_iso"] = iso
                if corrected and display:
                    row[field + "_ocr"] = raw
                    row[field] = display
                    _evidence(
                        doc, f"{index}.{field}", display,
                        "ocr_confusable_digit_normalization", raw_value=raw,
                        review_required=False,
                        resolution={"type": "l_or_i_to_digit_1_in_date", "iso_date": iso},
                    )
                    normalized_date_fields.append(f"row {index + 1} {field}")
            elif raw:
                warnings.append(f"Unparsed date in row {index + 1} {field}; manual review required.")

        price = _dec(row.get("price"))
        amount = _dec(row.get("amount"))
        quantity = _dec(row.get("quantity"))
        # Only derive a missing or arithmetic-inconsistent quantity when amount / price
        # is exact. This is explicitly marked as derived and still requires review.
        if price is not None and price != 0 and amount is not None:
            quotient = amount / price
            if quotient * price == amount and (quantity is None or quantity * price != amount):
                old = row.get("quantity")
                row["quantity"] = _quantity(quotient)
                _evidence(
                    doc, f"{index}.quantity", row["quantity"],
                    "derived_from_amount_divided_by_unit_price", raw_value=old,
                    review_required=True,
                    resolution={
                        "type": "exact_arithmetic_derivation",
                        "formula": "amount / unit_price",
                        "source_amount": _money(amount),
                        "source_unit_price": _money(price),
                    },
                )
                warnings.append(f"Derived quantity for row {index + 1} from amount ÷ unit price; verify against source PDF.")

        # When the PO prints two date columns and both independently normalize to the
        # same date, use that internal agreement to clear OCR-only uncertainty.
        if row.get("delivery_date_iso") and row.get("delivery_date_iso") == row.get("quoted_delivery_date_iso"):
            for field in ("delivery_date", "quoted_delivery_date"):
                ev = field_evidence.get(f"{index}.{field}")
                if ev:
                    ev["review_required"] = False
                    ev.setdefault("resolution", {"type": "same_row_delivery_date_column_agreement", "iso_date": row["delivery_date_iso"]})

        quantity = _dec(row.get("quantity"))
        tax = _dec(row.get("tax"))
        if amount is not None and tax is not None:
            row["tax_percent"] = _money((tax * Decimal("100") / amount) if amount else Decimal("0"))
            row["tax_inclusive_amount"] = _money(amount + tax)
            row["tax_percent_source"] = "calculated_from_tax_amount_and_line_amount"
            row["tax_inclusive_amount_source"] = "calculated_from_line_amount_plus_tax"
            _evidence(doc, f"{index}.tax_percent", row["tax_percent"],
                      "calculated_from_tax_amount_and_line_amount", review_required=False)
            _evidence(doc, f"{index}.tax_inclusive_amount", row["tax_inclusive_amount"],
                      "calculated_from_line_amount_plus_tax", review_required=False)
            calculated_tax_fields = True

    totals = doc.setdefault("totals", {})
    amounts = [_dec(row.get("amount")) for row in rows]
    taxes = [_dec(row.get("tax")) for row in rows]
    calculated_subtotal = sum(amounts, Decimal("0")) if rows and all(x is not None for x in amounts) else None
    calculated_tax = sum(taxes, Decimal("0")) if rows and all(x is not None for x in taxes) else None

    if _dec(totals.get("subtotal")) is None and calculated_subtotal is not None:
        totals["subtotal"] = _money(calculated_subtotal)
        totals["subtotal_source"] = "calculated_from_line_items"
        warnings.append("Subtotal was calculated from line items because the printed subtotal was not confidently read.")
    else:
        totals.setdefault("subtotal_source", "ocr")

    if _dec(totals.get("tax_total")) is None and calculated_tax is not None:
        totals["tax_total"] = _money(calculated_tax)
        totals["tax_total_source"] = "calculated_from_line_items"
        warnings.append("Tax total was calculated from line items because the printed tax total was not confidently read.")
    else:
        totals.setdefault("tax_total_source", "ocr")

    subtotal = _dec(totals.get("subtotal"))
    tax_total = _dec(totals.get("tax_total"))
    printed_grand_total = _dec(totals.get("grand_total"))
    if printed_grand_total is not None:
        totals.setdefault("printed_grand_total", _money(printed_grand_total))
        totals["grand_total_source"] = "ocr"
    elif subtotal is not None and tax_total is not None:
        totals["printed_grand_total"] = None
        totals["grand_total"] = _money(subtotal + tax_total)
        totals["grand_total_source"] = "calculated_from_subtotal_plus_tax"
        warnings.append("Grand total was calculated from subtotal + tax because the printed grand total was not confidently read; verify against source PDF.")

    # Preserve a calculated totals block separately from the OCR-read values.
    if subtotal is not None and tax_total is not None:
        totals["calculated"] = {
            "subtotal": _money(calculated_subtotal) if calculated_subtotal is not None else None,
            "tax_total": _money(calculated_tax) if calculated_tax is not None else None,
            "grand_total": _money(subtotal + tax_total),
        }

    validation: dict[str, bool] = {}
    for index, row in enumerate(rows, start=1):
        q, p, a = _dec(row.get("quantity")), _dec(row.get("price")), _dec(row.get("amount"))
        validation[f"row_{index}_quantity_times_price"] = bool(q is not None and p is not None and a is not None and q * p == a)
    if calculated_subtotal is not None and subtotal is not None:
        validation["subtotal"] = calculated_subtotal == subtotal
    else:
        validation["subtotal"] = False
    if calculated_tax is not None and tax_total is not None:
        validation["tax_total"] = calculated_tax == tax_total
    else:
        validation["tax_total"] = False
    grand_total = _dec(totals.get("grand_total"))
    validation["grand_total"] = bool(subtotal is not None and tax_total is not None and grand_total is not None and subtotal + tax_total == grand_total)
    doc["validation"] = validation
    if normalized_date_fields:
        warnings.append("Normalized OCR-confusable day digits (l/I to 1) in: " + ", ".join(normalized_date_fields) + "; verify against source PDF.")
    if calculated_tax_fields:
        warnings.append("Tax percentages and tax-inclusive line amounts were calculated from extracted line amount and tax; verify against source PDF.")
    doc["postprocess_warnings"] = list(dict.fromkeys(warnings))
    doc["row_count"] = len(rows)
    doc["manual_review_required"] = True
    return doc
