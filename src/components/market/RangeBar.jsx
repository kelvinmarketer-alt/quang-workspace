// Hàng dưới biểu đồ kiểu TradingView: xem nhanh 1 ngày → tất cả (tự chọn khung phù hợp), "Đến ngày" và "Từ ngày … đến ngày".
import { useState } from "react";
import { CalendarDays, X } from "lucide-react";

const DAY = 86400;
// [nhãn, khung coin, khung forex, số ngày] — null = từ đầu năm / toàn bộ
export const RANGES = [
  ["1N", "1m", "5m", 1], ["5N", "5m", "15m", 5], ["1Th", "30m", "1h", 30], ["3Th", "1h", "4h", 91], ["6Th", "2h", "4h", 182],
  ["YTD", "1d", "1d", "ytd"], ["1 năm", "1d", "1d", 365], ["5 năm", "1w", "1w", 1826], ["Tất cả", "1w", "1w", "all"],
];
// Mốc bắt đầu (giây UTC) của 1 khoảng
export const rangeFrom = (days, now = Date.now() / 1000) => (days === "all" ? 0 : days === "ytd" ? Date.UTC(new Date(now * 1000).getUTCFullYear(), 0, 1) / 1000 : now - days * DAY);

// Khung đủ thô để từ mốc đó tới nay không quá ~6000 nến (khung 1 phút mà nhảy về năm ngoái thì tải mãi không xong)
const STEPS = { "1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "2h": 7200, "4h": 14400, "1d": DAY, "1w": 7 * DAY };
const FX_TF = ["5m", "15m", "1h", "4h", "1d", "1w"];
export function fitTf(tf, from, fx, now = Date.now() / 1000) {
  const ok = (k) => (now - from) / STEPS[k] <= 6000;
  if (!STEPS[tf] || ok(tf)) return tf;
  const list = fx ? FX_TF : Object.keys(STEPS);
  return list.find((k) => STEPS[k] > STEPS[tf] && ok(k)) || "1w";
}
// Chọn 2 ngày (theo giờ Việt Nam, gồm cả ngày cuối) → khoảng xem + khung hợp với độ dài khoảng đó
export function customSpan(a, b, fx, now = Date.now() / 1000) {
  const day = (v) => Date.parse(`${v}T00:00:00+07:00`) / 1000;
  let [x, y] = [day(a), day(b)];
  if (!(x > 0 && y > 0)) return null;
  if (x > y) [x, y] = [y, x];
  const to = y + DAY, days = (to - x) / DAY;
  const hit = RANGES.find(([, , , d]) => typeof d === "number" && d >= days);
  return { from: x, to, tf: fitTf(hit ? hit[fx ? 2 : 1] : "1w", x, fx, now) };
}

export default function RangeBar({ fx, on, onRange, onDate }) {
  const [pick, setPick] = useState(null); // null = hàng nút; { a, b } = đang chọn ngày
  const today = new Date().toISOString().slice(0, 10);
  const wrap = "no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-[11px] font-bold text-slate-500";
  const go = (e) => {
    e.preventDefault();
    const { a, b } = pick;
    if (a && b) { const r = customSpan(a, b, fx); if (r) onRange({ label: "", ...r }); }
    else { const t = Date.parse(`${a || b}T00:00:00+07:00`) / 1000; if (t > 0) onDate(t); }
    setPick(null); // xem xong thì trả lại hàng nút
  };
  if (pick) return (
    <form className={wrap} onSubmit={go} role="group" aria-label="Chọn ngày xem" onKeyDown={(e) => { if (e.key === "Escape") setPick(null); }}>
      {[["a", "Từ ngày"], ["b", "Đến ngày"]].map(([k, l]) => (
        <input key={k} type="date" max={today} value={pick[k]} autoFocus={k === "a"} aria-label={l} title={l} onChange={(e) => setPick((p) => ({ ...p, [k]: e.target.value }))}
          className="w-[7.6rem] shrink-0 rounded border border-slate-200 bg-white px-1 py-px text-[11px] text-slate-700" />
      ))}
      <button type="submit" disabled={!pick.a && !pick.b} className="shrink-0 rounded bg-indigo-600 px-2 py-0.5 text-white disabled:opacity-40">Xem</button>
      <button type="button" onClick={() => setPick(null)} aria-label="Đóng chọn ngày" title="Đóng" className="shrink-0 rounded p-0.5 hover:bg-slate-100"><X size={13} /></button>
    </form>
  );
  return (
    <div className={wrap} role="group" aria-label="Khoảng thời gian xem">
      {RANGES.map(([label, tf, ftf, days]) => (
        <button key={label} type="button" onClick={() => onRange({ label, tf: fx ? ftf : tf, from: rangeFrom(days) })} aria-pressed={on === label}
          className={`shrink-0 whitespace-nowrap rounded px-1.5 py-0.5 max-sm:px-1 ${on === label ? "bg-indigo-50 text-indigo-600" : "hover:bg-slate-100 hover:text-slate-800"}`}>{label}</button>
      ))}
      <button type="button" onClick={() => setPick({ a: "", b: "" })} aria-label="Chọn ngày xem" title="Chọn ngày: một ngày hoặc từ ngày đến ngày" className="ml-0.5 shrink-0 rounded px-1.5 py-0.5 hover:bg-slate-100"><CalendarDays size={13} /></button>
    </div>
  );
}
