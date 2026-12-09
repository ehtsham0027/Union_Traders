export const pageMeta: Record<string, { title: string; description: string; singular: string; prefix: string }> = {
  bills: { title: "Bills", description: "Manage and review your business bills.", singular: "Bill", prefix: "BIL" },
  invoices: { title: "Invoices", description: "View the transaction-generated invoice.", singular: "Invoice", prefix: "INV" },
  "delivery-challans": { title: "Delivery Challans", description: "Manage dispatch and delivery documentation.", singular: "Delivery Challan", prefix: "DC" },
  quotations: { title: "Quotations", description: "Prepare quotations and convert accepted offers.", singular: "Quotation", prefix: "QT" },
  "purchase-orders": { title: "Purchase Orders", description: "Upload, review and convert customer purchase orders.", singular: "Purchase Order", prefix: "PO" },
};
