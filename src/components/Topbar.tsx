import {formatDateTime} from '../../server/src/shared/date-display';
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Bell, ChevronDown, LogOut, Menu, Search, UserCircle2 } from "lucide-react";
import { businessRequest, useWorkspace, useRecordList } from "../business";
import { SearchableSelect } from "./SearchableSelect";
import { Modal } from "./Modal";
import { authRequest, type UserProfile } from "../auth";

export function Topbar({
  firm, onFirmChange, onMenu, onToast, onLogout, profile, onProfileChange, pageTitle, onBack, canGoBack
}: { pageTitle:string;onBack:()=>void;canGoBack:boolean; firm: string; onFirmChange: (value: string) => void; onMenu: () => void; onToast: (message: string) => void; onLogout: (message?: string) => void; profile: UserProfile; onProfileChange: (profile: UserProfile) => void }) {
  const { firms, active } = useWorkspace(true);
  useEffect(() => { if ((firm && !firms.includes(firm)) || (!firm && profile.role !== "super_admin")) onFirmChange(firms[0] || ""); }, [firms.join("|"), firm, onFirmChange]);
  const [search, setSearch] = useState("");
  const [help, setHelp] = useState(false);
  const [activity, setActivity] = useState<any[] | null>(null);
  const searchMatches = useRecordList({ q: search, firmId: active.find(row => row.name === firm)?.id || "", pageSize: 12 });
  const searchResults = search.trim() ? searchMatches.records : [];
  const [draft, setDraft] = useState(profile);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [passwordError, setPasswordError] = useState("");
  const [saving, setSaving] = useState(false);
  const [changingPassword, setChangingPassword] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const closeEditor = () => {
    if (saving || changingPassword) return;
    setEditing(false);
    setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
    setPasswordError("");
  };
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

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setSaving(true);
    try {
      const result = await authRequest("profile", { name: draft.name.trim(), email: draft.email.trim() }, "PATCH");
      onProfileChange(result.profile);
      setDraft(result.profile);
      onToast("Profile updated.");
    } catch (error) { setError(error instanceof Error ? error.message : "Unable to update profile."); }
    finally { setSaving(false); }
  };

  const changePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordError("");
    if (passwords.newPassword !== passwords.confirmPassword) { setPasswordError("The new passwords do not match."); return; }
    setChangingPassword(true);
    try {
      await authRequest("password", passwords);
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
      setEditing(false);
      onLogout("Password changed successfully. Sign in with your new password.");
    } catch (error) { setPasswordError(error instanceof Error ? error.message : "Unable to change password."); }
    finally { setChangingPassword(false); }
  };

  const logout = async () => {
    setLoggingOut(true);
    try { await authRequest("logout"); onLogout(); }
    catch (error) { onToast(error instanceof Error ? error.message : "Unable to log out. Please try again."); }
    finally { setLoggingOut(false); }
  };

  return <><header className="topbar">
    <div className="topbar-title-area"><button className="mobile-menu icon-button" onClick={onMenu} aria-label="Open navigation"><Menu size={20}/></button><div className="topbar-page-heading"><button className="icon-button" aria-label="Go back" title={canGoBack?'Go back':'No previous page'} disabled={!canGoBack} onClick={onBack}><ArrowLeft size={20}/></button><h1 title={pageTitle}>{pageTitle}</h1></div></div>
    <div className="topbar-search"><Search size={17}/><input placeholder="Search documents and directories..." aria-label="Search documents and directories" value={search} onChange={e => setSearch(e.target.value)}/>{search && <div className="select-popover">{searchResults.length ? searchResults.map(row => <a className="select-option" key={row.id} href={row.transactionId?`#/transactions?transaction=${row.transactionId}`:row.kind==='purchase-orders'?`#/transactions?tab=transactions&po=${row.sourceExtractionId||row.id}`:row.kind==='quotations'?`#/transactions?tab=quotations&record=${row.id}`:`#/${row.kind}`} onClick={() => setSearch("")}>{row.number || row.name} {row.customer || ""}</a>) : <div className="select-empty">No matching records</div>}</div>}<kbd>⌘ K</kbd></div>
    <div className="topbar-right">
      <div className="topbar-firm-picker"><span className="firm-switch-icon">▥</span><SearchableSelect label="" value={firm || (profile.role === "super_admin" ? "All firms" : "")} options={profile.role === "super_admin" ? ["All firms", ...firms] : firms} onChange={value => onFirmChange(value === "All firms" ? "" : value)} placeholder="Select firm"/></div>
      <button className="topbar-icon icon-button" title="Notifications" onClick={async () => { try { setActivity((await businessRequest("activity", undefined, "GET")).events); } catch(error) { onToast(String(error)); } }}><Bell size={18}/></button>
      <button className="topbar-icon icon-button" title="Help" onClick={() => setHelp(true)}><UserCircle2 size={18}/></button>
      <div className="profile-menu" ref={menuRef} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setMenuOpen(false); }}>
        <button ref={triggerRef} className="profile-button" aria-label={`Account options for ${profile.name}`} aria-expanded={menuOpen} aria-controls="profile-dropdown" onClick={() => setMenuOpen(!menuOpen)}><span className="avatar">{profile.name.slice(0, 1).toUpperCase()}</span><span className="profile-name">{profile.name}</span><ChevronDown size={14}/></button>
        {menuOpen && <div id="profile-dropdown" className="profile-dropdown">
          <div className="profile-summary"><strong>{profile.name}</strong><span>{profile.email}</span><small>{profile.role === "super_admin" ? "Super Admin" : "Employee"}</small></div>
          <button type="button" onClick={() => { setDraft(profile); setError(""); setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" }); setPasswordError(""); setMenuOpen(false); setEditing(true); }}><UserCircle2 size={17}/> Update profile</button>
          <button type="button" className="profile-logout" disabled={loggingOut} onClick={() => { void logout(); }}><LogOut size={17}/> {loggingOut ? "Logging out..." : "Logout"}</button>
        </div>}
      </div>
    </div>
  </header>
    <Modal open={help} onClose={() => setHelp(false)} title="Business Suite help"><p>Start by adding your firms, customers and parts or services. Upload a purchase order PDF, review every extracted field, then create the linked bill, invoice and delivery challan.</p><p>For work without a PO, create a bill manually. Edit any linked document to update the shared transaction. Delete or restore any one document to process the whole set.</p><p>Print documents using the row print button, then choose Print or Save as PDF in your browser. Super Admins can configure numbering, templates and employee permissions in Settings.</p></Modal>
    <Modal open={activity !== null} onClose={() => setActivity(null)} title="Recent activity">{activity?.length ? activity.map(row => <div className="detail-list" key={row.id}><div><span>{formatDateTime(row.created_at)}</span><strong>{row.summary}</strong></div></div>) : <p>No recent activity.</p>}</Modal>
    <Modal open={editing} onClose={closeEditor} title="Update profile" subtitle="Manage your account details and password." footer={<button type="button" className="btn btn-outline" onClick={closeEditor} disabled={saving || changingPassword}>Close</button>}>
      <form id="profile-form" className="profile-form" onSubmit={saveProfile}>
        <div className="field"><label htmlFor="profile-name">Full name</label><input autoFocus id="profile-name" className="input" autoComplete="name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required maxLength={120}/></div>
        <div className="field"><label htmlFor="profile-email">Email address</label><input id="profile-email" className="input" type="email" autoComplete="email" value={draft.email} onChange={(event) => setDraft({ ...draft, email: event.target.value })} required maxLength={254}/></div>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button type="submit" className="btn btn-primary" disabled={saving || changingPassword}>{saving ? "Saving..." : "Save profile"}</button>
      </form>
      <form className="profile-form profile-password-form" onSubmit={changePassword}>
        <div><h3>Change password</h3><p className="field-hint">Use at least 8 characters. You will be signed out after changing your password.</p></div>
        <input type="text" autoComplete="username" value={profile.email} readOnly hidden/>
        <div className="field"><label htmlFor="current-password">Current password</label><input id="current-password" className="input" type="password" autoComplete="current-password" required maxLength={256} value={passwords.currentPassword} onChange={event => setPasswords({ ...passwords, currentPassword: event.target.value })}/></div>
        <div className="field"><label htmlFor="new-password">New password</label><input id="new-password" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={256} value={passwords.newPassword} onChange={event => setPasswords({ ...passwords, newPassword: event.target.value })}/></div>
        <div className="field"><label htmlFor="confirm-password">Confirm new password</label><input id="confirm-password" className="input" type="password" autoComplete="new-password" required minLength={8} maxLength={256} value={passwords.confirmPassword} onChange={event => setPasswords({ ...passwords, confirmPassword: event.target.value })}/></div>
        {passwordError && <div className="form-error" role="alert">{passwordError}</div>}
        <button type="submit" className="btn btn-primary" disabled={saving || changingPassword}>{changingPassword ? "Changing password..." : "Change password"}</button>
      </form>
    </Modal>
  </>;
}
