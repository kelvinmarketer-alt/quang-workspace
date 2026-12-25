import { useMemo, useState } from "react";
import { Moon, Watch, Plus, Pencil } from "lucide-react";
import { Card, SectionTitle } from "../ui.jsx";
import { sleepMin, hmToMin } from "../../lib/health.js";
import { nights, sleepStats, nightLabel, nightState, hm, FEELS, NIGHT_OK, healthReview } from "../../lib/healthReview.js";
import { btnGhost } from "./bits.jsx";
import { SleepForm } from "./SleepForm.jsx";
import { Tips } from "./Review.jsx";

// Trục 20:00 → 12:00 trưa hôm sau (16 tiếng): nhìn thanh là thấy ngủ muộn hay sớm, đều hay lệch
const X0 = 20 * 60, SPAN = 16 * 60;
const at = (t) => { const m = (hmToMin(t) - X0 + 1440) % 1440; return m > 1200 ? 0 : Math.min(SPAN, m); }; // ngủ từ 16–20 giờ thì ghim đầu trục
const TONE = { rose: ["#f43f5e", "text-rose-600"], amber: ["#f59e0b", "text-amber-700"], emerald: ["#8b5cf6", "text-emerald-600"], sky: ["#38bdf8", "text-sky-700"] };

function Night({ x, days, todayKey, last, open, onToggle }) {
  const st = nightState(x.min), [color, cls] = st ? TONE[st[1]] : [], label = nightLabel(x.key, todayKey);
  const l = x.from ? at(x.from) : 0, w = x.from ? Math.max(20, Math.min(SPAN - l, sleepMin(x.from, x.to))) : 0;
  const body = (<>
    <span className="w-[68px] shrink-0 text-left text-[13px] font-bold text-slate-700">{label}</span>
    {x.min ? <span className="min-w-0 flex-1">
      <span className="relative block h-2.5 rounded-full bg-slate-100"><span className="absolute inset-y-0 rounded-full" style={{ left: `${(l / SPAN) * 100}%`, width: `${(w / SPAN) * 100}%`, background: color }} /></span>
      <span className="mt-1 block text-left text-[12px] tabular-nums text-slate-500">{x.from ? `${x.from} – ${x.to}` : ""}{x.deep ? ` · sâu ${hm(x.deep)}` : x.feel ? ` · ${FEELS.find(([k]) => k === x.feel)?.[1]}` : ""}</span>
    </span> : <span className="min-w-0 flex-1 text-left text-[13px] text-slate-400">Chưa ghi</span>}
    {x.min ? <span className="w-[74px] shrink-0 text-right leading-tight"><b className="block text-[15px] tabular-nums text-slate-900">{hm(x.min)}</b><span className={`text-[12px] font-semibold ${cls}`}>{st[0]}</span></span> : <span className="inline-flex shrink-0 items-center gap-1 text-[13px] font-bold text-indigo-600"><Plus size={14} /> Ghi</span>}
    {x.src === "tay" && <Pencil size={13} className="shrink-0 text-slate-400" />}
  </>);
  const row = "flex min-h-[52px] w-full items-center gap-3 py-2";
  return (
    <li className="border-b border-slate-100 last:border-0">
      {x.src === "may" ? <div className={row}>{body}<Watch size={13} className="shrink-0 text-slate-400" /></div> : <button onClick={onToggle} aria-expanded={open} aria-label={`${x.min ? "Sửa" : "Ghi"} giấc ngủ ${label}`} className={row}>{body}</button>}
      {open && <div className="pb-3"><SleepForm dayKey={x.key} cur={days[x.key]?.sleep} last={last} onDone={onToggle} /></div>}
    </li>
  );
}

// NHẬT KÝ GIẤC NGỦ (25/12/2026, sếp yêu cầu): đêm nào cũng có 1 dòng, đêm quên thì bấm Ghi để bù.
export default function Sleep({ cfg, days, vit, todayKey, go }) {
  const [range, setRange] = useState(7);
  const list = useMemo(() => nights(days, vit, range), [days, vit, range, todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = useMemo(() => sleepStats(list), [list]);
  const rv = useMemo(() => healthReview(cfg, days, vit), [cfg, days, vit, todayKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [open, setOpen] = useState(() => (list[0].min ? "" : todayKey)); // chưa ghi đêm qua → mở sẵn ô ghi
  const last = list.find((x) => x.from), tips = rv.tips.filter((t) => t.id === "ngu" || t.id === "met" || t.id === "tim").map((t) => ({ ...t, go: null }));
  const linked = Object.values(vit).some((v) => v?.sleep);
  const Stat = ({ label, value, sub }) => <div className="min-w-0 rounded-2xl bg-slate-50 px-1.5 py-2.5 text-center"><div className="text-[12px] font-bold text-slate-500">{label}</div><div className="mt-0.5 text-[21px] font-extrabold leading-tight tracking-tight text-slate-900 sk-num">{value}</div><div className="text-[12px] leading-tight text-slate-500">{sub}</div></div>;
  return (
    <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[3fr_2fr]">
      <Card>
        <SectionTitle action={<div role="group" aria-label="Số đêm" className="flex gap-1 rounded-xl bg-slate-100 p-1">{[7, 14, 30].map((c) => <button key={c} aria-label={`${c} đêm`} aria-pressed={range === c} onClick={() => setRange(c)} className={`min-h-[36px] min-w-[36px] rounded-lg px-2 text-[12.5px] font-bold ${range === c ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}>{c === 30 ? "30 đêm" : c}</button>)}</div>}>Nhật ký giấc ngủ</SectionTitle>
        <div className="-mt-1 grid grid-cols-3 gap-2">
          <Stat label="Mỗi đêm" value={s.n ? hm(s.avg) : "—"} sub="nên 7g–9g" />
          <Stat label="Đủ giấc" value={s.n ? `${s.ok}/${s.n}` : "—"} sub={s.n ? "đêm đã ghi" : "chưa có"} />
          <Stat label="Lên giường" value={s.bed || "—"} sub={s.spread != null ? `lệch ${hm(s.spread)}` : "trung bình"} />
        </div>
        <ul className="mt-2" aria-label="Các đêm">{list.map((x) => <Night key={x.key} x={x} days={days} todayKey={todayKey} last={last} open={open === x.key} onToggle={() => setOpen(open === x.key ? "" : x.key)} />)}</ul>
      </Card>
      <div className="space-y-4">
        <Card>
          <SectionTitle>Đánh giá giấc ngủ</SectionTitle>
          {tips.length ? <div className="-mt-1"><Tips tips={tips} /></div> : <p className="-mt-1 flex gap-2 text-[13.5px] leading-snug text-slate-600"><Moon size={16} className="mt-0.5 shrink-0 text-violet-500" />{s.avg >= NIGHT_OK ? "Ngủ đủ và đều. Giữ nguyên giờ đi ngủ hiện tại." : "Ghi thêm vài đêm để có nhận xét."}</p>}
          <button onClick={() => go("today")} className={btnGhost + " mt-3 min-h-[44px] w-full"}>Xem đánh giá tổng thể</button>
        </Card>
        {!linked && <button onClick={() => go("caidat", "iphone")} className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-violet-50 px-3 text-[13px] font-bold text-violet-800"><Watch size={16} /> Kết nối iPhone, vòng tay để tự lấy số</button>}
      </div>
    </div>
  );
}
