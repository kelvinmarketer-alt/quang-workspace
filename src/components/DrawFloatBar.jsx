import { useState } from "react";
import { Bell, Copy, Lock, Trash2, Unlock } from "lucide-react";
import { COLORS, DASHES, NO_LINE, WIDTHS, cloneDrawing, makeScale } from "../lib/chartDraw.js";
import { ALERTABLE } from "../lib/lineAlerts.js";

export function DashIcon({ kind, width = 2 }) {
  return (
    <svg width="18" height="8" aria-hidden="true">
      <line x1="2" y1="4" x2="16" y2="4" stroke="currentColor" strokeWidth={width} strokeDasharray={kind === "dash" ? "4 3" : kind === "dot" ? "1.5 2.5" : undefined} strokeLinecap="round" />
    </svg>
  );
}

const BTN = "grid h-9 w-9 shrink-0 place-items-center rounded-lg";

// Điện thoại: thanh sửa hình nổi ngay trên biểu đồ khi đang chọn một hình (khỏi cuộn xuống dưới)
export default function DrawFloatBar({ d, draw, candles, onLine }) {
  const [open, setOpen] = useState(null); // "color" | "line"
  const patch = (o) => draw.onChange(draw.items.map((x) => (x.id === d.id ? { ...x, ...o } : x)));
  const alerted = !!draw.alerted?.has(d.id);
  const toggle = (k) => setOpen((o) => (o === k ? null : k));
  const lined = !NO_LINE.has(d.type);
  return (
    <div data-testid="draw-float" className="pointer-events-auto flex flex-col items-start gap-1">
      <div role="toolbar" aria-label="Sửa hình đang chọn" className="flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 text-slate-600 shadow-lg">
        <button type="button" onClick={() => toggle("color")} aria-label="Đổi màu" aria-expanded={open === "color"} className={`${BTN} ${open === "color" ? "bg-slate-100" : ""}`}>
          <span className="h-5 w-5 rounded-full ring-2 ring-slate-300 ring-offset-1" style={{ background: d.color || COLORS[0] }} />
        </button>
        {lined && (
          <button type="button" onClick={() => toggle("line")} aria-label="Độ dày và kiểu nét" aria-expanded={open === "line"} className={`${BTN} ${open === "line" ? "bg-slate-100" : ""}`}>
            <DashIcon kind={d.dash || "solid"} width={(d.w || 1) + 0.5} />
          </button>
        )}
        {draw.onLineAlert && ALERTABLE[d.type] && (
          <button type="button" data-testid="line-alert-btn" onClick={() => onLine(d)} aria-pressed={alerted} aria-label={alerted ? "Tắt cảnh báo đường này" : "Cảnh báo khi giá chạm đường này"} className={`${BTN} ${alerted ? "bg-amber-500 text-white" : ""}`}><Bell size={17} /></button>
        )}
        <button type="button" onClick={() => patch({ lock: !d.lock })} aria-label={d.lock ? "Mở khoá" : "Khoá"} aria-pressed={!!d.lock} className={`${BTN} ${d.lock ? "text-amber-600" : ""}`}>{d.lock ? <Lock size={17} /> : <Unlock size={17} />}</button>
        <button type="button" onClick={() => { const c = cloneDrawing(d, makeScale(candles)); draw.onChange([...draw.items, c]); draw.setSel(c.id); }} aria-label="Nhân bản" className={BTN}><Copy size={17} /></button>
        <button type="button" onClick={() => { draw.onChange(draw.items.filter((x) => x.id !== d.id)); draw.setSel(null); }} aria-label="Xoá hình đang chọn" className={`${BTN} text-rose-600`}><Trash2 size={17} /></button>
      </div>
      {open === "color" && (
        <div className="grid grid-cols-4 gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => { patch({ color: c }); setOpen(null); }} aria-label={`Màu ${c}`} aria-pressed={d.color === c} className={`${BTN} ${d.color === c ? "bg-slate-100" : ""}`}>
              <span className="h-6 w-6 rounded-full" style={{ background: c }} />
            </button>
          ))}
        </div>
      )}
      {open === "line" && lined && (
        <div className="rounded-xl border border-slate-200 bg-white p-1 text-slate-600 shadow-lg">
          <div className="flex gap-0.5">
            {WIDTHS.map((w) => <button key={w} type="button" onClick={() => patch({ w })} aria-label={`Độ dày ${w}`} aria-pressed={(d.w || 1) === w} className={`${BTN} ${(d.w || 1) === w ? "bg-slate-100" : ""}`}><DashIcon kind="solid" width={w + 0.5} /></button>)}
          </div>
          <div className="flex gap-0.5">
            {DASHES.map(([k, label]) => <button key={k} type="button" onClick={() => patch({ dash: k })} aria-label={label} aria-pressed={(d.dash || "solid") === k} className={`${BTN} ${(d.dash || "solid") === k ? "bg-slate-100" : ""}`}><DashIcon kind={k} /></button>)}
          </div>
        </div>
      )}
    </div>
  );
}
