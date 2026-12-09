import { useEffect, useState, type FormEvent } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Eye, EyeOff, Fingerprint, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { authRequest, type UserProfile } from "../auth";
import "./LoginRedesign.css";
import { LocalInbox } from "./LocalInbox";
import { AccountRecovery } from "./AccountRecovery";

function UnionTradersMark() {
  return (
    <div className="ut-login-brand" aria-label="Union Traders Business Suite">
      <svg className="ut-login-brand-mark" viewBox="0 0 64 64" role="img" aria-hidden="true">
        <path d="M7 53h50M13 53V30l8-5v28M25 53V16l7-7 7 7v37M43 53V27l8-5v31" />
        <path d="M19 25v-7m13-9V3m13 19v-7" />
      </svg>
      <span className="ut-login-brand-copy">
        <strong>UNION TRADERS</strong>
        <span>Business Suite</span>
      </span>
    </div>
  );
}

export function Login({ onLogin, notice }: { onLogin: (profile: UserProfile) => void; notice?: string }) {
  const [localInbox, setLocalInbox] = useState(window.location.hash === "#/local-mail");
  const [recovery, setRecovery] = useState<"forgot" | "reset" | null>(() => window.location.hash.startsWith("#/reset-password?") ? "reset" : null);
  const [resetToken, setResetToken] = useState(() => new URLSearchParams(window.location.hash.split("?")[1] || "").get("token") || "");
  const [recoveryNotice, setRecoveryNotice] = useState("");
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");
  const [setupRequired, setSetupRequired] = useState(false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [installationKey, setInstallationKey] = useState("");
  const [confirmation, setConfirmation] = useState("");

  useEffect(() => {
    const resetFromUrl = () => { setLocalInbox(window.location.hash === "#/local-mail"); if (window.location.hash === "#/local-mail") setRecovery(null); if (window.location.hash.startsWith("#/reset-password?")) { setResetToken(new URLSearchParams(window.location.hash.split("?")[1] || "").get("token") || ""); setRecovery("reset"); } };
    window.addEventListener("hashchange", resetFromUrl);
    resetFromUrl();
    return () => window.removeEventListener("hashchange", resetFromUrl);
  }, []);

  useEffect(() => {
    let active = true;
    void authRequest("status", undefined, "GET").then(result => {
      if (active) { setSetupRequired(result.setupRequired); setChecking(false); }
    }).catch(error => {
      if (active) setError(error instanceof Error ? error.message : "Unable to check account setup. Refresh to try again.");
    });
    return () => { active = false; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) { setError("Enter your email address and password to continue."); return; }
    setError("");
    if (setupRequired && password !== confirmation) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      const result = setupRequired
        ? await authRequest("setup", { name, email, password }, "POST", installationKey)
        : await authRequest("login", { email, password, remember });
      setPassword(""); setConfirmation(""); setInstallationKey("");
      onLogin(result.profile);
    } catch (error) {
      setError(error instanceof Error ? error.message : "Sign in failed.");
    } finally { setBusy(false); }
  };

  if (localInbox) return <LocalInbox/>;

  return (
    <main className="ut-login">
      <div className="ut-login-backdrop" aria-hidden="true" />
      <div className="ut-login-shade" aria-hidden="true" />
      <div className="ut-login-orb ut-login-orb-one" aria-hidden="true" />
      <div className="ut-login-orb ut-login-orb-two" aria-hidden="true" />

      <section className="ut-login-story" aria-label="Union Traders introduction">
        <motion.div
          className="ut-login-story-inner"
          initial={{ opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, ease: "easeOut" }}
        >
          <UnionTradersMark />

          <div className="ut-login-headline">
            <span className="ut-login-kicker"><i /> YOUR BUSINESS, IN ONE PLACE</span>
            <h1>
              Manage your<br />
              business <em>effortlessly.</em>
            </h1>
            <p>
              A clearer way to manage bills, invoices, delivery challans,
              quotations and every firm you work with.
            </p>
          </div>

          <div className="ut-login-capabilities" aria-label="Business suite features">
            <span><i className="ut-capability-dot" /> Complete billing</span>
            <span><i className="ut-capability-dot" /> Inventory &amp; products</span>
            <span><i className="ut-capability-dot" /> Multi-firm workspace</span>
          </div>
        </motion.div>

        <div className="ut-login-story-footer">
          <span>BUILT FOR THE WAY YOU WORK</span>
          <span className="ut-login-footer-line" />
          <span>© 2026 UNION TRADERS</span>
        </div>
      </section>

      <section className="ut-login-panel" aria-label={setupRequired ? "Administrator setup" : "Sign in"}>
        <motion.div
          className="ut-login-card"
          initial={{ opacity: 0, y: 24, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.65, delay: 0.12, ease: "easeOut" }}
        >
          <div className="ut-login-card-heading">
            <div>
              <span className="ut-login-eyebrow">{setupRequired ? "SET UP YOUR ACCOUNT" : "WELCOME BACK"}</span>
              <h2>{setupRequired ? "Create your administrator." : "Good to see you."}</h2>
              <p>{setupRequired ? "Choose your account details to finish setting up your workspace." : "Sign in to continue to your business workspace."}</p>
            </div>
            <span className="ut-login-secure-mark" title="Secure sign in">
              <ShieldCheck size={19} strokeWidth={1.8} />
            </span>
          </div>

        <form onSubmit={submit} className="ut-login-form">
          {notice && <p className="ut-login-message ut-login-message-success" role="status">{notice}</p>}
          {setupRequired && <div className="ut-login-field"><label htmlFor="admin-name">Full name</label><input id="admin-name" className="input" autoComplete="name" required maxLength={120} value={name} onChange={event => setName(event.target.value)}/></div>}
          <div className="ut-login-field"><label htmlFor="email">Email address</label><div className="ut-login-input-wrap"><Mail size={17}/><input id="email" type="email" autoComplete="username" required maxLength={254} placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)}/></div></div>
          <div className="ut-login-field"><label htmlFor="password">Password</label><div className="ut-login-input-wrap"><LockKeyhole size={17}/><input id="password" type={show ? "text" : "password"} required minLength={setupRequired ? 8 : 1} maxLength={256} autoComplete={setupRequired ? "new-password" : "current-password"} placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)}/><button type="button" className="ut-login-password-toggle" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></div>
          {setupRequired && <>
            <span className="ut-login-hint">Use at least 8 characters for your password.</span>
            <div className="ut-login-field"><label htmlFor="admin-confirm">Confirm password</label><input id="admin-confirm" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={256} value={confirmation} onChange={event => setConfirmation(event.target.value)}/></div>
            <div className="ut-login-field"><label htmlFor="admin-key">Installation key</label><input id="admin-key" className="input" type="password" autoComplete="off" required value={installationKey} onChange={event => setInstallationKey(event.target.value)}/><span className="ut-login-hint">Use INSTALLATION_SECRET from server/.env to authorize the first administrator.</span></div>
          </>}
          {!setupRequired && <div className="ut-login-options"><label className="ut-login-remember"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}/><span className="ut-login-checkbox"><Check size={12}/></span><span>Remember me</span></label><button type="button" className="ut-login-forgot" onClick={() => setRecovery("forgot")}>Forgot password?</button></div>}
          {error && <div className="ut-login-message ut-login-message-error" role="alert">{error}</div>}
          <button className="ut-login-submit" type="submit" disabled={checking || busy} aria-busy={checking || busy}><span>{checking ? "Checking account..." : busy ? "Please wait..." : setupRequired ? "Create administrator" : "Sign in to your account"}</span><span className="ut-login-submit-icon"><ArrowRight size={18}/></span></button>
        </form>

          <div className="ut-login-card-divider"><span /> <b>YOUR WORKSPACE, PROTECTED</b> <span /></div>
          <div className="ut-login-security-note">
            <span className="ut-login-security-icon"><Fingerprint size={17} /></span>
            <span>Your account is protected with secure access controls.</span>
          </div>
        </motion.div>

        <div className="ut-login-panel-footer">
          <span><ShieldCheck size={13} /> PRIVATE BUSINESS WORKSPACE</span>
          <span>© 2026 UNION TRADERS</span>
        </div>
      </section>
      <AccountRecovery key={recovery || "closed"} mode={recovery} email={email} token={resetToken} onClose={message => { setRecovery(null); if (window.location.hash.startsWith("#/reset-password?")) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/dashboard`); if (message) setRecoveryNotice(message); }}/>
      {recoveryNotice && <div className="toast-stack" role="status"><div className="toast">{recoveryNotice}</div></div>}
    </main>
  );
}
