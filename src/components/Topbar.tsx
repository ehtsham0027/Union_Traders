import { useEffect, useRef, useState, type FormEvent } from "react";
import { Bell, ChevronDown, LogOut, Menu, Search, UserCircle2 } from "lucide-react";
import { firms } from "../data";
import { SearchableSelect } from "./SearchableSelect";
import { Modal } from "./Modal";

const profileStorageKey = "union-traders-profile";
const defaultProfile = { name: "Ahsan", email: "admin@uniontraders.com" };

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem(profileStorageKey) || "null");
    if (typeof saved?.name === "string" && saved.name.trim() && typeof saved?.email === "string" && saved.email.trim()) {
      return { name: saved.name, email: saved.email };
    }
  } catch { /* Use the default profile when browser storage is unavailable. */ }
  return defaultProfile;
}

export function Topbar({
  firm, onFirmChange, onMenu, onToast, onLogout
}: { firm: string; onFirmChange: (value: string) => void; onMenu: () => void; onToast: (message: string) => void; onLogout: () => void }) {
  const [profile, setProfile] = useState(loadProfile);
  const [draft, setDraft] = useState(profile);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const outside = (event: PointerEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setMenuOpen(false); triggerRef.current?.focus(); }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [menuOpen]);

  const saveProfile = (event: FormEvent) => {
    event.preventDefault();
    const updated = { name: draft.name.trim(), email: draft.email.trim() };
    if (!updated.name || !updated.email) { setError("Enter your name and email address."); return; }
    try { localStorage.setItem(profileStorageKey, JSON.stringify(updated)); }
    catch { setError("Your browser could not save the profile. Please allow local storage and try again."); return; }
    setProfile(updated);
    setEditing(false);
    onToast("Profile updated.");
  };

  return <><header className="topbar">
    <button className="mobile-menu icon-button" onClick={onMenu} aria-label="Open navigation"><Menu size={20}/></button>
    <div className="topbar-search"><Search size={17}/><input placeholder="Search anything..." aria-label="Search anything"/><kbd>⌘ K</kbd></div>
    <div className="topbar-right">
      <div className="topbar-firm-picker"><span className="firm-switch-icon">▥</span><SearchableSelect label="" value={firm} options={firms} onChange={onFirmChange} placeholder="Select firm"/></div>
      <button className="topbar-icon icon-button" title="Notifications" onClick={() => onToast("You're all caught up.")}><Bell size={18}/><i className="notification-dot"/></button>
      <button className="topbar-icon icon-button" title="Help" onClick={() => onToast("Help center will be connected in the next phase.")}><UserCircle2 size={18}/></button>
      <div className="profile-menu" ref={menuRef} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false); }}>
        <button ref={triggerRef} className="profile-button" aria-label={`Account options for ${profile.name}`} aria-expanded={menuOpen} aria-controls="profile-dropdown" onClick={() => setMenuOpen(!menuOpen)}><span className="avatar">{profile.name.slice(0, 1).toUpperCase()}</span><span className="profile-name">{profile.name}</span><ChevronDown size={14}/></button>
        {menuOpen && <div id="profile-dropdown" className="profile-dropdown">
          <div className="profile-summary"><strong>{profile.name}</strong><span>{profile.email}</span><small>Administrator</small></div>
          <button type="button" onClick={() => { setDraft(profile); setError(""); setMenuOpen(false); setEditing(true); }}><UserCircle2 size={17}/> Update profile</button>
          <button type="button" className="profile-logout" onClick={() => { setMenuOpen(false); onLogout(); }}><LogOut size={17}/> Logout</button>
        </div>}
      </div>
    </div>
  </header>
    <Modal open={editing} onClose={() => setEditing(false)} title="Update profile" subtitle="Update your display name and email on this browser." footer={<><button type="button" className="btn btn-outline" onClick={() => setEditing(false)}>Cancel</button><button type="submit" form="profile-form" className="btn btn-primary">Save changes</button></>}>
      <form id="profile-form" className="profile-form" onSubmit={saveProfile}>
        <div className="field"><label htmlFor="profile-name">Full name</label><input autoFocus id="profile-name" className="input" autoComplete="name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={120}/></div>
        <div className="field"><label htmlFor="profile-email">Email address</label><input id="profile-email" className="input" type="email" autoComplete="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} required maxLength={254}/></div>
        {error && <div className="form-error" role="alert">{error}</div>}
      </form>
    </Modal>
  </>;
}
