// Nút "So sánh" (30/12): chọn mã thứ hai để chồng lên biểu đồ. Coin và Forex chọn chéo được (vd BTC với vàng).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GitCompareArrows, Search, X } from "lucide-react";

export const cleanSym = (v) => (v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/(?<=.{2})USDT$/, "");

export function ComparePanel({ options, value, current, onPick, onClose }) {
  const [q, setQ] = useState("");
  const k = cleanSym(q);
  const list = options.filter((o) => o.sym !== current && (!k || o.sym.includes(k)));
  const go = (o) => { onPick(o); onClose(); };
  // gõ mã ngoài danh sách + Enter → coi là coin Binance (không có thì biểu đồ báo lỗi ngay trên chip)
  const enter = () => { const hit = list.find((o) => o.sym === k) || (list.length === 1 ? list[0] : null); if (hit) go(hit); else if (k && k !== current) go({ sym: k, market: "futures" }); };
  return (
    <div>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
        <Search size={14} className="shrink-0 text-slate-400" />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") enter(); if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}
          aria-label="Mã muốn so sánh" placeholder="So với mã nào?" className="w-full min-w-0 bg-transparent text-[13px] font-semibold uppercase text-slate-800 outline-none placeholder:font-normal placeholder:normal-case" />
      </div>
      <div className="mt-1.5 grid max-h-[40vh] grid-cols-3 gap-1 overflow-y-auto">
        {list.map((o) => <button key={`${o.market}:${o.sym}`} type="button" onClick={() => go(o)} aria-pressed={value === o.sym}
          className={`truncate rounded-md px-1.5 py-1.5 text-[11.5px] font-bold ${value === o.sym ? "bg-sky-500 text-white" : "bg-slate-100 text-slate-600 hover:bg-sky-100"}`}>{o.sym}</button>)}
        {!list.length && k && <button type="button" onClick={enter} className="col-span-3 rounded-md bg-indigo-50 px-2 py-1.5 text-left text-[12px] font-bold text-indigo-600">So với {k} →</button>}
      </div>
      {value && <button type="button" onClick={() => { onPick(null); onClose(); }} className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-md py-1.5 text-[12px] font-bold text-rose-600 hover:bg-rose-50"><X size={13} /> Bỏ so sánh</button>}
    </div>
  );
}

// Hộp nổi dưới nút (máy tính) hoặc giữa màn (mở từ nút "⋯" trên điện thoại)
export function ComparePop({ at, onClose, ...props }) {
  const box = useRef(null);
  useEffect(() => {
    const off = (e) => { if (!box.current?.contains(e.target) && !e.target.closest?.("[data-compare-btn]")) onClose(); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [onClose]);
  const w = 248;
  const style = at ? { top: at.bottom + 4, left: Math.max(8, Math.min(window.innerWidth - w - 8, at.left)), width: w } : { top: "22vh", left: `calc(50vw - ${w / 2}px)`, width: w };
  return createPortal(<div ref={box} role="dialog" aria-label="So sánh mã" style={style} className="pop-solid fixed z-[120] rounded-xl border border-slate-200 bg-white p-2 shadow-2xl"><ComparePanel onClose={onClose} {...props} /></div>, document.body);
}

export default function CompareButton({ value, onOpen, className = "" }) {
  return (
    <button type="button" data-compare-btn onClick={(e) => onOpen(e.currentTarget.getBoundingClientRect())} aria-label={value ? `Đang so với ${value}. Đổi mã so sánh` : "So sánh với mã khác"} title="So sánh với mã khác"
      className={`flex items-center rounded-lg border p-1.5 ${value ? "border-sky-300 bg-sky-50 text-sky-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"} ${className}`}><GitCompareArrows size={14} /></button>
  );
}
