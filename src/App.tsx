import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Toasts, type ToastMessage } from "./components/Toast";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { DocumentsPage } from "./pages/Documents";
import { MasterDataPage } from "./pages/MasterData";
import { PurchaseOrders } from "./pages/PurchaseOrders";
import { Reports } from "./pages/Reports";
import { Settings } from "./pages/Settings";
import { RecycleBin } from "./pages/RecycleBin";
import { SetupWizard } from "./pages/SetupWizard";
import { Database, RefreshCw } from "lucide-react";
import type { PageKey } from "./types";
import type { UserProfile } from "./auth";

const pageTitles: Record<PageKey, string> = {
  dashboard: "Dashboard", bills: "Bills", invoices: "Invoices", "delivery-challans": "Delivery Challans",
  quotations: "Quotations", "purchase-orders": "Purchase Orders", customers: "Customers",
  products: "Products & Services", firms: "Firms", reports: "Reports", settings: "Settings", "recycle-bin": "Recycle Bin"
};

function pageFromUrl(): PageKey {
  const page = window.location.hash.replace(/^#\/?/, "");
  return Object.prototype.hasOwnProperty.call(pageTitles, page) ? page as PageKey : "dashboard";
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loginNotice, setLoginNotice] = useState("");
  const [startupState, setStartupState] = useState<"checking" | "setup" | "installed" | "unavailable">("checking");
  const [startupError, setStartupError] = useState("");
  const [active, setActivePage] = useState<PageKey>(pageFromUrl);
  const setActive = (page: PageKey) => {
    window.location.hash = `/${page}`;
    setActivePage(page);
  };
  const [firm, setFirm] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const checkInstallation = async () => {
    setStartupState("checking");
    setStartupError("");
    try {
      const response = await fetch("/api/installation/status");
      if (!response.ok) throw new Error("The API did not respond correctly.");
      const result = await response.json();
      if (result.installed) {
        const session = await fetch("/api/auth/me", { credentials: "same-origin" });
        if (session.ok) setProfile((await session.json()).profile);
        else if (session.status === 401) setProfile(null);
        else throw new Error("Unable to restore your account session.");
      }
      setStartupState(result.installed ? "installed" : "setup");
    } catch {
      setStartupError("The application API is not responding. Start the API server with npm run dev from the project root.");
      setStartupState("unavailable");
    }
  };

  useEffect(() => { void checkInstallation(); }, []);

  useEffect(() => {
    const syncPage = () => {
      const page = pageFromUrl();
      setActivePage(page);
      if (window.location.hash !== `#/${page}`) {
        window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/${page}`);
      }
    };
    syncPage();
    window.addEventListener("hashchange", syncPage);
    return () => window.removeEventListener("hashchange", syncPage);
  }, []);

  const notify = (message: string, kind: "success" | "info" = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, kind }]);
    window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3600);
  };

  if (startupState === "checking") return <main className="startup-screen"><div className="startup-card"><div className="startup-mark"><Database size={22}/></div><strong>Preparing your workspace</strong><span>Checking the application setup…</span></div></main>;
  if (startupState === "unavailable") return <main className="startup-screen"><div className="startup-card"><div className="startup-mark"><Database size={22}/></div><strong>Backend connection unavailable</strong><span>{startupError}</span><button className="btn btn-primary" onClick={() => void checkInstallation()}><RefreshCw size={15}/> Retry connection</button></div></main>;
  if (startupState === "setup") return <SetupWizard onInstalled={() => { setStartupState("installed"); notify("Database foundation installed successfully."); }}/>;
  if (!profile) return <Login notice={loginNotice} onLogin={(user) => { setProfile(user); setLoginNotice(""); notify(`Welcome back, ${user.name}.`); }}/>;

  return <div className="app-shell">
    <Sidebar active={active} onNavigate={setActive} collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)}/>
    <div className={`app-main ${collapsed ? "main-collapsed" : ""}`}>
      <Topbar profile={profile} onProfileChange={setProfile} firm={firm} onFirmChange={setFirm} onMenu={() => setMobileOpen(true)} onToast={(m) => notify(m,"info")} onLogout={(message) => { setProfile(null); setLoginNotice(message || ""); setActive("dashboard"); setMobileOpen(false); setToasts([]); }}/>
      <main className="main-content">
        <AnimatePresence mode="wait">
          <motion.div key={active} className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -5 }} transition={{ duration: .16 }}>
            {active === "dashboard" && <Dashboard firm={firm} onNavigate={setActive} onToast={notify}/>}
            {["bills","invoices","delivery-challans","quotations"].includes(active) && <DocumentsPage page={active} firm={firm} onToast={notify}/>}
            {active === "purchase-orders" && <PurchaseOrders firm={firm} onToast={notify} onBillCreated={() => setActive("bills")}/>}
            {["customers","products","firms"].includes(active) && <MasterDataPage page={active} onToast={notify}/>}
            {active === "reports" && <Reports firm={firm} onToast={notify}/>}
            {active === "settings" && <Settings onToast={notify}/>}
            {active === "recycle-bin" && <RecycleBin onToast={notify}/>}
          </motion.div>
        </AnimatePresence>
        <footer className="app-footer"><span>© 2026 Union Traders Business Suite</span><span>Designed for clearer business workflows</span></footer>
      </main>
    </div>
    <Toasts items={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}/>
  </div>;
}
