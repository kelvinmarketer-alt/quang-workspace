// Chấm sao 1–5. Có onChange = bấm được (bấm lại sao đang chọn → bỏ chấm); không có = chỉ hiện.
import { Star } from "lucide-react";

export default function Stars({ value = 0, onChange, size = 14 }) {
  if (!onChange) {
    if (!value) return null;
    return <span className="inline-flex items-center gap-0.5 whitespace-nowrap text-[13px] font-extrabold text-amber-700" aria-label={`${value} trên 5 sao`}><Star size={size} className="fill-amber-400 text-amber-400" /> {value}</span>;
  }
  return (
    <div className="flex" role="group" aria-label="Chấm sao">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" aria-label={`${n} sao`} aria-pressed={value === n} onClick={() => onChange(value === n ? 0 : n)} className="p-1">
          <Star size={size} className={n <= value ? "fill-amber-400 text-amber-400" : "text-slate-300"} />
        </button>
      ))}
    </div>
  );
}
