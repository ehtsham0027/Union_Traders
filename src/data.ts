import type { DocumentRow, MasterRow, PageKey } from "./types";

// Fresh installations have no sample business records.
export const firms: string[] = [];
export const customers: string[] = [];
export const parts: string[] = [];
export const services: string[] = [];
export const initialDocuments: Record<Exclude<PageKey, "dashboard" | "customers" | "products" | "firms" | "reports" | "settings" | "recycle-bin">, DocumentRow[]> = {
  invoices: [], bills: [], "delivery-challans": [], quotations: [], "purchase-orders": [],
};
export const masterData: Record<"customers" | "products" | "firms", MasterRow[]> = { customers: [], products: [], firms: [] };

export const pageMeta: Record<string, { title: string; description: string; singular: string; prefix: string }> = {
  bills: { title: "Bills", description: "Manage and review your business bills.", singular: "Bill", prefix: "BIL" },
  invoices: { title: "Invoices", description: "Create, manage and share customer invoices.", singular: "Invoice", prefix: "INV" },
  "delivery-challans": { title: "Delivery Challans", description: "Manage dispatch and delivery documentation.", singular: "Delivery Challan", prefix: "DC" },
  quotations: { title: "Quotations", description: "Prepare quotations and convert accepted offers.", singular: "Quotation", prefix: "QT" },
  "purchase-orders": { title: "Purchase Orders", description: "Upload, review and convert customer purchase orders.", singular: "Purchase Order", prefix: "PO" },
};
