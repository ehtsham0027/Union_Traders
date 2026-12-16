import {
  BarChart3, Building2, ChevronLeft, ChevronRight,
  PanelsTopLeft, LayoutDashboard, Package, Receipt, Settings, Trash2, Users
} from "lucide-react";
import { Brand } from "./Brand";
import type { PageKey } from "../types";
import {useEffect} from 'react';

export function Sidebar({
  active, onNavigate, collapsed, onToggle, mobileOpen, onMobileClose, overlayMode = false, superAdmin = false
}: {
  active: PageKey; onNavigate: (page: PageKey) => void; collapsed: boolean; onToggle: () => void;
  mobileOpen: boolean; onMobileClose: () => void;
  overlayMode?: boolean; superAdmin?: boolean;
}) {
  useEffect(()=>{
    if(!mobileOpen)return;
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){onMobileClose();requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.sidebar-expand, .mobile-menu')?.focus());}};
    window.addEventListener('keydown',escape);
    return()=>window.removeEventListener('keydown',escape);
  },[mobileOpen,onMobileClose]);
  const go = (page: PageKey) => { onNavigate(page); onMobileClose(); };
  return <>
    {mobileOpen && <button className={overlayMode ? "navigation-overlay-scrim" : "mobile-scrim"} aria-label="Close navigation" onClick={onMobileClose}/>}
    <aside className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-mobile-open" : ""}`}>
      <div className="sidebar-brand"><Brand compact={collapsed}/>{!collapsed && <button className="sidebar-collapse" onClick={onToggle} title="Collapse sidebar"><ChevronLeft size={17}/></button>}</div>
      {collapsed && <button className="sidebar-expand" onClick={onToggle} title="Expand sidebar"><ChevronRight size={17}/></button>}
      <div className="sidebar-scroll">
        <div className="nav-caption">{!collapsed && "WORKSPACE"}</div>
        <button className={`nav-item ${active === "dashboard" ? "active" : ""}`} onClick={() => go("dashboard")} title="Dashboard"><LayoutDashboard size={18}/>{!collapsed && <span>Dashboard</span>}</button>
        <button className={`nav-item ${active === "transactions" ? "active" : ""}`} onClick={() => go("transactions")} title="Transactions"><Receipt size={18}/>{!collapsed && <span>Transactions</span>}</button>
        {superAdmin && <button className={`nav-item ${active === "document-studio" ? "active" : ""}`} onClick={() => go("document-studio")} title="Document Studio"><PanelsTopLeft size={18}/>{!collapsed && <span>Document Studio</span>}</button>}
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

