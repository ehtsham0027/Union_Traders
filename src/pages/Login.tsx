import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck } from "lucide-react";
import { Brand } from "../components/Brand";
import { motion } from "framer-motion";

export function Login({ onLogin }: { onLogin: () => void }) {
  const [show, setShow] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState("");

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) { setError("Enter your email address and password to continue."); return; }
    setError("");
    onLogin();
  };

  return <main className="login-page">
    <section className="login-visual">
      <div className="login-visual-bg"/>
      <div className="login-visual-overlay"/>
      <div className="login-brand"><Brand/></div>
      <motion.div className="login-message" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .65 }}>
        <span className="eyebrow light-eyebrow">YOUR BUSINESS, IN SYNC</span>
        <h1>Manage your<br/>business <span>beautifully.</span></h1>
        <p>One thoughtful workspace for your bills, invoices, delivery challans and quotations.</p>
        <div className="login-trust"><ShieldCheck size={16}/> Secure workspace · Multi-firm management</div>
      </motion.div>
      <div className="login-visual-footer"><span>UNION TRADERS</span><span>BUSINESS SUITE</span></div>
    </section>
    <section className="login-form-side">
      <motion.div className="login-card" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: .5, delay: .1 }}>
        <div className="login-mobile-brand"><Brand light/></div>
        <div className="login-card-top"><span className="eyebrow">WELCOME BACK</span><span className="secure-chip"><ShieldCheck size={13}/> Secure sign in</span></div>
        <h2>Good to see you.</h2>
        <p className="login-subtitle">Sign in to continue to your business workspace.</p>
        <form onSubmit={submit} className="login-form">
          <div className="field"><label htmlFor="email">Email address</label><div className="input-icon"><Mail size={17}/><input id="email" type="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)}/></div></div>
          <div className="field"><label htmlFor="password">Password</label><div className="input-icon"><LockKeyhole size={17}/><input id="password" type={show ? "text" : "password"} placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)}/><button type="button" className="password-toggle" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}>{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div></div>
          <div className="login-options"><label className="check-label"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}/> Remember me</label><button type="button" className="text-link" onClick={() => setError("Password recovery will be connected to the backend in the next phase.")}>Forgot password?</button></div>
          {error && <div className="form-error">{error}</div>}
          <button className="btn btn-primary login-submit" type="submit">Sign in <ArrowRight size={18}/></button>
        </form>
        <div className="login-divider"><span>BUILT FOR BETTER BUSINESS</span></div>
        <p className="login-footnote">Demo access only. Real user authentication will be enabled in the next development milestone.</p>
      </motion.div>
      <div className="login-copyright">© 2026 Union Traders Business Suite <span>·</span> UI preview</div>
    </section>
  </main>;
}
