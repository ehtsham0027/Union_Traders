import {formatDateTime} from '../../server/src/shared/date-display';
import { useEffect, useState } from "react";
import { authRequest } from "../auth";
type Message = { id: string; to: string; subject: string; text: string; createdAt: string };
export function LocalInbox() {
  const [messages, setMessages] = useState<Message[]>([]), [error, setError] = useState("");
  useEffect(() => {
    let live = true;
    const load = () => { void authRequest("local-inbox", undefined, "GET").then(result => { if (live) { setMessages(result.messages); setError(""); } }).catch(error => { if (live) setError(error.message); }); };
    load(); const timer = setInterval(load, 2000);
    return () => { live = false; clearInterval(timer); };
  }, []);
  return <main className="startup-screen"><section className="panel local-inbox"><span className="eyebrow">LOCAL DEVELOPMENT</span><h1>Local email inbox</h1><p>Password-reset messages for this localhost installation appear here instead of being sent through SMTP. Messages expire after 30 minutes. This inbox is unavailable in production.</p><a className="btn btn-outline" href="#/dashboard">Back to sign in</a>{error && <p className="form-error" role="alert">{error}</p>}{!messages.length && !error && <p role="status">No local messages yet. Request a password reset and check here.</p>}{messages.map(message => {
    const candidate = message.text.match(/https?:\/\/[^\s]+/)?.[0];
    let link = ""; try { const url = new URL(candidate || ""); if (["http:", "https:"].includes(url.protocol) && /^#\/reset-password\?token=[a-f0-9]{64}$/.test(url.hash)) link = `${window.location.origin}/${url.hash}`; } catch { /* Plain message remains readable. */ }
    return <article className="sequence-card" key={message.id}><h2>{message.subject}</h2><p>To: {message.to}</p><p>{formatDateTime(message.createdAt)}</p>{link && <a className="btn btn-primary" href={link}>Reset password</a>}<details><summary>Message text</summary><pre className="ocr-evidence">{message.text}</pre></details></article>;
  })}</section></main>;
}
