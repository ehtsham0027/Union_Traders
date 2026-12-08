export type PageKey =
  | "dashboard"
  | "bills"
  | "invoices"
  | "delivery-challans"
  | "quotations"
  | "purchase-orders"
  | "customers"
  | "products"
  | "firms"
  | "reports"
  | "settings"
  | "recycle-bin";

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
  category?: string;
  unit?: string;
  price?: number;
  status?: string;
};
