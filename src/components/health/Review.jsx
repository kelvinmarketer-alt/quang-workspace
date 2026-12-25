import { ArrowUpRight, Moon, Utensils, Dumbbell, Droplets, Footprints, Scale, HeartPulse } from "lucide-react";
import { Card, SectionTitle } from "../ui.jsx";
import { Ring } from "./bits.jsx";

// ĐÁNH GIÁ TỔNG THỂ 7 NGÀY (25/12/2026): điểm chung + 6 mục + tối đa 3 việc cần làm. Mục thiếu số ghi rõ là thiếu.
const ICON = { ngu: Moon, met: Moon, an: Utensils, tap: Dumbbell, nuoc: Droplets, buoc: Footprints, can: Scale, tim: HeartPulse };
export const toneOf = (s) => (s == null ? "#94a3b8" : s >= 85 ? "#10b981" : s >= 60 ? "#f59e0b" : "#f43f5e");

export function Tips({ tips, go }) {
  return (
    <ol className="space-y-2">
      {tips.map((t) => { const I = ICON[t.id] || Moon; return (
        <li key={t.id} className="rounded-xl bg-slate-50 px-3 py-2.5">
          <div className="flex gap-2.5"><I size={16} className="mt-0.5 shrink-0 text-indigo-600" /><p className="min-w-0 text-[13.5px] leading-snug text-slate-700 [text-wrap:pretty]"><b className="text-slate-900">{t.label}.</b> {t.text}</p></div>
          {t.go && go && <button onClick={() => go(...t.go)} className="-mb-2 ml-[26px] flex min-h-[44px] items-center gap-1 text-[13px] font-bold text-indigo-600">{t.cta} <ArrowUpRight size={14} /></button>}
        </li>); })}
    </ol>
  );
}

export default function Review({ rv, go }) {
  return (
    <Card>
      <SectionTitle action={<span className="text-[12px] font-semibold text-slate-500">7 ngày qua</span>}>Đánh giá tổng thể</SectionTitle>
      <div className="-mt-1 grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <div className="flex items-center gap-4">
            <Ring value={rv.score || 0} max={100} color={toneOf(rv.score)} size={92} label={rv.score == null ? "" : "Điểm sức khoẻ"}><span className="text-[28px] font-extrabold tabular-nums text-slate-900">{rv.score ?? "—"}</span></Ring>
            <div className="min-w-0">
              <div className="text-lg font-extrabold leading-tight text-slate-900">{rv.score == null ? "Chưa đủ số để chấm" : rv.word}</div>
              <div className="mt-1 text-[13px] leading-snug text-slate-500 [text-wrap:pretty]">{rv.score == null ? `Có số ${rv.have}/${rv.all} mục, cần từ 3 mục.` : `Tính trên ${rv.have}/${rv.all} mục có số.`}{rv.delta ? <> <b className={rv.delta > 0 ? "text-emerald-600" : "text-rose-600"}>{rv.delta > 0 ? "Tăng" : "Giảm"} {Math.abs(rv.delta)} điểm</b> so với tuần trước.</> : null}</div>
            </div>
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3" aria-label="Điểm từng mục">
            {rv.areas.map((a) => (
              <li key={a.id} className="min-w-0">
                <div className="flex items-baseline justify-between gap-2 text-[13px]"><span className="font-bold text-slate-700">{a.label}</span><b className="tabular-nums text-slate-900">{a.score ?? "—"}</b></div>
                <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${a.score || 0}%`, background: toneOf(a.score) }} /></div>
                <div className="mt-1 text-[12px] leading-tight text-slate-500">{a.sub}</div>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] font-extrabold text-slate-900">{rv.tips.length ? "Nên làm trước" : "Đang giữ tốt cả 6 mục"}</h3>
          <Tips tips={rv.tips} go={go} />
        </div>
      </div>
    </Card>
  );
}
