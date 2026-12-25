import { Moon, HeartPulse, Flame, Watch } from "lucide-react";
import { Card, SectionTitle } from "../ui.jsx";
import { dayKeyOf, dowOf, lastKeys, DOW, vnNum, dm } from "../../lib/health.js";
import { hm } from "../../lib/healthReview.js";
import { SleepForm } from "./SleepForm.jsx";

// Giấc ngủ, nhịp tim, vận động do Phím tắt iPhone gửi lên (24/12/2026).
// 25/12: LUÔN hiện (trước chưa có số là ẩn cả khối nên không ai biết có tính năng này); chưa nối iPhone vẫn ghi tay giờ ngủ được như số bước.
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

export default function Vitals({ vit: phone, days = {}, todayKey, onConnect, onDiary }) {
  const week = lastKeys(7).reverse();
  const linked = week.some((k) => phone[k]);
  const vit = { ...phone }; // số iPhone trước, đêm nào không có thì lấy giờ ghi tay
  for (const k of week) if (!vit[k]?.sleep && days[k]?.sleep?.min) vit[k] = { ...vit[k], sleep: days[k].sleep };
  const mine = days[todayKey]?.sleep;
  const newest = (f) => { const k = [...week].reverse().find((x) => vit[x]?.[f] != null); return k ? [k, vit[k][f]] : [null, null]; };
  const [sk, s] = newest("sleep"), [hk, h] = newest("hr"), [kk, kcal] = newest("kcal"), [mk, km] = newest("km");
  const day = (k) => (!k || k === todayKey ? "" : k === dayKeyOf(Date.now() - 86400000) ? "hôm qua" : dm(k)); // số cũ thì ghi rõ ngày nào
  const sub = (...a) => a.filter(Boolean).join(" · ");
  const at = Math.max(0, ...week.map((k) => vit[k]?.at || 0));
  const max = Math.max(480, ...week.map((k) => vit[k]?.sleep?.min || 0));
  return (
    <Card>
      <SectionTitle action={<button onClick={onDiary} className="-my-2 min-h-[44px] text-[12.5px] font-bold text-indigo-600">Nhật ký giấc ngủ →</button>}>Giấc ngủ & nhịp tim</SectionTitle>
      <div className="-mt-1 grid grid-cols-3 gap-2">
        <Tile icon={Moon} color="#8b5cf6" label="Ngủ" value={s ? hm(s.min) : "—"} sub={s ? sub(day(sk), s.deep ? `sâu ${hm(s.deep)}` : "", s.rem ? `REM ${hm(s.rem)}` : "") : "chưa có"} />
        <Tile icon={HeartPulse} color="#f43f5e" label="Nhịp tim" value={s?.hr ?? h?.avg ?? "—"} sub={s?.hr ? sub(day(sk), "lúc ngủ") : h ? sub(day(hk), `${h.min}–${h.max}`) : "chưa có"} />
        <Tile icon={Flame} color="#f97316" label="Đã đốt" value={kcal != null ? vnNum(kcal, 0) : "—"} sub={sub(day(kk || mk), kcal != null ? "kcal" : "", km != null ? `${vnNum(km)} km` : "") || "chưa có"} />
      </div>
      {week.some((k) => vit[k]?.sleep) && <ul className="mt-3 grid grid-cols-7 gap-1.5 text-center" aria-label="Giờ ngủ 7 đêm">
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
      </ul>}
      {!phone[todayKey]?.sleep && !mine && <div className="mt-3"><div className="mb-1 text-[13px] font-extrabold text-slate-900">Đêm qua ngủ thế nào?</div><SleepForm dayKey={todayKey} last={[...week].reverse().map((k) => days[k]?.sleep).find(Boolean)} /></div>}
      {at > 0 && <p className="mt-2 text-[12px] text-slate-500">iPhone gửi lúc {dayKeyOf(at) === todayKey ? clock(at) : dm(dayKeyOf(at))}</p>}
      {!linked && onConnect && <button onClick={onConnect} className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-violet-50 px-3 text-[13px] font-bold text-violet-800"><Watch size={16} /> Kết nối iPhone, vòng tay để tự lấy số</button>}
    </Card>
  );
}
