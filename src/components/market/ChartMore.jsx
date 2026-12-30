// Nút "⋯" trên thanh biểu đồ Thị trường: gom các tuỳ chọn ít dùng để biểu đồ được trọn chiều cao màn hình.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

export default function ChartMore({ children }) {
  const [pos, setPos] = useState(null);
  const btn = useRef(null), pop = useRef(null);
  useEffect(() => {
    if (!pos) return undefined;
    const off = (e) => { if (!btn.current?.contains(e.target) && !pop.current?.contains(e.target)) setPos(null); };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); setPos(null); btn.current?.focus(); } };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", key); };
  }, [pos]);
  const toggle = () => {
    if (pos) return setPos(null);
    const r = btn.current.getBoundingClientRect(), w = 256;
    return setPos({ top: r.bottom + 4, left: Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) });
  };
  return (<>
    <button ref={btn} type="button" onClick={toggle} aria-expanded={!!pos} aria-label="Tuỳ chọn khác của biểu đồ" title="Số ô, tải lại giá và tuỳ chọn khác"
      className={`rounded-lg border p-1.5 ${pos ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}><MoreHorizontal size={14} /></button>
    {pos && createPortal(
      // bấm một nút trong bảng là làm xong việc → đóng bảng
      <div ref={pop} role="group" aria-label="Tuỳ chọn biểu đồ" style={pos} onClick={(e) => { if (e.target.closest("button")) setPos(null); }}
        className="fixed z-[120] flex max-h-[70dvh] land:max-h-[calc(100dvh-52px)] w-64 flex-col gap-1 overflow-y-auto rounded-xl border border-slate-200 bg-white p-2 shadow-2xl">{children}</div>,
      document.body)}
  </>);
}

export function MoreRow({ icon: Icon, label, ...props }) {
  return <button type="button" {...props} className="flex min-h-[36px] w-full items-center gap-2 rounded-lg px-2 text-left text-[12.5px] font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-50"><Icon size={15} className="shrink-0 text-slate-400" />{label}</button>;
}
