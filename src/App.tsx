import {AuditHistory} from './pages/AuditHistory';
import {Advances} from './pages/Advances';
import {ModuleAccess} from './components/ModuleAccess';
import { Transactions } from './pages/Transactions';
import {allowNavigation} from './navigation';
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Sidebar } from "./components/Sidebar";
import { Topbar } from "./components/Topbar";
import { Toasts, type ToastMessage } from "./components/Toast";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { MasterDataPage } from "./pages/MasterData";
import { Reports } from "./pages/Reports";
import { Settings } from "./pages/Settings";
import { DatabaseBackups } from './pages/DatabaseBackups';
import { RecycleBin } from "./pages/RecycleBin";
import { SetupWizard } from "./pages/SetupWizard";
import { Database, RefreshCw } from "lucide-react";
import type { PageKey } from "./types";
import type { UserProfile } from "./auth";

const DocumentStudio=lazy(()=>import('./pages/DocumentStudio').then(m=>({default:m.DocumentStudio})));

const pageTitles: Record<PageKey,string>={'database-backups':'Database Backup & Recovery',audit:'Audit History',advances:'Advances',dashboard:'Dashboard',transactions:'Transactions',customers:'Customers',products:'Products & Services',firms:'Firms',reports:'Reports',settings:'Settings','recycle-bin':'Recycle Bin','document-studio':'Document Studio'};

function pageFromUrl(): PageKey {
  const page = window.location.hash.replace(/^#\/?/, "").split("?")[0];
  if(page === "customer-finance")return "advances";
  return Object.prototype.hasOwnProperty.call(pageTitles, page) ? page as PageKey : "dashboard";
}

function editorFromUrl() {
  return pageFromUrl() === 'transactions' && new URLSearchParams(location.hash.split('?')[1]).has('editor');
}

export default function App() {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loginNotice, setLoginNotice] = useState("");
  const [startupState, setStartupState] = useState<"checking" | "setup" | "installed" | "unavailable">("checking");
  const [startupError, setStartupError] = useState("");
  const [active, setActivePage] = useState<PageKey>(pageFromUrl);
  const setActive = (page: PageKey) => {
    window.location.hash = `/${page}`;
  };
  const [routeHash,setRouteHash]=useState(location.hash);
  const previousRoute=useRef(location.hash),navigationTrail=useRef<string[]>([]);
  const params=new URLSearchParams(routeHash.split('?')[1]);
  const pageTitle=active==='advances'&&params.get('view')==='ledger'?'Customer ledger':active==='transactions'&&params.has('editor')?`${params.has('id')?'Edit':'Create'} ${params.get('editor')==='quotation'?'Quotation':'Transaction'}`:active==='transactions'?(params.get('tab')==='quotations'?'Quotations':'Transactions'):active==='reports'?'Reports & analytics':pageTitles[active];
  const goBack=()=>{const target=active==='transactions'&&params.has('editor')?`#/transactions?tab=${params.get('editor')==='quotation'?'quotations':'transactions'}`:navigationTrail.current[navigationTrail.current.length-1]||'#/dashboard';if(target!==location.hash)location.hash=target;};
  const [firm, setFirm] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [editorOpen, setEditorOpen] = useState(editorFromUrl);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const checkInstallation = async () => {
    setStartupState("checking");
    setStartupError("");
    try {
      const response = await fetch("/api/v1/installation/status");
      if (!response.ok) throw new Error("The API did not respond correctly.");
      const result = await response.json();
      if (result.installed) {
        const session = await fetch("/api/v1/auth/me", { credentials: "same-origin" });
        if (session.ok) setProfile((window.location.hash.startsWith("#/reset-password?") || window.location.hash === "#/local-mail") ? null : (await session.json()).profile);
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
    const syncPage = (event?: HashChangeEvent) => {
      if (!allowNavigation()) { event?.stopImmediatePropagation(); return; }
      if(location.hash.replace(/^#\/?/, '').split('?')[0]==='customer-finance'){
        const legacyHash=location.hash,customerId=new URLSearchParams(location.hash.split('?')[1]).get('customerId');
        const target='#/advances'+(customerId?'?view=ledger&customerId='+encodeURIComponent(customerId):'');
        window.history.replaceState(null,'',window.location.pathname+window.location.search+target);
        if(previousRoute.current===legacyHash)previousRoute.current=target;
      }
      if(previousRoute.current!==location.hash){
        if(navigationTrail.current[navigationTrail.current.length-1]===location.hash)navigationTrail.current.pop();
        else navigationTrail.current.push(previousRoute.current);
        previousRoute.current=location.hash;
      }
      setRouteHash(location.hash);
      setEditorOpen(editorFromUrl());
      setMobileOpen(false);
      if (window.location.hash.startsWith("#/reset-password?") || window.location.hash === "#/local-mail") { setProfile(null); return; }
      const page = pageFromUrl();
      setActivePage(page);
      if (!window.location.hash.startsWith(`#/${page}`)) {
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

  return <div className={`app-shell ${editorOpen?"editor-shell":""}`}>
    <Sidebar superAdmin={profile.role==='super_admin'} active={active} onNavigate={setActive} collapsed={editorOpen ? !mobileOpen : collapsed} overlayMode={editorOpen} onToggle={() => editorOpen ? setMobileOpen(!mobileOpen) : setCollapsed(!collapsed)} mobileOpen={mobileOpen} onMobileClose={() => setMobileOpen(false)}/>
    <div className={`app-main ${editorOpen || collapsed ? "main-collapsed" : ""}`}>
      <Topbar pageTitle={pageTitle} onBack={goBack} canGoBack={navigationTrail.current.length>0||active!=="dashboard"} profile={profile} onProfileChange={setProfile} firm={firm} onFirmChange={setFirm} onMenu={() => setMobileOpen(true)} onToast={(m) => notify(m,"info")} onLogout={(message) => { setProfile(null); for(const key of Object.keys(sessionStorage))if(key.startsWith("uts:"))sessionStorage.removeItem(key); setLoginNotice(message || ""); setActive("dashboard"); setMobileOpen(false); setToasts([]); }}/>
      <main className="main-content">
          <motion.div key={active} className="page-transition" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .16 }}>
            {active === "dashboard" && <ModuleAccess module="dashboard"><Dashboard firm={firm} onNavigate={setActive} onToast={notify}/></ModuleAccess>}
            {active==="audit"&&<AuditHistory/>}
              {active === "advances"&&<Advances onToast={notify}/>}
              {active === "transactions" && <Transactions firm={firm} onToast={notify}/>}
            {["customers","products","firms"].includes(active) && <ModuleAccess module={active}><MasterDataPage page={active} onToast={notify}/></ModuleAccess>}
            {active === "reports" && <ModuleAccess module="reports"><Reports firm={firm} onToast={notify}/></ModuleAccess>}
            {active === 'document-studio' && (profile.role==='super_admin'?<Suspense fallback={<p role="status">Loading Document Studio…</p>}><DocumentStudio firm={firm} onToast={notify}/></Suspense>:<p role="alert">Super Admin access is required.</p>)}
            {active === "settings" && <ModuleAccess module="settings"><Settings onToast={notify}/></ModuleAccess>}
            {active === 'database-backups' && (profile.role === 'super_admin' ? <DatabaseBackups onToast={notify}/> : <p role="alert">Super Admin access is required.</p>)}
            {active === "recycle-bin" && <ModuleAccess module="recycle-bin"><RecycleBin onToast={notify}/></ModuleAccess>}
          </motion.div>
        <footer className="app-footer"><span>© 2026 Union Traders Business Suite</span><span>Designed for clearer business workflows</span></footer>
      </main>
    </div>
    <Toasts items={toasts} onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}/>
  </div>;
}
