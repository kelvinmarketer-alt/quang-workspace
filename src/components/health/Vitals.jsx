import { Moon, HeartPulse, Flame } from "lucide-react";
import { Card, SectionTitle } from "../ui.jsx";
import { dayKeyOf, dowOf, lastKeys, DOW, vnNum, dm } from "../../lib/health.js";

// Giấc ngủ, nhịp tim, vận động do Phím tắt iPhone gửi lên (24/12/2026). Chưa có số nào trong 7 ngày → không hiện.
export const hm = (min) => (min >= 60 ? `${Math.floor(min / 60)}g${String(min % 60).padStart(2, "0")}` : `${min}p`);
const clock = (t) => { const d = new Date(t); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

function Tile({ icon: Icon, color, label, value, sub }) {
  return (
    <div className="min-w-0 rounded-2xl bg-slate-50 px-1.5 py-2.5 text-center">
      <div className="flex items-center justify-center gap-1 text-[11.5px] font-bold text-slate-500"><Icon size={13} style={{ color }} />{label}</div>
      <div className="mt-0.5 text-[22px] font-extrabold leading-tight tracking-tight text-slate-900 sk-num">{value}</div>
      <div className="text-[11px] leading-tight text-slate-500">{sub}</div>
    </div>
  );
}

export default function Vitals({ vit, todayKey }) {
  const week = lastKeys(7).reverse();
  if (!week.some((k) => vit[k])) return null;
  const newest = (f) => { const k = [...week].reverse().find((x) => vit[x]?.[f] != null); return k ? [k, vit[k][f]] : [null, null]; };
  const [sk, s] = newest("sleep"), [hk, h] = newest("hr"), [kk, kcal] = newest("kcal"), [mk, km] = newest("km");
  const day = (k) => (!k || k === todayKey ? "" : k === dayKeyOf(Date.now() - 86400000) ? "hôm qua" : dm(k)); // số cũ thì ghi rõ ngày nào
  const sub = (...a) => a.filter(Boolean).join(" · ");
  const at = Math.max(...week.map((k) => vit[k]?.at || 0));
  const max = Math.max(480, ...week.map((k) => vit[k]?.sleep?.min || 0));
  return (
    <Card>
      <SectionTitle action={at ? <span className="text-[12px] font-semibold text-slate-400">{dayKeyOf(at) === todayKey ? clock(at) : dm(dayKeyOf(at))}</span> : null}>Giấc ngủ & nhịp tim</SectionTitle>
      <div className="-mt-1 grid grid-cols-3 gap-2">
        <Tile icon={Moon} color="#8b5cf6" label="Ngủ" value={s ? hm(s.min) : "—"} sub={s ? sub(day(sk), s.deep ? `sâu ${hm(s.deep)}` : "", s.rem ? `REM ${hm(s.rem)}` : "") : "chưa có"} />
        <Tile icon={HeartPulse} color="#f43f5e" label="Nhịp tim" value={s?.hr ?? h?.avg ?? "—"} sub={s?.hr ? sub(day(sk), "lúc ngủ") : h ? sub(day(hk), `${h.min}–${h.max}`) : "chưa có"} />
        <Tile icon={Flame} color="#f97316" label="Đã đốt" value={kcal != null ? vnNum(kcal, 0) : "—"} sub={sub(day(kk || mk), kcal != null ? "kcal" : "", km != null ? `${vnNum(km)} km` : "") || "chưa có"} />
      </div>
      <ul className="mt-3 grid grid-cols-7 gap-1.5 text-center" aria-label="Giờ ngủ 7 đêm">
        {week.map((k) => {
          const min = vit[k]?.sleep?.min || 0;
          return (
            <li key={k} className="min-w-0">
              <div className="text-[11px] tabular-nums text-slate-500">{min ? hm(min) : "–"}</div>
              <div className="mx-auto mt-1 flex h-14 w-3.5 items-end rounded-full bg-slate-100"><div className="w-full rounded-full" style={{ height: `${Math.round((min / max) * 100)}%`, background: min >= 420 ? "#8b5cf6" : "#f59e0b" }} /></div>
              <div className="mt-1 text-[11px] font-bold text-slate-400">{DOW[dowOf(new Date(k + "T05:00:00Z").getTime())]}</div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
