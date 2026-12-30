// Gõ là làm (kiểu TradingView): đang xem biểu đồ, gõ chữ → hộp tìm mã; gõ số → hộp đổi khung (15 = 15 phút, 4h, 1d, 1w, 1M).
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { CHART_TF, TF } from "../../lib/ta.js";
import { SymSearch } from "./MarketWatch.jsx";

const UNIT = { m: 1, h: 60, d: 1440, w: 10080 };
// "15" → 15m · "240" / "4h" → 4h · "1d" → 1d · "1w" → 1w · "1M" / "3th" → tháng. Không có khung đó → null
export function parseTf(text, fx = false) {
  const m = String(text || "").trim().replace(/\s/g, "").match(/^(\d*)(th|[mhdw])?$/i);
  if (!m || (!m[1] && !m[2])) return null;
  const n = Number(m[1] || 1), u = m[2] || "m";
  const month = u === "M" || u.toLowerCase() === "th";
  const found = Object.entries(CHART_TF).find(([, t]) => (month ? t.month === n : !t.month && t.ms === n * UNIT[u.toLowerCase()] * 60000));
  return found && (!fx || TF[found[0]]) ? found[0] : null;
}

const busy = (t) => /INPUT|TEXTAREA|SELECT/.test(t?.tagName || "") || t?.isContentEditable || !!document.querySelector('[role="dialog"], [aria-modal="true"], [role="menu"]');

export default function QuickEntry({ open, setOpen, fx, onTf, coins, fxList, watched, onChoose, canFx }) {
  useEffect(() => {
    const h = (e) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.key.length !== 1 || busy(document.activeElement)) return;
      if (/[0-9]/.test(e.key)) setOpen({ kind: "tf", text: e.key });
      else if (/\p{L}/u.test(e.key)) setOpen({ kind: "sym", text: e.key.toUpperCase() });
      else return;
      e.preventDefault(); // chặn phím tắt chung (vd N = thêm việc)
    };
    window.addEventListener("keydown", h, true);
    return () => window.removeEventListener("keydown", h, true);
  }, [setOpen]);
  if (!open) return null;
  const close = () => setOpen(null);
  return createPortal(
    <div className="fixed inset-0 z-[130] flex items-start justify-center bg-slate-900/40 px-3 pt-[12vh]" onPointerDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div role="dialog" aria-modal="true" aria-label={open.kind === "tf" ? "Đổi khung thời gian" : "Tìm mã nhanh"} className="pop-solid w-full max-w-md rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl">
        {open.kind === "tf" ? <TfEntry first={open.text} fx={fx} onTf={onTf} close={close} />
          : <SymSearch inline initial={open.text} coins={coins} fxList={fxList} watched={watched} onChoose={onChoose} canFx={canFx} onClose={close} />}
      </div>
    </div>, document.body);
}

function TfEntry({ first, fx, onTf, close }) {
  const [text, setText] = useState(first);
  const tf = useMemo(() => parseTf(text, fx), [text, fx]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (tf) { onTf(tf); close(); } }} className="text-center">
      <div className="text-[12px] font-extrabold text-slate-500">Đổi khung thời gian</div>
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") close(); }} aria-label="Gõ khung thời gian" maxLength={5} autoComplete="off" spellCheck={false}
        className="mx-auto mt-2 block w-32 rounded-xl border border-slate-200 bg-white py-1.5 text-center text-2xl font-extrabold text-slate-800 outline-none focus:border-amber-400" />
      <div className={`mt-2 text-[13px] font-bold ${tf ? "text-emerald-600" : "text-rose-600"}`} role="status">{tf ? `Khung ${CHART_TF[tf].label} · bấm Enter` : "Không có khung này"}</div>
      <div className="mt-1 text-[11px] font-semibold text-slate-400">15 = 15 phút · 4h · 1d · 1w · 1M</div>
    </form>
  );
}
