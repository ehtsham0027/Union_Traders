#!/usr/bin/env python3
"""Regression-test every supplied Punjab e-Procurement sample PDF.

Usage:
  python test_full_sample_batch_v24.py
  python test_full_sample_batch_v24.py --samples test_samples --api-smoke

The suite invokes one fresh OCR process per PDF to isolate image/OCR runtime state.
"""
from __future__ import annotations
import argparse, json, os, subprocess, sys, tempfile, time
from PIL import Image
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EXPECTED = {
    # Comparative Statements
    "Comparative Statement (32).pdf": ("comparative_statement", 1, 10),
    "Comparative Statement (33).pdf": ("comparative_statement", 1, 2),
    "Comparative Statement (34).pdf": ("comparative_statement", 1, 18),
    "Comparative Statement (35).pdf": ("comparative_statement", 1, 4),
    "Comparative Statement (36).pdf": ("comparative_statement", 1, 7),
    "Comparative Statement (37).pdf": ("comparative_statement", 1, 7),
    "Comparative Statement (38).pdf": ("comparative_statement", 2, 21),
    "Comparative Statement (38)(1).pdf": ("comparative_statement", 2, 21),
    # Quoted Prices
    "Quoted Price (1).pdf": ("quoted_price", 1, 11),
    "Quoted Price (2).pdf": ("quoted_price", 1, 8),
    "Quoted Price (3).pdf": ("quoted_price", 1, 1),
    "Quoted Price (4).pdf": ("quoted_price", 1, 10),
    "Quoted Price(1).pdf": ("quoted_price", 3, 31),
    "Quoted Price.pdf": ("quoted_price", 3, 31),
    # Purchase Orders
    "Purchase Order (35).pdf": ("purchase_order", 1, 10),
    "Purchase Order (35)(1).pdf": ("purchase_order", 1, 10),
    "Purchase Order (36).pdf": ("purchase_order", 1, 2),
    "Purchase Order (37).pdf": ("purchase_order", 1, 18),
    "Purchase Order (38).pdf": ("purchase_order", 1, 4),
    "Purchase Order (39).pdf": ("purchase_order", 1, 7),
    "Purchase Order (40).pdf": ("purchase_order", 1, 7),
    "Purchase Order (41).pdf": ("purchase_order", 1, 7),
    "Purchase Order (42).pdf": ("purchase_order", 1, 1),
}

def check_document(name, result):
    expected_type, expected_pages, expected_rows = EXPECTED[name]
    doc = result.get("document") or (result.get("pages") or [{}])[0]
    errors = []
    if result.get("engine_version") != "2.4.0": errors.append("engine_version")
    if doc.get("type") != expected_type: errors.append(f"type={doc.get('type')!r}")
    if len(result.get("pages", [])) != expected_pages: errors.append(f"pages={len(result.get('pages', []))}")
    rows = doc.get("rows", [])
    if len(rows) != expected_rows: errors.append(f"rows={len(rows)} expected={expected_rows}")
    if result.get("manual_review_required") is not True: errors.append("manual_review_required must be true")
    if result.get("auto_post_allowed") is not False: errors.append("auto_post_allowed must be false")
    failed = [k for k,v in (doc.get("validation") or {}).items() if v is not True]
    if failed: errors.append("failed validations=" + ",".join(failed))
    if expected_type == "comparative_statement":
        meta = doc.get("metadata", {})
        if not meta.get("activity_no"): errors.append("missing activity_no")
        if meta.get("matching_reference") != meta.get("activity_no"): errors.append("matching_reference mismatch")
        if not doc.get("supplier_summaries"): errors.append("missing supplier summaries")
        if not all(x.get("printed_total_matches_line_items") for x in doc.get("supplier_summaries", [])):
            errors.append("supplier printed total reconciliation failed")
        if not all(r.get("supplier_name") for r in rows): errors.append("supplier_name missing on comparative row")
    elif expected_type == "quoted_price":
        if not all(r.get("item") and r.get("quantity") and r.get("price") and r.get("amount") for r in rows):
            errors.append("required quoted-price row data missing")
        # These source forms do not print supplier/quotation identifiers; do not infer them.
        if doc.get("metadata", {}).get("supplier_name") is not None: errors.append("unexpected inferred supplier")
    elif expected_type == "purchase_order":
        meta = doc.get("metadata", {})
        if not meta.get("po_number"): errors.append("missing po_number")
        if meta.get("matching_reference") != meta.get("po_number"): errors.append("matching_reference mismatch")
        if not all(r.get("quantity") and r.get("price") and r.get("amount") and r.get("tax") is not None and r.get("tax_percent") is not None and r.get("tax_inclusive_amount") is not None for r in rows):
            errors.append("required purchase-order row data missing")
        if not doc.get("totals", {}).get("grand_total"): errors.append("grand_total missing")
    return doc, errors

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--samples", type=Path, default=ROOT / "test_samples")
    ap.add_argument("--output", type=Path, default=ROOT / "test_outputs" / "v24_full_sample_batch")
    ap.add_argument("--api-smoke", action="store_true")
    ap.add_argument("--timeout", type=int, default=90)
    ap.add_argument("--only", action="append", default=[], help="Test only this exact filename; may be repeated")
    args = ap.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    missing = [name for name in EXPECTED if not (args.samples / name).is_file()]
    if missing:
        raise SystemExit("Missing test sample(s): " + ", ".join(missing))
    selected_names = [name for name in EXPECTED if not args.only or name in args.only]
    report = {"engine_version": "2.4.0", "expected_files": len(selected_names), "results": []}
    for index, name in enumerate(selected_names, 1):
        print(f"[{index:02d}/{len(selected_names)}] processing {name}", flush=True)
        source = args.samples / name
        out = args.output / (name + ".json")
        started = time.perf_counter()
        try:
            proc = subprocess.run(
                [sys.executable, str(ROOT / "buildtrack_ocr.py"), str(source), "--output", str(out)],
                cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=args.timeout, start_new_session=True,
            )
            if proc.returncode != 0:
                raise RuntimeError(f"OCR subprocess exited with status {proc.returncode}")
            result = json.loads(out.read_text(encoding="utf-8"))
            doc, errors = check_document(name, result)
            item = {
                "file": name, "status": "passed" if not errors else "failed",
                "document_type": doc.get("type"), "pages": len(result.get("pages", [])),
                "rows": len(doc.get("rows", [])), "failed_validations": [k for k,v in (doc.get("validation") or {}).items() if v is not True],
                "manual_review_required": result.get("manual_review_required"),
                "auto_post_allowed": result.get("auto_post_allowed"),
                "elapsed_seconds": round(time.perf_counter() - started, 2), "errors": errors,
            }
        except Exception as exc:
            item = {"file": name, "status": "error", "elapsed_seconds": round(time.perf_counter() - started, 2), "errors": [f"{type(exc).__name__}: {exc}"]}
        report["results"].append(item)
        print(f"[{index:02d}/{len(selected_names)}] {item['status']:7} {item.get('document_type','-'):23} rows={item.get('rows','-'):>2} {name}", flush=True)
    if args.api_smoke:
        try:
            os.environ["OCR_API_TOKEN"] = "buildtrack-v24-regression-token"
            from fastapi.testclient import TestClient
            from api import app
            with TestClient(app) as client:
                health = client.get("/health")
                assert health.status_code == 200
                assert set(("purchase_order", "quoted_price", "comparative_statement")).issubset(set(health.json()["supported_document_types"]))
                unauth = client.post("/ocr", files={"file": ("bad.pdf", b"bad", "application/pdf")})
                assert unauth.status_code == 401
                for name in ("Purchase Order (35).pdf", "Quoted Price (3).pdf", "Comparative Statement (33).pdf"):
                    with (args.samples / name).open("rb") as f:
                        response = client.post("/ocr", headers={"X-OCR-Token": os.environ["OCR_API_TOKEN"]}, files={"file": (name, f, "application/pdf")})
                    assert response.status_code == 200, response.text[:300]
                    body = response.json(); doc = body.get("document") or (body.get("pages") or [{}])[0]
                    assert doc.get("type") == EXPECTED[name][0]
                    assert body.get("auto_post_allowed") is False
                with tempfile.TemporaryDirectory() as tmp:
                    blank = Path(tmp) / "blank.pdf"
                    Image.new("RGB", (250, 350), "white").save(blank, "PDF")
                    with blank.open("rb") as f:
                        response = client.post("/ocr", headers={"X-OCR-Token": os.environ["OCR_API_TOKEN"]}, files={"file": ("blank.pdf", f, "application/pdf")})
                    assert response.status_code == 200
                    assert response.json()["pages"][0]["type"] == "unknown"
                    assert response.json()["auto_post_allowed"] is False
            report["api_smoke"] = {"status": "passed"}
        except Exception as exc:
            report["api_smoke"] = {"status": "failed", "error": f"{type(exc).__name__}: {exc}"}
    passed = sum(x["status"] == "passed" for x in report["results"])
    report["summary"] = {
        "passed": passed, "failed_or_error": len(report["results"]) - passed,
        "all_auto_post_disabled": all(x.get("auto_post_allowed") is False for x in report["results"] if x["status"] == "passed"),
    }
    report["all_passed"] = passed == len(selected_names) and (not args.api_smoke or report.get("api_smoke", {}).get("status") == "passed")
    (args.output / "summary.json").write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps({"summary": report["summary"], "api_smoke": report.get("api_smoke"), "all_passed": report["all_passed"]}, indent=2))
    return 0 if report["all_passed"] else 1

if __name__ == "__main__":
    raise SystemExit(main())
