import {responsePdfFilename} from '../server/src/shared/pdf-filename';
import { useCallback, useEffect, useState } from "react";
import type { DocumentRow, MasterRow } from "./types";

export type BillItem = { description: string; quantity: number; price: number; tax: number; itemId?: string | null; taxRate?: string | null; taxOverrideReason?: string };
export type BusinessRecord = Partial<DocumentRow & MasterRow> & { id: string; kind: string; firmId?: string; customerId?: string | null; firmIds?: string[]; prices?: Record<string, number>; logoDataUrl?: string; address?: string; taxNumber?: string; commissionRate?: string; gstNumber?: string; version?: number; transactionId?: string; sourceExtractionId?: string; poDate?: string | null; remarks?: string; deletedAt?: string; deleted?: boolean; firm?: string; items?: BillItem[]; subtotal?: number; taxTotal?: number; billId?: string; invoiceId?: string; deliveryChallanId?: string };

export async function businessRequest(path: string, body?: unknown, method = "POST") {
  const response = await fetch(`/api/v1/business/${path}`, { method, credentials: "same-origin", headers: { "Content-Type": "application/json" }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}), ...(method === "POST" && /^purchase-orders\/[^/]+\/retry$/.test(path) ? { signal: AbortSignal.timeout(105000) } : {}) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {const error=new Error((typeof result.error === "string" ? result.error : result.error?.message) || "The request could not be completed.");Object.assign(error,{fields:result.fields||result.error?.fields||{}});throw error;}
  if (method !== "GET" && !["editor/calculate","editor/preview"].includes(path)) window.dispatchEvent(new Event("business-records-changed"));
  return result;
}

export function useWorkspace(contextOnly: boolean | "summary" = false) {
  const [metrics, setMetrics] = useState<{ kind: string; firmId: string; count: number; amount: string }[]>([]);
  const [capabilities, setCapabilities] = useState<{ superAdmin: boolean; firms: Record<string, string[]>; modules?: Record<string,string[]> }>({ superAdmin: false, firms: {} });
  const [preferences, setPreferences] = useState<Record<string, { currency: string; decimalPlaces: number; timezone: string }>>({});
  const [records, setRecords] = useState<BusinessRecord[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try { const result = await businessRequest(contextOnly === "summary" ? "workspace?summary=true" : contextOnly ? "workspace?context=true" : "workspace", undefined, "GET"); setMetrics(result.metrics || []); setCapabilities(result.capabilities || { superAdmin: false, firms: {} }); setPreferences(result.preferences || {}); setRecords(result.records.map((row: BusinessRecord) => ({ ...row, ...(row.amount != null ? { amount: Number(row.amount) } : {}), ...(row.price != null ? { price: Number(row.price) } : {}), items: row.items?.map(item => ({ ...item, quantity: Number(item.quantity), price: Number(item.price), tax: Number(item.tax) })) }))); setError(""); }
    catch (error) { setError(error instanceof Error ? error.message : "Could not load records."); }
    finally { setLoading(false); }
  }, [contextOnly]);
  useEffect(() => {
    void refresh();
    const changed = () => { void refresh(); };
    window.addEventListener("business-records-changed", changed);
    return () => window.removeEventListener("business-records-changed", changed);
  }, [refresh]);
  const firmNames = new Map(records.filter(row => row.kind === "firms").map(row => [row.id, row.name]));
  const active = records.filter(row => !row.deleted).map(row => row.firmId && firmNames.has(row.firmId) ? { ...row, firm: firmNames.get(row.firmId) } : row);
  const preferenceFor = (firmName: string) => preferences[active.find(row => row.kind === "firms" && row.name === firmName)?.id || ""];
  const formatAmount = (value: number, firmName: string) => { const saved = preferenceFor(firmName); return `${saved?.currency || "PKR"} ${Number(value).toLocaleString("en-PK", { minimumFractionDigits: saved?.decimalPlaces ?? 2, maximumFractionDigits: saved?.decimalPlaces ?? 2 })}`; };
  const formatTotals = (rows: BusinessRecord[]) => {
    const grouped = new Map<string, number>();
    for (const row of rows) { const currency = preferenceFor(row.firm || "")?.currency || "PKR"; grouped.set(currency, (grouped.get(currency) || 0) + Number(row.amount || 0)); }
    return Array.from(grouped, ([currency, total]) => `${currency} ${total.toLocaleString("en-PK", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`).join(" / ") || formatAmount(0, "");
  };
  const dateFor = (firmName: string) => new Intl.DateTimeFormat("en-CA", { timeZone: preferenceFor(firmName)?.timezone || "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const canModule=(module:string,action='view')=>capabilities.superAdmin||!!(capabilities.modules?.[module]?.includes('view')&&capabilities.modules?.[module]?.includes(action));
  const can = (action: string, firmId?: string) => capabilities.superAdmin || !!(firmId && capabilities.firms[firmId]?.includes("read") && capabilities.firms[firmId]?.includes(action));
  return { records, active, metrics, preferences, capabilities, can, canModule, formatAmount, formatTotals, dateFor, error, loading, refresh, firms: active.filter(row => row.kind === "firms").map(row => row.name!), customers: active.filter(row => row.kind === "customers").map(row => row.name!), products: active.filter(row => row.kind === "products") };
}

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export function exportCsv(name: string, rows: Record<string, unknown>[], fields: string[]) {
  const cell = (value: unknown) => { let text = String(value ?? ""); if (/^[=+\-@\t\r]/.test(text)) text = "'" + text; return '"' + text.replace(/"/g, '""') + '"'; };
  const csv = [fields.map(cell).join(","), ...rows.map(row => fields.map(key => cell(row[key])).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name + ".csv"; a.click(); URL.revokeObjectURL(url);
}

export const documentPdfUrl = (ids: string[], inline = true) => `/api/v1/business/documents/pdf?${new URLSearchParams({ ids: ids.join(','), inline: String(inline) })}`;
export async function uploadPurchaseOrder(file:File,firmId:string){
  if(!file.name.toLowerCase().endsWith('.pdf')||!file.size||file.size>25*1024*1024)throw new Error('Choose a non-empty PDF no larger than 25 MB.');
  const response=await fetch('/api/v1/business/purchase-orders/extract',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/pdf','X-File-Name':encodeURIComponent(file.name),'X-Firm-Id':firmId},body:file,signal:AbortSignal.timeout(105000)});
  const result=await response.json().catch(()=>({}));window.dispatchEvent(new Event('business-records-changed'));
  if(!response.ok)throw new Error(result.error?.message||'Extraction failed. Retry from Purchase Orders.');return result;
}
export async function downloadDocuments(ids: string[]) {
  const response=await fetch(documentPdfUrl(ids,false),{credentials:'same-origin'});
    if(response.status===202||!response.ok||!response.headers.get('Content-Type')?.includes('application/pdf')){const failure=await response.json().catch(()=>({}));throw new Error(failure.error?.message||failure.message||'PDF is not ready. Retry after generation completes.');}
  const url=URL.createObjectURL(await response.blob()),a=document.createElement('a');a.href=url;a.download=responsePdfFilename(response.headers.get('Content-Disposition'),ids.length===1?'document.pdf':'transaction-documents.pdf');a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function useSavedState<T>(key:string, initial:T) {
  const [value,setValue]=useState<T>(()=>{try{return JSON.parse(sessionStorage.getItem(`uts:${key}`)||'null')??initial;}catch{return initial;}});
  useEffect(()=>{sessionStorage.setItem(`uts:${key}`,JSON.stringify(value));},[key,value]);return [value,setValue] as const;
}

export async function exportRecords(kind: string, filters: Record<string, string> = {}) {
  const response = await fetch(`/api/v1/business/export?${new URLSearchParams({ kind, ...filters })}`, { credentials: "same-origin" });
  if (!response.ok) throw new Error(((await response.json()).error?.message) || "Export failed.");
  const url = URL.createObjectURL(await response.blob()), a = document.createElement("a"); a.href = url; a.download = kind + ".csv"; a.click(); URL.revokeObjectURL(url);
}

export function useRecordList(filters: Record<string, string | number>) {
  const [result, setResult] = useState<{ records: BusinessRecord[]; total: number }>({ records: [], total: 0 });
  const [error, setError] = useState(""), [loading, setLoading] = useState(true), [revision, setRevision] = useState(0);
  const key = JSON.stringify(filters);
  useEffect(() => { const update = () => setRevision(value => value + 1); window.addEventListener("business-records-changed", update); return () => window.removeEventListener("business-records-changed", update); }, []);
  useEffect(() => { let live = true; setLoading(true); const timer = setTimeout(() => { void businessRequest(`records?${new URLSearchParams(Object.entries(filters).filter(([, value]) => value !== "").map(([key, value]) => [key, String(value)]))}`, undefined, "GET").then(data => { if (live) { setResult({ ...data, records: data.records.map((row: BusinessRecord) => ({ ...row, ...(row.amount != null ? { amount: Number(row.amount) } : {}), ...(row.price != null ? { price: Number(row.price) } : {}), items: row.items?.map(item => ({ ...item, quantity: Number(item.quantity), price: Number(item.price), tax: Number(item.tax) })) })) }); setError(""); } }).catch(error => { if (live) setError(error.message); }).finally(() => { if (live) setLoading(false); }); }, 150); return () => { live = false; clearTimeout(timer); }; }, [key, revision]);
  return { ...result, error, loading, refresh: () => setRevision(value => value + 1) };
}
