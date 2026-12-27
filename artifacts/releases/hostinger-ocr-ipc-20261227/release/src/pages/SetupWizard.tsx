import { useMemo, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, ArrowRight, CheckCircle2, Database, Eye, EyeOff, KeyRound, LoaderCircle, LockKeyhole, Server, ShieldCheck, Wifi } from "lucide-react";
import { Brand } from "../components/Brand";

type DatabaseForm = {
  host: string;
  port: string;
  database: string;
  user: string;
  password: string;
  installationKey: string;
};

type Notice = { kind: "success" | "error"; message: string } | null;

const initialForm: DatabaseForm = {
  host: "localhost",
  port: "3306",
  database: "",
  user: "",
  password: "",
  installationKey: "",
};

export function SetupWizard({ onInstalled }: { onInstalled: () => void }) {
  const [form, setForm] = useState(initialForm);
  const [showPassword, setShowPassword] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState<"test" | "install" | null>(null);
  const [connectionReady, setConnectionReady] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [installed, setInstalled] = useState(false);

  const credentials = useMemo(() => ({
    host: form.host.trim(),
    port: Number(form.port),
    database: form.database.trim(),
    user: form.user.trim(),
    password: form.password,
  }), [form]);

  const update = (key: keyof DatabaseForm, value: string) => {
    setForm((current) => ({ ...current, [key]: value }));
    setConnectionReady(false);
    setNotice(null);
  };

  const request = async (path: string) => {
    const response = await fetch(`/api/v1/installation/${path}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Installation-Key": form.installationKey,
      },
      body: JSON.stringify(credentials),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error((typeof result.error === "string" ? result.error : result.error?.message) || "The server could not complete this request.");
    return result;
  };

  const testConnection = async () => {
    setBusy("test");
    setNotice(null);
    setConnectionReady(false);
    try {
      const result = await request("test-connection");
      setConnectionReady(true);
      setNotice({ kind: "success", message: result.message || "Database connection successful." });
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "Connection test failed." });
    } finally {
      setBusy(null);
    }
  };

  const install = async (event: FormEvent) => {
    event.preventDefault();
    if (!connectionReady) {
      setNotice({ kind: "error", message: "Test the database connection successfully before installing." });
      return;
    }
    setBusy("install");
    setNotice(null);
    try {
      const result = await request("install");
      setInstalled(true);
      setNotice({ kind: "success", message: `${result.message} ${result.appliedMigrations?.length || 0} migration(s) applied.` });
      window.setTimeout(onInstalled, 1300);
    } catch (error) {
      setNotice({ kind: "error", message: error instanceof Error ? error.message : "Installation failed." });
    } finally {
      setBusy(null);
    }
  };

  return <main className="setup-page">
    <div className="setup-topbar"><Brand light/><span className="setup-secure"><ShieldCheck size={14}/> FIRST-TIME SECURE SETUP</span></div>
    <motion.section className="setup-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .45 }}>
      <div className="setup-heading-icon"><Database size={22}/></div>
      <span className="eyebrow">WELCOME TO YOUR BUSINESS SUITE</span>
      <h1>Let's connect your database.</h1>
      <p className="setup-intro">Choose the MySQL or MariaDB database you created in cPanel. We'll test access and prepare the application tables without changing your existing data.</p>

      <div className="setup-steps"><div className="setup-step done"><i>1</i><span>Database details</span></div><div className="setup-step-line"/><div className={`setup-step ${connectionReady || installed ? "done" : ""}`}><i>2</i><span>Test connection</span></div><div className="setup-step-line"/><div className={`setup-step ${installed ? "done" : ""}`}><i>3</i><span>Install</span></div></div>

      <form onSubmit={install} className="setup-form">
        <div className="setup-section-title"><div><Server size={16}/><strong>Database connection</strong></div><span>MySQL / MariaDB</span></div>
        <div className="setup-field-grid">
          <div className="field"><label htmlFor="db-host">Database host</label><input id="db-host" className="input" value={form.host} onChange={(e) => update("host", e.target.value)} placeholder="localhost" required autoComplete="off"/></div>
          <div className="field"><label htmlFor="db-port">Port</label><input id="db-port" className="input" type="number" min="1" max="65535" value={form.port} onChange={(e) => update("port", e.target.value)} required/></div>
          <div className="field"><label htmlFor="db-name">Database name</label><input id="db-name" className="input" value={form.database} onChange={(e) => update("database", e.target.value)} placeholder="cpanelprefix_database" required autoComplete="off"/></div>
          <div className="field"><label htmlFor="db-user">Database username</label><input id="db-user" className="input" value={form.user} onChange={(e) => update("user", e.target.value)} placeholder="cpanelprefix_user" required autoComplete="username"/></div>
          <div className="field setup-full"><label htmlFor="db-password">Database password (optional)</label><div className="setup-password"><input id="db-password" className="input" type={showPassword ? "text" : "password"} value={form.password} onChange={(e) => update("password", e.target.value)} placeholder="Enter the database user's password" autoComplete="new-password" aria-describedby="db-password-hint"/><button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Hide database password" : "Show database password"}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div><span id="db-password-hint" className="field-hint">Leave blank if your database user has no password, such as a local development account.</span></div>
        </div>

        <div className="setup-section-title setup-key-title"><div><KeyRound size={16}/><strong>Installer access key</strong></div><span>Server-side secret</span></div>
        <div className="field"><label htmlFor="install-key">Installation key</label><div className="setup-password"><input id="install-key" className="input" type={showKey ? "text" : "password"} value={form.installationKey} onChange={(e) => update("installationKey", e.target.value)} placeholder="Paste the INSTALLATION_SECRET from server/.env" required autoComplete="off"/><button type="button" onClick={() => setShowKey(!showKey)} aria-label={showKey ? "Hide installation key" : "Show installation key"}>{showKey ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div><span className="field-hint">This key is configured by you on the server. It is not built into the website or saved in your browser.</span></div>

        <AnimatePresence initial={false}>{notice && <motion.div className={`setup-notice ${notice.kind}`} initial={{ opacity: 0, height: 0, y: -4 }} animate={{ opacity: 1, height: "auto", y: 0 }} exit={{ opacity: 0, height: 0 }}><span>{notice.kind === "success" ? <CheckCircle2 size={17}/> : <AlertCircle size={17}/>}</span><p>{notice.message}</p></motion.div>}</AnimatePresence>

        <div className="setup-actions">
          <button type="button" className="btn btn-outline" onClick={testConnection} disabled={!!busy || installed || !form.installationKey || !form.database || !form.user || !form.host}>
            {busy === "test" ? <LoaderCircle className="spin" size={16}/> : <Wifi size={16}/>} Test connection
          </button>
          <button type="submit" className="btn btn-primary" disabled={!!busy || installed || !connectionReady}>
            {busy === "install" ? <LoaderCircle className="spin" size={16}/> : <LockKeyhole size={16}/>} Install database <ArrowRight size={16}/>
          </button>
        </div>
      </form>

      <div className="setup-footnote"><ShieldCheck size={15}/><span>Credentials are encrypted on the server. They are never returned to the browser. Existing database tables are not dropped or overwritten.</span></div>
      {installed && <div className="setup-complete"><CheckCircle2 size={18}/> Setup complete. Opening the application…</div>}
    </motion.section>
    <p className="setup-copyright">© 2026 Union Traders Business Suite <span>·</span> Secure installation</p>
  </main>;
}
