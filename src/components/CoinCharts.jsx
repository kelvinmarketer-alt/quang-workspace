// Biểu đồ nến Coin (TradingView lightweight-charts) dùng chung cho tab Thị trường: 1 ô hoặc lưới 2 / 4 / 6 ô (05/11).
// - Nhãn bên phải bật/tắt TỪNG cái, mỗi cái 3 mức: có nhãn trục giá → chỉ đường → ẩn (nhớ trên máy này).
// - Lưới: mỗi ô coin + khung riêng, tự tải nến mỗi phút; ô đang chọn điều khiển AI / chỉ báo bên dưới.
// - Rê chuột ở 1 ô → các ô CÙNG COIN hiện vạch giá đó (đồng bộ qua bus trong module, không vẽ lại React).
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createChart, CandlestickSeries, HistogramSeries, LineSeries, createSeriesMarkers, PriceScaleMode } from "lightweight-charts";
import { Loader2, AlertTriangle, Maximize2, Minimize2, Tag, Link2, ChevronLeft, ChevronRight, ChevronDown, Trash2, Eye, EyeOff, Pencil, Focus, Spline, Lock, Unlock, Copy, Undo2, Hand, GripHorizontal, SlidersHorizontal, Magnet, ChevronsRight, Bell, X } from "lucide-react";
import { DrawLayer, makeScale, makeDrawing, moveDrawing, stagePoint, setPoint, cloneDrawing, clicksOf, getMagnet, setMagnet, MAGNETS, TOOLS, TOOL_GROUPS, HINT, COLORS, DASHES, NO_LINE, WIDTHS, MAX_PER_COIN } from "../lib/chartDraw.js";
import { DrawIcon } from "./DrawIcons.jsx";
import DrawFloatBar, { DashIcon } from "./DrawFloatBar.jsx";
import { ask } from "./ConfirmDialog.jsx";
import { CHART_TF as TF, fetchKlines, fetchOlder, keepHistory, prependOlder, FIRST_BARS, analyze, rsi as rsiOf, macd as macdOf } from "../lib/ta.js";
import TfPicker from "./TfPicker.jsx";
import { useChartPrefs, savePrefs, heikinAshi, cleanOnce, STYLES } from "../lib/chartPrefs.js";
import { ALERTABLE, weekendGap } from "../lib/lineAlerts.js";
import { alignTo } from "../lib/compare.js";
import { IND, indLabel } from "../lib/indicators.js";
import { addIndicatorSeries, feedIndicators, priceFormat, removeIndicatorSeries } from "../lib/chartIndicators.js";
import IndicatorPicker from "./IndicatorPicker.jsx";
import { fmtNum, vnNum } from "../lib/format.js";
import { useWhale, cvdOf, flowMarks, bigMin, usdK } from "../lib/whale.js";
import { useLiveKline, mergeBar } from "../lib/liveKline.js";
import { onResume } from "../lib/wsStream.js";
import { fxDigits } from "../lib/mt5Source.js";
import { useShortLand } from "../lib/shortLand.js";
import { termVi } from "../lib/glossary.js";
import { makeFeeder } from "../lib/chartFeed.js";
import { barCountdown, CountdownLabel } from "../lib/barClock.js";
import { LineTitles, nameSeries } from "../lib/lineTitles.js";
import { GlossaryButton } from "./Term.jsx";

// 03/12: chuyển sang market/marketUtil (danh sách theo dõi dùng mà không phải tải cả file biểu đồ ~60KB) — giữ tên cũ
import { precisionOf, px } from "./market/marketUtil.jsx";
export { precisionOf, px };
const ls = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };

// ---- Nhãn trên biểu đồ ----
// [khoá, tên trên nút, màu mẫu]
export const TAGS = [ // nhãn tiếng Việt lấy từ lib/glossary.js (08/11)
  ["ema20", termVi("ema20"), "#f59e0b"], ["ema50", termVi("ema50"), "#6366f1"], ["smc", termVi("smc"), "#10b981"],
  ["protH", termVi("protH"), "#fb7185"], ["protL", termVi("protL"), "#34d399"],
  ["kvUp", termVi("kvUp"), "#eab308"], ["kvDn", termVi("kvDn"), "#eab308"], ["poc", termVi("poc"), "#94a3b8"],
  ["ai", termVi("ai"), "#6366f1"],
];
const LEVEL_TAG = { "KeyVol↑": "kvUp", "KeyVol↓": "kvDn", "Protected H": "protH", "Protected L": "protL", POC: "poc" };
const NEXT = { full: "line", line: "off", off: "full" };
const NEXT_SMC = { off: "line", line: "full", full: "off" }; // bật mũi tên trước, chữ "Tiếp diễn / Đảo chiều" là bấm thêm
export const MODE_TIP = { full: "đang hiện đường + nhãn trục giá", line: "đang hiện đường, ẩn nhãn", off: "đang ẩn" };

// Mặc định mọi lớp tắt (30/12) — biểu đồ chỉ có nến, khối lượng, giá; bấm nút nhãn để bật, máy nhớ
export function loadTags() {
  cleanOnce();
  const saved = ls.get("qws_mkt_tags", null);
  const def = Object.fromEntries(TAGS.map(([k]) => [k, "off"]));
  return saved && typeof saved === "object" ? { ...def, ...saved } : def;
}
export const saveTags = (t) => ls.set("qws_mkt_tags", t);
// Nút ẩn/hiện CẢ HAI đường EMA 20 + 50 (không phải xoay 3 mức)
export const emaOff = (tags) => (tags?.ema20 === "off" && tags?.ema50 === "off");
export const toggleEma = (setTags) => setTags((t) => { const off = !emaOff(t); const n = { ...t, ema20: off ? "off" : "line", ema50: off ? "off" : "line" }; saveTags(n); return n; });
// Ô nhỏ (lưới 4–6 ô) mặc định không vẽ nhãn trục cho đỡ rối: "full" → "line"
export const modeOf = (tags, k, compact) => { const m = tags[k] || "full"; return compact && m === "full" ? "line" : m; };

// Đường giá ngang: Key Volume / Protected / POC (từ analyze) + Entry/SL/TP của AI. axis=false → không vẽ nhãn ở trục giá
export function buildLines({ levels = [], ai, tags, compact }) {
  const out = [];
  for (const l of levels) {
    const m = modeOf(tags, LEVEL_TAG[l.title] || "poc", compact);
    if (m !== "off") out.push({ price: l.price, color: l.color, title: LEVEL_TAG[l.title] ? termVi(LEVEL_TAG[l.title]) : l.title, style: 1, width: 1, axis: m === "full" });
  }
  const am = modeOf(tags, "ai", compact);
  if (am !== "off") (ai?.setups || []).filter((x) => x.valid).forEach((x, i) => {
    const L = x.direction === "long" ? "MUA" : "BÁN", style = i === 0 ? 0 : 2, axis = am === "full";
    out.push({ price: x.entry, color: "#6366f1", title: `AI vào ${L}`, style, width: 2, axis });
    out.push({ price: x.stop_loss, color: "#f43f5e", title: `AI cắt lỗ ${L}`, style, axis });
    x.take_profit.forEach((tp, j) => out.push({ price: tp, color: "#10b981", title: `AI chốt lời ${j + 1}`, style, axis }));
  });
  return out;
}

// Hàng nút nhãn: bấm xoay vòng có nhãn → chỉ đường → ẩn
export function TagBar({ tags, setTags, compact, extra }) {
  const upd = (fn) => setTags((t) => { const n = fn(t); saveTags(n); return n; }); // bấm nhanh 2 lần vẫn đúng
  const all = (m) => upd(() => Object.fromEntries(TAGS.map(([k]) => [k, m])));
  return (
    <div className="lop-hang mt-1.5 flex flex-wrap items-center gap-1 text-[10.5px] font-semibold text-slate-400">
      <span className="lop-nhan mr-0.5 font-bold text-slate-500">Hiện:</span>
      {TAGS.map(([k, label, color]) => {
        const m = modeOf(tags, k, compact);
        return (
          <button key={k} data-bat={m !== "off"} onClick={() => upd((t) => ({ ...t, [k]: (k === "smc" ? NEXT_SMC : NEXT)[t[k] || "full"] }))} title={`${label}: ${MODE_TIP[m]}${compact && tags[k] === "full" ? " (ô nhỏ tự ẩn nhãn — bật “Nhãn trục” để hiện)" : ""}. Bấm để đổi.`} aria-label={`${label}: ${MODE_TIP[m]}`}
            className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition ${m === "off" ? "border-dashed border-slate-200 text-slate-300 line-through" : m === "line" ? "border-slate-200 bg-white text-slate-500" : "border-slate-300 bg-white text-slate-700"}`}>
            <span style={{ color: m === "off" ? undefined : color }}>{k === "smc" ? "▲" : "━"}</span>{label}{m === "full" && <Tag size={9} className="text-slate-400" />}
          </button>
        );
      })}
      <button onClick={() => all("full")} className="rounded-md px-1.5 py-0.5 text-indigo-500 hover:bg-indigo-50">Hiện hết</button>
      <button onClick={() => all("line")} className="rounded-md px-1.5 py-0.5 text-indigo-500 hover:bg-indigo-50">Ẩn nhãn</button>
      <GlossaryButton keys={["ema20", "ema50", "smc", "protH", "protL", "kvUp", "kvDn", "poc", "ai", "tf"]} label="Giải thích" />
      {extra}
      <span className="lop-meo ml-auto hidden sm:inline">bấm nút: <Tag size={9} className="inline" /> có nhãn → chỉ đường → ẩn · giờ VN</span>
    </div>
  );
}

// 09/12 (sếp: "nâng lên 10/10"): dưới biểu đồ trước luôn mở 2–3 hàng nút nhãn + dòng tiền + 2 dòng chữ hướng dẫn
// → gập vào 1 nút "Lớp trên biểu đồ" (nhớ trên máy). legend = phần chú thích ngắn vẫn hiện khi gập (vd lệnh bot/EA).
export function LayerFold({ children, legend, k = "qws_mkt_layers" }) {
  const [open, setOpen] = useState(() => ls.get(k, false) === true);
  const flip = () => setOpen((o) => { ls.set(k, !o); return !o; });
  // Điện thoại (30/12 sếp: "quá rối, gộp thành 1 nút, mặc định ẩn"): chỉ còn 1 nút, bấm mới hiện tấm chọn — không nhớ trạng thái mở
  const narrow = usePhone(), land = useShortLand(), small = narrow || land;
  const [sheet, setSheet] = useState(false);
  useEffect(() => {
    if (!sheet) return undefined;
    const esc = (e) => { if (e.key === "Escape") setSheet(false); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [sheet]);
  if (small) return (
    <div className="mt-1.5">
      <button type="button" onClick={() => setSheet((v) => !v)} aria-haspopup="dialog" aria-expanded={sheet} className="flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-[12.5px] font-bold text-slate-600">
        <SlidersHorizontal size={14} /> Lớp trên biểu đồ <ChevronDown size={14} className="text-slate-400" />
      </button>
      {sheet && createPortal(<>
        <div className="fixed inset-0 z-[94] bg-slate-900/40" onPointerDown={() => setSheet(false)} aria-hidden="true" />
        <div role="dialog" aria-label="Lớp trên biểu đồ" className="layer-sheet pop-solid fixed inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] z-[95] max-h-[85dvh] overflow-y-auto overscroll-contain rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl land:max-h-[calc(100dvh-16px)]">
          <div className="flex items-center justify-between">
            <span className="text-[13.5px] font-extrabold text-slate-800">Lớp trên biểu đồ</span>
            <button type="button" onClick={() => setSheet(false)} aria-label="Đóng" className="grid h-9 w-9 place-items-center rounded-lg text-slate-500"><X size={18} /></button>
          </div>
          {legend && <div className="lop-hang text-[11.5px] font-semibold text-slate-400">{legend}</div>}
          {children}
        </div>
      </>, document.body)}
    </div>
  );
  return (
    <div className="mt-1.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-semibold text-slate-400">
        <button type="button" onClick={flip} aria-expanded={open} className="flex min-h-[28px] items-center gap-1 rounded-md px-1.5 font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-800">
          <SlidersHorizontal size={12} /> Lớp trên biểu đồ <ChevronRight size={12} className={`transition ${open ? "rotate-90" : ""}`} />
        </button>
        {legend}
      </div>
      {open && children}
    </div>
  );
}

// ---- Dòng tiền lớn / "dấu chân cá mập" (07/11) — bật/tắt từng lớp, nhớ trên máy ----
export const FLOWS = [
  ["delta", termVi("delta"), "#10b981", "Cột khối lượng tô theo phe thắng trong nến: xanh = mua chủ động nhiều hơn, đỏ = bán chủ động nhiều hơn"],
  ["cvd", termVi("cvd"), "#0ea5e9", "Tầng phụ: cộng dồn (mua chủ động − bán chủ động). Giá lên mà CVD đi ngang/giảm = lực mua yếu, có người xả"],
  ["oi", termVi("oi"), "#a855f7", "Tầng phụ: tổng giá trị hợp đồng đang mở (Futures, sàn giữ ~30 ngày). Giá lên + OI tăng = tiền mới vào"],
  ["big", termVi("big"), "#f59e0b", "Chấm tròn: lệnh khớp lớn (≥ ngưỡng theo mã) gộp theo nến — xanh dưới nến = MUA chủ động, đỏ trên nến = BÁN chủ động. Chỉ có từ lúc mở biểu đồ"],
  ["liq", termVi("liq"), "#f97316", "Ô vuông: lệnh bị thanh lý gộp theo nến — cam dưới nến = LONG bị thanh lý, xanh trên nến = SHORT bị thanh lý. Chỉ có từ lúc mở biểu đồ"],
  ["badge", "Phí giữ lệnh · TK lớn", "#64748b", "Nhãn góc trái: funding hiện tại, OI 24h, tỉ lệ Long/Short của tài khoản lớn (top trader)"],
];
export const loadFlows = () => { cleanOnce(); return { delta: false, cvd: false, oi: false, big: false, liq: false, badge: false, ...(ls.get("qws_mkt_flow", {}) || {}) }; };
export function FlowBar({ on, setOn, fut, w, grid }) {
  const flip = (k) => setOn((o) => { const n = { ...o, [k]: !o[k] }; ls.set("qws_mkt_flow", n); return n; });
  return (
    <div className="lop-hang mt-1 flex flex-wrap items-center gap-1 text-[10.5px] font-semibold text-slate-400">
      <span className="lop-nhan mr-0.5 font-bold text-slate-500">Dòng tiền lớn:</span>
      {FLOWS.map(([k, label, color, tip]) => { const need = (k === "oi" || k === "liq" || k === "badge") && !fut; return (
        <button key={k} data-bat={!!on[k] && !need} onClick={() => flip(k)} disabled={need} title={need ? `${label}: chỉ có ở Futures` : `${tip}. Bấm để ${on[k] ? "tắt" : "bật"}.`} aria-pressed={!!on[k]}
          className={`flex items-center gap-1 rounded-md border px-1.5 py-0.5 transition disabled:opacity-40 ${on[k] && !need ? "border-slate-300 bg-white text-slate-700" : "border-dashed border-slate-200 text-slate-300 line-through"}`}>
          <span style={{ color: on[k] && !need ? color : undefined }}>{k === "big" ? "●" : k === "liq" ? "■" : "━"}</span>{label}
        </button>
      ); })}
      <GlossaryButton keys={["delta", "cvd", "oi", "big", "liq", "funding", "topLS"]} label="Giải thích" />
      <span className="lop-meo ml-auto hidden sm:inline">{on.big || on.liq ? `lệnh lớn ≥ ${usdK(w.min)}$ · đã ghi ${w.big.length} lệnh lớn${fut ? `, ${w.liq.length} lần cháy TK` : ""} từ lúc mở · ` : ""}{grid ? "CVD/OI hiện khi phóng to ô · " : ""}chỉ để tham khảo</span>
    </div>
  );
}
// Gom dữ liệu cho CandleChart prop flow
export function useFlow(sym, tf, market, candles, on) {
  const fut = market === "futures";
  const w = useWhale(sym, tf, market, { oi: on.oi && fut, big: on.big, liq: on.liq && fut, badge: on.badge && fut });
  const min = bigMin(String(sym).toUpperCase().replace(/USDT$/, ""));
  const cvd = useMemo(() => (on.cvd && candles.length ? cvdOf(candles) : null), [on.cvd, candles]);
  const first = candles[0]?.time ?? 0;
  const marks = useMemo(() => flowMarks({ big: w.big, liq: w.liq, tf, on, min, first }), [w.tick, w.big, w.liq, tf, on.big, on.liq, min, first]); // eslint-disable-line react-hooks/exhaustive-deps
  const badge = on.badge && fut && (w.funding != null || w.topLS || w.oiChg != null) ? (<>
    {w.funding != null && <span className={`rounded bg-white/85 px-1.5 py-0.5 shadow-sm ${w.funding > 0.03 ? "text-rose-600" : w.funding < -0.01 ? "text-emerald-600" : "text-slate-600"}`} title="Funding: dương = long trả phí cho short (đám đông nghiêng long). Quá cao (> 0,03%/8h) thường là long quá đà">Phí giữ lệnh {fmtNum(w.funding, 4, 4)}%</span>}
    {w.oiChg != null && <span className={`rounded bg-white/85 px-1.5 py-0.5 shadow-sm ${w.oiChg >= 0 ? "text-violet-600" : "text-slate-500"}`} title="Giá trị hợp đồng mở hiện tại và thay đổi 24 giờ">Tiền lệnh mở {usdK(w.oiNow)}$ {w.oiChg >= 0 ? "+" : ""}{fmtNum(w.oiChg, 1, 1)}%/24h</span>}
    {w.topLS && <span className={`rounded bg-white/85 px-1.5 py-0.5 shadow-sm ${w.topLS.long >= 50 ? "text-emerald-600" : "text-rose-600"}`} title="Tỉ lệ vị thế Long/Short của nhóm tài khoản lớn nhất trên Binance (top trader)">TK lớn: {fmtNum(w.topLS.long, 0, 0)}% MUA</span>}
  </>) : null;
  const flow = useMemo(() => ({ delta: !!on.delta, cvd, oi: on.oi && fut && w.oi.length ? w.oi : null, marks, badge }), [on.delta, cvd, on.oi, fut, w.oi, marks, badge]);
  return { flow, w: { ...w, min }, fut };
}

// ---- Đồng bộ vạch giá giữa các ô (cùng coin) ----
const HOVER = new Set();
const NO_SET = new Set();
export const COMPARE_COLOR = "#38bdf8";
const emitHover = (msg) => HOVER.forEach((f) => f(msg));

// Biểu đồ nến: nến + EMA20/50 + khối lượng + mốc BOS/CHoCH + mốc thêm (lệnh bot) + đường giá ngang
// Trục thời gian theo giờ VN (UTC+7, giống tab Demo). marks: mốc thêm theo giây UTC như nến.
const VN = 7 * 3600;
// draw (chỉ chủ): { items, tool, setTool, sel, setSel, onChange(items), tf, hidden } — hình vẽ của coin này
const SCROLL = { vertTouchDrag: false, horzTouchDrag: true, mouseWheel: true, pressedMouseMove: true };
// 28/11 (sếp: "trên điện thoại chưa tối ưu, không co kích thước chart như TradingView"):
// - Kéo tự do (nút bàn tay): 1 ngón kéo cả ngang lẫn dọc như TradingView (không cuộn trang khi chạm chart). Nhớ trên máy; toàn màn hình mặc định bật.
// - Thanh kéo dưới chart (resizeKey): kéo đổi chiều cao, bấm đúp về mặc định; nhớ riêng điện thoại / máy tính.
// - Điện thoại: nhãn mức giá chỉ hiện số trên trục (bỏ chữ dài như "Vùng KL lớn ↑" đè lên nến).
const PAN = { ...SCROLL, vertTouchDrag: true };
const lsNum = (k) => { try { const v = Number(localStorage.getItem(k)); return v > 0 ? v : null; } catch { return null; } };
const lsSet = (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, String(v)); } catch { /* bỏ qua */ } };
// Đổi chữ tại chỗ (không thay cả nút chữ): dòng giá / chỉ báo đổi mỗi khung hình khi kéo biểu đồ
const setText = (node, v) => { const t = node.firstChild; if (!t) node.textContent = v; else if (t.nodeValue !== v) t.nodeValue = v; };
export function usePhone() {
  const q = "(max-width: 639px)";
  const [on, setOn] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(q).matches);
  useEffect(() => { const m = window.matchMedia?.(q); if (!m) return undefined; const f = () => setOn(m.matches); m.addEventListener?.("change", f); return () => m.removeEventListener?.("change", f); }, []);
  return on;
}
export function CandleChart({ onEma, candles, e20, e50, events, marks, lines, precision, fitKey, tags, compact, syncKey, draw, flow, className = "h-[300px] w-full sm:h-[420px]", wrapClass = "relative w-full", follow = false, resizeKey, panDefault = false, onOlder, toolsEl = null, hideTools = false, tight = false, apiRef = null, keys = false, footer = null, title = "", lean = false, compare = null }) {
  const box = useRef(null), api = useRef(null), fitted = useRef("");
  const [menu, setMenu] = useState(null); // menu chuột phải { x, y, price, hit }
  const latest = useRef(null), keysRef = useRef(keys); keysRef.current = keys;
  const olderRef = useRef(onOlder); olderRef.current = onOlder;
  const narrow = usePhone(), land = useShortLand(), phone = narrow || land; // xoay ngang cũng là điện thoại (chạm, màn thấp)
  const hKey = resizeKey && !land ? `qws_chart_h_${resizeKey}_${phone ? "m" : "d"}` : null; // xoay ngang: luôn cao vừa màn, không dùng chiều cao đã kéo
  const [hUser, setHUser] = useState(() => (hKey ? lsNum(hKey) : null));
  useEffect(() => {
    setHUser(hKey ? lsNum(hKey) : null);
    if (!hKey) return undefined;
    const f = (e) => { if (e.detail?.k === hKey) { setHUser(e.detail.v); if (box.current) box.current.style.height = e.detail.v ? `${e.detail.v}px` : ""; } };
    window.addEventListener("qws-chart-h", f); return () => window.removeEventListener("qws-chart-h", f);
  }, [hKey]);
  const prefs = useChartPrefs();
  const prefsRef = useRef(prefs); prefsRef.current = prefs;
  const [prefOpen, setPrefOpen] = useState(false);
  const [panSaved, setPanSaved] = useState(() => { try { return localStorage.getItem("qws_chart_pan") === "1"; } catch { return false; } });
  const pan = panDefault || panSaved;
  const panRef = useRef(pan); panRef.current = pan;
  const togglePan = () => { const v = !panSaved; setPanSaved(v); try { localStorage.setItem("qws_chart_pan", v ? "1" : "0"); } catch { /* bỏ qua */ } };
  const startResize = (e) => {
    if (!box.current) return;
    e.preventDefault();
    const y0 = e.clientY, h0 = box.current.getBoundingClientRect().height, max = Math.round(window.innerHeight * 0.92);
    let last = h0;
    const mv = (ev) => { last = Math.round(Math.min(max, Math.max(200, h0 + ev.clientY - y0))); if (box.current) box.current.style.height = `${last}px`; };
    const upR = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", upR); window.removeEventListener("pointercancel", upR); setHUser(last); lsSet(hKey, last); window.dispatchEvent(new CustomEvent("qws-chart-h", { detail: { k: hKey, v: last } })); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", upR); window.addEventListener("pointercancel", upR);
  };
  const resetH = () => { setHUser(null); lsSet(hKey, null); if (box.current) box.current.style.height = ""; window.dispatchEvent(new CustomEvent("qws-chart-h", { detail: { k: hKey, v: null } })); };
  const drawRef = useRef(draw); drawRef.current = draw;
  const candlesRef = useRef(candles); candlesRef.current = candles;
  const [edit, setEdit] = useState(null); // ô gõ chữ ghi chú: { id, x, y, value }
  const [note, setNote] = useState(null); // dòng báo ngắn trên biểu đồ (đặt cảnh báo giá xong / lỗi)
  useEffect(() => { if (note?.ok == null) return undefined; const t = setTimeout(() => setNote(null), 3500); return () => clearTimeout(t); }, [note]);
  const me = useRef(Math.random().toString(36).slice(2));
  const feed = useRef(null); if (!feed.current) feed.current = makeFeeder();
  // Dòng giá Mở / Cao / Thấp / Đóng: rê chuột vào nến nào xem nến đó, không rê = nến mới nhất. Ghi thẳng vào DOM, không vẽ lại React.
  const legend = useRef(null), hoverT = useRef(null), precRef = useRef(precision), phoneRef = useRef(phone); precRef.current = precision; phoneRef.current = phone;
  const paintLegend = useCallback(() => {
    const el = legend.current, C = candlesRef.current; if (!el) return;
    let i = C.length - 1;
    if (hoverT.current != null) { let lo = 0, hi = C.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (C[mid].time < hoverT.current) lo = mid + 1; else hi = mid; } i = lo; }
    const c = C[i]; el.hidden = !c || (hoverT.current == null && (compactRef.current || phoneRef.current)); if (!c) return; // ô nhỏ / điện thoại: chỉ hiện khi rê / chạm giữ, khỏi che nến
    const n = precRef.current, f = (v) => vnNum(v, { minimumFractionDigits: n, maximumFractionDigits: n });
    const base = i > 0 ? C[i - 1].close : c.open, chg = base ? ((c.close - base) / base) * 100 : 0;
    const vals = { o: f(c.open), h: f(c.high), l: f(c.low), c: f(c.close), p: `${chg >= 0 ? "+" : ""}${fmtNum(chg, 2, 2)}%` };
    const color = c.close >= c.open ? "#10b981" : "#f43f5e", recolor = el.dataset.c !== color; el.dataset.c = color;
    for (const node of el.querySelectorAll("[data-k]")) { setText(node, vals[node.dataset.k]); if (recolor) node.style.color = color; }
  }, []);
  // Giá trị từng chỉ báo tại nến đang rê (không rê = nến mới nhất), ghi thẳng vào DOM như dòng giá
  const indBox = useRef(null);
  const paintInd = useCallback(() => {
    const el = indBox.current, C = candlesRef.current, items = api.current?.ind; if (!el || !items || !C.length) return;
    let i = C.length - 1;
    if (hoverT.current != null) { let lo = 0, hi = C.length - 1; while (lo < hi) { const mid = (lo + hi) >> 1; if (C[mid].time < hoverT.current) lo = mid + 1; else hi = mid; } i = lo; }
    for (const it of items) {
      const node = el.querySelector(`[data-ind="${it.x.u}"]`); if (!node) continue;
      const text = it.vals.map((v) => (v[i] == null ? "" : it.text(v[i]))).filter(Boolean).slice(0, 3).join("  ");
      setText(node, text);
    }
  }, []);
  const syncRef = useRef(syncKey); syncRef.current = syncKey;
  const compactRef = useRef(compact); compactRef.current = compact;
  useEffect(() => {
    const chart = createChart(box.current, {
      autoSize: true,
      layout: { background: { type: "solid", color: "transparent" }, textColor: "#64748b", fontSize: 11, panes: { enableResize: true, separatorColor: "rgba(148,163,184,0.35)", separatorHoverColor: "rgba(99,102,241,0.35)" } }, // kéo vạch giữa các tầng để đổi cao từng tầng
      grid: { vertLines: { color: "rgba(148,163,184,0.12)" }, horzLines: { color: "rgba(148,163,184,0.12)" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: true, rightOffset: 8 },
      crosshair: { mode: 0 },
      // Điện thoại: vuốt dọc = cuộn trang (không bị biểu đồ "nuốt"), vuốt ngang = kéo nến, 2 ngón = phóng to
      handleScroll: SCROLL,
    });
    box.current.querySelector("table")?.setAttribute("role", "presentation"); // bảng dựng khung của thư viện, không phải bảng số liệu
    const candle = chart.addSeries(CandlestickSeries, { upColor: "#10b981", downColor: "#f43f5e", borderVisible: false, wickUpColor: "#10b981", wickDownColor: "#f43f5e" });
    const vol = chart.addSeries(HistogramSeries, { priceFormat: { type: "volume" }, priceScaleId: "vol", lastValueVisible: false, priceLineVisible: false });
    chart.priceScale("vol").applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    const line = (color) => chart.addSeries(LineSeries, { color, lineWidth: 1, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
    const a = { chart, candle, vol, l20: line("#f59e0b"), l50: line("#6366f1"), markers: createSeriesMarkers(candle, []), lines: [], sync: null };
    a.cl = chart.addSeries(LineSeries, { color: "#2563eb", lineWidth: 2, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: true, visible: false }); // kiểu "Đường" (giá đóng cửa)
    api.current = a;
    // Rê chuột → báo giá cho các ô khác cùng coin; nhận giá từ ô khác → vạch chấm ngang
    const onMove = (p) => {
      const t = p.point && p.time != null ? p.time - VN : null;
      if (t !== hoverT.current) { hoverT.current = t; paintLegend(); paintInd(); }
      if (!syncRef.current) return;
      const price = p.point ? a.candle.coordinateToPrice(p.point.y) : null;
      emitHover({ from: me.current, key: syncRef.current, price: price != null && isFinite(price) ? price : null });
    };
    chart.subscribeCrosshairMove(onMove);
    const onHover = ({ from, key, price }) => {
      if (from === me.current) return;
      const show = price != null && key === syncRef.current;
      if (!show) { if (a.sync) { a.candle.removePriceLine(a.sync); a.sync = null; } return; }
      if (a.sync) a.sync.applyOptions({ price });
      else a.sync = a.candle.createPriceLine({ price, color: "#94a3b8", lineWidth: 1, lineStyle: 3, axisLabelVisible: true, title: "" });
    };
    HOVER.add(onHover);

    // ---- Vẽ (chỉ chủ) ----
    const layer = new DrawLayer(); candle.attachPrimitive(layer); a.layer = layer;
    const clock = new CountdownLabel(); candle.attachPrimitive(clock);
    a.titles = new LineTitles(); candle.attachPrimitive(a.titles);
    a.tickClock = () => { const C = candlesRef.current; clock.set(barCountdown(C, Date.now() / 1000), C.length ? C[C.length - 1].close : null); };
    const clockT = setInterval(() => { if (!document.hidden) a.tickClock?.(); }, 1000);
    const el = box.current;
    // 03/12 (sếp: dùng biểu đồ trên điện thoại khó chịu): chế độ "Cuộn" — trình duyệt tự lo vuốt DỌC (cuộn trang mượt, không bị chart giữ ngón tay),
    // chart chỉ nhận vuốt ngang + 2 ngón phóng to. Chế độ "Kéo" / đang vẽ → chart giữ hết (none).
    el.style.touchAction = panRef.current ? "none" : "pan-y";
    let pend = null, drag = null;
    const local = (e) => { const r = el.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const lock = (on) => { chart.applyOptions({ handleScroll: on ? false : panRef.current ? PAN : SCROLL, handleScale: !on }); el.style.touchAction = on || panRef.current ? "none" : "pan-y"; }; // đang vẽ trên điện thoại: chạm không cuộn trang
    a.lock = lock;
    const commit = (list) => drawRef.current?.onChange(list.slice(-MAX_PER_COIN));
    const onAxis = (x) => x > el.clientWidth - (chart.priceScale("right").width() || 0);
    // Căn lại: giá tự co giãn vừa nến đang hiện + về ~120 nến gần nhất (nút "Căn chart" và bấm đúp vào trục giá)
    a.refit = () => {
      const n = candlesRef.current.length; if (!n) return;
      chart.priceScale("right").applyOptions({ autoScale: true });
      chart.timeScale().applyOptions({ minBarSpacing: 0.5 });
      chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, n - (compactRef.current ? 90 : 120)), to: n + Math.max(6, a.ahead || 0) });
    };
    const axisDbl = (e) => { const r = el.getBoundingClientRect(); if (onAxis(e.clientX - r.left)) a.refit(); };
    // Thu nhỏ (hơn 150 nến trên màn) → mũi tên SMC bỏ chữ: chữ đè lên nhau không đọc được, lại làm kéo biểu đồ khựng
    const thin = (r) => {
      const tight = !!r && r.to - r.from > 150;
      if (tight === !!a.tight) return;
      a.tight = tight; a.setMarks?.();
    };
    const onRange = (r) => {
      thin(r);
      const hide = !(r && candlesRef.current.length && r.to < candlesRef.current.length - 2); // đang xem nến cũ → hiện nút về nến mới nhất
      if (latest.current && latest.current.hidden !== hide) latest.current.hidden = hide;
      if (r && r.from < 20 && candlesRef.current.length) olderRef.current?.(); // 14/12: kéo gần mép trái → tải thêm nến cũ
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    el.addEventListener("dblclick", axisDbl);
    // pend = hình đang vẽ dở { d, stage (số điểm đã chốt), brush }
    const finish = (d) => {
      const D = drawRef.current; pend = null; layer.preview = null; layer.update();
      if (!D || !d) return;
      commit([...D.items, d]); D.setSel(d.id); D.setTool("cursor");
      if (d.type === "text" || d.type === "callout") { const p = d.type === "callout" ? d.p2 : d.p1; const x = layer.x(p.t), y = layer.y(p.price); setEdit({ id: d.id, x: x ?? 20, y: y ?? 40, value: "" }); }
    };
    const down = (e) => {
      const D = drawRef.current;
      if (!D || D.hidden || e.button > 0) return;
      const [x, y] = local(e), C = candlesRef.current;
      if (onAxis(x) || !C.length) return;
      if (D.tool === "alert") { // công cụ chuông: tạo cảnh báo giá tại mức bấm, không phải hình vẽ
        const p = layer.pointAt(x, y, C, false); if (!p) return;
        e.preventDefault(); e.stopPropagation(); D.setTool("cursor");
        const now = C[C.length - 1]?.close, fmtP = layer.fmt(p.price), op = now && p.price < now ? "≤" : "≥";
        setNote({ text: `Đang đặt cảnh báo ${op} ${fmtP}…`, ok: null });
        Promise.resolve(D.onAlert?.(p.price, now)).then((ok) => setNote({ text: ok ? `Đã đặt cảnh báo ${op} ${fmtP} — máy chủ báo về điện thoại khi chạm` : `Chưa đặt được cảnh báo ${op} ${fmtP} — xem thẻ Cảnh báo giá`, ok: !!ok }));
        return;
      }
      if (D.tool !== "cursor") {
        const n = clicksOf(D.tool);
        const p = layer.pointAt(x, y, C, n !== "drag"); if (!p) return;
        e.preventDefault(); e.stopPropagation();
        if (!pend) {
          const d = makeDrawing(D.tool, p, null, D.tf);
          if (n === 1) { finish(d); return; }
          pend = { d, stage: 1, brush: n === "drag" };
          layer.preview = d; layer.sel = d.id; layer.update(); return;
        }
        if (n === "multi") { // gấp khúc: bấm lại gần điểm cuối = xong
          const last = pend.d.pts[pend.stage - 1], lx = layer.x(last.t), ly = layer.y(last.price);
          if (pend.stage >= 2 && lx != null && Math.hypot(x - lx, y - ly) < 9) { finish({ ...pend.d, pts: pend.d.pts.slice(0, pend.stage) }); return; }
          pend.d = stagePoint(pend.d, pend.stage, p, layer.scale); pend.stage++;
          layer.preview = pend.d; layer.update(); return;
        }
        pend.d = stagePoint(pend.d, pend.stage, p, layer.scale); pend.stage++;
        if (pend.stage >= n) finish(pend.d); else { layer.preview = pend.d; layer.update(); }
        return;
      }
      const h = layer.hit(x, y);
      if (!h) { if (D.sel && D.items.some((d) => d.id === D.sel)) D.setSel(null); return; }
      e.preventDefault(); e.stopPropagation(); // không để biểu đồ kéo nến theo
      D.setSel(h.id); layer.sel = h.id; layer.update();
      const d0 = D.items.find((d) => d.id === h.id); if (!d0 || d0.lock) return; // hình đã khoá: chỉ chọn, không dời
      drag = { h, d0, l0: chart.timeScale().coordinateToLogical(x), p0: candle.coordinateToPrice(y), moved: false };
      lock(true);
    };
    const move = (e) => {
      const D = drawRef.current; if (!D) return;
      const [x, y] = local(e), C = candlesRef.current;
      if (pend) {
        const p = layer.pointAt(x, y, C, !pend.brush); if (!p) return;
        if (pend.brush) { // bút vẽ: thêm điểm khi đã đi ≥ 3px
          const last = pend.d.pts[pend.d.pts.length - 1], lx = layer.x(last.t), ly = layer.y(last.price);
          if (lx == null || Math.hypot(x - lx, y - ly) >= 3) { pend.d = stagePoint(pend.d, 0, p); layer.preview = pend.d; layer.update(); }
          return;
        }
        layer.preview = stagePoint(pend.d, pend.stage, p, layer.scale); layer.update(); return;
      }
      if (!drag) { if (e.target && el.contains(e.target)) el.style.cursor = D.hidden ? "" : D.tool !== "cursor" ? "crosshair" : layer.hit(x, y) ? "move" : ""; return; }
      let d;
      if (drag.h.part === "body") {
        const l = chart.timeScale().coordinateToLogical(x), p = candle.coordinateToPrice(y);
        if (l == null || p == null || drag.l0 == null || drag.p0 == null) return;
        d = moveDrawing(drag.d0, l - drag.l0, p - drag.p0, layer.scale);
      } else { const p = layer.pointAt(x, y, C); if (!p) return; d = setPoint(drag.d0, drag.h.part, p); }
      drag.moved = true; layer.preview = d; layer.update();
    };
    const up = () => {
      if (pend?.brush) { if (pend.d.pts.length >= 2) finish(pend.d); else { pend = null; layer.preview = null; layer.update(); } return; }
      if (!drag) return;
      const D = drawRef.current, d = layer.preview;
      lock(D && D.tool !== "cursor");
      if (drag.moved && d && D) commit(D.items.map((x) => (x.id === d.id ? d : x)));
      layer.preview = null; drag = null; layer.update();
    };
    const dbl = (e) => { // bấm đúp vào hình → sửa chữ (ghi chú, chú thích, đường ngang, tia ngang, hộp)
      const D = drawRef.current; if (!D || D.hidden || D.tool !== "cursor") return;
      const [x, y] = local(e), h = layer.hit(x, y); if (!h) return;
      const d = D.items.find((v) => v.id === h.id); if (!d || !["text", "callout", "hline", "hray", "rect", "plabel", "up", "down"].includes(d.type)) return;
      e.stopPropagation(); D.setSel(d.id); setEdit({ id: d.id, x, y, value: d.text || "" });
    };
    const key = (e) => {
      const D = drawRef.current; if (!D) return;
      if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      if (pend && pend.d.type === "path" && (e.key === "Enter" || e.key === "Escape")) { if (pend.stage >= 2) finish({ ...pend.d, pts: pend.d.pts.slice(0, pend.stage) }); else { pend = null; layer.preview = null; layer.update(); D.setTool("cursor"); } return; }
      if (e.key === "Escape" && (pend || D.tool !== "cursor")) { pend = null; layer.preview = null; layer.update(); D.setTool("cursor"); return; }
      if ((e.key === "Delete" || e.key === "Backspace") && D.sel && D.items.some((d) => d.id === D.sel)) { e.preventDefault(); commit(D.items.filter((d) => d.id !== D.sel)); D.setSel(null); }
    };
    // Chuột phải (kiểu TradingView): menu ngay tại chỗ bấm — trên hình vẽ thì sửa hình đó, chỗ trống thì thao tác theo mức giá
    const ctx = (e) => {
      const [x, y] = local(e), C = candlesRef.current; if (!C.length) return;
      e.preventDefault();
      const D = drawRef.current, hit = D && !D.hidden ? layer.hit(x, y) : null;
      if (hit) { D.setSel(hit.id); layer.sel = hit.id; layer.update(); }
      setMenu({ x, y, price: candle.coordinateToPrice(y), hit: hit?.id || null });
    };
    // Phím ← → cuộn, ↑ ↓ / + − phóng to thu nhỏ, End về nến mới nhất. Lưới nhiều ô: chỉ ô đang rê chuột
    const nav = (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") || e.target?.isContentEditable || e.target?.closest?.('[role="dialog"], [role="menu"], [role="tablist"], [role="radiogroup"]')) return;
      const hover = el.matches(":hover");
      if (!hover && !keysRef.current) return;
      if (!el.offsetParent) return; // biểu đồ đang ẩn (Coin / Forex)
      const ts = chart.timeScale(), r = ts.getVisibleLogicalRange(); if (!r) return;
      const span = r.to - r.from, step = Math.max(1, Math.round(span * (e.shiftKey ? 0.25 : 0.05)));
      const zoom = (k) => ts.setVisibleLogicalRange({ from: r.to - span * k, to: r.to });
      if (e.key === "ArrowLeft") ts.setVisibleLogicalRange({ from: r.from - step, to: r.to - step });
      else if (e.key === "ArrowRight") ts.setVisibleLogicalRange({ from: r.from + step, to: r.to + step });
      else if ((e.key === "ArrowUp" && hover) || e.key === "+" || e.key === "=") zoom(0.85);
      else if ((e.key === "ArrowDown" && hover) || e.key === "-") zoom(1.18);
      else if (e.key === "End") ts.scrollToRealTime();
      else return;
      e.preventDefault();
    };
    el.addEventListener("contextmenu", ctx);
    window.addEventListener("keydown", nav);
    el.addEventListener("pointerdown", down, true);
    el.addEventListener("dblclick", dbl, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("keydown", key);
    a.cancel = () => { pend = null; layer.preview = null; layer.update(); };
    return () => {
      el.removeEventListener("contextmenu", ctx); window.removeEventListener("keydown", nav);
      el.removeEventListener("pointerdown", down, true); el.removeEventListener("dblclick", dbl, true); el.removeEventListener("dblclick", axisDbl);
      window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("keydown", key);
      clearInterval(clockT);
      HOVER.delete(onHover); chart.unsubscribeCrosshairMove(onMove); chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange); chart.remove(); api.current = null;
    };
  }, [paintLegend, paintInd]);

  // Nút khoảng thời gian / "Đến ngày" (CoinMarket): đặt vùng nhìn theo mốc giây UTC
  if (apiRef) apiRef.current = {
    refit() { api.current?.refit?.(); },
    show(from, to) {
      const a = api.current, C = candlesRef.current; if (!a || !C.length) return;
      const at = (t) => { let lo = 0, hi = C.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (C[m].time < t) lo = m + 1; else hi = m; } return lo; };
      a.chart.priceScale("right").applyOptions({ autoScale: true });
      const r = to == null ? { from: at(from) - 0.5, to: C.length + 3 } : { from: at(from), to: at(to) };
      // Chỉ nén nến vừa đủ cho khoảng đang xem (điện thoại mặc định nhét được ~600 nến: bấm 6 tháng mà chỉ thấy 7 tuần).
      // Không hạ hẳn: cuộn chuột thu nhỏ sâu sẽ tải dồn hàng chục nghìn nến, máy yếu bị đứng.
      a.chart.timeScale().applyOptions({ minBarSpacing: Math.min(0.5, a.chart.timeScale().width() / Math.max(1, r.to - r.from + 1)) });
      a.chart.timeScale().setVisibleLogicalRange(r);
    },
  };
  const saveImage = () => {
    const a = api.current; if (!a) return;
    const shot = a.chart.takeScreenshot(), k = shot.width / (box.current.clientWidth || shot.width), top = Math.round(26 * k);
    const out = document.createElement("canvas"); out.width = shot.width; out.height = shot.height + top;
    const g = out.getContext("2d"); if (!g) return;
    let bg = ""; for (let el = box.current; el && (!bg || bg === "rgba(0, 0, 0, 0)"); el = el.parentElement) bg = getComputedStyle(el).backgroundColor;
    g.fillStyle = bg && bg !== "rgba(0, 0, 0, 0)" ? bg : "#ffffff"; g.fillRect(0, 0, out.width, out.height);
    g.drawImage(shot, 0, top);
    g.fillStyle = "#64748b"; g.font = `bold ${Math.round(13 * k)}px 'Be Vietnam Pro', sans-serif`; g.fillText(title, 8 * k, 18 * k);
    const link = document.createElement("a");
    link.href = out.toDataURL("image/png"); link.download = `${title.replace(/[^\w]+/g, "-") || "bieu-do"}.png`;
    link.click(); setNote({ text: "Đã lưu ảnh biểu đồ", ok: true });
  };
  // Đặt / tắt cảnh báo theo đường: dùng chung cho menu chuột phải và nút nổi trên điện thoại
  const toggleLine = (d) => {
    if (draw.alerted?.has(d.id)) { draw.onLineAlert(d, null); return; }
    setNote({ text: "Đang đặt cảnh báo theo đường…", ok: null });
    Promise.resolve(draw.onLineAlert(d, { price: candles[candles.length - 1]?.close, wk: weekendGap(candles), log: prefs.log && !compare }))
      .then((ok) => setNote({ text: ok ? "Đã đặt — chạm đường sẽ báo về máy" : "Chưa đặt được cảnh báo cho đường này", ok: !!ok }));
  };
  // Điện thoại: đang chọn hình → thanh sửa nổi ngay trên biểu đồ
  const selD = phone && draw?.onChange && !draw.hidden ? draw.items?.find((x) => x.id === draw.sel) : null;
  const menuItems = () => {
    const D = draw, C = candles, price = menu.price, fmtP = price == null ? "" : api.current?.layer.fmt(price);
    const hit = menu.hit && D?.items.find((x) => x.id === menu.hit);
    if (hit) return [
      D.onLineAlert && ALERTABLE[hit.type] && [D.alerted?.has(hit.id) ? "Tắt cảnh báo đường này" : "Cảnh báo khi giá chạm đường này", () => toggleLine(hit)],
      ["Nhân bản hình", () => { const c = cloneDrawing(hit, makeScale(C)); D.onChange([...D.items, c]); D.setSel(c.id); }],
      [hit.lock ? "Mở khoá hình" : "Khoá hình", () => D.onChange(D.items.map((x) => (x.id === hit.id ? { ...x, lock: !x.lock } : x)))],
      ["Đưa lên trên cùng", () => D.onChange([...D.items.filter((x) => x.id !== hit.id), hit])],
      ["Xoá hình", () => { D.onChange(D.items.filter((x) => x.id !== hit.id)); D.setSel(null); }],
    ].filter(Boolean);
    const now = C[C.length - 1]?.close, op = price < now ? "≤" : "≥";
    return [
      D?.onAlert && price > 0 && [`Cảnh báo khi giá ${op} ${fmtP}`, () => { setNote({ text: `Đang đặt cảnh báo ${op} ${fmtP}…`, ok: null }); Promise.resolve(D.onAlert(price, now)).then((ok) => setNote({ text: ok ? `Đã đặt cảnh báo ${op} ${fmtP}` : `Chưa đặt được cảnh báo ${op} ${fmtP}`, ok: !!ok })); }],
      D && price > 0 && [`Vẽ đường ngang tại ${fmtP}`, () => { const d = makeDrawing("hline", { price }, null, D.tf); D.onChange([...D.items, d]); D.setSel(d.id); }],
      price > 0 && [`Chép giá ${fmtP}`, () => { navigator.clipboard?.writeText(String(Number(price.toFixed(precision)))).then(() => setNote({ text: `Đã chép ${fmtP}`, ok: true }), () => {}); }],
      ["Căn lại biểu đồ", () => api.current?.refit?.()],
      ["Chỉ báo…", () => setPrefOpen(true)],
      [prefs.log ? "Tắt thang giá log" : "Thang giá log", () => savePrefs({ log: !prefs.log })],
      (prefs.ind.length > 0 || prefs.rsi || prefs.macd) && ["Gỡ hết chỉ báo", () => savePrefs({ ind: [], rsi: false, macd: false })],
      ["Lưu ảnh biểu đồ", saveImage],
    ].filter(Boolean);
  };

  // Hình vẽ của coin này → lớp vẽ; đang chọn công cụ → khoá kéo nến cho khỏi lệch khi bấm
  const dItems = draw?.items, dSel = draw?.sel, dHidden = !!draw?.hidden, dTool = draw?.tool || "cursor", dAlerted = draw?.alerted;
  useEffect(() => {
    const a = api.current; if (!a?.layer) return;
    a.layer.sel = dSel; a.layer.alerted = dAlerted || NO_SET; a.layer.set(dHidden ? [] : dItems || [], candles);
  }, [dItems, dSel, dHidden, candles, dAlerted]);
  useEffect(() => {
    const a = api.current; if (!a?.lock) return;
    a.lock(dTool !== "cursor" && !dHidden);
    if (dTool === "cursor") a.cancel?.();
  }, [dTool, dHidden, pan]);
  const saveText = (v) => {
    const D = drawRef.current; if (!edit || !D) { setEdit(null); return; }
    const d = D.items.find((x) => x.id === edit.id);
    if (d) {
      const text = String(v ?? "").trim().slice(0, 80);
      if (d.type === "text" && !text) D.onChange(D.items.filter((x) => x.id !== d.id)); // ghi chú trống → bỏ
      else if (text !== (d.text || "")) D.onChange(D.items.map((x) => (x.id === d.id ? { ...x, text } : x)));
    }
    setEdit(null);
  };

  const m20 = tags ? modeOf(tags, "ema20", compact) : "line", m50 = tags ? modeOf(tags, "ema50", compact) : "line", mSmc = tags ? modeOf(tags, "smc", compact) : "full";
  useEffect(() => {
    const a = api.current; if (!a || !candles.length) return;
    const T = (t) => t + VN, first = candles[0].time, last = candles[candles.length - 1].time;
    const put = feed.current;
    // applyOptions khiến thư viện tính lại cả biểu đồ → chỉ gọi khi lựa chọn đổi, không gọi theo từng nhịp giá
    const isLine = prefs.style === "line", optSig = `${precision}|${prefs.style}|${m20}|${m50}`;
    if (a.optSig !== optSig) {
      a.optSig = optSig;
      const clear = "rgba(0,0,0,0)";
      a.candle.applyOptions({ priceFormat: priceFormat(precision) });
      for (const s of [a.l20, a.l50, a.cl]) s.applyOptions({ priceFormat: priceFormat(precision) }); // số kiểu Việt (83.003,06) như phần còn lại của app
      a.chart.applyOptions({ localization: { locale: "vi-VN" } });
      // Kiểu nến: Heikin Ashi chỉ đổi cách VẼ; "Đường" giữ chuỗi nến nhưng tô trong suốt (mốc, đường giá, hình vẽ vẫn bám chuỗi nến)
      a.candle.applyOptions(isLine ? { upColor: clear, downColor: clear, wickUpColor: clear, wickDownColor: clear } : { upColor: "#10b981", downColor: "#f43f5e", wickUpColor: "#10b981", wickDownColor: "#f43f5e" });
      a.cl.applyOptions({ visible: isLine });
      a.l20.applyOptions({ visible: m20 !== "off", lastValueVisible: m20 === "full" });
      a.l50.applyOptions({ visible: m50 !== "off", lastValueVisible: m50 === "full" });
    }
    const bars = prefs.style === "ha" ? heikinAshi(candles) : candles;
    const ts0 = a.chart.timeScale(), r0 = ts0.getVisibleLogicalRange(), pf = a.prevFirst; // 14/12: vừa ghép nến cũ vào đầu → giữ nguyên chỗ đang xem
    put(a.candle, bars.map(({ time, open, high, low, close }) => ({ time: T(time), open, high, low, close })));
    put(a.cl, isLine ? candles.map((c) => ({ time: T(c.time), value: c.close })) : []);
    put(a.vol, candles.map((c) => ({ time: T(c.time), value: c.volume, color: (flow?.delta ? (c.buy || 0) >= (c.sell || 0) : c.close >= c.open) ? `rgba(16,185,129,${flow?.delta ? 0.6 : 0.35})` : `rgba(244,63,94,${flow?.delta ? 0.6 : 0.35})` })));
    put(a.l20, e20.map((p) => ({ time: T(p.time), value: p.value }))); put(a.l50, e50.map((p) => ({ time: T(p.time), value: p.value })));
    // 03/12: điện thoại chỉ vẽ mũi tên, bỏ chữ "Đảo chiều/Tiếp diễn" (chữ chồng lên nến, khó nhìn); bấm Giải thích để xem nghĩa
    a.setMarks = () => {
    const m = [
      ...(mSmc === "off" ? [] : events.map((ev) => ({ time: ev.time, position: ev.dir === "up" ? "belowBar" : "aboveBar", color: ev.dir === "up" ? "#10b981" : "#f43f5e", shape: ev.dir === "up" ? "arrowUp" : "arrowDown", text: mSmc === "full" && !phone && !a.tight ? (ev.kind === "BOS" ? "Tiếp diễn" : ev.kind === "CHoCH" ? "Đảo chiều" : ev.kind) : "" }))),
      ...(marks || []), ...(flow?.marks || []),
    ].filter((x) => x.time >= first && x.time <= last).map((x) => ({ ...x, time: T(x.time) })).sort((x, y) => x.time - y.time);
    const mSig = JSON.stringify(m);
    if (a.mSig !== mSig) { a.mSig = mSig; a.markers.setMarkers(m); }
    };
    a.setMarks();
    paintLegend(); a.tickClock?.();
    a.prevFirst = first;
    const added = fitted.current === fitKey && pf != null && first < pf ? candles.findIndex((c) => c.time >= pf) : -1;
    if (added > 0 && r0) ts0.setVisibleLogicalRange({ from: r0.from + added, to: r0.to + added });
    else if (fitted.current !== fitKey) { // đổi coin/khung → zoom ~120 nến gần nhất
      fitted.current = fitKey;
      a.chart.timeScale().applyOptions({ minBarSpacing: 0.5 });
      a.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - (compact ? 90 : 120)), to: candles.length + 6 });
    } else if (follow) { // tua lại nến: đang xem sát mép phải → cuộn theo nến mới (đang kéo xem nến cũ thì để yên)
      const ts = a.chart.timeScale(), r = ts.getVisibleLogicalRange();
      if (r && r.to < candles.length + 2 && r.to > candles.length - 12) ts.setVisibleLogicalRange({ from: r.from + (candles.length + 6 - r.to), to: candles.length + 6 });
    }
  }, [candles, e20, e50, events, marks, precision, fitKey, m20, m50, mSmc, compact, flow?.marks, flow?.delta, follow, prefs.style, phone, paintLegend]);
  // So sánh mã: trục giá đổi sang % (tính từ nến đầu đang thấy); bỏ so sánh thì trả lại thang thường / log
  const comparing = !!compare;
  useEffect(() => { api.current?.chart.priceScale("right").applyOptions({ mode: comparing ? PriceScaleMode.Percentage : prefs.log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal }); }, [prefs.log, comparing]);
  useEffect(() => {
    const a = api.current; if (!a) return;
    if (!compare?.candles?.length || !candles.length) { if (a.cmp) { a.chart.removeSeries(a.cmp); a.cmp = null; } return; }
    if (!a.cmp) a.cmp = a.chart.addSeries(LineSeries, { color: COMPARE_COLOR, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, crosshairMarkerVisible: true });
    feed.current(a.cmp, alignTo(candles, compare.candles).map((p) => ({ ...p, time: p.time + VN })));
  }, [comparing, compare?.candles, candles]);

  // Tầng phụ dòng tiền: CVD (tầng 2) + OI (tầng 3) — dựng lại khi bật/tắt, cập nhật dữ liệu khi có nến mới
  // 28/11: + RSI, MACD (bật ở nút "Chỉ báo"); kéo vạch giữa 2 tầng để đổi cao
  const hasCvd = !!flow?.cvd, hasOi = !!flow?.oi, hasRsi = !!prefs.rsi, hasMacd = !!prefs.macd;
  // Chỉ báo tự chọn; ô lưới nhỏ chỉ vẽ đường đè lên nến cho khỏi chật
  const inds = useMemo(() => (compact ? prefs.ind.filter((x) => !IND[x.id].pane) : prefs.ind), [prefs.ind, compact]);
  const indKey = inds.map((x) => `${x.u}${x.color}`).join("|");
  const indsRef = useRef(inds); indsRef.current = inds;
  useEffect(() => {
    const a = api.current; if (!a) return;
    for (const k of ["cvdS", "oiS", "rsiS", "macdH", "macdL", "macdG"]) if (a[k]) { a.chart.removeSeries(a[k]); a[k] = null; }
    removeIndicatorSeries(a.chart, a.ind); a.ind = [];
    for (let i = a.chart.panes().length - 1; i >= 1; i--) a.chart.removePane(i);
    let pane = 1;
    const sub = (color, title) => { const s = a.chart.addSeries(LineSeries, { color, lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "volume" } }, pane++); nameSeries(s, title, color); return s; };
    if (hasCvd) a.cvdS = sub("#0ea5e9", "Mua−bán cộng dồn");
    if (hasOi) a.oiS = sub("#a855f7", "Tiền lệnh mở $");
    if (hasRsi) {
      a.rsiS = a.chart.addSeries(LineSeries, { color: "#8b5cf6", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: { type: "price", precision: 1, minMove: 0.1 }, autoscaleInfoProvider: () => ({ priceRange: { minValue: 0, maxValue: 100 } }) }, pane++);
      a.rsiName = nameSeries(a.rsiS, `RSI ${prefsRef.current.rsiN}`, "#8b5cf6");
      for (const v of [70, 30]) a.rsiS.createPriceLine({ price: v, color: v === 70 ? "#f43f5e" : "#10b981", lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" });
    }
    if (hasMacd) {
      const q = pane++, pf = { type: "custom", minMove: 0.0001, formatter: (v) => vnNum(v, { maximumFractionDigits: Math.abs(v) >= 100 ? 1 : 4 }) };
      a.macdH = a.chart.addSeries(HistogramSeries, { priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, q);
      a.macdL = a.chart.addSeries(LineSeries, { color: "#2563eb", lineWidth: 2, priceLineVisible: false, lastValueVisible: true, priceFormat: pf }, q);
      nameSeries(a.macdL, "MACD", "#2563eb");
      a.macdG = a.chart.addSeries(LineSeries, { color: "#f59e0b", lineWidth: 1, priceLineVisible: false, lastValueVisible: false, priceFormat: pf }, q);
    }
    a.ind = addIndicatorSeries(a.chart, indsRef.current, pane).items;
    const P = a.chart.panes(); P[0]?.setStretchFactor(P.length > 1 ? 2 + P.length : 1); for (let i = 1; i < P.length; i++) P[i].setStretchFactor(1);
  }, [hasCvd, hasOi, hasRsi, hasMacd, indKey]);
  useEffect(() => {
    const a = api.current; if (!a || !candles.length) return;
    a.ahead = Math.max(0, ...inds.map((x) => (x.id === "ichi" ? x.p.d : 0))); // mây vẽ trước: "Căn chart" chừa chỗ
    feedIndicators(a.ind, inds, candles, feed.current, (t) => t + VN, precision);
    paintInd();
  }, [candles, inds, indKey, hasCvd, hasOi, hasRsi, hasMacd, precision, paintInd]);
  useEffect(() => {
    const a = api.current; if (!a || !candles.length) return;
    const T = (t) => t + VN, cl = candles.map((c) => c.close);
    const ser = (arr) => arr.map((v, i) => (v == null ? { time: T(candles[i].time) } : { time: T(candles[i].time), value: v })); // điểm chưa đủ dữ liệu = khoảng trống
    const put = feed.current;
    if (a.rsiS) { put(a.rsiS, ser(rsiOf(cl, prefs.rsiN))); a.rsiName?.set(`RSI ${prefs.rsiN}`); }
    if (a.macdL) {
      const m = macdOf(cl, prefs.macdF, prefs.macdS, prefs.macdSig);
      put(a.macdL, ser(m.line)); put(a.macdG, ser(m.signal));
      put(a.macdH, m.hist.map((v, i) => (v == null ? { time: T(candles[i].time) } : { time: T(candles[i].time), value: v, color: v >= 0 ? "rgba(16,185,129,0.55)" : "rgba(244,63,94,0.55)" })));
    }
  }, [candles, hasRsi, hasMacd, prefs.rsiN, prefs.macdF, prefs.macdS, prefs.macdSig]);
  useEffect(() => {
    const a = api.current; if (!a) return;
    const T = (t) => t + VN, first = candles[0]?.time ?? 0;
    const put = feed.current;
    if (a.cvdS && flow?.cvd) put(a.cvdS, flow.cvd.map((p) => ({ time: T(p.time), value: p.value })));
    if (a.oiS && flow?.oi) { const sec = candles.length > 1 ? candles[1].time - candles[0].time : 0; const m = new Map(); for (const p of flow.oi) if (p.time >= first - sec) m.set(sec ? Math.floor(p.time / sec) * sec : p.time, p.value); put(a.oiS, [...m].sort((x, y) => x[0] - y[0]).map(([t, v]) => ({ time: T(t), value: v }))); }
  }, [flow?.cvd, flow?.oi, hasCvd, hasOi, candles]);

  // Chỉ vẽ lại khi NỘI DUNG đường đổi (08/11: nến chạy realtime làm mảng `lines` đổi tham chiếu mỗi giây → đường Vào/SL/TP nhấp nháy)
  const linesSig = JSON.stringify(lines);
  useEffect(() => {
    const a = api.current; if (!a) return;
    a.lines.forEach((pl) => a.candle.removePriceLine(pl));
    a.lines = lines.map((ln) => a.candle.createPriceLine({ price: ln.price, color: ln.color, lineWidth: ln.width || 1, lineStyle: ln.style ?? 2, axisLabelVisible: ln.axis !== false, title: "" }));
    a.titles.set(phone ? [] : lines.filter((ln) => ln.axis !== false && ln.title).map((ln) => ({ price: ln.price, color: ln.color, title: ln.title })));
  }, [linesSig, phone]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nút của biểu đồ không bao giờ đè lên nến: nằm trên thanh của trang (toolsEl), không có thanh thì ở hàng ngay dưới biểu đồ
  const inBar = !!toolsEl;
  const slimBar = lean && inBar; // trang Thị trường khi thanh hẹp (điện thoại, cửa sổ dưới ~1400px): EMA + căn lại nằm trong nút "⋯" của trang
  const wide = inBar ? "hidden min-[1900px]:inline" : "hidden sm:inline";
  const tools = (
    <div className={inBar ? "flex items-center gap-1" : resizeKey || footer ? "flex shrink-0 items-center gap-1" : "flex items-center justify-end gap-1 pt-1 max-sm:px-3"}>
      {/* đang phủ màn hình thì luôn kéo tự do → không bày nút bấm không tác dụng */}
      {!panDefault && <button type="button" onClick={togglePan} aria-pressed={pan} title={pan ? "Đang kéo tự do: 1 ngón kéo chart cả ngang lẫn dọc (không cuộn trang). Bấm để tắt" : "Bật kéo tự do: 1 ngón kéo chart cả ngang lẫn dọc như TradingView (đang tắt: vuốt dọc = cuộn trang)"} aria-label="Cuộn hay kéo tự do trên biểu đồ"
        className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-bold shadow-sm sm:hidden ${pan ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white/90 text-slate-500"}`}>
        <Hand size={12} />{!slimBar && (pan ? "Kéo" : "Cuộn")}
      </button>}
      {onEma && !slimBar && (
        <button type="button" onClick={onEma} aria-pressed={!emaOff(tags)} title={emaOff(tags) ? "Đang ẩn 2 đường trung bình (EMA 20/50). Bấm để hiện" : "Bấm để ẩn 2 đường trung bình (EMA 20/50)"} aria-label="Ẩn hiện đường EMA"
          className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-bold shadow-sm ${emaOff(tags) ? "border-dashed border-slate-300 bg-white/90 text-slate-400 line-through" : "border-slate-200 bg-white/90 text-slate-600 hover:text-indigo-600"}`}>
          <Spline size={12} />{!tight && "EMA"}
        </button>
      )}
      <div className="relative">
        <button type="button" onClick={() => setPrefOpen((v) => !v)} aria-expanded={prefOpen} title="Chỉ báo, thang log, kiểu nến" aria-label="Chỉ báo và kiểu biểu đồ"
          className={`flex items-center gap-1 rounded-md border px-1.5 py-1 text-[10.5px] font-bold shadow-sm ${prefOpen || prefs.rsi || prefs.macd || prefs.ind.length || prefs.log || prefs.style !== "candle" ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white/90 text-slate-500 hover:text-indigo-600"}`}>
          <SlidersHorizontal size={12} /><span className={wide}>Chỉ báo</span>{prefs.ind.length + !!prefs.rsi + !!prefs.macd > 0 && <span className="tabular-nums">{prefs.ind.length + !!prefs.rsi + !!prefs.macd}</span>}
        </button>
        {prefOpen && <ChartPrefsPop prefs={prefs} down={inBar} phone={phone} onClose={() => setPrefOpen(false)} />}
      </div>
      {!slimBar && <button type="button" onClick={() => api.current?.refit?.()} title="Căn lại biểu đồ: giá tự co giãn vừa nến, về các nến gần nhất (hoặc bấm đúp vào trục giá)" aria-label="Căn lại biểu đồ"
        className="flex items-center gap-1 rounded-md border border-slate-200 bg-white/90 px-1.5 py-1 text-[10.5px] font-bold text-slate-500 shadow-sm hover:text-indigo-600">
        <Focus size={12} /><span className={wide}>Căn chart</span>
      </button>}
    </div>
  );

  return (
    <div className={wrapClass}>
      <div ref={box} className={className} style={hUser ? { height: hUser, minHeight: 0 } : undefined} />
      <button ref={latest} hidden type="button" onClick={() => api.current?.chart.timeScale().scrollToRealTime()} title="Về nến mới nhất (End)" aria-label="Về nến mới nhất"
        className={`absolute right-20 z-10 grid h-7 w-7 place-items-center rounded-full border border-slate-200 bg-white/95 text-slate-500 shadow hover:text-indigo-600 ${resizeKey || footer ? "bottom-14" : "bottom-9"}`}><ChevronsRight size={15} /></button>
      {hideTools ? null : inBar ? createPortal(tools, toolsEl) : !(resizeKey || footer) && tools}
      {(resizeKey || footer) && (
        <div className="flex h-6 items-center gap-1">
          {footer}
          {!inBar && !hideTools && !footer && <span className="order-last">{tools}</span>}
          {!inBar && !hideTools && footer && tools}
          {resizeKey && (
            <div role="separator" aria-orientation="horizontal" aria-label="Kéo để đổi chiều cao biểu đồ" title="Kéo lên / xuống để đổi chiều cao biểu đồ · bấm đúp về mặc định"
              onPointerDown={startResize} onDoubleClick={resetH}
              className={`group flex h-6 cursor-ns-resize touch-none select-none items-center justify-center gap-1.5 text-slate-300 hover:text-indigo-500 ${footer ? "w-9 shrink-0 max-sm:hidden land:hidden" : "flex-1"}`}>
              <GripHorizontal size={16} />{!footer && <span className="text-[10px] font-bold opacity-0 group-hover:opacity-100 max-sm:opacity-100">{hUser ? `${hUser}px · bấm đúp về mặc định` : "kéo để đổi chiều cao"}</span>}
            </div>
          )}
        </div>
      )}
      {menu && <ChartMenu at={menu} host={box} items={menuItems()} onClose={() => setMenu(null)} />}
      {note && <div role="status" className={`pointer-events-none absolute left-1/2 z-20 w-max max-w-[calc(100%-1rem)] -translate-x-1/2 rounded-lg px-2.5 py-1 text-center text-[11.5px] font-bold shadow ${selD ? "bottom-16" : "top-2"} ${note.ok === false ? "bg-rose-600 text-white" : "bg-amber-500 text-white"}`}>{note.text}</div>}
      <div className="pointer-events-none absolute left-1.5 top-1.5 z-10 flex flex-col items-start gap-1 text-[10.5px] font-bold tabular-nums max-sm:max-w-[calc(100%-5.75rem)] sm:max-w-[calc(100%-6rem)]">
        <div ref={legend} hidden data-testid="ohlc" style={{ contain: "content" }} className="flex flex-wrap gap-x-2 rounded bg-white/85 px-1.5 py-0.5 text-slate-500">
          {[["o", "Mở"], ["h", "Cao"], ["l", "Thấp"], ["c", "Đóng"]].map(([k, l]) => <span key={k}>{l} <span data-k={k} /></span>)}
          <span data-k="p" />
        </div>
        {compare && (
          <div data-testid="compare-chip" className="pointer-events-auto flex items-center gap-1.5 rounded bg-white/85 py-0.5 pl-1.5 pr-0.5 text-slate-600">
            <span className="h-2 w-2 rounded-full" style={{ background: COMPARE_COLOR }} />
            {compare.err ? <span className="text-rose-600">{compare.sym}: {compare.err}</span> : <span>So với {compare.sym}{compare.candles.length ? "" : " · đang tải…"}</span>}
            <button type="button" onClick={compare.onClose} aria-label={`Bỏ so sánh ${compare.sym}`} title="Bỏ so sánh" className="grid h-5 w-5 place-items-center rounded text-slate-400 hover:bg-slate-100 hover:text-rose-600"><X size={12} /></button>
          </div>
        )}
        {selD && <DrawFloatBar key={selD.id} d={selD} draw={draw} candles={candles} onLine={toggleLine} />}
        {!compact && inds.length > 0 && <IndLegend boxRef={indBox} inds={inds} phone={phone} onOpen={() => setPrefOpen(true)} />}
        {flow?.badge && <div className="flex flex-wrap gap-1">{flow.badge}</div>}
      </div>
      {edit && (
        <input autoFocus defaultValue={edit.value} maxLength={80} placeholder="Gõ ghi chú rồi Enter"
          onKeyDown={(e) => { if (e.key === "Enter") saveText(e.currentTarget.value); else if (e.key === "Escape") { e.stopPropagation(); saveText(edit.value); } }}
          onBlur={(e) => saveText(e.currentTarget.value)}
          style={{ left: Math.max(4, Math.min(edit.x, (box.current?.clientWidth || 300) - 190)), top: Math.max(4, edit.y - 30) }}
          className="absolute z-20 w-44 rounded-md border border-indigo-300 bg-white px-2 py-1 text-[12px] text-slate-800 shadow outline-none" />
      )}
    </div>
  );
}

// Menu chuột phải: đặt trong body để không bị khung cắt; tự lật vào trong khi sát mép
function ChartMenu({ at, host, items, onClose }) {
  const ref = useRef(null);
  const [pos, setPos] = useState(() => { const r = host.current?.getBoundingClientRect(); return { left: (r?.left || 0) + at.x, top: (r?.top || 0) + at.y }; });
  useLayoutEffect(() => {
    const el = ref.current, r = host.current?.getBoundingClientRect(); if (!el || !r) return;
    setPos({ left: Math.max(8, Math.min(window.innerWidth - el.offsetWidth - 8, r.left + at.x)), top: Math.max(8, Math.min(window.innerHeight - el.offsetHeight - 8, r.top + at.y)) });
  }, [at, host]);
  useEffect(() => {
    const out = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    const t = setTimeout(() => window.addEventListener("pointerdown", out), 0);
    window.addEventListener("keydown", esc); window.addEventListener("scroll", onClose, true); window.addEventListener("resize", onClose);
    ref.current?.querySelector("button")?.focus({ preventScroll: true });
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", out); window.removeEventListener("keydown", esc); window.removeEventListener("scroll", onClose, true); window.removeEventListener("resize", onClose); };
  }, [onClose]);
  const move = (e) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault(); e.stopPropagation();
    const list = [...ref.current.querySelectorAll("button")], i = list.indexOf(document.activeElement);
    list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return createPortal(
    <div ref={ref} role="menu" aria-label="Thao tác trên biểu đồ" onKeyDown={move} onContextMenu={(e) => e.preventDefault()} style={pos} className="pop-solid fixed z-[120] min-w-[220px] rounded-xl border border-slate-200 bg-white p-1 text-[12.5px] font-semibold text-slate-700 shadow-2xl">
      {items.map(([label, run]) => <button key={label} type="button" role="menuitem" onClick={() => { onClose(); run(); }} className="block w-full rounded-md px-2.5 py-1.5 text-left hover:bg-slate-100 focus:bg-slate-100 focus:outline-none">{label}</button>)}
    </div>, document.body);
}

// Ô số trong hộp "Chỉ báo": gõ xong (Enter / rời ô) mới ép về khoảng hợp lệ — ép từng phím thì không gõ nổi "12"
function NumBox({ v, onSet, label }) {
  const [d, setD] = useState(null);
  const commit = () => { if (d != null) { onSet(d); setD(null); } };
  return <input inputMode="numeric" value={d ?? v} aria-label={label} title={label} onChange={(e) => setD(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") commit(); }}
    className="w-10 rounded-md border border-slate-200 bg-white px-1 py-0.5 text-right tabular-nums text-slate-700" />;
}
// Hộp "Chỉ báo" (28/11): RSI / MACD tầng riêng, thang log, kiểu nến — áp cho mọi biểu đồ trên máy này
function ChartPrefsPop({ prefs, onClose, down = false, phone = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const out = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    const esc = (e) => { if (e.key === "Escape") onClose(); };
    const t = setTimeout(() => window.addEventListener("pointerdown", out), 0);
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", out); window.removeEventListener("keydown", esc); };
  }, [onClose]);
  const row = "flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50";
  // Điện thoại: tấm trượt từ đáy (đặt thẳng vào body để không bị khung biểu đồ cắt); máy tính: hộp xổ cạnh nút
  const box = (
    <div ref={ref} role="dialog" aria-label="Chỉ báo và kiểu biểu đồ" className={`pop-solid overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white p-2 text-[12px] font-semibold text-slate-700 shadow-2xl ${phone ? "fixed inset-x-2 bottom-[4.5rem] z-[95] max-h-[70dvh]" : `absolute right-0 z-30 w-72 ${down ? "top-full mt-1.5 max-h-[min(78dvh,640px)]" : "bottom-full mb-1.5 max-h-[min(60dvh,460px)]"}`}`}>
      <div className="px-2 pb-1 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400">Chỉ báo tầng riêng</div>
      <label className={row}>
        <input type="checkbox" checked={prefs.rsi} onChange={(e) => savePrefs({ rsi: e.target.checked })} className="accent-indigo-600" />
        <span className="flex-1" title="Trên 70 = quá mua, dưới 30 = quá bán">RSI <span className="font-normal text-slate-400">· mốc 70 / 30</span></span>
        <NumBox v={prefs.rsiN} onSet={(v) => savePrefs({ rsiN: v })} label="Số nến RSI" />
      </label>
      <label className={row}>
        <input type="checkbox" checked={prefs.macd} onChange={(e) => savePrefs({ macd: e.target.checked })} className="accent-indigo-600" />
        <span className="flex-1">MACD</span>
        {[["macdF", "MACD: đường nhanh"], ["macdS", "MACD: đường chậm"], ["macdSig", "MACD: đường tín hiệu"]].map(([k, l]) => <NumBox key={k} v={prefs[k]} onSet={(v) => savePrefs({ [k]: v })} label={l} />)}
      </label>
      <div className="mt-1 border-t border-slate-100 px-2 pb-1 pt-2 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400">Kiểu biểu đồ</div>
      <div className="flex gap-1 px-2" role="radiogroup" aria-label="Kiểu nến">
        {STYLES.map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={prefs.style === k} onClick={() => savePrefs({ style: k })}
            className={`flex-1 whitespace-nowrap rounded-md px-1.5 py-1 text-[11.5px] font-bold ${prefs.style === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>{l}</button>
        ))}
      </div>
      <label className={`${row} mt-1`}>
        <input type="checkbox" checked={prefs.log} onChange={(e) => savePrefs({ log: e.target.checked })} className="accent-indigo-600" />
        <span className="flex-1">Thang giá log <span className="font-normal text-slate-400">· hợp khung 1D / 1W</span></span>
      </label>
      <IndicatorPicker prefs={prefs} />
    </div>
  );
  return phone ? createPortal(box, document.body) : box;
}

// Chú giải chỉ báo ở góc biểu đồ: tên + số tại nến đang rê, bấm × để gỡ. Điện thoại gom thành 1 nút cho khỏi che nến.
function IndLegend({ boxRef, inds, phone, onOpen }) {
  const [fold, setFold] = useState(false);
  const chip = "pointer-events-auto flex items-center gap-1 rounded bg-white/85 px-1.5 py-0.5 text-slate-600";
  const drop = (u) => savePrefs({ ind: inds.filter((x) => x.u !== u) });
  if (phone) return <div ref={boxRef}><button type="button" onClick={onOpen} className={chip}><Spline size={11} /> {inds.length} chỉ báo</button></div>;
  return (
    <div ref={boxRef} className="flex flex-col items-start gap-px" aria-label="Chỉ báo đang bật">
      {!fold && inds.map((x) => (
        <div key={x.u} className={`${chip} group`}>
          <span className="h-2 w-2 rounded-full" style={{ background: x.color }} />
          <button type="button" onClick={onOpen} title="Chỉnh tham số">{indLabel(x)}</button>
          <span data-ind={x.u} className="font-semibold tabular-nums" style={{ color: x.color }} />
          <button type="button" onClick={() => drop(x.u)} aria-label={`Ẩn ${indLabel(x)} khỏi biểu đồ`} title="Gỡ" className="text-slate-400 opacity-0 hover:text-rose-600 focus:opacity-100 group-hover:opacity-100">×</button>
        </div>
      ))}
      {inds.length > 2 && <button type="button" onClick={() => setFold((f) => !f)} className={chip} aria-expanded={!fold}>{fold ? `▸ ${inds.length} chỉ báo` : "▴ thu gọn"}</button>}
    </div>
  );
}

// Thanh công cụ vẽ (chỉ chủ): chọn công cụ (18 loại, kiểu TradingView), chỉnh hình đang chọn (màu, độ dày, nét, khoá, nhân bản, xoá),
// hoàn tác, ẩn tất cả, xoá hết của mã. 27/11: thêm 13 công cụ + chỉnh kiểu nét.
const FAVS = ["cursor", "trend", "hline", "rect", "fib", "alert"]; // điện thoại: 6 công cụ hay dùng + nút mở đủ bộ
const TOOL = Object.fromEntries(TOOLS.map((t) => [t[0], t]));
const MAG_NEXT = { off: "weak", weak: "strong", strong: "off" };
export function DrawBar({ tool, setTool, sel, setSel, hidden, setHidden, items, onChange, sym, onUndo, canUndo, scale, vertical = false, alerted = NO_SET, onLineAlert }) {
  const d = items.find((x) => x.id === sel);
  const patch = (o) => onChange(items.map((x) => (x.id === sel ? { ...x, ...o } : x)));
  const narrow = usePhone(), land = useShortLand(), phone = narrow || land;
  const [open, setOpen] = useState(null); // nhóm đang mở: { key, top } (cột dọc) hoặc "all" (điện thoại)
  const [last, setLast] = useState(() => ls.get("qws_draw_last", {})); // công cụ dùng gần nhất của mỗi nhóm
  const [mag, setMag] = useState(getMagnet);
  const wrap = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const out = (e) => { if (!e.target.closest?.("[data-toolmenu]")) setOpen(null); };
    const esc = (e) => { if (e.key === "Escape") setOpen(null); };
    const t = setTimeout(() => window.addEventListener("pointerdown", out), 0);
    window.addEventListener("keydown", esc);
    return () => { clearTimeout(t); window.removeEventListener("pointerdown", out); window.removeEventListener("keydown", esc); };
  }, [open]);
  const clearAll = async () => {
    if (items.length && await ask(`Xoá hết ${items.length} hình vẽ của ${sym}?`, { ok: "Xoá hết", danger: true })) { onChange([]); setSel(null); }
  };
  const btn = "flex shrink-0 items-center justify-center rounded-md p-1";
  const hint = tool === "cursor" ? null : HINT[tool] || HINT[clicksOf(tool)];
  const choose = (k) => {
    setTool(k); setOpen(null);
    if (hidden && k !== "cursor") setHidden(false);
    const g = TOOL_GROUPS.find((x) => x[2].includes(k));
    if (g) setLast((l) => { const n = { ...l, [g[0]]: k }; ls.set("qws_draw_last", n); return n; });
  };
  const toolBtn = (k, size) => {
    const [, label, keys] = TOOL[k];
    return (
      <button key={k} type="button" onClick={() => choose(tool === k && k !== "cursor" ? "cursor" : k)} title={`${label}${keys ? ` (${keys})` : ""}`} aria-label={label} aria-pressed={tool === k}
        className={`${btn} ${size} ${tool === k ? "bg-white text-indigo-600 shadow" : "text-slate-500 hover:bg-white/60 hover:text-slate-800"}`}>
        <DrawIcon k={k} />
      </button>
    );
  };
  const row = (k) => (
    <button key={k} type="button" role="menuitemradio" aria-checked={tool === k} onClick={() => choose(k)}
      className={`flex w-full items-center gap-2 rounded-md px-2 py-1 text-left font-semibold hover:bg-slate-100 ${tool === k ? "bg-indigo-50 text-indigo-600" : "text-slate-600"}`}>
      <DrawIcon k={k} /><span className="min-w-0 flex-1 truncate">{TOOL[k][1]}</span>{TOOL[k][2] && <span className="text-[10px] font-normal text-slate-400">{TOOL[k][2]}</span>}
    </button>
  );
  const magLabel = MAGNETS.find(([k]) => k === mag)?.[1];
  const magBtn = (size) => (
    <button type="button" onClick={() => setMag(setMagnet(MAG_NEXT[mag]))} title={`${magLabel}. Bấm để đổi`} aria-label={magLabel} aria-pressed={mag !== "off"}
      className={`${btn} ${size} relative ${mag === "off" ? "text-slate-400" : "bg-white text-indigo-600 shadow"}`}>
      <Magnet size={14} />{mag === "strong" && <span className="absolute bottom-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-indigo-600" />}
    </button>
  );
  const editor = d && !phone && (
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 px-1.5 py-0.5">
          {COLORS.map((c) => <button key={c} onClick={() => patch({ color: c })} aria-label={`Màu ${c}`} className={`h-3.5 w-3.5 rounded-full ring-offset-1 ${d.color === c ? "ring-2 ring-indigo-400" : ""}`} style={{ background: c }} />)}
          {!NO_LINE.has(d.type) && (<>
            <span className="mx-0.5 h-4 w-px bg-slate-300" />
            {WIDTHS.map((w) => <button key={w} onClick={() => patch({ w })} title={`Độ dày ${w}`} aria-label={`Độ dày ${w}`} aria-pressed={(d.w || 1) === w} className={`${btn} h-6 w-6 ${(d.w || 1) === w ? "bg-white shadow" : ""}`}><span className="block w-3.5 rounded-full bg-slate-600" style={{ height: w + 0.5 }} /></button>)}
            {DASHES.map(([k, label]) => <button key={k} onClick={() => patch({ dash: k })} title={label} aria-label={label} aria-pressed={(d.dash || "solid") === k} className={`${btn} h-6 w-6 text-slate-600 ${(d.dash || "solid") === k ? "bg-white shadow" : ""}`}><DashIcon kind={k} /></button>)}
          </>)}
          <span className="mx-0.5 h-4 w-px bg-slate-300" />
          <button onClick={() => patch({ lock: !d.lock })} title={d.lock ? "Đang khoá (không kéo lệch được). Bấm để mở khoá" : "Khoá hình (tránh kéo lệch)"} aria-label={d.lock ? "Mở khoá" : "Khoá"} aria-pressed={!!d.lock} className={`${btn} h-6 w-6 ${d.lock ? "text-amber-600" : "text-slate-500"} hover:text-slate-800`}>{d.lock ? <Lock size={13} /> : <Unlock size={13} />}</button>
          {onLineAlert && ALERTABLE[d.type] && <button onClick={() => onLineAlert(d)} title={alerted.has(d.id) ? "Đang cảnh báo theo đường này. Bấm để tắt" : "Cảnh báo khi giá chạm đường này"} aria-label={alerted.has(d.id) ? "Tắt cảnh báo đường này" : "Cảnh báo khi giá chạm đường này"} aria-pressed={alerted.has(d.id)} className={`${btn} h-6 w-6 ${alerted.has(d.id) ? "bg-amber-500 text-white" : "text-slate-500 hover:text-amber-600"}`}><Bell size={13} /></button>}
          <button onClick={() => { const c = cloneDrawing(d, scale); onChange([...items, c]); setSel(c.id); }} title="Nhân bản" aria-label="Nhân bản" className={`${btn} h-6 w-6 text-slate-500 hover:text-slate-800`}><Copy size={13} /></button>
          <button onClick={() => { onChange(items.filter((x) => x.id !== sel)); setSel(null); }} title="Xoá hình đang chọn (phím Delete)" aria-label="Xoá hình đang chọn" className={`${btn} h-6 w-6 text-slate-500 hover:text-rose-600`}><Trash2 size={13} /></button>
        </div>
  );
  const hintText = hint ? `${TOOL[tool]?.[1]}: ${hint} · Esc huỷ` : null;
  const undoBtn = <button onClick={onUndo} disabled={!canUndo} title="Hoàn tác (Ctrl+Z)" aria-label="Hoàn tác" className={`${btn} ${vertical ? "h-[28px]" : "h-7"} w-7 text-slate-500 hover:text-slate-800 disabled:opacity-30`}><Undo2 size={14} /></button>;
  const eyeTitle = hidden ? `Hiện ${items.length} hình vẽ` : `Ẩn ${items.length} hình vẽ`;
  const menuBox = "pop-solid z-40 rounded-xl border border-slate-200 bg-white p-1.5 text-[12px] shadow-2xl";
  // Cột dọc bên trái biểu đồ (máy tính, kiểu TradingView): mỗi nhóm 1 nút + mũi nhỏ mở đủ loại; sửa hình / hướng dẫn nổi cạnh cột
  if (vertical) {
    const openGroup = (key, e) => { const top = e.currentTarget.getBoundingClientRect().top - wrap.current.getBoundingClientRect().top; setOpen((o) => (o?.key === key ? null : { key, top: Math.max(0, top - 6) })); };
    const group = open && TOOL_GROUPS.find((g) => g[0] === open.key);
    return (
      <div ref={wrap} className="relative w-8 shrink-0 self-stretch text-[11px] font-bold">
        <div className="no-scrollbar absolute inset-0 flex flex-col items-center gap-px overflow-y-auto rounded-lg bg-slate-100 py-0.5" role="toolbar" aria-label="Công cụ vẽ" aria-orientation="vertical">
          {toolBtn("cursor", "h-[28px] w-7")}
          {TOOL_GROUPS.map(([key, name, tools]) => {
            const k = tools.includes(tool) ? tool : tools.includes(last[key]) ? last[key] : tools[0];
            return (
              <div key={key} data-toolmenu className="relative flex shrink-0">
                {toolBtn(k, "h-[28px] w-7")}
                <button type="button" onClick={(e) => openGroup(key, e)} aria-haspopup="menu" aria-expanded={open?.key === key} aria-label={`Thêm công cụ: ${name}`} title={name}
                  className="absolute -right-0.5 bottom-0 flex h-3 w-3 items-end justify-end text-slate-400 hover:text-indigo-600"><svg width="7" height="7" viewBox="0 0 7 7" aria-hidden="true"><path d="M7 0v7H0z" fill="currentColor" /></svg></button>
              </div>
            );
          })}
          {toolBtn("alert", "h-[28px] w-7")}
          <span className="my-0.5 h-px w-5 shrink-0 bg-slate-300" />
          {magBtn("h-[28px] w-7")}
          {undoBtn}
          <button onClick={() => setHidden(!hidden)} aria-pressed={hidden} title={eyeTitle} aria-label={eyeTitle} className={`${btn} h-[28px] w-7 text-slate-500 hover:text-slate-800`}>{hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
          {items.length > 0 && <button onClick={clearAll} aria-label={`Xoá hết hình vẽ ${sym}`} title={`Xoá hết hình vẽ ${sym}`} className={`${btn} h-[28px] w-7 text-slate-400 hover:text-rose-600`}><Trash2 size={14} /></button>}
        </div>
        {group && <div data-toolmenu role="menu" aria-label={group[1]} className={`${menuBox} absolute left-full ml-1.5 w-64 land:!top-0 land:max-h-full land:overflow-y-auto`} style={{ top: open.top }}>{group[2].map(row)}</div>}
        {!group && (editor || hintText) && (
          <div className="absolute left-full top-12 z-20 ml-1.5 flex w-max max-w-[540px] flex-col items-start gap-1">
            {editor}
            {hintText && <div className="rounded-md bg-white/95 px-2 py-1 text-[10.5px] font-semibold text-slate-500 shadow">{hintText}</div>}
          </div>
        )}
      </div>
    );
  }
  const favs = phone ? [...FAVS, ...(FAVS.includes(tool) ? [] : [tool])] : TOOLS.map((t) => t[0]);
  return (
    <div className="mb-1.5 flex flex-wrap items-center gap-1 text-[11px] font-bold">
      <div className="no-scrollbar flex max-w-full overflow-x-auto rounded-lg bg-slate-100 p-0.5" role="toolbar" aria-label="Công cụ vẽ">
        {favs.map((k) => toolBtn(k, phone ? "h-8 w-8" : "h-7 w-7"))}
        {phone && <button type="button" data-toolmenu onClick={() => setOpen((o) => (o ? null : { key: "all" }))} aria-haspopup="dialog" aria-expanded={!!open} aria-label="Thêm công cụ vẽ" className={`${btn} h-8 w-8 text-slate-500`}><Pencil size={15} /></button>}
      </div>
      {magBtn("h-7 w-7")}
      {undoBtn}
      {editor}
      <button onClick={() => setHidden(!hidden)} aria-pressed={hidden} title={hidden ? "Hiện hình vẽ" : "Ẩn hình vẽ"} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-slate-500 hover:text-slate-700">{hidden ? <EyeOff size={13} /> : <Eye size={13} />}<span className="hidden sm:inline">{items.length} hình</span></button>
      {items.length > 0 && <button onClick={clearAll} aria-label={`Xoá hết hình vẽ ${sym}`} title={`Xoá hết hình vẽ ${sym}`} className="flex items-center gap-1 rounded-md px-1.5 py-1 text-slate-400 hover:text-rose-600"><Trash2 size={13} className="sm:hidden" /><span className="hidden sm:inline">Xoá hết {sym}</span></button>}
      <span className={`ml-auto text-[10.5px] font-semibold text-slate-400 ${hintText ? "max-md:ml-0 max-md:w-full" : "hidden md:inline land:hidden"}`}>
        {hintText || <><Pencil size={10} className="inline" /> bấm hình để chọn, kéo để dời · bấm đúp sửa chữ · Delete xoá · Ctrl+Z hoàn tác</>}
      </span>
      {phone && open && createPortal(
        <div data-toolmenu role="dialog" aria-label="Tất cả công cụ vẽ" className={`${menuBox} fixed inset-x-2 bottom-[4.5rem] !z-[95] max-h-[65dvh] overflow-y-auto`}>
          {TOOL_GROUPS.map(([key, name, tools]) => (
            <div key={key} role="menu" aria-label={name}>
              <div className="px-2 pb-0.5 pt-1.5 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400">{name}</div>
              <div className="grid grid-cols-2">{tools.map(row)}</div>
            </div>
          ))}
          <div className="grid grid-cols-2 border-t border-slate-100 pt-1">{["cursor", "alert"].map(row)}</div>
        </div>, document.body)}
    </div>
  );
}

// 14/12: tải thêm nến cũ khi kéo sang trái — mỗi lần 1000 nến, hết lịch sử sàn thì dừng. add(older) = ghép vào đầu chuỗi nến
export function useOlderHistory(key, sym, interval, market, candles, add) {
  const st = useRef({ key: "", busy: false, done: false });
  const cRef = useRef(candles); cRef.current = candles;
  const addRef = useRef(add); addRef.current = add;
  return useCallback(async () => {
    const s = st.current;
    if (s.key !== key) Object.assign(s, { key, busy: false, done: false, asked: 0 });
    const c = cRef.current;
    if (s.busy || (c.length && c[0].time === s.asked)) return -1; // đợt trước chưa kịp vẽ: đừng tải lại đúng đợt đó
    if (s.done || !market || !c.length) return 0;
    s.busy = true;
    try {
      const older = await fetchOlder(sym, interval, c[0].time, { market });
      if (st.current.key !== key) return -1;
      if (older.length) { s.asked = c[0].time; addRef.current(older, key); } else s.done = true;
      return older.length;
    } catch { s.done = true; return 0; } finally { if (s.key === key) s.busy = false; }
  }, [key, sym, interval, market]);
}

// ---- Lưới nhiều biểu đồ ----
export const LAYOUTS = [1, 2, 4, 6];
const COIN_CELLS = [["BTC", "1w"], ["BTC", "1d"], ["BTC", "4h"], ["BTC", "1h"], ["ETH", "4h"], ["SOL", "4h"]].map(([sym, tf]) => ({ sym, tf }));
const FX_CELLS = [["XAUUSD", "1w"], ["XAUUSD", "1d"], ["XAUUSD", "4h"], ["XAUUSD", "1h"], ["EURUSD", "4h"], ["BTCUSD", "4h"]].map(([sym, tf]) => ({ sym, tf }));
export const FX_PRESET = ["XAUUSD", "EURUSD", "GBPUSD", "USDJPY", "US500"]; // "4 mã" của thị trường Forex
export function loadGrid(forex = false) {
  const g = ls.get(forex ? "qws_fx_grid" : "qws_mkt_grid", null) || {};
  const DEFAULT_CELLS = forex ? FX_CELLS : COIN_CELLS;
  const cells = Array.isArray(g.cells) ? g.cells.filter((c) => c && c.sym && TF[c.tf]) : [];
  return {
    n: LAYOUTS.includes(g.n) ? g.n : 1,
    cells: [...cells, ...DEFAULT_CELLS].slice(0, 6),
    active: Number.isInteger(g.active) && g.active >= 0 && g.active < 6 ? g.active : 0,
    link: !!g.link, labels: !!g.labels,
  };
}
export const saveGrid = (g, forex = false) => ls.set(forex ? "qws_fx_grid" : "qws_mkt_grid", g);

// Nến của 1 ô: sàn đang chọn trước, mã không có → sàn còn lại; cập nhật mỗi phút khi tab đang mở
function useCells(sym, tf, mkt, active) {
  const [st, setSt] = useState({ key: "", candles: [], market: "", err: "", loading: true });
  const activeRef = useRef(active); activeRef.current = active;
  useEffect(() => {
    let off = false;
    const k = `${sym}-${tf}-${mkt}`;
    const go = async (silent) => {
      if (!silent) setSt((s) => ({ ...s, loading: true, err: "" }));
      try {
        for (const m of mkt === "mt5" ? ["mt5"] : [mkt, mkt === "futures" ? "spot" : "futures"]) {
          try {
            const c = await fetchKlines(sym, TF[tf].api, FIRST_BARS, { market: m });
            if (!off) setSt((s) => ({ key: k, candles: s.key === k && s.market === m ? keepHistory(s.candles, c) : c, market: m, err: "", loading: false, rev: Date.now() }));
            return;
          } catch (e) { if (!e.badSymbol) throw e; }
        }
        throw new Error(mkt === "mt5" ? `Không có ${sym} trên MT5` : `Không có ${sym}/USDT trên Binance`);
      } catch (e) { if (!off && !silent) setSt({ key: k, candles: [], market: "", err: e.message || String(e), loading: false }); }
    };
    go(false);
    const t = setInterval(() => { if (!document.hidden && activeRef.current) go(true); }, 60000);
    const offResume = onResume(() => { if (activeRef.current) go(true); }); // 02/12: luồng realtime tạm ngắt khi ẩn tab → hiện lại tải bù nến bị lỡ
    return () => { off = true; clearInterval(t); offResume(); };
  }, [sym, tf, mkt]);
  // Nến đang chạy realtime (WebSocket chung theo mã+khung), lưới nhiều ô → 2 giây/lần cho nhẹ máy
  useLiveKline(sym, TF[tf].api, st.market, active && st.key === `${sym}-${tf}-${mkt}` && !!st.market, (bar) => setSt((s) => ({ ...s, candles: mergeBar(s.candles, bar) })), 2000);
  const older = useOlderHistory(st.key, sym, TF[tf].api, st.market, st.candles, (o, k) => setSt((s) => (s.key === k ? { ...s, candles: prependOlder(o, s.candles) } : s)));
  return { ...st, older };
}

const EMPTY = [], NOFLOW = {};
function GridCell({ onEma, i, cell, mkt, watch, tags, compact, focused, selected, active, ai, draw, onPick, onChange, onFocus, height, flowOn, extra, rk }) {
  const { sym, tf } = cell;
  const st = useCells(sym, tf, mkt, active);
  // 02/12: phân tích lại chỉ khi có nến mới / tải REST mới (không theo từng nhịp giá realtime)
  const candlesRef = useRef(st.candles); candlesRef.current = st.candles;
  const taKey = `${st.key}|${st.rev || 0}|${st.candles.length}|${st.candles[st.candles.length - 1]?.time || 0}`;
  const ta = useMemo(() => (candlesRef.current.length > 30 ? analyze(candlesRef.current) : null), [taKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = st.candles[st.candles.length - 1], prev = st.candles[st.candles.length - 2];
  const price = last?.close;
  const chg = last && prev ? ((last.close - prev.close) / prev.close) * 100 : null;
  const lines = useMemo(() => [...buildLines({ levels: ta?.series.levels || [], ai, tags, compact }), ...(extra?.lines || EMPTY)], [ta, ai, tags, compact, extra]);
  const coins = watch.includes(sym) ? watch : [sym, ...watch];
  const { flow } = useFlow(sym, tf, st.market, st.candles, flowOn || NOFLOW);
  const [toolsEl, setToolsEl] = useState(null); // nút chỉ báo / EMA của ô đang chọn nằm trên đầu ô, không đè lên nến
  const phone = usePhone(); // điện thoại: đầu ô hết chỗ → nút xuống hàng dưới biểu đồ
  return (
    <div onPointerDownCapture={() => !selected && onPick(i)} className={`w-full min-w-0 shrink-0 snap-center rounded-xl border bg-white p-2 sm:w-auto ${selected ? "border-amber-400 ring-2 ring-amber-200" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-1.5" onDoubleClick={() => onFocus(i)}>
        <select value={sym} onChange={(e) => onChange(i, { sym: e.target.value })} aria-label={`Coin ô ${i + 1}`} className="rounded-md border border-slate-200 bg-white px-1 py-0.5 text-[12px] font-extrabold text-slate-700">
          {coins.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <span className={`font-mono text-[12.5px] font-extrabold tabular-nums ${chg == null ? "text-slate-700" : chg >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{px(price)}</span>
        {st.market && st.market !== mkt && st.market !== "mt5" && <span className="text-[10px] font-semibold text-amber-600">{st.market === "spot" ? "Spot" : "Futures"}</span>}
        <div className="ml-auto flex items-center gap-1">
          <TfPicker size="sm" tf={tf} setTf={(k) => onChange(i, { tf: k })} fx={mkt === "mt5"} />
          {selected && !phone && <span ref={setToolsEl} className="flex items-center" />}
          <button onClick={() => onFocus(i)} title={focused ? "Về lưới" : "Phóng to ô này"} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">{focused ? <Minimize2 size={13} /> : <Maximize2 size={13} />}</button>
        </div>
      </div>
      <div className="relative mt-1">
        {st.err ? (
          <div className={`flex items-center justify-center gap-1.5 rounded-lg bg-rose-50 text-[12px] font-semibold text-rose-600 ${height}`}><AlertTriangle size={14} /> {st.err}</div>
        ) : (<>
          {st.loading && !st.candles.length && <div className="absolute inset-0 z-10 flex items-center justify-center gap-1.5 text-[12px] font-bold text-slate-400"><Loader2 size={14} className="animate-spin" /> Đang tải {sym} {TF[tf].label}…</div>}
          <CandleChart onEma={onEma} candles={st.candles} e20={ta?.series.e20 || EMPTY} e50={ta?.series.e50 || EMPTY} events={ta?.series.events || EMPTY} marks={extra?.marks || EMPTY} lines={lines} precision={st.market === "mt5" ? fxDigits(sym) ?? precisionOf(price) : precisionOf(price)} fitKey={st.key} tags={tags} compact={compact} syncKey={sym} draw={draw} flow={flow} className={`w-full ${height}`} resizeKey={rk} onOlder={st.older} toolsEl={phone ? null : toolsEl} hideTools={!selected} tight />
        </>)}
      </div>
    </div>
  );
}

// Thanh điều khiển lưới: số ô + 2 mẫu + cùng coin + nhãn trục ô nhỏ
export function LayoutPicker({ n, setN }) {
  return (
    <div className="flex rounded-lg bg-slate-100 p-0.5" title="Số biểu đồ trên màn hình">
      {LAYOUTS.map((k) => <button key={k} onClick={() => setN(k)} aria-pressed={n === k} className={`rounded-md px-2 py-1 text-[12px] font-extrabold ${n === k ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{k === 1 ? "1 ô" : k}</button>)}
    </div>
  );
}

export function ChartGrid({ onEma, grid, setGrid, mkt, watch, tags, active, aiFor, drawFor, onActive, flowOn, extraFor, full = false, fit = false }) {
  const { n, cells, link, labels } = grid;
  const [focus, setFocus] = useState(null);
  const scroller = useRef(null);
  const compact = n >= 4 && !labels && focus == null;
  const list = cells.slice(0, n);
  // full = chế độ toàn màn hình (27/11): ô cao theo màn hình thay vì số px cố định
  const height = full
    ? (focus != null || n === 2 ? "h-[calc(100dvh-215px)]" : "h-[calc(100dvh-215px)] sm:h-[calc(50dvh-118px)]")
    // trang Thị trường: ô cao vừa một màn hình; điện thoại vuốt từng ô nên ô nào cũng được cao hết cỡ
    : fit ? `h-[calc(100dvh-300px)] min-h-[320px] ${focus != null || n === 2 ? "sm:h-[calc(100dvh-132px)] sm:min-h-[420px]" : "sm:h-[calc(50dvh-90px)] sm:min-h-[260px]"}`
    : focus != null ? "h-[340px] sm:h-[calc(100vh-280px)] sm:min-h-[460px]" : n === 2 ? "h-[300px] sm:h-[420px]" : n === 4 ? "h-[300px] sm:h-[310px]" : "h-[300px] sm:h-[260px]";
  const cols = focus != null ? "" : n === 2 ? "sm:grid-cols-2" : n === 4 ? "sm:grid-cols-2" : "sm:grid-cols-2 xl:grid-cols-3";
  const change = (i, patch) => {
    const next = cells.map((c, j) => (j === i || (link && patch.sym) ? { ...c, ...(j === i ? patch : { sym: patch.sym }) } : c));
    setGrid({ ...grid, cells: next, active: i }); // sửa ô nào thì ô đó thành ô đang chọn
    onActive(next[i]);
  };
  const pick = (i) => { setGrid({ ...grid, active: i }); onActive(cells[i]); };
  const toggleFocus = (i) => { setFocus((f) => (f === i ? null : i)); pick(i); };
  const go = (d) => { const el = scroller.current; if (el) el.scrollBy({ left: d * el.clientWidth, behavior: "smooth" }); };
  const shown = focus != null ? [focus] : list.map((_, i) => i);
  return (
    <div className="min-w-0">
      <div ref={scroller} className={`flex min-w-0 snap-x snap-mandatory gap-2 overflow-x-auto sm:grid sm:overflow-visible ${cols}`}>
        {shown.map((i) => (
          <GridCell key={i} onEma={onEma} i={i} cell={cells[i]} mkt={mkt} watch={watch} tags={tags} compact={compact} focused={focus === i} selected={grid.active === i} active={active}
            ai={aiFor(cells[i])} draw={drawFor?.(cells[i])} onPick={pick} onChange={change} onFocus={toggleFocus} height={height} rk={full ? undefined : `grid${focus != null ? "f" : n}`}
            flowOn={flowOn && (focus === i || n <= 2 ? flowOn : { ...flowOn, cvd: false, oi: false })} extra={extraFor?.(cells[i].sym, cells[i].tf)} />
        ))}
      </div>
      {focus == null && n > 1 && (
        <div className="mt-1.5 flex items-center justify-center gap-2 sm:hidden">
          <button onClick={() => go(-1)} aria-label="Ô trước" className="rounded-md p-1 text-slate-400"><ChevronLeft size={16} /></button>
          <span className="text-[11px] font-semibold text-slate-400">vuốt ở thanh tên ô để chuyển · {n} ô</span>
          <button onClick={() => go(1)} aria-label="Ô sau" className="rounded-md p-1 text-slate-400"><ChevronRight size={16} /></button>
        </div>
      )}
    </div>
  );
}

// Nút phụ của lưới, gắn vào cuối hàng nhãn
export function GridOptions({ grid, setGrid, sym, tf, forex = false }) {
  const preset = (kind) => {
    if (kind === "tf") {
      const tfs = ["1w", "1d", "4h", "1h"];
      setGrid({ ...grid, n: 4, link: true, active: Math.max(0, tfs.indexOf(tf)), cells: [...tfs.map((t) => ({ sym, tf: t })), ...grid.cells.slice(4)] });
    } else {
      const syms = [sym, ...(forex ? FX_PRESET : ["BTC", "ETH", "XAU", "SOL", "BNB"]).filter((s) => s !== sym)].slice(0, 4);
      setGrid({ ...grid, n: 4, link: false, active: 0, cells: [...syms.map((s) => ({ sym: s, tf })), ...grid.cells.slice(4)] });
    }
  };
  const btn = "flex items-center gap-1 rounded-md border px-1.5 py-0.5";
  return (<>
    <span className="lop-gach mx-1 h-3 w-px bg-slate-200" />
    <button onClick={() => preset("tf")} className={`${btn} border-slate-200 bg-white text-slate-600 hover:border-indigo-300`}>{sym} · 4 khung</button>
    <button onClick={() => preset("coin")} className={`${btn} border-slate-200 bg-white text-slate-600 hover:border-indigo-300`}>{forex ? "4 mã" : "4 coin"} · {TF[tf]?.label}</button>
    <button onClick={() => setGrid({ ...grid, link: !grid.link })} aria-pressed={grid.link} title="Đổi mã ở 1 ô thì mọi ô đổi theo" className={`${btn} ${grid.link ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white text-slate-500"}`}><Link2 size={10} /> Cùng coin</button>
    {grid.n >= 4 && <button onClick={() => setGrid({ ...grid, labels: !grid.labels })} aria-pressed={grid.labels} title="Ô nhỏ mặc định chỉ vẽ đường, không vẽ nhãn ở trục giá" className={`${btn} ${grid.labels ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 bg-white text-slate-500"}`}><Tag size={10} /> Nhãn trục</button>}
  </>);
}
