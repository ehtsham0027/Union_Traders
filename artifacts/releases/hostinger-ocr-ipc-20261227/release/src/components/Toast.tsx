import { AnimatePresence, motion } from "framer-motion";
import { CheckCircle2, Info, X } from "lucide-react";

export type ToastMessage = { id: number; message: string; kind?: "success" | "info" };
export function Toasts({ items, onDismiss }: { items: ToastMessage[]; onDismiss: (id: number) => void }) {
  return <div className="toast-stack" aria-live="polite">
    <AnimatePresence>{items.map((item) => <motion.div key={item.id} className="toast" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 30 }}>
      {item.kind === "info" ? <Info size={18}/> : <CheckCircle2 size={18}/>}<span>{item.message}</span><button onClick={() => onDismiss(item.id)} aria-label="Dismiss"><X size={15}/></button>
    </motion.div>)}</AnimatePresence>
  </div>;
}
