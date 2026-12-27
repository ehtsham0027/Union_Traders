import { createHash } from "node:crypto";
import { validDate, WorkflowError, type Data } from "./workflow-policy.service.js";

export function purchaseOrderIdentity(details: Data) {
  const po = String(details.po || "").normalize("NFKC").trim().replace(/\s+/g, " ").toUpperCase();
  if (!po) return { poNumber: null, poDate: null, identity: null };
  const poDate = details.poDate || details.date;
  if (!validDate(poDate)) throw new WorkflowError("Enter the purchase order date from the original PO.");
  // User-confirmed identity: PO number + PO date, across the workspace.
  // Customer, upload filename, PDF bytes and billing firm are not identity fields.
  return { poNumber: po, poDate, identity: createHash("sha256").update(JSON.stringify([po, poDate])).digest("hex") };
}
