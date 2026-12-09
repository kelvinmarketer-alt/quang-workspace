// 09/12 (đợt 3): Cài đặt → Tính năng. Bật/tắt module ít dùng cho menu gọn — tắt chỉ ẩn khỏi menu, dữ liệu giữ nguyên.
import { Card, SectionTitle } from "./ui.jsx";
import { useData } from "../lib/store.jsx";
import { FEATURE_TOGGLES, featOn, toggleFeat, tasksOn } from "../lib/features.js";
import { ToggleRight } from "lucide-react";

export default function FeatureToggles() {
  const { settings = {}, setSettings, tasks = [] } = useData();
  const isOn = (f) => (f.tasks ? tasksOn(settings, tasks) : featOn(settings, f.key));
  const flip = (f) => setSettings?.(f.tasks ? { showTasks: !tasksOn(settings, tasks) } : toggleFeat(settings, f.key));
  return (
    <Card>
      <SectionTitle action={<ToggleRight size={18} className="text-slate-400" />}>Tính năng hiện trên menu</SectionTitle>
      <p className="-mt-1 mb-3 text-[12.5px] text-slate-500">Tắt mục chưa dùng cho menu gọn. Tắt chỉ ẩn khỏi menu — dữ liệu giữ nguyên, bật lại là thấy như cũ.</p>
      <div className="divide-y divide-slate-50">
        {FEATURE_TOGGLES.map((f) => { const on = isOn(f); return (
          <div key={f.key} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1"><div className="text-[13.5px] font-bold text-slate-800">{f.label}</div><div className="text-[11.5px] text-slate-400">{f.hint}</div></div>
            <button type="button" role="switch" aria-checked={on} aria-label={`${on ? "Tắt" : "Bật"} ${f.label}`} onClick={() => flip(f)}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-indigo-600" : "bg-slate-200"}`}>
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
            </button>
          </div>); })}
      </div>
    </Card>
  );
}
