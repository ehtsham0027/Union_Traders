#!/usr/bin/env python3
"""Cross-check supplied Purchase Orders against their matching Comparative Statements."""
from __future__ import annotations
import argparse, json, re
from pathlib import Path

PO_TO_COMPARATIVE = {
    "Purchase Order (35).pdf": "Comparative Statement (32).pdf",
    "Purchase Order (36).pdf": "Comparative Statement (33).pdf",
    "Purchase Order (37).pdf": "Comparative Statement (34).pdf",
    "Purchase Order (38).pdf": "Comparative Statement (35).pdf",
    "Purchase Order (39).pdf": "Comparative Statement (36).pdf",
    "Purchase Order (40).pdf": "Comparative Statement (37).pdf",
    "Purchase Order (41).pdf": "Comparative Statement (38).pdf",
}

def norm(value):
    return re.sub(r"[^a-z0-9]+", "", str(value or "").casefold())

def load_doc(directory: Path, name: str):
    path = directory / (name + ".json")
    if not path.is_file():
        raise FileNotFoundError(f"Missing OCR result: {path}")
    result = json.loads(path.read_text(encoding="utf-8"))
    return result.get("document") or (result.get("pages") or [{}])[0]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", type=Path, default=Path("test_outputs/v24_full_sample_batch"))
    ap.add_argument("--output", type=Path, default=Path("test_outputs/v24_full_sample_batch/cross_document_validation.json"))
    args = ap.parse_args()
    links=[]
    for po_name, comp_name in PO_TO_COMPARATIVE.items():
        po=load_doc(args.results,po_name); comp=load_doc(args.results,comp_name)
        ref=po.get("metadata",{}).get("matching_reference")
        comp_ref=comp.get("metadata",{}).get("matching_reference")
        supplier=po.get("metadata",{}).get("supplier")
        if not ref or ref != comp_ref:
            raise AssertionError(f"Reference mismatch for {po_name}: {ref!r} != {comp_ref!r}")
        supplier_rows=[r for r in comp.get("rows",[]) if norm(r.get("supplier_name"))==norm(supplier)]
        comp_by_item={norm(r.get("pa_specification") or r.get("item")):r for r in supplier_rows}
        checked=[]; missing=[]; mismatches=[]
        for row in po.get("rows",[]):
            item=norm(row.get("item")); match=comp_by_item.get(item)
            if not match:
                missing.append(row.get("item")); continue
            fields={
                "quantity":(row.get("quantity"),match.get("quantity")),
                "price":(row.get("price"),match.get("price")),
                "amount":(row.get("amount"),match.get("amount")),
                "tax":(row.get("tax"),match.get("tax_amount")),
                "tax_inclusive_amount":(row.get("tax_inclusive_amount"),match.get("tax_inclusive_amount")),
            }
            bad={k:{"purchase_order":a,"comparative_statement":b} for k,(a,b) in fields.items() if a!=b}
            checked.append(row.get("item"))
            if bad: mismatches.append({"item":row.get("item"),"fields":bad})
        if missing or mismatches or len(checked)!=len(po.get("rows",[])):
            raise AssertionError(f"Cross-document mismatch for {ref}: missing={missing}, mismatches={mismatches}")
        links.append({"reference":ref,"supplier":supplier,"purchase_order_rows":len(po.get("rows",[])),"matched_comparative_rows":len(checked),"status":"passed"})
    report={
        "status":"passed",
        "matched_document_pairs":len(links),
        "matched_line_items":sum(x["matched_comparative_rows"] for x in links),
        "unpaired_purchase_order":"Purchase Order (42).pdf (Petty-336104); no matching Comparative Statement was supplied",
        "links":links,
    }
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps(report,indent=2,ensure_ascii=False))

if __name__=="__main__":
    main()
