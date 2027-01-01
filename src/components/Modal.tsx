import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useRef, useId, type ReactNode } from "react";

let openDialogs: HTMLElement[] = [];
let unlockedOverflow = "";

export function Modal({
  open, onClose, title, subtitle, children, size = "md", footer, dismissible = true, className = "", headerActions
}: {
  open: boolean; onClose: () => void; title: string; subtitle?: string;
  children: ReactNode; size?: "sm" | "md" | "lg" | "xl"; footer?: ReactNode; dismissible?: boolean; className?: string; headerActions?: ReactNode;
}) {
  const dialog = useRef<HTMLElement>(null);
  const close = useRef(onClose); close.current = () => { if (dismissible) onClose(); };
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    if (!openDialogs.length) unlockedOverflow = document.body.style.overflow;
    const element = dialog.current;
    for (const current of openDialogs) current.inert = true;
    if (element) { element.inert = false; openDialogs.push(element); }
    const focusable = () => Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]') || []).filter(el => el.getClientRects().length);
    const timer = window.setTimeout(() => (focusable()[0] || dialog.current)?.focus(), 0);
    const onKey = (e: KeyboardEvent) => {
      if (dialog.current && !dialog.current.contains(document.activeElement)) return;
      if (e.key === "Escape") { e.stopImmediatePropagation(); close.current(); }
      if (e.key === "Tab") {
        const items = focusable(), first = items[0], last = items[items.length - 1];
        if (!items.length) { e.preventDefault(); dialog.current?.focus(); }
        else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { window.clearTimeout(timer); window.removeEventListener("keydown", onKey); openDialogs = openDialogs.filter(current => current !== element);
      const top = openDialogs[openDialogs.length - 1]; if (top) top.inert = false;
      document.body.style.overflow = openDialogs.length ? "hidden" : unlockedOverflow;
      if (previous?.isConnected && !previous.closest("[inert]")) previous.focus(); else top?.focus(); };
  }, [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={(e) => { if (dismissible && e.target === e.currentTarget) onClose(); }}>
          <motion.section
            ref={dialog}
            tabIndex={-1}
            className={`modal modal-${size} ${className}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            initial={{ opacity: 0, y: 18, scale: .985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: .985 }}
            transition={{ duration: .2, ease: "easeOut" }}
          >
            <header className="modal-head">
              <div><h2 id={titleId}>{title}</h2>{subtitle && <p>{subtitle}</p>}</div>
              {headerActions && <div className="modal-head-actions">{headerActions}</div>}
              {dismissible && <button className="icon-button" onClick={onClose} aria-label="Close dialog" title="Close"><X size={18}/></button>}
            </header>
            <div className="modal-body">{children}</div>
            {footer && <footer className="modal-foot">{footer}</footer>}
          </motion.section>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
