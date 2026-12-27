export type DocumentKind = "bills" | "invoices" | "delivery-challans" | "quotations" | "purchase-orders";
export type PageKey =
  | "database-backups"
  | "customer-finance"
  | "audit"
  | "advances"
  | "transactions"
  | "dashboard"
  | "customers"
  | "products"
  | "firms"
  | "reports"
  | "settings"
  | "recycle-bin"
  | "document-studio";

export type Status = "Issued" | "Draft" | "Pending review" | "Converted" | "Active" | "Archived" | "Needs review";

export type DocumentRow = {
  id: string;
  number: string;
  date: string;
  customer: string;
  po: string;
  amount: number;
  status: Status | string;
};

export type MasterRow = {
  id: string;
  name: string;
  contact?: string;
  email?: string;
  phone?: string;
  firm?: string;
  price?: number;
  status?: string;
};
