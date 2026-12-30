// 06/12 sếp: "khung thời gian trên tất cả các chart được tuỳ chỉnh và bổ sung để xem các khung giờ yêu thích (1 tháng, 3, 6, 12 tháng…)".
// Thanh chọn khung dùng chung cho mọi biểu đồ coin: hiện các khung YÊU THÍCH + nút ⚙ để bật/tắt khung (1m → 12 tháng).
// Danh sách yêu thích lưu trong settings.chartTfs (đồng bộ mọi máy của sếp). Forex (MT5) chỉ có các khung gốc M5…1W.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Settings2, Check, ChevronDown } from "lucide-react";
import { CHART_TF, CHART_TF_DEFAULT, TF } from "../lib/ta.js";
import { useData } from "../lib/store.jsx";

export function useChartTfs(fx = false) {
  const { settings = {}, setSettings } = useData();
  const raw = Array.isArray(settings.chartTfs) ? settings.chartTfs.filter((k) => CHART_TF[k]) : null;
  const fav = raw && raw.length ? raw : CHART_TF_DEFAULT;
  const order = Object.keys(CHART_TF);
  const list = (fx ? fav.filter((k) => TF[k]) : fav).slice().sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return { list: fx && !list.length ? Object.keys(TF) : list, fav, save: (next) => setSettings({ chartTfs: next }) };
}

// Khung hợp lệ cho biểu đồ (đọc từ máy / lưới ô cũ)
export const validTf = (v, fx = false, def = "4h") => ((fx ? TF[v] : CHART_TF[v]) ? v : def);

// fit: thanh trang Thị trường — đủ chỗ thì bày các khung yêu thích, không đủ (máy nhỏ, cửa sổ hẹp) thì gom thành 1 nút chọn như TradingView
export default function TfPicker({ tf, setTf, fx = false, baseTf, size = "md", fit = false, align = "justify-end" }) {
  const { list, fav, save } = useChartTfs(fx);
  const [open, setOpen0] = useState(null); // vị trí bảng chọn (fixed — thanh công cụ trên điện thoại cuộn ngang sẽ cắt mất bảng nếu để absolute)
  const setOpen = (fn) => setOpen0((o) => { const n = typeof fn === "function" ? fn(!!o) : fn; if (!n) return null; const one = pick.current?.getBoundingClientRect(), r = one || ref.current?.getBoundingClientRect(); const w = 272; return r ? { top: r.bottom + 4, left: Math.max(8, Math.min(window.innerWidth - w - 8, one ? r.left : r.right - w)) } : { top: 80, left: 8 }; });
  const ref = useRef(null), pick = useRef(null), measure = useRef(null);
  const [compact, setCompact] = useState(false);
  // Bề ngang khung bao do thanh trang chia (không phụ thuộc nội dung) → so với bề ngang tự nhiên của cả hàng nút, không bị lật qua lật lại
  useLayoutEffect(() => {
    if (!fit) return undefined;
    const check = () => { const have = ref.current?.clientWidth, need = measure.current?.offsetWidth; if (have != null && need) setCompact(need > have + 0.5); };
    check();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(check); ro.observe(ref.current); ro.observe(measure.current);
    return () => ro.disconnect();
  }, [fit]);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const shown = list.includes(tf) ? list : [...list, tf].sort((a, b) => Object.keys(CHART_TF).indexOf(a) - Object.keys(CHART_TF).indexOf(b)); // khung đang xem luôn hiện
  const sm = size === "sm";
  const toggle = (k) => { const on = fav.includes(k), next = on ? fav.filter((x) => x !== k) : [...fav, k]; if (next.length) save(next); };
  const groups = [["Phút", ["1m", "3m", "5m", "15m", "30m"]], ["Giờ", ["1h", "2h", "4h", "6h", "8h", "12h"]], ["Ngày · tuần", ["1d", "3d", "1w"]], ["Tháng", ["1M", "3M", "6M", "12M"]]];
  const cls = (k) => `shrink-0 font-extrabold ${sm ? "rounded px-1.5 py-px text-[10.5px]" : "rounded-md px-2 py-1 text-[12px] sm:px-2.5"} ${tf === k ? "bg-white text-amber-600 shadow" : "text-slate-500"}`;
  return (
    <div ref={ref} className={`relative flex items-center ${fit ? `w-full min-w-0 ${align}` : ""}`}>
      {fit && <div aria-hidden="true" className="invisible absolute left-0 top-0 h-0 w-0 overflow-hidden"><div ref={measure} className="flex w-max p-0.5">
        {shown.map((k) => <span key={k} className={cls(k)}>{CHART_TF[k].label}</span>)}<span className="shrink-0 rounded-md px-1.5 py-1"><Settings2 size={13} /></span>
      </div></div>}
      {compact ? (
        <button ref={pick} type="button" onClick={() => setOpen((o) => !o)} aria-expanded={!!open} aria-label={`Khung thời gian ${CHART_TF[tf].label}, bấm để đổi`} title="Đổi khung thời gian"
          className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-slate-100 pl-2.5 pr-1.5 text-[12.5px] font-extrabold text-amber-600">
          {CHART_TF[tf].label}<ChevronDown size={13} className="text-slate-400" />
        </button>
      ) : <div className={`no-scrollbar flex max-w-full overflow-x-auto bg-slate-100 p-0.5 ${sm ? "rounded-md" : "rounded-lg"}`} role="group" aria-label="Khung thời gian">
        {shown.map((k) => (
          <button key={k} onClick={() => setTf(k)} aria-pressed={tf === k} title={k === baseTf ? "Khung bot đang chạy" : CHART_TF[k].agg ? `Nến ${CHART_TF[k].agg} tháng (gộp từ nến tháng)` : undefined}
            className={cls(k)}>
            {CHART_TF[k].label}{k === baseTf && <span className="ml-0.5 text-[9px] text-amber-500">●</span>}
          </button>
        ))}
        <button onClick={() => setOpen((o) => !o)} aria-expanded={!!open} aria-label="Chọn khung thời gian hay xem" title="Chọn khung thời gian hay xem"
          className={`shrink-0 text-slate-400 hover:text-slate-700 ${sm ? "rounded px-1 py-px" : "rounded-md px-1.5 py-1"} ${open ? "bg-white text-indigo-600 shadow" : ""}`}><Settings2 size={sm ? 11 : 13} /></button>
      </div>}
      {open && compact && (
        <div role="dialog" aria-label="Chọn khung thời gian" style={{ top: open.top, left: open.left }} className="pop-solid fixed z-[200] max-h-[calc(100dvh-60px)] w-[272px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-xl">
          {groups.map(([g, ks]) => { const items = ks.filter((k) => !fx || TF[k]); return items.length ? (
            <div key={g} className="mb-1.5 last:mb-0">
              <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">{g}</div>
              <div className="grid grid-cols-5 gap-1">
                {items.map((k) => <button key={k} type="button" onClick={() => { setTf(k); setOpen(false); }} aria-pressed={tf === k} className={`min-h-[34px] rounded-md text-[12px] font-extrabold ${tf === k ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600"}`}>{CHART_TF[k].label}</button>)}
              </div>
            </div>
          ) : null; })}
        </div>
      )}
      {open && !compact && (
        <div style={{ top: open.top, left: open.left }} className="fixed z-[200] w-[272px] rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-xl">
          <div className="mb-1.5 text-[11.5px] font-extrabold text-slate-700">Khung hiện trên thanh <span className="font-semibold text-slate-400">· bấm để bật/tắt</span></div>
          {groups.map(([g, ks]) => { const items = ks.filter((k) => !fx || TF[k]); return items.length ? (
            <div key={g} className="mb-1.5">
              <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">{g}</div>
              <div className="flex flex-wrap gap-1">
                {items.map((k) => { const on = fav.includes(k); return (
                  <button key={k} onClick={() => toggle(k)} aria-pressed={on} className={`flex items-center gap-0.5 rounded-md border px-2 py-1 text-[11.5px] font-extrabold ${on ? "border-amber-300 bg-amber-50 text-amber-700" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
                    {on && <Check size={11} />}{CHART_TF[k].label}
                  </button>
                ); })}
              </div>
            </div>
          ) : null; })}
          <div className="mt-1 flex items-center justify-between border-t border-slate-100 pt-1.5 text-[10.5px] text-slate-400">
            <span>{fx ? "Forex chỉ có M5 → 1W" : "Th = tháng · 3/6/12Th gộp từ nến tháng"}</span>
            <button onClick={() => save(CHART_TF_DEFAULT)} className="font-bold text-indigo-600 hover:underline">Mặc định</button>
          </div>
        </div>
      )}
    </div>
  );
}
