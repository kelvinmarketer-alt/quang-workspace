import { ArrowLeft, Home } from "lucide-react";
import { useViewDepth, viewBack, viewHome } from "../lib/viewNav.js";

// Đầu trang link khách (/t/, /p/, cổng khách): dính trên cùng, chừa tai thỏ (safe-area), có ← Quay lại (khi đã đổi tab) + ⌂ Trang đầu.
// Mở trong trình duyệt dựng sẵn của Zalo / Facebook trên iPhone không có thanh Back → đây là đường quay lại duy nhất.
export default function ShareHeader({ logo, title, sub, right, max = "max-w-7xl" }) {
  const depth = useViewDepth();
  const btn = "grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-600 hover:bg-white hover:text-indigo-600 print:hidden";
  return (
    <header className="sticky top-0 z-30 border-b border-white/50 bg-white" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      <div className={`mx-auto flex ${max} items-center gap-2 px-2 py-2 sm:gap-3 sm:px-4`} style={{ paddingLeft: "max(0.5rem, env(safe-area-inset-left))", paddingRight: "max(0.5rem, env(safe-area-inset-right))" }}>
        {depth > 0 ? <button onClick={viewBack} aria-label="Quay lại" title="Quay lại" className={btn}><ArrowLeft size={20} /></button>
          : <button onClick={viewHome} aria-label="Trang đầu" title="Về đầu trang" data-back className="shrink-0 rounded-xl">{logo}</button>}
        {depth > 0 && <span className="shrink-0">{logo}</span>}
        <div className="min-w-0 flex-1 leading-tight"><div className="truncate text-[15px] font-extrabold">{title}</div><div className="truncate text-xs font-medium text-slate-400">{sub}</div></div>
        {depth > 0 && <button onClick={viewHome} aria-label="Trang đầu" title="Về trang đầu" className={btn}><Home size={18} /></button>}
        {right}
      </div>
    </header>
  );
}
