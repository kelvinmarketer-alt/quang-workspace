// 14/12/2026: biểu đồ tròn chia theo % (sếp: "phân loại chi tiêu phải theo biểu đồ tròn, rê vào phần nào hiện số tiền phần đó").
// SVG thuần, không thư viện, không hiệu ứng. Rê chuột / chạm vào miếng hoặc dòng chú thích → giữa vòng hiện tên + số tiền + %.
import { useState } from "react";
import { formatVND } from "../ui.jsx";

export const DONUT_COLORS = ["#6366f1", "#f43f5e", "#f59e0b", "#10b981", "#0ea5e9", "#8b5cf6", "#ec4899", "#14b8a6", "#84cc16", "#f97316"];
const MUTED = "#cbd5e1";
export const pctText = (v, total) => { const p = total > 0 ? (v / total) * 100 : 0; return p.toLocaleString("vi-VN", { maximumFractionDigits: p < 10 ? 1 : 0 }) + "%"; };

// items: [[tên, số tiền, muted?]] — muted = nhóm "chưa xếp loại" (xám)
export default function DonutChart({ items, empty = "Chưa có khoản nào trong tháng", label = "Cơ cấu theo loại", totalLabel = "Tổng chi" }) {
  const [on, setOn] = useState(null);
  const list = (items || []).filter(([, v]) => v > 0);
  const total = list.reduce((a, [, v]) => a + v, 0);
  if (!list.length) return <div className="py-6 text-center text-xs text-slate-400">{empty}</div>;
  const R = 42, C = 2 * Math.PI * R;
  let acc = 0;
  const slices = list.map(([name, v, muted], i) => {
    const len = (v / total) * C, s = { name, v, color: muted ? MUTED : DONUT_COLORS[i % DONUT_COLORS.length], len, off: -acc, i };
    acc += len;
    return s;
  });
  const cur = on != null ? slices[on] : null;
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" role="img" aria-label={`${label}: ${list.map(([n, v]) => `${n} ${pctText(v, total)}`).join(", ")}`}>
          <circle cx="50" cy="50" r={R} fill="none" stroke="#f1f5f9" strokeWidth="14" />
          {slices.map((s) => (
            <circle key={s.name} cx="50" cy="50" r={R} fill="none" stroke={s.color} strokeWidth={on === s.i ? 17 : 14}
              strokeDasharray={`${Math.max(0, s.len - (slices.length > 1 ? 0.6 : 0))} ${C}`} strokeDashoffset={s.off}
              opacity={on == null || on === s.i ? 1 : 0.35} className="cursor-pointer"
              onMouseEnter={() => setOn(s.i)} onMouseLeave={() => setOn(null)} onClick={() => setOn(on === s.i ? null : s.i)}>
              <title>{`${s.name}: ${formatVND(s.v)} (${pctText(s.v, total)})`}</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-9 text-center">
          <div className="min-w-0">
            <div className="truncate text-[11px] font-bold text-slate-500">{cur ? cur.name : totalLabel}</div>
            <div className="text-sm font-extrabold tabular-nums leading-tight text-slate-900">{formatVND(cur ? cur.v : total)}</div>
            {cur && <div className="text-[11px] font-bold text-slate-500">{pctText(cur.v, total)}</div>}
          </div>
        </div>
      </div>
      <ul className="max-h-56 w-full min-w-0 flex-1 space-y-0.5 overflow-y-auto">
        {slices.map((s) => (
          <li key={s.name}>
            <button type="button" onMouseEnter={() => setOn(s.i)} onMouseLeave={() => setOn(null)} onFocus={() => setOn(s.i)} onBlur={() => setOn(null)} onClick={() => setOn(on === s.i ? null : s.i)}
              className={`flex w-full items-center gap-2 rounded-lg px-2 py-1 text-left text-xs ${on === s.i ? "bg-slate-100" : "hover:bg-slate-50"}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className={`min-w-0 flex-1 truncate ${list[s.i][2] ? "italic text-slate-400" : "text-slate-700"}`} title={s.name}>{s.name}</span>
              <span className="shrink-0 font-bold tabular-nums text-slate-800">{formatVND(s.v)}</span>
              <span className="w-10 shrink-0 text-right tabular-nums text-slate-400">{pctText(s.v, total)}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
