// Bộ chọn kỳ dùng chung (Hôm nay · Hôm qua · 7 · 28 · 90 ngày · Tháng này · Tháng trước · Tự chọn). per = { key, from?, to? }
import { PRESETS, addD, todayVN } from "../lib/dates.js";
import ScrollRow from "./ScrollRow.jsx";

export default function PeriodPicker({ per, setPer, presets = PRESETS, dark }) {
  const P = presets;
  return (
    <div className="flex flex-wrap items-center gap-1">
      <ScrollRow active={per.key} fade={dark ? "from-white via-white/80" : "from-slate-100 via-slate-100/80"} className={`${dark ? "bg-white" : "bg-slate-100"} rounded-xl p-0.5`}>{P.map(([k, l]) => <button key={k} data-active={per.key === k} onClick={() => setPer(k === "custom" ? { key: "custom", from: per.from || addD(todayVN(), -29), to: per.to || todayVN() } : { key: k })} className={`min-h-[44px] md:min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-bold ${per.key === k ? (dark ? "bg-indigo-600 text-white" : "bg-white text-indigo-600 shadow-sm") : "text-slate-500"}`}>{l}</button>)}</ScrollRow>
      {per.key === "custom" && <span className="flex items-center gap-1 text-xs"><input type="date" value={per.from} max={per.to} onChange={(e) => { const v = e.target.value; if (v) setPer({ ...per, from: v, to: v > per.to ? v : per.to }); }} className="min-h-[44px] md:min-h-[40px] rounded-lg border border-slate-200 px-1.5 py-1" />→<input type="date" value={per.to} min={per.from} max={todayVN()} onChange={(e) => { const v = e.target.value > todayVN() ? todayVN() : e.target.value; if (v) setPer({ ...per, to: v, from: v < per.from ? v : per.from }); }} className="min-h-[44px] md:min-h-[40px] rounded-lg border border-slate-200 px-1.5 py-1" /></span>}
    </div>
  );
}

