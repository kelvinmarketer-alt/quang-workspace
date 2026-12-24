// 05/12 sếp: "chart ở phần tiền thật thiếu quá nhiều tính năng như chart bên thị trường — không đổi khung giờ, không vẽ, không căn chart…"
// → tab Bot thật dùng ĐÚNG bộ biểu đồ của trang Thị trường (CandleChart + thanh vẽ + nhãn + dòng tiền lớn + chỉ báo + căn chart + kéo tự do
// + đổi chiều cao + toàn màn hình), rồi vẽ thêm lệnh THẬT của bot: mũi tên vào / chấm thoát ±R, đường Vào · Cắt lỗ · Chốt 20% · Chốt lời kỳ vọng
// · Mục tiêu xa · Mốc dời cắt lỗ, lệnh chờ. Hình vẽ dùng chung với trang Thị trường (settings.coinDrawings theo mã). Chỉ đọc — không đặt lệnh.
// 24/12: prop fx = biểu đồ của Bot Forex: nến + giá từ cầu nối MT5 (đúng giá bot giao dịch), không có dòng tiền lớn của Binance.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, ExternalLink, Loader2, Maximize2, Minimize2, Pencil, RefreshCw } from "lucide-react";
import { CandleChart, DrawBar, FlowBar, LayerFold, TagBar, buildLines, loadFlows, loadTags, precisionOf, px, toggleEma, useFlow } from "../CoinCharts.jsx";
import { FullPortal, usePriceAlerts } from "../market/MarketAlerts.jsx";
import { CHART_TF as TF, analyze, barOpenSec, fetchKlines } from "../../lib/ta.js";
import TfPicker, { validTf } from "../TfPicker.jsx";
import { mt5Klines, quotesNow, useMt5Live } from "../../lib/mt5Source.js";
import { TOOL_KEYS, makeScale } from "../../lib/chartDraw.js";
import { mergeBar, useLiveKline } from "../../lib/liveKline.js";
import { onResume } from "../../lib/wsStream.js";
import { useData } from "../../lib/store.jsx";
import { ls, sR } from "../market/marketUtil.jsx";
import { SW3_TP, sw3Targets } from "../../lib/sw3Targets.js";
import { partPct } from "../../lib/botPart.js";
import { fmtNum } from "../../lib/format.js";
import { tpLbl } from "./botShared.jsx";

const NONE = [], NOFLOW = {};
const TF_LIVE = "qws_live_chart_tf", TF_FX = "qws_fxbot_chart_tf";

// Lệnh thật → mốc trên biểu đồ (giây UTC, khớp mở nến của khung đang xem)
export function liveMarks(trades, tf) {
  const snap = (ms) => barOpenSec(tf, ms), m = [];
  for (const t of trades) {
    if (!Number.isFinite(t.entryAt)) continue;
    m.push({ time: snap(t.entryAt), position: t.side === 1 ? "belowBar" : "aboveBar", color: t.side === 1 ? "#10b981" : "#f43f5e", shape: t.side === 1 ? "arrowUp" : "arrowDown", text: t.side === 1 ? "L" : "S" });
    if (t.exitAt && t.r != null) m.push({ time: snap(t.exitAt - 1), position: t.side === 1 ? "aboveBar" : "belowBar", color: t.r >= 0 ? "#059669" : "#e11d48", shape: "circle", text: sR(t.r, 1) });
  }
  return m;
}

// Lệnh đang mở + lệnh chờ → đường giá ngang (cùng nhãn với biểu đồ Demo)
export function liveLines(trades, pending, trail) {
  const L = [];
  for (const t of trades) {
    if (t.exitAt || t.status === "done") continue;
    const sl = t.curSl ?? t.sl;
    L.push({ price: t.entry, color: "#6366f1", title: `Vào ${t.side === 1 ? "MUA" : "BÁN"}`, style: 0, width: 2 });
    L.push({ price: sl, color: "#e11d48", title: t.be ? "Cắt lỗ (hoà vốn)" : "Cắt lỗ", style: 2 });
    if (Number.isFinite(t.tp)) L.push({ price: t.tp, color: "#059669", title: t.setup === "SW3" && t.part ? `Đã chốt ${partPct(t)}%` : tpLbl(t), style: 2 });
    if (t.setup === "SW3") {
      const g = sw3Targets(t.entry, t.side, Math.abs(t.entry - t.sl));
      if (g) L.push({ price: g.avg, color: "#10b981", title: `Chốt lời kỳ vọng +${fmtNum(SW3_TP.avgR, 1, 1)}R`, style: 2 }, { price: g.far, color: "#14b8a6", title: `Mục tiêu xa +${fmtNum(SW3_TP.farR, 1, 1)}R`, style: 3 });
      const lv = trail?.[t.coin], lvl = lv ? (t.side === 1 ? lv.lo : lv.hi) : null;
      if (lvl != null && isFinite(lvl) && Math.abs(lvl - sl) > 1e-9) L.push({ price: lvl, color: "#a855f7", title: `Mốc dời cắt lỗ (${t.side === 1 ? "đáy" : "đỉnh"} 20 nến H4)`, style: 1 });
    }
  }
  for (const p of pending) if (Number.isFinite(p.lim)) L.push({ price: p.lim, color: "#f59e0b", title: `Chờ ${p.side === 1 ? "MUA" : "BÁN"}`, style: 2 });
  return L.filter((l) => Number.isFinite(l.price));
}

export default function LiveProChart({ coin, baseTf = "4h", trades = NONE, pending = NONE, trail = null, active = true, fx = false }) {
  const TF_KEY = fx ? TF_FX : TF_LIVE;
  const { settings = {}, setSettings, isOwner } = useData();
  const nav = useNavigate();
  const [tf, setTf0] = useState(() => { return validTf(ls.get(TF_KEY, baseTf), fx, fx ? baseTf : "4h"); });
  const setTf = (v) => { setTf0(v); ls.set(TF_KEY, v); };
  const [data, setData] = useState({ key: "", c: [], market: "" });
  const [loading, setLoading] = useState(false), [err, setErr] = useState("");
  const key = `${coin}-${tf}`, keyRef = useRef(key); keyRef.current = key;
  const activeRef = useRef(active); activeRef.current = active;
  const alive = useRef(true); // màn đã đóng → bỏ kết quả tải về sau
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // Nến Binance Futures (bot giao dịch ở đây); mã không có trên Futures → Spot. 500 nến để thấy được các lệnh cũ.
  const load = async (silent) => {
    const k = key;
    if (!silent) { setLoading(true); setErr(""); }
    try {
      let got = fx ? { c: await mt5Klines(coin, TF[tf].api, 500), market: "mt5" } : null;
      if (!got) for (const m of ["futures", "spot"]) {
        try { got = { c: await fetchKlines(coin, TF[tf].api, 500, { market: m }), market: m }; break; } catch (e) { if (!e.badSymbol) throw e; }
      }
      if (!got) throw new Error(`Không có cặp ${coin}/USDT trên Binance`);
      if (alive.current && keyRef.current === k) { setData({ key: k, c: got.c, market: got.market, rev: Date.now() }); setErr(""); }
    } catch (e) { if (alive.current && keyRef.current === k && !silent) setErr(e.message || String(e)); }
    if (alive.current && !silent && keyRef.current === k) setLoading(false);
  };
  useEffect(() => {
    if (!active) return undefined;
    load(false);
    const t = setInterval(() => { if (!document.hidden && activeRef.current) load(true); }, 60000);
    const off = onResume(() => { if (activeRef.current) load(true); });
    return () => { clearInterval(t); off(); };
  }, [coin, tf, active]); // eslint-disable-line react-hooks/exhaustive-deps
  // MT5: mã mới thêm (vd DE40) cầu nối cần ~30–60 giây mới có nến → tự thử lại 10 giây/lần tới khi có
  useEffect(() => {
    if (!fx || !err || !active) return undefined;
    const t = setInterval(() => { if (!document.hidden) load(true); }, 10000);
    return () => clearInterval(t);
  }, [fx, err, active, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const onBar = (bar) => setData((d) => (d.key === keyRef.current ? { ...d, c: mergeBar(d.c, bar) } : d));
  useLiveKline(coin, TF[tf].api, data.market, !fx && active && data.key === key && !!data.market, onBar);
  useMt5Live(coin, TF[tf].api, fx && active && data.key === key, onBar);
  const candles = data.key === key ? data.c : NONE, stale = data.key !== key;
  const cRef = useRef(candles); cRef.current = candles;
  const taKey = `${data.key}|${data.rev || 0}|${candles.length}|${candles[candles.length - 1]?.time || 0}`;
  const ta = useMemo(() => (cRef.current.length > 30 ? analyze(cRef.current) : null), [taKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const price = candles[candles.length - 1]?.close;
  const prec = (fx ? quotesNow()?.q?.[coin]?.digits : null) ?? precisionOf(price);

  // Nhãn (EMA, cấu trúc, vùng KL…) + dòng tiền lớn: dùng chung cài đặt với trang Thị trường
  const [tags, setTags] = useState(loadTags);
  const [flowOn, setFlowOn] = useState(loadFlows);
  const { flow, w: whale, fut } = useFlow(coin, tf, data.market || (fx ? "mt5" : "futures"), candles, fx ? NOFLOW : flowOn);

  // Cảnh báo giá (công cụ chuông khi vẽ) — cùng kho với trang Thị trường
  const alerts = usePriceAlerts(isOwner && active);
  const pair = fx ? coin : `${coin}USDT`;
  const alertLines = (alerts.alerts || []).filter((a) => a && !a.firedAt && (a.market === "mt5") === fx && a.symbol === pair)
    .map((a) => ({ price: a.price, color: "#f59e0b", title: `Cảnh báo ${a.op === ">=" ? "≥" : "≤"}${a.note ? ` · ${a.note.slice(0, 16)}` : ""}`, style: 1, width: 1 }));

  const mSig = trades.map((t) => `${t.id}:${t.entryAt}:${t.exitAt || ""}:${t.r ?? ""}`).join("|"); // giá realtime nhảy không làm vẽ lại mốc
  const marks = useMemo(() => liveMarks(trades, tf), [mSig, tf]); // eslint-disable-line react-hooks/exhaustive-deps
  const lines = useMemo(() => [...buildLines({ levels: ta?.series.levels || NONE, ai: null, tags }), ...alertLines, ...liveLines(trades, pending, trail)],
    [ta, tags, alerts.alerts, trades, pending, trail, coin]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hình vẽ (chỉ chủ) — chung kho settings.coinDrawings với trang Thị trường: vẽ ở đây, sang Thị trường vẫn thấy
  const [tool, setTool] = useState("cursor"), [selDraw, setSelDraw] = useState(null);
  const [drawHidden, setDrawHidden] = useState(() => ls.get("qws_mkt_draw_hidden", false) === true);
  const setHidden = (v) => { setDrawHidden(v); ls.set("qws_mkt_draw_hidden", v); if (v) setTool("cursor"); };
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const undoRef = useRef({}), [undoN, setUndoN] = useState(0);
  const saveDrawings = (c, list, noUndo = false) => {
    const cur = settingsRef.current?.coinDrawings || {};
    if (!noUndo) { const h = undoRef.current[c] || []; h.push(Array.isArray(cur[c]) ? cur[c] : []); undoRef.current[c] = h.slice(-40); setUndoN((n) => n + 1); }
    const next = { ...cur, [c]: list };
    if (!list.length) delete next[c];
    settingsRef.current = { ...settingsRef.current, coinDrawings: next };
    setSettings({ coinDrawings: next });
  };
  const undoDraw = (c) => { const h = undoRef.current[c]; if (!h?.length) return; saveDrawings(c, h.pop(), true); setSelDraw(null); setUndoN((n) => n + 1); };
  const items = settings.coinDrawings && Array.isArray(settings.coinDrawings[coin]) ? settings.coinDrawings[coin] : NONE;
  const drawScale = useMemo(() => makeScale(candles), [candles]);
  const addAlertAt = async (at, now) => (at > 0 ? alerts.add({ symbol: pair, market: data.market || (fx ? "mt5" : "futures"), op: now && at < now ? "<=" : ">=", price: at }) : false);
  const draw = isOwner ? { items, tool, setTool, sel: selDraw, setSel: setSelDraw, hidden: drawHidden, tf, onChange: (list) => saveDrawings(coin, list), onAlert: addAlertAt } : undefined;

  // Toàn màn hình (giống trang Thị trường): phủ cả màn hình, có API thì ẩn luôn thanh trình duyệt
  const [full, setFull] = useState(false);
  const fsApi = useRef(false);
  const enterFull = () => { setFull(true); const el = document.documentElement; if (el.requestFullscreen) el.requestFullscreen().then(() => { fsApi.current = true; }).catch(() => {}); };
  const exitFull = () => { setFull(false); if (fsApi.current && document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); fsApi.current = false; };
  useEffect(() => {
    if (!full) return undefined;
    const onFs = () => { if (!document.fullscreenElement && fsApi.current) { fsApi.current = false; setFull(false); } };
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    document.addEventListener("fullscreenchange", onFs);
    return () => { document.removeEventListener("fullscreenchange", onFs); document.body.style.overflow = prev; };
  }, [full]);
  // Phím tắt: Ctrl/⌘+Z hoàn tác hình vẽ, Alt+chữ chọn công cụ, Esc thoát toàn màn hình
  const box = useRef(null);
  const live = useRef({}); live.current = { coin, full, tool, drawHidden };
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      const s = live.current;
      if (e.key === "Escape" && s.full && (!isOwner || s.tool === "cursor")) { exitFull(); return; }
      if (!isOwner || !s.full && !box.current?.contains(document.activeElement) && !box.current?.matches(":hover")) return; // chỉ khi đang dùng biểu đồ này (trang còn nhiều ô khác)
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ") { e.preventDefault(); undoDraw(s.coin); return; }
      if (e.altKey && !e.ctrlKey && !e.metaKey && TOOL_KEYS[e.code]) { e.preventDefault(); setTool(TOOL_KEYS[e.code]); if (s.drawHidden) setHidden(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, isOwner]); // eslint-disable-line react-hooks/exhaustive-deps

  const openMarket = () => { ls.set("qws_tv_v", fx ? "forex" : "coin"); ls.set(fx ? "qws_fx_sym" : "qws_mkt_sym", coin); ls.set(fx ? "qws_fx_tf" : "qws_mkt_tf", tf); nav("/thi-truong"); };
  const nOpen = trades.filter((t) => t.status === "open").length, nDone = trades.length - nOpen;
  // 09/12: biểu đồ ở trang Coin trùng công cụ với trang Thị trường → thanh vẽ 20 nút gập sẵn, bấm "Vẽ" mới hiện (hình đã vẽ vẫn hiện trên biểu đồ)
  const [drawOpen, setDrawOpen0] = useState(() => ls.get("qws_live_draw", false) === true);
  const setDrawOpen = (v) => { setDrawOpen0(v); ls.set("qws_live_draw", v); if (!v) setTool("cursor"); };

  return (
    <FullPortal on={full}>
      <div ref={box} className={full ? "card chart-full fixed inset-0 z-[90] flex min-w-0 flex-col overflow-y-auto !rounded-none p-3 pt-[max(0.75rem,env(safe-area-inset-top))]" : "min-w-0 px-3 pb-2 pt-2"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className="text-[12px] font-extrabold text-slate-400">{fx ? `${coin} · giá MT5` : `${coin}/USDT`}{data.market === "spot" ? " · Spot" : ""}</span>
            <span className={`text-xl font-extrabold tabular-nums text-slate-900 ${stale ? "opacity-30" : ""}`}>{px(price)}</span>
          </div>
          <div className="no-scrollbar flex items-center gap-1.5 max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:overscroll-x-contain max-sm:px-3 [&>*]:shrink-0">
            <TfPicker tf={tf} setTf={setTf} baseTf={baseTf} fx={fx} />
            <button onClick={() => load(false)} disabled={loading} aria-label="Tải lại nến" title="Tải lại nến" className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
            {isOwner && <button onClick={() => setDrawOpen(!drawOpen)} aria-pressed={drawOpen} title={drawOpen ? "Ẩn thanh công cụ vẽ" : "Hiện thanh công cụ vẽ"} className={`flex items-center gap-1 rounded-lg border p-1.5 text-[12px] font-bold ${drawOpen ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}><Pencil size={14} /><span className="hidden sm:inline">Vẽ</span></button>}
            {!full && <button onClick={openMarket} title="Mở mã này ở trang Thị trường (nhiều ô, backtest, AI)" className="flex items-center gap-1 rounded-lg border border-slate-200 p-1.5 text-[12px] font-bold text-slate-500 hover:bg-slate-50"><ExternalLink size={14} /><span className="hidden sm:inline">Thị trường</span></button>}
            <button onClick={full ? exitFull : enterFull} title={full ? "Thoát toàn màn hình (Esc)" : "Biểu đồ toàn màn hình"} aria-label={full ? "Thoát toàn màn hình" : "Biểu đồ toàn màn hình"}
              className={`flex items-center gap-1 rounded-lg border p-1.5 text-[12px] font-bold ${full ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
              {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span className={full ? "" : "hidden sm:inline"}>{full ? "Thoát" : "Toàn màn hình"}</span>
            </button>
          </div>
        </div>
        {isOwner && (drawOpen || full) && <div className="mt-2"><DrawBar tool={tool} setTool={setTool} sel={selDraw} setSel={setSelDraw} hidden={drawHidden} setHidden={setHidden} items={items} onChange={(list) => saveDrawings(coin, list)} sym={coin} onUndo={() => undoDraw(coin)} canUndo={undoN >= 0 && !!undoRef.current[coin]?.length} scale={drawScale} /></div>}
        {err && !candles.length ? (
          <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-6 text-sm font-semibold text-rose-600">
            <AlertTriangle size={16} className="shrink-0" /><span className="min-w-0 flex-1">{err}</span>
            <button onClick={() => load(false)} disabled={loading} className="flex min-h-[32px] items-center gap-1 rounded-lg bg-white px-3 text-[12.5px] font-bold text-rose-700 ring-1 ring-rose-200"><RefreshCw size={13} /> Thử lại</button>
          </div>
        ) : (
          <div className={full ? "relative mt-2 flex flex-col sm:min-h-0 sm:flex-1" : "relative mt-2"}>
            {(stale || !candles.length) && <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl bg-white/70 text-[13px] font-bold text-slate-500"><Loader2 size={16} className="animate-spin" /> Đang tải {coin} {TF[tf].label}…</div>}
            <CandleChart onEma={() => toggleEma(setTags)} candles={candles} e20={ta?.series.e20 || NONE} e50={ta?.series.e50 || NONE} events={ta?.series.events || NONE} marks={marks} lines={lines} precision={prec} fitKey={data.key} tags={tags} draw={draw} flow={flow}
              className={full ? "h-full min-h-[calc(100dvh-250px)] w-full sm:min-h-[260px]" : "h-[min(62dvh,520px)] w-full sm:h-[560px]"}
              wrapClass={full ? "relative w-full sm:min-h-0 sm:flex-1" : "relative -mx-3 w-[calc(100%+1.5rem)] sm:mx-0 sm:w-full"} resizeKey={full ? undefined : fx ? "fxbot" : "live"} panDefault={full} />
            <LayerFold k="qws_live_layers" legend={<span><span className="text-emerald-500">▲</span><span className="text-rose-500">▼</span> {fx ? "lệnh bot MT5: mua/bán" : "lệnh THẬT L/S"} · ● thoát ±R · {nOpen} đang mở · {nDone} đã đóng</span>}>
              <TagBar tags={tags} setTags={setTags} />
              {!fx && <FlowBar on={flowOn} setOn={setFlowOn} fut={fut} w={whale} />}
            </LayerFold>
          </div>
        )}
      </div>
    </FullPortal>
  );
}
