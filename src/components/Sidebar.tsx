import { useState } from "react";
import {
  BarChart3, Building2, ChevronDown, ChevronLeft, ChevronRight, ClipboardList,
  FileText, LayoutDashboard, Package, Receipt, Settings, ShoppingCart, Trash2, Truck, Users
} from "lucide-react";
import { Brand } from "./Brand";
import type { PageKey } from "../types";

const documentItems: { key: PageKey; label: string; icon: typeof FileText }[] = [
  { key: "bills", label: "Bills", icon: Receipt },
  { key: "invoices", label: "Invoices", icon: FileText },
  { key: "delivery-challans", label: "Delivery Challans", icon: Truck },
  { key: "quotations", label: "Quotations", icon: ClipboardList },
  { key: "purchase-orders", label: "Purchase Orders", icon: ShoppingCart },
];

export function Sidebar({
  active, onNavigate, collapsed, onToggle, mobileOpen, onMobileClose
}: {
  active: PageKey; onNavigate: (page: PageKey) => void; collapsed: boolean; onToggle: () => void;
  mobileOpen: boolean; onMobileClose: () => void;
}) {
  const [docsOpen, setDocsOpen] = useState(true);
  const go = (page: PageKey) => { onNavigate(page); onMobileClose(); };
  return <>
    {mobileOpen && <button className="mobile-scrim" aria-label="Close navigation" onClick={onMobileClose}/>}
    <aside className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-mobile-open" : ""}`}>
      <div className="sidebar-brand"><Brand compact={collapsed}/>{!collapsed && <button className="sidebar-collapse" onClick={onToggle} title="Collapse sidebar"><ChevronLeft size={17}/></button>}</div>
      {collapsed && <button className="sidebar-expand" onClick={onToggle} title="Expand sidebar"><ChevronRight size={17}/></button>}
      <div className="sidebar-scroll">
        <div className="nav-caption">{!collapsed && "WORKSPACE"}</div>
        <button className={`nav-item ${active === "dashboard" ? "active" : ""}`} onClick={() => go("dashboard")} title="Dashboard"><LayoutDashboard size={18}/>{!collapsed && <span>Dashboard</span>}</button>
        <button className={`nav-item nav-parent ${documentItems.some((item) => item.key === active) ? "parent-active" : ""}`} onClick={() => setDocsOpen(!docsOpen)} title="Documents"><FileText size={18}/>{!collapsed && <><span>Documents</span><ChevronDown size={15} className={`nav-chevron ${docsOpen ? "open" : ""}`}/></>}</button>
        {!collapsed && docsOpen && <div className="nav-subitems">{documentItems.map((item) => <button key={item.key} className={`nav-subitem ${active === item.key ? "active" : ""}`} onClick={() => go(item.key)}><span className="nav-dot"/>{item.label}</button>)}</div>}
        <div className="nav-caption">{!collapsed && "DIRECTORY"}</div>
        <button className={`nav-item ${active === "customers" ? "active" : ""}`} onClick={() => go("customers")} title="Customers"><Users size={18}/>{!collapsed && <span>Customers</span>}</button>
        <button className={`nav-item ${active === "products" ? "active" : ""}`} onClick={() => go("products")} title="Products & Services"><Package size={18}/>{!collapsed && <span>Products & Services</span>}</button>
        <button className={`nav-item ${active === "firms" ? "active" : ""}`} onClick={() => go("firms")} title="Firms"><Building2 size={18}/>{!collapsed && <span>Firms</span>}</button>
        <div className="nav-caption">{!collapsed && "INSIGHTS & SYSTEM"}</div>
        <button className={`nav-item ${active === "reports" ? "active" : ""}`} onClick={() => go("reports")} title="Reports"><BarChart3 size={18}/>{!collapsed && <span>Reports</span>}</button>
        <button className={`nav-item ${active === "recycle-bin" ? "active" : ""}`} onClick={() => go("recycle-bin")} title="Recycle Bin"><Trash2 size={18}/>{!collapsed && <span>Recycle Bin</span>}</button>
        <button className={`nav-item ${active === "settings" ? "active" : ""}`} onClick={() => go("settings")} title="Settings"><Settings size={18}/>{!collapsed && <span>Settings</span>}</button>
      </div>
    </aside>
  </>;
}

