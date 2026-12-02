// Tách từ pages/CoinMarket.jsx (28/11/2026) — chỉ di chuyển mã, logic giữ nguyên.
import { AlertTriangle, ChevronDown } from "lucide-react";
import { pct, sPct } from "./marketUtil.jsx";
import { fmtNum } from "../../lib/format.js";
import { px } from "../CoinCharts.jsx";
import { useState } from "react";

export const NONE = [], NOFLOW = {}; // mảng rỗng cố định (tắt lớp) — tránh vẽ lại biểu đồ mỗi lần render

export const TONE = { slate: "text-slate-700", emerald: "text-emerald-600", rose: "text-rose-600", amber: "text-amber-600", indigo: "text-indigo-600" };

// 1 dòng chỉ báo gọn: nhãn trái · giá trị phải (+ chú thích nhỏ)
export function Row({ label, value, tone = "slate", sub }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="shrink-0 text-[12px] font-semibold text-slate-500">{label}</span>
      <span className="min-w-0 text-right">
        <span className={`text-[13px] font-extrabold ${TONE[tone]}`}>{value}</span>
        {sub && <span className="block truncate text-[10.5px] text-slate-400">{sub}</span>}
      </span>
    </div>
  );
}
export function Group({ title, children }) {
  return (
    <div>
      <div className="mb-0.5 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">{title}</div>
      <div className="divide-y divide-slate-100">{children}</div>
    </div>
  );
}

// Phiếu lệnh: 4 ô số chính + điều kiện kích hoạt + checklist rút gọn; chi tiết bấm mở
export function TradeTicket({ s, compact }) {
  const [more, setMore] = useState(false);
  const long = s.direction === "long";
  const okN = (s.checklist || []).filter((c) => c.ok).length, allN = (s.checklist || []).length;
  const Cell = ({ label, v, sub, tone }) => (
    <div className="rounded-lg bg-white px-2.5 py-1.5 ring-1 ring-slate-100">
      <div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`font-mono text-[14px] font-extrabold ${tone}`}>{px(v)}</div>
      {sub && <div className="text-[10.5px] font-semibold text-slate-400">{sub}</div>}
    </div>
  );
  return (
    <div className={`rounded-xl p-2.5 ${long ? "bg-emerald-50/70" : "bg-rose-50/70"}`}>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className={`rounded-md px-2 py-0.5 text-[11px] font-extrabold text-white ${long ? "bg-emerald-500" : "bg-rose-500"}`}>{long ? "LONG" : "SHORT"}</span>
        {s.setup_type && <span className="text-[11px] font-extrabold text-slate-600">{s.setup_type}</span>}
        {s.label && !compact && <span className="text-[11px] text-slate-400">· kịch bản {s.label}</span>}
        {allN > 0 && <span className={`ml-auto rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold ${okN === allN ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>{okN}/{allN} điều kiện</span>}
      </div>
      {(!s.valid || s.tooFar) && (
        <div className="mb-2 flex items-center gap-1 rounded-md bg-amber-100 px-2 py-1 text-[11px] font-bold text-amber-800"><AlertTriangle size={12} className="shrink-0" />
          {!s.valid ? "SL/TP sai phía — đừng dùng kịch bản này." : `SL cách entry ${fmtNum(s.slAtr, 1)} ATR (> 4) — theo EA nên huỷ.`}
        </div>
      )}
      <div className="grid grid-cols-2 gap-1.5">
        <Cell label="Vào lệnh" v={s.entry} sub={s.entry_zone ? `vùng ${px(s.entry_zone[0])}–${px(s.entry_zone[1])}` : null} tone="text-indigo-600" />
        <Cell label="Cắt lỗ" v={s.stop_loss} sub={`${sPct(pct(s.stop_loss, s.entry))}${s.slAtr ? ` · ${fmtNum(s.slAtr, 1)} ATR` : ""}`} tone="text-rose-600" />
        {s.take_profit.slice(0, 2).map((t, i) => <Cell key={i} label={`Chốt lời ${i + 1}`} v={t} sub={`${sPct(pct(t, s.entry))}${s.rr[i] ? ` · R:R 1:${fmtNum(s.rr[i], 1)}` : ""}`} tone="text-emerald-600" />)}
      </div>
      {s.trigger && <div className="mt-2 text-[12px] leading-snug text-slate-700"><span className="font-extrabold text-indigo-600">Kích hoạt khi: </span>{s.trigger}</div>}
      <button onClick={() => setMore((v) => !v)} aria-expanded={more} className="mt-1.5 flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-indigo-600">
        <ChevronDown size={13} className={`transition ${more ? "rotate-180" : ""}`} /> {more ? "Ẩn chi tiết" : "Checklist · lý do · quản lý lệnh"}
      </button>
      {more && (
        <div className="mt-1.5 space-y-1.5 text-[12px] leading-snug">
          {allN > 0 && <div className="flex flex-wrap gap-1">{s.checklist.map((c, i) => <span key={i} className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${c.ok ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>{c.ok ? "✓" : "✗"} {c.item}</span>)}</div>}
          {s.reason && <div className="text-slate-600"><b className="text-slate-700">Lý do:</b> {s.reason}</div>}
          {s.invalidation && <div className="text-slate-600"><b className="text-slate-700">Huỷ khi:</b> {s.invalidation}</div>}
          {s.management && <div className="text-slate-600"><b className="text-slate-700">Quản lý lệnh:</b> {s.management}</div>}
        </div>
      )}
    </div>
  );
}
// 03/12: KnowledgePanel + AiHistory chuyển sang MarketHistory.jsx (tải lười, nằm cuối trang) → file Thị trường nhẹ hơn lúc mở.
