import { useState, type FormEvent } from "react";
import { Modal } from "../components/Modal";
import { authRequest } from "../auth";

export function AccountRecovery({ mode, email: initialEmail, token, onClose }: {
  mode: "forgot" | "reset" | null; email?: string; token?: string; onClose: (message?: string) => void;
}) {
  const [email, setEmail] = useState(initialEmail || ""), [password, setPassword] = useState(""), [confirm, setConfirm] = useState("");
  const [localMailbox, setLocalMailbox] = useState(false);
  const [error, setError] = useState(""), [message, setMessage] = useState(""), [busy, setBusy] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError(""); setMessage(""); setBusy(true);
    try {
      const result = mode === "reset" ? await authRequest("reset-password", { token, newPassword: password, confirmPassword: confirm }) : await authRequest("forgot-password", { email });
      if (mode === "reset") { setPassword(""); setConfirm(""); window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/dashboard`); onClose(result.message); }
      else { setMessage(result.message); setLocalMailbox(!!result.localMailbox); }
    } catch(error) { setError(error instanceof Error ? error.message : "Recovery could not complete."); }
    finally { setBusy(false); }
  };
  return <Modal open={!!mode} onClose={() => { if (!busy) onClose(); }} title={mode === "reset" ? "Set a new password" : "Reset your password"} subtitle={mode === "reset" ? "Reset links expire after 30 minutes and can be used once." : "Enter the email address for your account."} footer={<button className="btn btn-outline" disabled={busy} onClick={() => onClose()}>Back to sign in</button>}>
    <form className="profile-form" onSubmit={submit} aria-busy={busy}>{mode === "forgot" ? <div className="field"><label htmlFor="recovery-email">Account email</label><input id="recovery-email" className="input" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)}/></div> : <><div className="field"><label htmlFor="reset-new">New password</label><input id="reset-new" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={256} value={password} onChange={e => setPassword(e.target.value)}/></div><div className="field"><label htmlFor="reset-confirm">Confirm new password</label><input id="reset-confirm" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={256} value={confirm} onChange={e => setConfirm(e.target.value)}/></div></>}{error && <div className="form-error" role="alert">{error}</div>}{message && <p className="login-notice" role="status">{message}</p>}{localMailbox && <a className="btn btn-outline" href="#/local-mail">Open local email inbox</a>}<button className="btn btn-primary" type="submit" disabled={busy || !!message}>{busy ? "Please wait..." : mode === "reset" ? "Save new password" : "Send reset link"}</button></form>
  </Modal>;
}
