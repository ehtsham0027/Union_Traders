import {useWorkspace} from '../business';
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
  const {canModule}=useWorkspace(true);
  const go = (page: PageKey) => { onNavigate(page); onMobileClose(); };
  return <>
    {mobileOpen && <button className={overlayMode ? "navigation-overlay-scrim" : "mobile-scrim"} aria-label="Close navigation" onClick={onMobileClose}/>}
    <aside className={`sidebar ${collapsed ? "sidebar-collapsed" : ""} ${mobileOpen ? "sidebar-mobile-open" : ""}`}>
      <div className="sidebar-brand"><Brand compact={collapsed}/>{!collapsed && <button className="sidebar-collapse" onClick={onToggle} title="Collapse sidebar"><ChevronLeft size={17}/></button>}</div>
      {collapsed && <button className="sidebar-expand" onClick={onToggle} title="Expand sidebar"><ChevronRight size={17}/></button>}
      <div className="sidebar-scroll">
        <div className="nav-caption">{!collapsed && "WORKSPACE"}</div>
        {canModule('dashboard')&&<button className={`nav-item ${active === "dashboard" ? "active" : ""}`} onClick={() => go("dashboard")} title="Dashboard"><LayoutDashboard size={18}/>{!collapsed && <span>Dashboard</span>}</button>}
        {(canModule('transactions')||canModule('quotations'))&&<button className={`nav-item ${active === "transactions" ? "active" : ""}`} onClick={() => go("transactions")} title="Transactions"><Receipt size={18}/>{!collapsed && <span>Transactions</span>}</button>}
        {canModule("advances")&&<button className={`nav-item ${active === "advances" ? "active" : ""}`} onClick={()=>go("advances")} title="Advances"><Receipt size={18}/>{!collapsed&&<span>Advances</span>}</button>}
        {superAdmin && <button className={`nav-item ${active === "document-studio" ? "active" : ""}`} onClick={() => go("document-studio")} title="Document Studio"><PanelsTopLeft size={18}/>{!collapsed && <span>Document Studio</span>}</button>}
        {canModule('customer-finance')&&<button className={`nav-item ${active==='customer-finance'?'active':''}`} onClick={()=>go('customer-finance')} title="Customer Finance"><Receipt size={18}/>{!collapsed&&<span>Customer Finance</span>}</button>}
        <div className="nav-caption">{!collapsed && "DIRECTORY"}</div>
        {canModule('customers')&&<button className={`nav-item ${active === "customers" ? "active" : ""}`} onClick={() => go("customers")} title="Customers"><Users size={18}/>{!collapsed && <span>Customers</span>}</button>}
        {canModule('products')&&<button className={`nav-item ${active === "products" ? "active" : ""}`} onClick={() => go("products")} title="Products & Services"><Package size={18}/>{!collapsed && <span>Products & Services</span>}</button>}
        {canModule('firms')&&<button className={`nav-item ${active === "firms" ? "active" : ""}`} onClick={() => go("firms")} title="Firms"><Building2 size={18}/>{!collapsed && <span>Firms</span>}</button>}
        <div className="nav-caption">{!collapsed && "INSIGHTS & SYSTEM"}</div>
        {superAdmin && <button className={`nav-item ${active === 'database-backups' ? 'active' : ''}`} onClick={() => go('database-backups')} title="Database Backup & Recovery"><Receipt size={18}/>{!collapsed && <span>Database Backup &amp; Recovery</span>}</button>}
        {canModule('reports')&&<button className={`nav-item ${active === "reports" ? "active" : ""}`} onClick={() => go("reports")} title="Reports"><BarChart3 size={18}/>{!collapsed && <span>Reports</span>}</button>}
        {canModule('recycle-bin')&&<button className={`nav-item ${active === "recycle-bin" ? "active" : ""}`} onClick={() => go("recycle-bin")} title="Recycle Bin"><Trash2 size={18}/>{!collapsed && <span>Recycle Bin</span>}</button>}
        {canModule('audit')&&<button className={`nav-item ${active==='audit'?'active':''}`} onClick={()=>go('audit')} title="Audit History"><Receipt size={18}/>{!collapsed&&<span>Audit History</span>}</button>}
        {canModule('settings')&&<button className={`nav-item ${active === "settings" ? "active" : ""}`} onClick={() => go("settings")} title="Settings"><Settings size={18}/>{!collapsed && <span>Settings</span>}</button>}
      </div>
    </aside>
  </>;
}

