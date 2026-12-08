import type { DocumentRow, MasterRow, PageKey } from "./types";

export const firms = ["Union Traders", "Allied Construction", "Metro Supplies"];

export const customers = [
  "ABC Construction (Pvt) Ltd.",
  "Concord Engineering",
  "Skyline Developers",
  "Falcon Builders",
  "Greenfield Enterprises",
  "Summit Constructions",
  "Prime Infrastructure",
];

export const parts = ["Cement (50 kg)", "Steel Bar (12 mm)", "Sand (Crush)", "Bricks (A Grade)", "Electrical Cable"];
export const services = ["Installation", "Site Preparation", "Transportation", "Technical Consultation"];

export const initialDocuments: Record<Exclude<PageKey, "dashboard" | "customers" | "products" | "firms" | "reports" | "settings" | "recycle-bin">, DocumentRow[]> = {
  invoices: [
    { id: "1", number: "INV-002648", date: "28 Jan, 2026", customer: "ABC Construction (Pvt) Ltd.", po: "PO-7842", amount: 642000, status: "Issued" },
    { id: "2", number: "INV-002647", date: "27 Jan, 2026", customer: "Skyline Developers", po: "PO-7839", amount: 395000, status: "Issued" },
    { id: "3", number: "INV-002646", date: "26 Jan, 2026", customer: "Falcon Builders", po: "PO-7835", amount: 218500, status: "Draft" },
    { id: "4", number: "INV-002645", date: "25 Jan, 2026", customer: "Greenfield Enterprises", po: "PO-7830", amount: 1240000, status: "Issued" },
    { id: "5", number: "INV-002644", date: "24 Jan, 2026", customer: "Summit Constructions", po: "PO-7828", amount: 436000, status: "Pending review" },
    { id: "6", number: "INV-002643", date: "23 Jan, 2026", customer: "Concord Engineering", po: "PO-7822", amount: 318000, status: "Issued" },
  ],
  bills: [
    { id: "1", number: "BIL-001482", date: "28 Jan, 2026", customer: "ABC Construction (Pvt) Ltd.", po: "PO-7842", amount: 642000, status: "Issued" },
    { id: "2", number: "BIL-001481", date: "27 Jan, 2026", customer: "Skyline Developers", po: "PO-7839", amount: 395000, status: "Issued" },
    { id: "3", number: "BIL-001480", date: "26 Jan, 2026", customer: "Falcon Builders", po: "PO-7835", amount: 218500, status: "Draft" },
    { id: "4", number: "BIL-001479", date: "25 Jan, 2026", customer: "Greenfield Enterprises", po: "PO-7830", amount: 1240000, status: "Issued" },
  ],
  "delivery-challans": [
    { id: "1", number: "DC-000927", date: "28 Jan, 2026", customer: "ABC Construction (Pvt) Ltd.", po: "PO-7842", amount: 642000, status: "Issued" },
    { id: "2", number: "DC-000926", date: "27 Jan, 2026", customer: "Skyline Developers", po: "PO-7839", amount: 395000, status: "Issued" },
    { id: "3", number: "DC-000925", date: "26 Jan, 2026", customer: "Falcon Builders", po: "PO-7835", amount: 218500, status: "Draft" },
  ],
  quotations: [
    { id: "1", number: "QT-000318", date: "28 Jan, 2026", customer: "ABC Construction (Pvt) Ltd.", po: "—", amount: 785000, status: "Draft" },
    { id: "2", number: "QT-000317", date: "26 Jan, 2026", customer: "Concord Engineering", po: "—", amount: 415000, status: "Issued" },
    { id: "3", number: "QT-000316", date: "24 Jan, 2026", customer: "Falcon Builders", po: "PO-7810", amount: 298000, status: "Converted" },
  ],
  "purchase-orders": [
    { id: "1", number: "PO-7842", date: "28 Jan, 2026", customer: "ABC Construction (Pvt) Ltd.", po: "—", amount: 642000, status: "Converted" },
    { id: "2", number: "PO-7839", date: "27 Jan, 2026", customer: "Skyline Developers", po: "—", amount: 395000, status: "Needs review" },
    { id: "3", number: "PO-7835", date: "26 Jan, 2026", customer: "Falcon Builders", po: "—", amount: 218500, status: "Pending review" },
    { id: "4", number: "PO-7830", date: "25 Jan, 2026", customer: "Greenfield Enterprises", po: "—", amount: 1240000, status: "Converted" },
  ],
};

export const masterData: Record<"customers" | "products" | "firms", MasterRow[]> = {
  customers: [
    { id: "CUS-001", name: "ABC Construction (Pvt) Ltd.", contact: "Muhammad Ali", phone: "+92 321 1234567", email: "accounts@abcconstruction.com", firm: "Union Traders", status: "Active" },
    { id: "CUS-002", name: "Concord Engineering", contact: "Sarah Ahmed", phone: "+92 300 7654321", email: "office@concordeng.com", firm: "All firms", status: "Active" },
    { id: "CUS-003", name: "Skyline Developers", contact: "Usman Khan", phone: "+92 333 9876543", email: "info@skylinedev.com", firm: "Union Traders", status: "Active" },
    { id: "CUS-004", name: "Falcon Builders", contact: "Hassan Raza", phone: "+92 312 5550182", email: "hello@falconbuilders.pk", firm: "Metro Supplies", status: "Active" },
  ],
  products: [
    { id: "PRT-001", name: "Cement (50 kg)", category: "Part", unit: "Bag", price: 1200, status: "Active" },
    { id: "PRT-002", name: "Steel Bar (12 mm)", category: "Part", unit: "Kg", price: 2100, status: "Active" },
    { id: "PRT-003", name: "Sand (Crush)", category: "Part", unit: "Cft", price: 150, status: "Active" },
    { id: "SRV-001", name: "Installation", category: "Service · Tax free", unit: "Job", price: 25000, status: "Active" },
  ],
  firms: [
    { id: "FIR-001", name: "Union Traders", contact: "Main office", phone: "+92 42 1234567", email: "admin@uniontraders.com", status: "Active" },
    { id: "FIR-002", name: "Allied Construction", contact: "Operations office", phone: "+92 42 7654321", email: "office@alliedconstruction.com", status: "Active" },
    { id: "FIR-003", name: "Metro Supplies", contact: "Sales office", phone: "+92 51 4567890", email: "sales@metrosupplies.com", status: "Active" },
  ],
};

export const pageMeta: Record<string, { title: string; description: string; singular: string; prefix: string }> = {
  bills: { title: "Bills", description: "Manage and review your business bills.", singular: "Bill", prefix: "BIL" },
  invoices: { title: "Invoices", description: "Create, manage and share customer invoices.", singular: "Invoice", prefix: "INV" },
  "delivery-challans": { title: "Delivery Challans", description: "Manage dispatch and delivery documentation.", singular: "Delivery Challan", prefix: "DC" },
  quotations: { title: "Quotations", description: "Prepare quotations and convert accepted offers.", singular: "Quotation", prefix: "QT" },
  "purchase-orders": { title: "Purchase Orders", description: "Upload, review and convert customer purchase orders.", singular: "Purchase Order", prefix: "PO" },
};
