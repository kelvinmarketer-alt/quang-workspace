import { useState } from "react";
import { Trash2 } from "lucide-react";
import { sleepMin, isHm } from "../../lib/health.js";
import { hm, FEELS } from "../../lib/healthReview.js";
import { setDayField } from "../../lib/healthStore.js";
import { btnGhost, btnPrimary, inputCls, FieldErr } from "./bits.jsx";

// Ô ghi 1 đêm (dùng ở nhật ký và ở tab Hôm nay). `cur` = số đã ghi tay của đêm đó, `last` = đêm ghi gần nhất để điền sẵn giờ quen.
export function SleepForm({ dayKey, cur, last, onDone }) {
  const [from, setFrom] = useState(cur?.from || last?.from || "23:00"), [to, setTo] = useState(cur?.to || last?.to || "06:30"), [feel, setFeel] = useState(cur?.feel || "");
  const min = sleepMin(from, to), err = !isHm(from) || !isHm(to) ? "Nhập giờ ngủ và giờ dậy" : min < 30 || min > 960 ? "Giấc ngủ phải từ 30 phút đến 16 giờ" : "";
  const saved = !!cur && cur.from === from && cur.to === to && (cur.feel || "") === feel;
  const save = () => { setDayField("sleep", { from, to, min, ...(feel ? { feel } : {}) }, dayKey); onDone?.(); };
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0 text-[12px] font-semibold text-slate-500">Ngủ lúc<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={inputCls + " mt-0.5 min-h-[44px]"} /></label>
        <label className="min-w-0 text-[12px] font-semibold text-slate-500">Dậy lúc<input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={inputCls + " mt-0.5 min-h-[44px]"} /></label>
      </div>
      <div role="group" aria-label="Lúc dậy thấy" className="mt-2 grid grid-cols-3 gap-2">
        {FEELS.map(([k, l]) => <button key={k} type="button" aria-pressed={feel === k} onClick={() => setFeel(feel === k ? "" : k)} className={`min-h-[44px] rounded-xl text-[13px] font-bold ring-1 ${feel === k ? "bg-violet-50 text-violet-800 ring-violet-300" : "text-slate-600 ring-slate-200"}`}>{l}</button>)}
      </div>
      <div className="mt-2 flex gap-2">
        <button onClick={save} disabled={!!err || saved} className={btnPrimary + " min-h-[44px] flex-1"}>{saved ? "Đã ghi" : err ? "Lưu" : `Lưu ${hm(min)}`}</button>
        {cur && <button onClick={() => { setDayField("sleep", null, dayKey); onDone?.(); }} aria-label="Xoá đêm này" className={btnGhost + " min-h-[44px] w-12"}><Trash2 size={16} /></button>}
      </div>
      <FieldErr text={err} />
    </div>
  );
}
