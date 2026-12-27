import { Building2 } from "lucide-react";

export function Brand({ compact = false, light = false }: { compact?: boolean; light?: boolean }) {
  return (
    <div className={`brand ${light ? "brand-light" : ""} ${compact ? "brand-compact" : ""}`}>
      <div className="brand-mark"><Building2 size={compact ? 23 : 28} strokeWidth={1.8} /></div>
      {!compact && <div className="brand-copy"><strong>UNION TRADERS</strong><span>Business Suite</span></div>}
    </div>
  );
}
