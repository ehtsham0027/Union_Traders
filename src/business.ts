import { useCallback, useEffect, useState } from "react";
import type { DocumentRow, MasterRow } from "./types";

export type BillItem = { description: string; unit: string; quantity: number; price: number; tax: number };
export type BusinessRecord = Partial<DocumentRow & MasterRow> & { id: string; kind: string; deleted?: boolean; firm?: string; items?: BillItem[]; subtotal?: number; taxTotal?: number; billId?: string; invoiceId?: string; deliveryChallanId?: string };

export async function businessRequest(path: string, body?: unknown, method = "POST") {
  const response = await fetch(`/api/business/${path}`, { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  if (method !== "GET") window.dispatchEvent(new Event("business-records-changed"));
  return result;
}

export function useWorkspace() {
  const [records, setRecords] = useState<BusinessRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const result = await businessRequest("workspace", undefined, "GET"); setRecords(result.records); setError(""); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not load records."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => {
    void refresh();
    const changed = () => { void refresh(); };
    window.addEventListener("business-records-changed", changed);
    return () => window.removeEventListener("business-records-changed", changed);
  }, [refresh]);
  const active = records.filter(row => !row.deleted);
  return { records, active, error, loading, refresh, firms: active.filter(row => row.kind === "firms").map(row => row.name!), customers: active.filter(row => row.kind === "customers").map(row => row.name!), products: active.filter(row => row.kind === "products") };
}

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
