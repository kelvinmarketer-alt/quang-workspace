import { AlertTriangle, Bot, Focus, GitCompareArrows, Loader2, Maximize2, Minimize2, Minus, Radar, RefreshCw, Rewind, Search, Settings as SettingsIcon, ShieldAlert, Sparkles, Spline, Target, TrendingDown, TrendingUp, X } from "lucide-react";
import { sw3Brief, useSw3Now } from "../components/BotView.jsx";
import { COIN_MARKETS, MARKETS, CHART_TF as TF, barOpenSec, analyze, compactCandles, fetchKlines, fetchTicker24, FIRST_BARS, keepHistory, htfContext, symbolExists, prependOlder } from "../lib/ta.js";
import TfPicker, { validTf } from "../components/TfPicker.jsx";
import RangeBar, { fitTf } from "../components/market/RangeBar.jsx";
import ChartMore, { MoreRow } from "../components/market/ChartMore.jsx";
import { CandleChart, ChartGrid, DrawBar, FlowBar, GridOptions, LayerFold, LayoutPicker, TagBar, buildLines, emaOff, loadFlows, loadGrid, loadTags, precisionOf, px, saveGrid, saveTags, toggleEma, useFlow, useOlderHistory, usePhone } from "../components/CoinCharts.jsx";
import { Card } from "../components/ui.jsx";
import { EA_SYMS, FX_DEFAULT, eaOverlay, fxDigits, useEaTrades, useMt5Feed } from "../lib/mt5Source.js";
import { fxPub, fxSourcePref, needsMt5, setFxSourcePref, srcName } from "../lib/fxPublic.js";
import InfoTip from "../components/InfoTip.jsx";
import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { TOOL_KEYS, makeScale } from "../lib/chartDraw.js";
import { cleanOnce, useChartPrefs } from "../lib/chartPrefs.js";
import { alertsFor, applySync, syncLineAlerts, weekendGap } from "../lib/lineAlerts.js";
import { useCompare } from "../lib/useCompare.js";
import CompareButton, { ComparePop } from "../components/market/CompareButton.jsx";
import { Term } from "../components/Term.jsx";
import { aiMarketAnalysis } from "../lib/ai.js";
import { cfgOf, isSW3 } from "../lib/paperBot.js";
import { fmtNum, fmtPct } from "../lib/format.js";
import { mergeBar, useLiveKline } from "../lib/liveKline.js";
import { onResume } from "../lib/wsStream.js";
import { demoFromCache, demoResult, demoRunning, isPhone } from "../lib/coinShared.js";
import { useData } from "../lib/store.jsx";
import { useShortLand } from "../lib/shortLand.js";
import { AVAIL, DEFAULT_WATCH, MAX_WATCH_EXTRA, ls, otherMkt, sPct, sR } from "../components/market/marketUtil.jsx";
import { Group, NOFLOW, NONE, Row, TradeTicket } from "../components/market/MarketPanels.jsx";
import { AlertPop, FullPortal, Mt5FeedBar, SymPicker, usePriceAlerts } from "../components/market/MarketAlerts.jsx";
// 28/11: Backtest (tua lại nến, theo luật) chỉ tải khi bấm nút Backtest → mở trang Thị trường nhẹ hơn
const ReplayTrainer = lazy(() => import("../components/ReplayTrainer.jsx"));
const RuleBacktest = lazy(() => import("../components/RuleBacktest.jsx"));
// 03/12: phần nằm DƯỚI biểu đồ tải lười — điểm kỹ thuật nhiều khung, bộ kiến thức AI, lịch sử phân tích AI, cảnh báo giá.
// Biểu đồ (phần đầu trang) không phải chờ các file này → file Thị trường nhỏ lại, mở nhanh hơn trên điện thoại.
const CoinSignal = lazy(() => import("../components/CoinSignal.jsx"));
const KnowledgePanel = lazy(() => import("../components/market/MarketHistory.jsx").then((m) => ({ default: m.KnowledgePanel })));
const AiHistory = lazy(() => import("../components/market/MarketHistory.jsx").then((m) => ({ default: m.AiHistory })));
const PriceAlerts = lazy(() => import("../components/market/PriceAlerts.jsx"));
const PanelLoading = ({ h = 96 }) => <div aria-hidden className="animate-pulse rounded-2xl bg-slate-100/70" style={{ height: h }} />;
const BtLoading = () => <div className="mt-3 flex items-center justify-center gap-2 py-16 text-[13px] font-bold text-slate-400"><Loader2 size={16} className="animate-spin" /> Đang mở công cụ backtest…</div>;

const BOT_TTL = 5 * 60000;
let BOT = { key: "", at: 0, trades: null, p: null };
const sessKeyOf = (s) => (s ? `${s.createdAt}|${s.stoppedAt || ""}` : "");
// 03/12: dùng chung lượt chạy Demo với tab Demo tự động / Tổng quan (coinShared) + bản lưu IndexedDB — trước mở Thị trường ở M5/M15
// là chạy lại CẢ phiên Demo riêng 1 lượt nữa. Điện thoại: chỉ dùng bản lưu, không tự chạy cả phiên.
const toBotTrades = (session, res) => {
  const P = cfgOf(session).adaptive ? res.portfolio : res.basePortfolio;
  return P.trades.filter((t) => t.status !== "skip").map((t) => ({ id: t.id, coin: t.coin, tf: t.tf, side: t.side, entryAt: t.entryAt, exitAt: t.exitAt, entry: t.entry, sl: t.curSl ?? t.sl, tp: t.tp, r: t.r, uR: t.uR, open: t.status === "open" }));
};
async function demoTrades(session) {
  const key = sessKeyOf(session);
  if (BOT.key === key && BOT.trades && Date.now() - BOT.at < BOT_TTL) return BOT.trades;
  let fin = null;
  if (!demoRunning(session)) { const c = await demoFromCache(session); if (c && (isPhone() || Date.now() - c.at < BOT_TTL)) fin = c.fin; }
  if (!fin) {
    if (isPhone()) throw new Error("điện thoại không tự tính lệnh mô phỏng");
    fin = await demoResult(session);
  }
  const trades = fin ? toBotTrades(session, fin) : [];
  BOT = { key, at: Date.now(), trades, p: null };
  return trades;
}

// 09/12: nhãn nguồn giá Forex + đổi nguồn (Công khai = Binance/Kraken không cần máy bàn · MT5 = như trước, cần máy bàn bật)
function FxSrc({ sym }) {
  const pref = fxSourcePref();
  const flip = (v) => { if (v !== pref) { setFxSourcePref(v); window.location.reload(); } };
  return (
    <span className="flex items-center gap-1">
      <span className="rounded-md bg-slate-100 px-1.5 py-px text-[10.5px] font-extrabold text-indigo-600" title={needsMt5(sym) ? "Mã này lấy giá từ MT5 trên máy bàn (IC Markets), cầu nối gửi lên 6 giây/lần" : "Giá công khai, không cần máy bàn. Có thể lệch IC Markets vài giá"}>{srcName(sym)}</span>
      <span className="flex rounded-md bg-slate-100 p-0.5" role="group" aria-label="Nguồn giá Forex">
        {[["public", "Công khai"], ["mt5", "MT5"]].map(([k, l]) => <button key={k} type="button" onClick={() => flip(k)} aria-pressed={pref === k} title={k === "public" ? "Vàng, bạc, dầu, EURUSD, GBPUSD… lấy từ Binance/Kraken, không cần máy bàn. Chỉ số và USDJPY vẫn dùng MT5" : "Mọi mã lấy từ MT5 (IC Markets), cần máy bàn bật — khớp giá EA giao dịch"} className={`rounded px-1.5 py-px text-[10.5px] font-extrabold ${pref === k ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{l}</button>)}
      </span>
    </span>
  );
}

// 01/12: dùng trong trang Thị trường (/thi-truong, kiểu TradingView): embedded = ẩn thanh tìm/chips (danh sách theo dõi nằm khung phải),
// pick = mã chọn từ khung phải, onSym = báo mã đang xem, extra/onExtra = danh sách theo dõi dùng chung, aiSlot = chỗ đặt khung AI (khung phải)
export default function CoinMarket({ active = true, venue = "coin", embedded = false, pick = null, onSym = null, extra: extraProp, onExtra, aiSlot = null, tfPick = null, onSearch = null, headEnd = null, onReplay = null }) {
  const fx = venue === "forex"; // 09/11: cùng trang, nguồn nến = MT5 (Forex/CFD) thay Binance — mọi khoá lưu trên máy tách riêng (qws_fx_*)
  const K = fx ? { sym: "qws_fx_sym", tf: "qws_fx_tf", ai: "qws_fx_ai", watch: "qws_fx_watch" } : { sym: "qws_mkt_sym", tf: "qws_mkt_tf", ai: "qws_mkt_ai", watch: "qws_mkt_watch" };
  const [symFirst] = useState(() => ls.get(K.sym, fx ? "XAUUSD" : "BTC"));
  const [feedSym, setFeedSym] = useState(symFirst);
  const feed = useMt5Feed(fx && active && needsMt5(feedSym)); // 09/12: chỉ hỏi cầu nối MT5 khi mã đang xem cần MT5 (đỡ tải Supabase 6 giây/lần)
  const { settings = {}, coins = [], setSettings, isOwner } = useData();
  const activeRef = useRef(active); activeRef.current = active; // tab Thị trường đang ẩn → không poll nến
  const hasKey = settings.aiReady ?? !!(settings.openaiKey || "").trim();
  const [sym, setSym] = useState(() => ls.get(K.sym, fx ? "XAUUSD" : "BTC"));
  const [tf, setTf] = useState(() => validTf(ls.get(K.tf, "4h"), fx));
  const [mkt, setMkt] = useState(() => (fx ? "mt5" : ls.get("qws_mkt_market", "futures") === "spot" ? "spot" : "futures")); // nguồn ưu tiên; mã không có → tự sang sàn kia
  const [extraLocal, setExtraLocal] = useState(() => ls.get(K.watch, []));
  const extraWatch = extraProp ?? extraLocal, setExtraWatch = onExtra ?? setExtraLocal;
  const [q, setQ] = useState("");
  const [data, setData] = useState({ key: "", ltf: [], htf: [], market: "" });
  const [tick, setTick] = useState(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [cache, setCache] = useState(() => ls.get(K.ai, {}));
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState("");
  const [qBusy, setQBusy] = useState(false);
  const [qErr, setQErr] = useState("");
  const [qNote, setQNote] = useState("");
  const [tabK, setTab0] = useState(() => ls.get("qws_mkt_tab", "score"));
  const setTabK = (k) => { setTab0(k); ls.set("qws_mkt_tab", k); };
  const key = `${sym}-${tf}-${mkt}`, aiKey = `${sym}-${tf}`; // AI cache theo coin+khung (giá Futures ≈ Spot)
  const keyRef = useRef(key); keyRef.current = key; // chống kết quả coin cũ về muộn đè coin mới
  const settingsRef = useRef(settings); settingsRef.current = settings;
  const alive = useRef(true); // màn đã đóng → bỏ kết quả tải về sau
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  useEffect(() => { if (pick?.sym) setSym(pick.sym); }, [pick]);
  useEffect(() => { if (tfPick?.tf && validTf(tfPick.tf, fx, "")) { setTf(tfPick.tf); setRange(null); } }, [tfPick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setFeedSym(sym); }, [sym]);
  useEffect(() => { onSym?.(sym); }, [sym]); // eslint-disable-line react-hooks/exhaustive-deps
  const watch = useMemo(() => (fx ? [...new Set([...FX_DEFAULT, ...extraWatch])] : [...new Set([...DEFAULT_WATCH, ...coins.map((c) => (c.symbol || "").toUpperCase()), ...extraWatch].filter((s) => s && s !== "USDT"))]), [coins, extraWatch, fx]);

  // Tải nến + giá 24h: ưu tiên sàn đang chọn; mã không có trên sàn đó (400) → tự dùng sàn còn lại
  const load = async (silent) => {
    const k = key, base = sym, want = mkt;
    if (!silent) { setLoading(true); setErr(""); }
    try {
      const order = fx ? ["mt5"] : AVAIL.get(`${want}|${base}`) === false ? [otherMkt(want)] : [want, otherMkt(want)];
      let got = null;
      for (const m of order) {
        try {
          const [ltf, htf, t] = await Promise.all([
            fetchKlines(base, TF[tf].api, FIRST_BARS, { market: m }),
            fetchKlines(base, TF[tf].htf, 200, { market: m }).catch(() => []),
            fetchTicker24(base, m).catch(() => null),
          ]);
          AVAIL.set(`${m}|${base}`, true); got = { ltf, htf, t, market: m }; break;
        } catch (e) { if (!e.badSymbol) throw e; AVAIL.set(`${m}|${base}`, false); }
      }
      if (!got) throw new Error(fx ? `Sàn MT5 (IC Markets) không có mã ${base}` : `Không có cặp ${base}/USDT trên Binance Futures lẫn Spot`);
      if (!alive.current || keyRef.current !== k) return; // đã đóng màn / đổi coin, khung → bỏ kết quả cũ
      setData((d) => ({ key: k, ltf: d.key === k && d.market === got.market ? keepHistory(d.ltf, got.ltf) : got.ltf, htf: got.htf, market: got.market, rev: Date.now() })); // 14/12: làm mới giữ nến cũ đã tải thêm // rev: lượt tải REST mới → phân tích lại
      if (got.t) setTick({ sym: base, market: got.market, ...got.t });
      setErr("");
    } catch (e) { if (alive.current && keyRef.current === k && !silent) { setErr(e.message || String(e)); setData({ key: k, ltf: [], htf: [], market: "" }); } }
    if (alive.current && !silent && keyRef.current === k) setLoading(false);
  };
  useEffect(() => {
    ls.set(K.sym, sym); ls.set(K.tf, tf); if (!fx) ls.set("qws_mkt_market", mkt);
    load(false);
    const t = setInterval(() => { if (!document.hidden && activeRef.current) load(true); }, 60000); // cập nhật nến mỗi phút
    const offResume = onResume(() => { if (activeRef.current) load(true); }); // 02/12: luồng realtime tạm ngắt khi ẩn tab → hiện lại tải bù nến bị lỡ
    return () => { clearInterval(t); offResume(); }; /* eslint-disable-next-line */
  }, [sym, tf, mkt]);

  // Nến đang chạy realtime (WebSocket) — trước 08/11 chart chỉ nhảy 1 phút/lần theo REST
  useLiveKline(sym, TF[tf].api, data.market, active && data.key === key && !!data.market, (bar) => {
    setData((d) => (d.key === keyRef.current ? { ...d, ltf: mergeBar(d.ltf, bar) } : d));
    setTick((t) => (t && t.sym === sym ? { ...t, price: bar.close } : t));
  });
  // 02/12: phân tích (EMA, cấu trúc, tín hiệu…) chỉ chạy lại khi ĐÓNG/MỞ nến mới hoặc tải REST mới — không chạy theo từng nhịp giá WebSocket (~1 lần/giây)
  const ltfRef = useRef(data.ltf); ltfRef.current = data.ltf;
  const loadOlder = useOlderHistory(data.key, sym, TF[tf].api, data.key === key ? data.market : "", data.ltf, (o, k) => setData((d) => (d.key === k ? { ...d, ltf: prependOlder(o, d.ltf) } : d)));
  const lastBarT = data.ltf.length ? data.ltf[data.ltf.length - 1].time : 0;
  const taKey = `${data.key}|${data.rev || 0}|${data.ltf.length}|${lastBarT}`;
  const ta = useMemo(() => (ltfRef.current.length > 30 ? analyze(ltfRef.current) : null), [taKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Khoảng thời gian xem nhanh / chọn ngày: đổi khung → tải thêm nến cũ cho tới khi phủ mốc → đặt vùng nhìn
  const chartApi = useRef(null);
  const [range, setRange] = useState(null); // { label, tf, from, at? } — at = đang chờ áp dụng
  const goRange = (r) => { setRange({ ...r, wait: true }); if (r.tf !== tf) setTf(r.tf); };
  const goDate = (t) => goRange({ label: "", tf: fitTf(tf, t, fx), from: t, date: true });
  useEffect(() => {
    if (!range?.wait || range.tf !== tf || data.key !== key || !data.ltf.length) return undefined;
    let off = false;
    const step = TF[tf].ms / 1000;
    const apply = () => {
      if (off) return;
      // chờ biểu đồ đổ nến mới xong rồi mới đặt vùng nhìn
      setTimeout(() => { chartApi.current?.show(range.date ? range.from - 60 * step : range.from, range.date ? range.from + 60 * step : range.to ?? null); }, 60);
      setRange((r) => (r ? { ...r, wait: false } : r));
    };
    if (data.ltf[0].time <= range.from - (range.date ? 60 * step : 0)) apply();
    else loadOlder().then((added) => { if (added === 0) apply(); });
    return () => { off = true; };
  }, [range, tf, data.key, data.ltf.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const s = ta?.summary;
  const stale = data.key !== key; // đang hiện nến/giá của coin/khung cũ → làm mờ + hiện đang tải
  const usedMkt = fx ? "mt5" : data.key === key && data.market ? data.market : AVAIL.get(`${mkt}|${sym}`) === false ? otherMkt(mkt) : mkt;
  const price = (tick?.sym === sym ? tick.price : null) || (data.key.startsWith(sym + "-") ? s?.price : null);
  const prec = fx ? fxDigits(sym) ?? precisionOf(price) : precisionOf(price);
  const ai = cache[aiKey];

  // Lệnh bot demo trên biểu đồ (chỉ chủ): các cặp của bot × M5/M15 — tính lười, dùng chung kết quả 5 phút
  const session = isOwner && !fx ? settings.paperBot || null : null;
  const sessKey = sessKeyOf(session);
  const botEligible = !!session && cfgOf(session).coins.includes(sym) && (tf === "5m" || tf === "15m"); // cặp bot đang chạy (user tự thêm/sửa/xoá)
  const [botOn, setBotOn] = useState(() => { cleanOnce(); return ls.get("qws_mkt_bot", false) === true; });
  const [bot, setBot] = useState(() => ({ key: BOT.key, trades: BOT.trades, busy: false, err: "" }));
  const botShow = botEligible && botOn && !!session;
  useEffect(() => {
    if (!active || !botShow) return undefined;
    let off = false;
    const go = () => {
      setBot((b) => ({ ...b, busy: true, err: "" }));
      demoTrades(session).then((trades) => { if (!off) setBot({ key: sessKey, trades, busy: false, err: "" }); }, (e) => { if (!off) setBot((b) => ({ ...b, busy: false, err: e.message || String(e) })); });
    };
    go();
    const t = setInterval(() => { if (!document.hidden && activeRef.current) go(); }, BOT_TTL);
    return () => { off = true; clearInterval(t); };
  }, [active, botShow, sessKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const botList = useMemo(() => (botShow && bot.key === sessKey && bot.trades ? bot.trades.filter((t) => t.coin === sym && t.tf === tf) : []), [botShow, bot, sessKey, sym, tf]);
  const botMarks = useMemo(() => {
    const m = [];
    for (const t of botList) {
      m.push({ time: Math.floor(t.entryAt / 1000), position: t.side === 1 ? "belowBar" : "aboveBar", color: t.side === 1 ? "#10b981" : "#f43f5e", shape: t.side === 1 ? "arrowUp" : "arrowDown", text: t.side === 1 ? "L" : "S" });
      if (t.exitAt && t.r != null) m.push({ time: barOpenSec(tf, t.exitAt - 1), position: t.side === 1 ? "aboveBar" : "belowBar", color: t.r >= 0 ? "#059669" : "#e11d48", shape: "circle", text: sR(t.r, 1) });
    }
    return m;
  }, [botList, tf]);
  const botStat = useMemo(() => {
    const done = botList.filter((t) => !t.open && t.r != null), from = (data.ltf[0]?.time || 0) * 1000;
    return { n: botList.length, win: done.filter((t) => t.r > 0.05).length, loss: done.filter((t) => t.r < -0.05).length, open: botList.filter((t) => t.open).length, sumR: done.reduce((a, t) => a + t.r, 0), inView: botList.filter((t) => t.entryAt >= from).length };
  }, [botList, data.ltf]);
  // 14/11: thẻ "Bot demo đánh giá" — trạng thái mã theo luật bot (SW3 phương án D) + thành tích demo; gửi kèm AI làm 1 yếu tố quyết định
  const bv = useSw3Now(sym, session && isSW3(session) ? session : null, active && !fx);
  const [allBot, setAllBot] = useState(null);
  useEffect(() => {
    if (!active || !session) return undefined;
    let off = false;
    demoTrades(session).then((t) => { if (!off) setAllBot({ key: sessKey, t }); }, () => {});
    return () => { off = true; };
  }, [active, sessKey, sym]); // eslint-disable-line react-hooks/exhaustive-deps
  const botRec = useMemo(() => {
    const l = allBot?.key === sessKey ? allBot.t.filter((t) => t.coin === sym) : null;
    if (!l) return null;
    const done = l.filter((t) => !t.open && t.r != null), op = l.filter((t) => t.open);
    return { n: l.length, done: done.length, win: done.filter((t) => t.r > 0.05).length, sumR: done.reduce((a, t) => a + t.r, 0), open: op.length, uR: op.length ? op.reduce((a, t) => a + (t.uR || 0), 0) : null };
  }, [allBot, sessKey, sym]);
  const sessCfg = session ? cfgOf(session) : null, inSess = !!sessCfg && sessCfg.coins.includes(sym) && sessCfg.tfs.includes(tf);

  // Nhãn trên biểu đồ: từng cái 3 mức có nhãn → chỉ đường → ẩn (nhớ trên máy này, dùng chung cho mọi ô)
  const [tags, setTags] = useState(loadTags);
  // Đường Key Volume / Protected / POC + Entry/SL/TP của AI + lệnh bot demo đang mở vẽ lên biểu đồ
  // Lệnh EA MT5 (chỉ ở thị trường Forex, chỉ chủ): vị thế/lệnh chờ/lịch sử của EA QWS_Gop vẽ lên chart — dữ liệu cùng bảng qws_mt5_bot
  const [eaOn, setEaOn] = useState(() => { cleanOnce(); return ls.get("qws_fx_ea", false) === true; });
  const eaData = useEaTrades(fx && isOwner && active && eaOn);
  const eaView = useMemo(() => (fx && isOwner && eaOn ? eaOverlay(eaData, sym, TF[tf].ms / 1000) : null), [fx, isOwner, eaOn, eaData, sym, tf]);
  // Cảnh báo giá (27/11): kho chung + đường cảnh báo đang chờ trên biểu đồ (mọi ô cùng mã)
  const alertStore = usePriceAlerts(isOwner && active);
  const pairOf = (x) => (fx ? x : `${x}USDT`);
  const alertLines = (x) => (alertStore.alerts || []).filter((a) => a && !a.firedAt && (a.market === "mt5") === fx && a.symbol === pairOf(x))
    .map((a) => ({ price: a.price, color: "#f59e0b", title: `Cảnh báo ${a.op === ">=" ? "≥" : "≤"}${a.note ? ` · ${a.note.slice(0, 16)}` : ""}`, style: 1, width: 1 }));
  const addAlertAt = async (x, at, now, mk) => { // công cụ chuông: bấm vào mức giá → cảnh báo (giá cao hơn hiện tại = báo khi lên ≥, thấp hơn = báo khi xuống ≤)
    if (!(at > 0)) return false;
    return alertStore.add({ symbol: pairOf(x), market: fx ? "mt5" : mk || usedMkt, op: now && at < now ? "<=" : ">=", price: at });
  };
  // Cảnh báo theo đường vẽ (30/12): hình nào đang được canh (hiện chuông), bật / tắt, và đi theo khi kéo / xoá hình
  const prefs = useChartPrefs();
  const alerted = useMemo(() => {
    const m = new Map();
    for (const a of alertStore.lines) if (a && !a.firedAt) { if (!m.has(a.symbol)) m.set(a.symbol, new Set()); m.get(a.symbol).add(a.drawId); }
    return m;
  }, [alertStore.lines]);
  const toggleLineAlert = (x, d, ctx) => {
    if (!ctx) return alertStore.writeLines((list) => list.filter((a) => a.firedAt || a.drawId !== d.id));
    const add = alertsFor(d, { symbol: pairOf(x), market: fx ? "mt5" : usedMkt, ...ctx });
    if (!add.length) return Promise.resolve(false);
    return alertStore.writeLines((list) => [...list.filter((a) => a.firedAt || a.drawId !== d.id), ...add]);
  };
  const lines = useMemo(() => {
    const out = buildLines({ levels: ta?.series.levels || [], ai, tags });
    if (eaView) out.push(...eaView.lines);
    out.push(...alertLines(sym));
    for (const t of botList) if (t.open) {
      out.push({ price: t.entry, color: "#8b5cf6", title: `Bot ${t.side === 1 ? "LONG" : "SHORT"}`, style: 0, width: 2 });
      out.push({ price: t.sl, color: "#e11d48", title: "Bot SL", style: 2 }, { price: t.tp, color: "#059669", title: "Bot TP", style: 2 });
    }
    return out;
  }, [ai, ta, botList, tags, eaView, alertStore.alerts, sym]); // eslint-disable-line react-hooks/exhaustive-deps

  // Nhiều biểu đồ (1 / 2 / 4 / 6 ô): ô đang chọn = coin + khung của cả trang (AI, chỉ báo, cảnh báo giá bên dưới)
  const [grid, setGridState] = useState(() => loadGrid(fx));
  const setGrid = (g) => { setGridState(g); saveGrid(g, fx); };
  const multi = grid.n > 1;
  const [flowOnCoin, setFlowOn] = useState(loadFlows);
  // Forex: MT5/Kraken không có mua/bán chủ động → lớp dòng tiền tắt. 09/12: mã lấy từ Binance (vàng, bạc, dầu…) có mua/bán thật → bật được Delta/CVD
  const fxFlow = fx && fxPub(sym)?.src === "binance";
  const flowOn = fx ? (fxFlow ? { ...flowOnCoin, oi: false, big: false, liq: false, badge: false } : NOFLOW) : flowOnCoin;
  const { flow, w: whale, fut: flowFut } = useFlow(sym, tf, usedMkt, data.key === key ? data.ltf : NONE, multi ? NOFLOW : flowOn); // dấu chân dòng tiền lớn (lưới: từng ô tự lấy)
  const setLayout = (n) => {
    const active = grid.active < n ? grid.active : 0; // ô đang chọn mang theo coin/khung đang xem
    setGrid({ ...grid, n, active, cells: grid.cells.map((c, j) => (j === active ? { sym, tf } : c)) });
  };
  const onActiveCell = (c) => { if (c.sym !== sym) setSym(c.sym); if (c.tf !== tf) setTf(c.tf); };
  const applyPreset = (g) => { setGrid(g); onActiveCell(g.cells[g.active]); }; // mẫu "4 khung" / "4 coin": trang theo ô được chọn
  useEffect(() => { // đổi coin ở thanh trên / mở lại phân tích cũ → ô đang chọn đổi theo
    if (!multi) return;
    const c = grid.cells[grid.active];
    if (!c || (c.sym === sym && c.tf === tf)) return;
    setGrid({ ...grid, cells: grid.cells.map((x, j) => (j === grid.active ? { sym, tf } : grid.link && c.sym !== sym ? { ...x, sym } : x)) });
  }, [sym, tf]); // eslint-disable-line react-hooks/exhaustive-deps
  const aiFor = (c) => cache[`${c.sym}-${c.tf}`];

  // So sánh mã (30/12): mã thứ hai chồng lên biểu đồ 1 ô, mở ra mặc định không so gì
  const [cmpPick, setCmpPick] = useState(null); // { sym, market }
  const [cmpAt, setCmpAt] = useState(undefined); // hộp chọn: undefined = đóng, null = giữa màn, DOMRect = dưới nút
  const cmpOn = !!cmpPick && cmpPick.sym !== sym && !multi;
  const cmp = useCompare(cmpOn ? cmpPick : null, TF[tf].api, data.ltf?.[0]?.time, active);
  const cmpProp = useMemo(() => (cmpOn ? { sym: cmpPick.sym, candles: cmp.candles, err: cmp.err, onClose: () => setCmpPick(null) } : null), [cmpOn, cmpPick, cmp.candles, cmp.err]);
  const cmpOptions = useMemo(() => [
    ...(fx ? FX_DEFAULT : watch).map((s) => ({ sym: s, market: fx ? "mt5" : "futures" })),
    ...(fx ? DEFAULT_WATCH : FX_DEFAULT).map((s) => ({ sym: s, market: fx ? "futures" : "mt5" })),
  ], [fx, watch]);
  const openCompare = (at) => setCmpAt((v) => (v === undefined ? at : undefined));

  // Hình vẽ (06/11, chỉ chủ): settings.coinDrawings[coin] — lưu cloud, mọi máy của chủ thấy; thành viên không nhận khoá này
  const [tool, setTool] = useState("cursor");
  const [selDraw, setSelDraw] = useState(null);
  const [drawHidden, setDrawHidden] = useState(() => ls.get("qws_mkt_draw_hidden", false) === true);
  const setHidden = (v) => { setDrawHidden(v); ls.set("qws_mkt_draw_hidden", v); if (v) setTool("cursor"); };
  const undoRef = useRef({}); // hoàn tác (27/11): các bản danh sách hình trước đó theo mã, chỉ trong phiên này
  const [undoN, setUndoN] = useState(0);
  const saveDrawings = (coin, list, noUndo = false) => {
    const cur = settingsRef.current?.coinDrawings || {};
    if (!noUndo) { const h = undoRef.current[coin] || []; h.push(Array.isArray(cur[coin]) ? cur[coin] : []); undoRef.current[coin] = h.slice(-40); setUndoN((n) => n + 1); }
    const next = { ...cur, [coin]: list };
    if (!list.length) delete next[coin];
    settingsRef.current = { ...settingsRef.current, coinDrawings: next }; // 2 lần sửa liền nhau không đè nhau
    setSettings({ coinDrawings: next });
    const sync = syncLineAlerts(alertStore.lines, cur[coin], list, { symbol: pairOf(coin), price: coin === sym ? price : null });
    if (sync) alertStore.writeLines((all) => applySync(all, sync, pairOf(coin)));
  };
  const undoDraw = (coin) => { const h = undoRef.current[coin]; if (!h?.length) return; saveDrawings(coin, h.pop(), true); setSelDraw(null); setUndoN((n) => n + 1); };
  const drawingsOf = (coin) => (settings.coinDrawings && Array.isArray(settings.coinDrawings[coin]) ? settings.coinDrawings[coin] : NONE);
  const drawScale = useMemo(() => makeScale(data.ltf || []), [data.ltf]);

  // Tua lại nến + tự trade (27/11): thay biểu đồ thường bằng ReplayTrainer; phiên đã lưu ở settings.replaySessions (cloud, 30 phiên)
  const [replay, setReplay] = useState(false);
  const [btMode, setBtMode0] = useState(() => (ls.get("qws_bt_mode", "manual") === "rule" ? "rule" : "manual")); // kiểu backtest: tua lại tay | theo luật tự động
  const setBtMode = (m) => { setBtMode0(m); ls.set("qws_bt_mode", m); };
  const replaySaved = useMemo(() => (Array.isArray(settings.replaySessions) ? settings.replaySessions : []).filter((x) => (x.market === "mt5") === fx), [settings.replaySessions, fx]);
  const saveReplay = (sm) => { if (!isOwner) return; const prev = Array.isArray(settingsRef.current?.replaySessions) ? settingsRef.current.replaySessions : []; setSettings({ replaySessions: [sm, ...prev.filter((x) => x.id !== sm.id)].slice(0, 30) }); };

  // Toàn màn hình (27/11): biểu đồ phủ cả màn hình + chọn mã ngay trong biểu đồ. Có API toàn màn hình thì dùng (ẩn cả thanh trình duyệt), iPhone không có → chỉ phủ trang
  const [full, setFull] = useState(false);
  const fsApi = useRef(false), toolRef = useRef(tool); toolRef.current = tool;
  const enterFull = () => { setFull(true); const el = document.documentElement; if (el.requestFullscreen) el.requestFullscreen().then(() => { fsApi.current = true; }).catch(() => {}); };
  const exitFull = () => { setFull(false); if (fsApi.current && document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); fsApi.current = false; };
  useEffect(() => {
    if (!full) return;
    const onFs = () => { if (!document.fullscreenElement && fsApi.current) { fsApi.current = false; setFull(false); } }; // Esc của trình duyệt thoát toàn màn hình → thoát luôn chế độ phủ
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    document.addEventListener("fullscreenchange", onFs);
    return () => { document.removeEventListener("fullscreenchange", onFs); document.body.style.overflow = prev; };
  }, [full]);
  // Phím tắt vẽ (1 chỗ cho cả lưới nhiều ô): Ctrl/⌘+Z hoàn tác, Alt+chữ chọn công cụ, Esc thoát toàn màn hình
  const symRef = useRef(sym); symRef.current = sym;
  const fullRef = useRef(full); fullRef.current = full;
  useEffect(() => {
    if (!active) return;
    const onKey = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target?.tagName || "") || e.target?.isContentEditable) return;
      if (e.key === "Escape" && fullRef.current && (!isOwner || toolRef.current === "cursor")) { exitFull(); return; }
      if (!isOwner) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.code === "KeyZ") { e.preventDefault(); undoDraw(symRef.current); return; }
      if (e.altKey && !e.ctrlKey && !e.metaKey && TOOL_KEYS[e.code]) { e.preventDefault(); setTool(TOOL_KEYS[e.code]); if (drawHidden) setHidden(false); return; }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });  
  // Máy tính: công cụ vẽ thành cột dọc bên trái, 3 nút của biểu đồ lên thanh trên (30/12, gọn kiểu TradingView)
  const phone = usePhone();
  const land = useShortLand();
  const sideDraw = isOwner && !phone && !replay && (multi ? embedded && !full : !err);
  // Xoay ngang: bản thường đã trọn màn, lớp "toàn màn hình" lại chồng chữ lên trục thời gian → tự thoát
  useEffect(() => { if (land && full) exitFull(); }, [land, full]);
  // Đang xem lại quá khứ → trang ngoài giấu giá hôm nay của mã này (cột giá, chi tiết mã)
  useEffect(() => { onReplay?.(replay); }, [replay]); // eslint-disable-line react-hooks/exhaustive-deps
  const [toolsEl, setToolsEl] = useState(null);
  // Máy tính: thanh trên hẹp (khung biểu đồ dưới 1040px) thì nút ít dùng vào "⋯" để thanh luôn 1 hàng
  const [headBox, setHeadBox] = useState(null), [headW, setHeadW] = useState(0);
  useLayoutEffect(() => {
    if (!headBox || typeof ResizeObserver === "undefined") return undefined;
    const fit = () => setHeadW(headBox.clientWidth);
    fit(); const ro = new ResizeObserver(fit); ro.observe(headBox);
    return () => ro.disconnect();
  }, [headBox]);
  const tight = headW > 0 && headW < 1040;
  // Chart cao vừa tới đáy màn hình dù thanh trên xuống 1 hay 2 hàng, có dải sự kiện hay không: đo vị trí thật, không trừ số cố định
  const [chartBox, setChartBox] = useState(null);
  useLayoutEffect(() => {
    if (!chartBox) return;
    const fit = () => chartBox.style.setProperty("--chart-top", `${Math.round(chartBox.getBoundingClientRect().top + window.scrollY)}px`);
    fit();
    if (typeof ResizeObserver === "undefined") return;
    // body cao cố định 100% nên không báo gì: theo dõi từng khung bao ngoài (dải sự kiện được chèn vào sau, thanh trên xuống hàng)
    const ro = new ResizeObserver(fit), mo = new MutationObserver(fit);
    for (let el = chartBox.parentElement; el && el !== document.body; el = el.parentElement) { ro.observe(el); mo.observe(el, { childList: true }); }
    return () => { ro.disconnect(); mo.disconnect(); };
  }, [chartBox]);
  const drawBar = (vertical) => <DrawBar vertical={vertical} tool={tool} setTool={setTool} sel={selDraw} setSel={setSelDraw} hidden={drawHidden} setHidden={setHidden} items={drawingsOf(sym)} onChange={(list) => saveDrawings(sym, list)} alerted={alerted.get(pairOf(sym))} onLineAlert={isOwner ? (d) => toggleLineAlert(sym, d, alerted.get(pairOf(sym))?.has(d.id) ? null : { price, wk: weekendGap(data.ltf || []), log: prefs.log && !cmpPick }) : undefined} sym={sym} onUndo={() => undoDraw(sym)} canUndo={undoN >= 0 && !!undoRef.current[sym]?.length} scale={drawScale} />;
  const btnText = embedded && !full ? "hidden min-[1900px]:inline" : "hidden sm:inline";
  const drawFor = (c) => (isOwner ? { items: drawingsOf(c.sym), tool, setTool, sel: selDraw, setSel: setSelDraw, hidden: drawHidden, tf: c.tf, onChange: (list) => saveDrawings(c.sym, list), onAlert: (at, now) => addAlertAt(c.sym, at, now), alerted: alerted.get(pairOf(c.sym)), onLineAlert: (d, ctx) => toggleLineAlert(c.sym, d, ctx) } : undefined);

  // Gõ mã mới → kiểm tra có cặp X/USDT trên sàn đang chọn (không có → thử sàn kia) rồi mới chuyển + thêm vào danh sách theo dõi
  const pickSym = async (v) => {
    const x = fx ? (v || "").toUpperCase().replace(/[^A-Z0-9]/g, "") : (v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/USDT$/, "");
    if (!x || qBusy) return;
    setQErr(""); setQNote("");
    if (!watch.includes(x)) {
      setQBusy(true);
      let found = null;
      try {
        for (const m of fx ? ["mt5"] : [mkt, otherMkt(mkt)]) { const ok = await symbolExists(x, m); AVAIL.set(`${m}|${x}`, ok); if (ok) { found = m; break; } }
      } catch (e) { setQBusy(false); setQErr(fx ? e.message || "Không kiểm tra được mã MT5 — thử lại" : "Không kiểm tra được mã (lỗi mạng) — thử lại"); return; }
      setQBusy(false);
      if (!found) { setQErr(fx ? `Sàn MT5 (IC Markets) không có mã ${x}` : `Không có cặp ${x}/USDT trên Binance Futures lẫn Spot`); return; }
      if (!fx && found !== mkt) setQNote(`${x} không có trên ${MARKETS[mkt].label} — đang xem ${MARKETS[found].label}`);
      const nw = [...extraWatch, x].slice(-MAX_WATCH_EXTRA); setExtraWatch(nw); ls.set(K.watch, nw);
    }
    setSym(x); setQ("");
  };
  const removeWatch = (x) => { const nw = extraWatch.filter((w) => w !== x); setExtraWatch(nw); ls.set(K.watch, nw); };

  // Lưu bản gọn lên cloud (settings.coinAnalyses, 60 bản mới nhất) để mọi máy xem + tự chấm đúng/sai
  const saveAnalysis = (r) => {
    const pick = (r.setups || []).find((x) => x.valid) || null, at = r.at || Date.now();
    const head = String(r.headline || "").trim(), wait = !pick && r.wait_for ? `Chờ: ${r.wait_for}` : "";
    const rec = {
      id: `${at}-${sym}-${tf}`, symbol: fx ? sym : `${sym}USDT`, market: usedMkt, tf, at,
      side: pick ? (pick.direction === "short" ? "SHORT" : "LONG") : null,
      entry: pick?.entry ?? null, sl: pick?.stop_loss ?? null, tp: pick?.take_profit?.[0] ?? null,
      summary: [head, wait].filter(Boolean).join(" · ").slice(0, 200),
    };
    const prev = Array.isArray(settingsRef.current?.coinAnalyses) ? settingsRef.current.coinAnalyses : [];
    setSettings({ coinAnalyses: [rec, ...prev.filter((x) => x.id !== rec.id)].sort((a, b) => b.at - a.at).slice(0, 60) });
  };
  // Lớp AI tắt sẵn như mọi lớp; người dùng chủ động phân tích / mở lại bản cũ thì bật để thấy vùng vào–cắt lỗ
  const showAiLayer = () => setTags((t) => { if (t.ai !== "off") return t; const n = { ...t, ai: "full" }; saveTags(n); return n; });
  const runAI = async () => {
    if (!s || stale) return; // chưa tải xong coin mới → không gửi dữ liệu coin cũ cho AI
    setAiBusy(true); setAiErr("");
    try {
      const r = await aiMarketAnalysis({ symbol: sym, tf: TF[tf].label, htf: TF[tf].htf, summary: s, htfSummary: htfContext(data.htf), candles: compactCandles(data.ltf, 40), apiKey: settings.openaiKey, model: "gpt-4o", venue, bot: fx || bv.coin !== sym ? null : sw3Brief(bv.v, botRec, price), news: await import("../lib/newsFeed.js").then(async (m) => { await Promise.all([m.loadFeed("tin"), m.loadFeed("lich")]); return m.newsBrief(fx ? "forex" : "coin", sym); }).catch(() => null) });
      const next = { ...cache, [aiKey]: { ...r, priceAt: price, market: usedMkt } };
      const keys = Object.keys(next).sort((a, b) => (next[b].at || 0) - (next[a].at || 0)).slice(0, 12); // giữ 12 bản gần nhất trên máy này
      const trimmed = Object.fromEntries(keys.map((k) => [k, next[k]]));
      setCache(trimmed); ls.set(K.ai, trimmed);
      saveAnalysis(r);
      showAiLayer();
    } catch (e) { setAiErr(e.message || String(e)); }
    setAiBusy(false);
  };
  const analyses = useMemo(() => (Array.isArray(settings.coinAnalyses) ? settings.coinAnalyses : []).filter((r) => (r.market === "mt5") === fx).sort((a, b) => b.at - a.at), [settings.coinAnalyses, fx]); // bản Coin và bản Forex chung 1 kho cloud, tách theo nguồn
  const openAnalysis = (r) => {
    const base = (r.symbol || "").replace(/USDT$/, "");
    if (!base) return;
    showAiLayer();
    if (!watch.includes(base)) { const nw = [...extraWatch, base].slice(-MAX_WATCH_EXTRA); setExtraWatch(nw); ls.set(K.watch, nw); }
    setSym(base); if (TF[r.tf]) setTf(r.tf); if (!fx && COIN_MARKETS.includes(r.market)) setMkt(r.market);
    try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch { /* bỏ qua */ }
  };

  const trendTone = s?.structure.trend === "tăng" ? "emerald" : s?.structure.trend === "giảm" ? "rose" : "slate";
  const rsiV = s?.momentum.rsi;
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`; };

  // Tín hiệu tự phát hiện theo bộ kiến thức (nến đã đóng)
  const sig = s ? [
    ...s.vsa.flatMap((b) => b.tags.map((t) => ({ t: `${b.barsAgo} nến trước · ${t}`, tone: /CAO TRÀO MUA|BẪY PHÁ ĐỈNH|KHÔNG CÓ CẦU|DẤU HIỆU YẾU|CHẶN ĐÀ khi tăng|PHÂN KỲ/.test(t) ? "rose" : "emerald" }))),
    ...s.sfp.map((x) => ({ t: `Quét thanh khoản ${x.dir} · mốc ${px(x.level)} · khối lượng ${fmtNum(x.volRel, 1)}× TB · ${x.valid}`, tone: x.dir.startsWith("tăng") ? "emerald" : "rose" })),
    ...(s.sideway.fakeout ? [{ t: `Phá giả hộp đi ngang: ${s.sideway.fakeout}`, tone: "amber" }] : []),
    ...s.volumeDivergence.map((t) => ({ t, tone: t.includes("ÂM") ? "rose" : "emerald" })),
    ...s.momentum.divergence.map((t) => ({ t, tone: t.includes("âm") ? "rose" : "emerald" })),
    ...s.patterns.map((x) => ({ t: `${x.name} · ${x.ago} nến trước`, tone: /TĂNG|râu dài phía dưới/.test(x.name) ? "emerald" : /GIẢM|râu dài phía trên/.test(x.name) ? "rose" : "slate" })),
  ].filter((x, i, arr) => arr.findIndex((y) => y.t === x.t) === i) : []; // bỏ dòng trùng (vd 2 đỉnh swing cùng bị quét ở 1 mức giá)
  const main = ai?.setups?.[0], others = ai?.setups?.slice(1) || [];
  const DETAIL = ai ? [["Khung lớn", ai.htf_context], ["Wyckoff", ai.wyckoff_phase], ["Bộ lọc xu hướng", ai.trend_filter], ["SMC", ai.smc], ["Thanh khoản", ai.liquidity], ["Price action", ai.price_action], ["Khối lượng", ai.volume], ["VSA", ai.vsa], ["Động lượng", ai.momentum]].filter(([, v]) => v) : [];

  // Khung AI kết luận + phiếu lệnh: cột phải (nhiều ô → xuống dưới lưới); trang Thị trường mới đặt vào khung phải (aiSlot)
  const aiCard = (
        <Card className={`!p-3 ${multi && !aiSlot ? "xl:col-span-3" : ""}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 whitespace-nowrap text-[14px] font-extrabold text-slate-800"><Sparkles size={15} className="text-indigo-500" /> AI · {sym} {TF[tf].label}</div>
            <button onClick={runAI} disabled={aiBusy || !hasKey || !s || stale} className="ml-auto flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white shadow disabled:opacity-40">
              {aiBusy ? <><Loader2 size={13} className="animate-spin" /> Đang phân tích…</> : <><Sparkles size={13} /> {ai ? "Phân tích lại" : "Phân tích"}</>}
            </button>
          </div>
          {!hasKey && <div className="mt-2 flex items-center gap-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[12px] font-semibold text-amber-700"><SettingsIcon size={13} /> Chưa có API key OpenAI — vào Cài đặt.</div>}
          {aiErr && <div className="mt-2 rounded-lg bg-rose-50 px-2.5 py-2 text-[12px] font-semibold text-rose-600">{aiErr}</div>}
          {!ai ? (
            <div className="mt-3 rounded-xl bg-slate-50 px-3 py-6 text-center text-[12px] text-slate-500">Bấm <b>Phân tích</b> để AI đọc khối lượng, động lượng, SMC, price action theo bộ kiến thức của anh và đưa ra điểm vào / cắt lỗ / chốt lời.</div>
          ) : (
            <div className="mt-2.5 space-y-2.5">
              <div className="flex items-center gap-2">
                <span className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-extrabold text-white ${ai.bias === "tăng" ? "bg-emerald-500" : ai.bias === "giảm" ? "bg-rose-500" : "bg-slate-500"}`}>
                  {ai.bias === "tăng" ? <TrendingUp size={13} /> : ai.bias === "giảm" ? <TrendingDown size={13} /> : <Minus size={13} />} {ai.bias === "tăng" ? "Thiên tăng" : ai.bias === "giảm" ? "Thiên giảm" : "Đi ngang"}
                </span>
                <div className="flex flex-1 items-center gap-1.5 text-[11px] font-bold text-slate-500">
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${ai.confidence >= 65 ? "bg-emerald-500" : ai.confidence >= 45 ? "bg-amber-500" : "bg-rose-400"}`} style={{ width: `${ai.confidence}%` }} /></div>
                  tin cậy {ai.confidence}%
                </div>
              </div>
              {ai.headline && <div className="text-[13px] font-bold leading-snug text-slate-800">{ai.headline}</div>}
              {main ? <TradeTicket s={main} /> : (
                <div className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-[12px] text-slate-600"><Target size={14} className="mt-0.5 shrink-0 text-slate-400" /><span><b>Chưa có điểm vào đẹp.</b> {ai.wait_for}</span></div>
              )}
              {others.length > 0 && (
                <details className="group">
                  <summary className="cursor-pointer list-none text-[11px] font-bold text-slate-500 hover:text-indigo-600">▸ {others.length} kịch bản phụ</summary>
                  <div className="mt-1.5 space-y-2">{others.map((x, i) => <TradeTicket key={i} s={x} compact />)}</div>
                </details>
              )}
              {main && ai.wait_for && <div className="text-[11.5px] leading-snug text-slate-500"><b className="text-slate-600">Chờ thêm:</b> {ai.wait_for}</div>}
              {(ai.key_levels.support.length > 0 || ai.key_levels.resistance.length > 0) && (
                <div className="space-y-1 text-[11.5px]">
                  {ai.key_levels.resistance.length > 0 && <div className="flex flex-wrap items-center gap-1"><span className="w-16 font-bold text-rose-600">Kháng cự</span>{ai.key_levels.resistance.map((v) => <span key={v} className="rounded bg-rose-50 px-1.5 py-0.5 font-mono font-bold text-rose-700">{px(v)}</span>)}</div>}
                  {ai.key_levels.support.length > 0 && <div className="flex flex-wrap items-center gap-1"><span className="w-16 font-bold text-emerald-600">Hỗ trợ</span>{ai.key_levels.support.map((v) => <span key={v} className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono font-bold text-emerald-700">{px(v)}</span>)}</div>}
                </div>
              )}
              {ai.bot_view && <div className="flex items-start gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11.5px] leading-snug text-indigo-800"><Bot size={13} className="mt-0.5 shrink-0" /><span><b>Đối chiếu bot:</b> {ai.bot_view}</span></div>}
              {ai.risk_note && <div className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11.5px] leading-snug text-amber-800"><ShieldAlert size={13} className="mt-0.5 shrink-0" /> {ai.risk_note}</div>}
              <div className="text-[10.5px] text-slate-400">Phân tích {ago(ai.at)} · giá lúc đó {px(ai.priceAt)}{ai.market ? ` · ${MARKETS[ai.market]?.label}` : ""}</div>
            </div>
          )}
        </Card>
  );

  // Chỉ báo gọn theo nhóm + tín hiệu nến/AI chi tiết (dùng ở cả bố cục cũ và thanh tab dưới biểu đồ)
  const indCard = s && (
          <Card className={`!p-3 transition-opacity ${stale ? "opacity-40" : ""}`}>
            <div className="space-y-2.5">
              <Group title="Xu hướng">
                <Row label={<Term k="smc">Cấu trúc</Term>} value={s.structure.trend} tone={trendTone} sub={s.structure.lastEvent ? `${({ BOS: "Tiếp diễn", CHoCH: "Đảo chiều" })[s.structure.lastEvent.kind] || s.structure.lastEvent.kind} ${s.structure.lastEvent.dir} · ${s.structure.lastEvent.barsAgo} nến trước` : "chưa có BOS"} />
                <Row label={<Term k="ema20">TB 20/50 nến</Term>} value={s.ema.stack.split(" ")[0]} tone={s.ema.stack.startsWith("tăng") ? "emerald" : s.ema.stack.startsWith("giảm") ? "rose" : "slate"} sub={`${px(s.ema.e20)} / ${px(s.ema.e50)}`} />
                <Row label={<Term k="eaFilter" />} value={s.trendFilter.priceVsEma200.startsWith("trên") ? "ưu tiên MUA" : s.trendFilter.priceVsEma200.startsWith("dưới") ? "ưu tiên BÁN" : "—"} tone={s.sideway.isSideway ? "amber" : s.trendFilter.priceVsEma200.startsWith("trên") ? "emerald" : "rose"} sub={`ADX ${fmtNum(s.trendFilter.adx, 0)}${s.trendFilter.adxOk ? " ✓" : " yếu"} · ${s.sideway.isSideway ? "đi ngang" : "có xu hướng"}`} />
                <Row label={<Term k="range" />} value={s.range100.position.split(" (")[0]} tone={s.range100.position.includes("premium") ? "rose" : s.range100.position.includes("discount") ? "emerald" : "slate"} />
              </Group>
              <Group title="Động lượng & khối lượng">
                <Row label={<Term k="rsi" />} value={fmtNum(rsiV, 1)} tone={rsiV > 70 ? "rose" : rsiV < 30 ? "emerald" : "slate"} sub={rsiV > 70 ? "quá mua" : rsiV < 30 ? "quá bán" : s.momentum.divergence[0] || "trung tính"} />
                <Row label={<Term k="macd" />} value={s.momentum.macdHist > 0 ? "dương" : "âm"} tone={s.momentum.macdHist > 0 ? "emerald" : "rose"} sub={s.momentum.macdCross ? `${s.momentum.macdCross.dir} ${s.momentum.macdCross.ago} nến trước` : (Math.abs(s.momentum.macdHist) > Math.abs(s.momentum.macdHistPrev || 0) ? "đang mạnh lên" : "đang yếu đi")} />
                <Row label="Khối lượng nến đóng" value={`${fmtNum(s.volume.relVolLastClosed, 2)}× TB`} tone={s.volume.relVolLastClosed > 1.5 ? "amber" : "slate"} sub={`mua chủ động 20 nến ${fmtPct((s.volume.buyRatio20 || 0) * 100, 0)}`} />
                <Row label={<Term k="atr">Biến động (ATR)</Term>} value={fmtPct(s.volatility.atrPct, 2)} sub={px(s.volatility.atr)} />
              </Group>
              <Group title="Vùng giá quan trọng">
                <Row label={<Term k="kvUp">Vùng khối lượng lớn</Term>} value={s.keyVolume.maxVolume100 ? `${px(s.keyVolume.maxVolume100.bottom)}–${px(s.keyVolume.maxVolume100.top)}` : "—"} tone="amber" sub={s.keyVolume.maxVolume100 ? `${fmtNum(s.keyVolume.maxVolume100.volX, 1)}× TB${s.keyVolume.maxVolume100.defended ? " · đã được bảo vệ" : ""}` : ""} />
                <Row label={<Term k="protH">Đỉnh / đáy bảo vệ</Term>} value={`${px(s.protected.protectedHigh?.price)} / ${px(s.protected.protectedLow?.price)}`} tone="indigo" sub={s.protected.protectedLow?.broken ? "đã thủng đáy bảo vệ!" : s.protected.protectedHigh?.broken ? "đã vượt đỉnh bảo vệ!" : "chưa bị phá"} />
                <Row label={<Term k="poc" />} value={px(s.volumeProfile?.poc)} sub={s.volumeProfile?.hvn?.[0] ? `HVN ${px(s.volumeProfile.hvn[0].bottom)}–${px(s.volumeProfile.hvn[0].top)}` : ""} />
                <Row label={<Term k="obfvg" />} value={`${s.orderBlocks.length} / ${s.fvg.length}`} tone="indigo" />
              </Group>
            </div>
          </Card>
        );
  const sigCard = (
        <Card className={`!p-3 ${embedded ? "" : "xl:col-span-2"}`}>
          <div className="mb-2 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400"><Radar size={13} /> Tín hiệu nến đã đóng ({sig.length}) <InfoTip label="Các tín hiệu này là gì">Máy tự đọc các nến ĐÃ ĐÓNG gần nhất. <b>Xanh</b> = nghiêng về tăng, <b>đỏ</b> = nghiêng về giảm, <b>vàng</b> = cần chú ý. Gồm: (1) <b>Khối lượng–giá</b> (VSA): so khối lượng với độ dài nến để đoán tay to đang gom hay xả, vd "Cạn cung" = giảm yếu, ít người bán. (2) <b>Quét thanh khoản</b> (SFP): râu nến chọc qua đỉnh/đáy cũ rồi đóng lại vào trong — thường là bẫy cắt lỗ. (3) <b>Mẫu nến</b>: nhấn chìm, râu dài, nến mẹ… "N nến trước" = cách nến đang chạy N nến. Chỉ để tham khảo, bot D không dùng các tín hiệu này để vào lệnh; không phải tư vấn đầu tư.</InfoTip></div>
          {sig.length ? (
            <div className="flex flex-wrap gap-1">{sig.map((x, i) => <span key={i} className={`rounded-md px-2 py-1 text-[11.5px] font-semibold ${{ rose: "bg-rose-50 text-rose-700", emerald: "bg-emerald-50 text-emerald-700", amber: "bg-amber-50 text-amber-700", slate: "bg-slate-50 text-slate-600" }[x.tone]}`}>{x.t}</span>)}</div>
          ) : <div className="text-[12px] text-slate-400">Chưa có tín hiệu khối lượng–giá, quét thanh khoản hay mẫu nến đặc biệt ở các nến gần nhất.</div>}

          {DETAIL.length > 0 && (
            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">AI đọc chi tiết</div>
              <div className="grid gap-x-5 gap-y-2 md:grid-cols-2">
                {DETAIL.map(([t, v]) => (
                  <div key={t} className="text-[12px] leading-snug"><span className="font-extrabold text-slate-700">{t}: </span><span className="text-slate-600">{v}</span></div>
                ))}
              </div>
            </div>
          )}
          <Suspense fallback={null}><KnowledgePanel /></Suspense>
          <div className="mt-2 text-[10.5px] text-slate-400">Kịch bản do AI tổng hợp từ chỉ báo kỹ thuật — chỉ để tham khảo, KHÔNG phải tư vấn đầu tư. Luôn tự kiểm tra & quản lý vốn.</div>
        </Card>
  );
  const nAlert = [...(alertStore.alerts || []), ...alertStore.lines].filter((a) => a && !a.firedAt && (a.market === "mt5") === fx).length;
  const TABS = [["score", "Điểm kỹ thuật"], ["ind", "Chỉ báo"], ["sig", `Tín hiệu nến${sig.length ? ` (${sig.length})` : ""}`], ["hist", "Lịch sử AI"], ...(isOwner ? [["alert", `Cảnh báo giá${nAlert ? ` (${nAlert})` : ""}`]] : [])];
  const tab = TABS.some((t) => t[0] === tabK) ? tabK : "score";

  // Điểm kỹ thuật + bot đánh giá: trang Thị trường mới đặt DƯỚI biểu đồ (biểu đồ lên đầu như TradingView)
  const signals = (<>
    <Suspense fallback={<PanelLoading h={120} />}><CoinSignal sym={sym} tf={tf} market={usedMkt} summary={s} stale={stale} active={active} /></Suspense>
    {/* 09/12 (đợt 2): bỏ thẻ "Bot demo đánh giá" — tab Demo đã gỡ 09/12, thẻ chỉ còn số cũ. Dữ liệu SW3 vẫn đưa vào AI phân tích. */}
  </>);

  // Đầu khung biểu đồ. Trang Thị trường (slim): máy tính 1 hàng, điện thoại 2 hàng, nút ít dùng vào "⋯" để biểu đồ được trọn màn hình.
  const slim = embedded && !full;
  const symEl = full ? <SymPicker sym={sym} watch={watch} fx={fx} onPick={setSym} onSearch={pickSym} busy={qBusy} err={qErr} />
    : onSearch ? <button type="button" onClick={onSearch} aria-label={`Đổi mã, đang xem ${sym}`} title="Đổi mã (hoặc gõ tên mã trên bàn phím)" className={`flex shrink-0 items-center gap-1 rounded font-extrabold hover:text-indigo-600 ${slim ? "text-[14px] text-slate-800" : "text-[12px] text-slate-500"}`}>{fx ? sym : `${sym}/USDT`}{multi && !phone ? ` · ${TF[tf].label} (ô đang chọn)` : ""}<Search size={11} /></button>
    : <span className="text-[12px] font-extrabold text-slate-400">{fx ? sym : `${sym}/USDT`}{multi ? ` · ${TF[tf].label} (ô đang chọn)` : ""}</span>;
  const srcEl = fx ? <FxSrc sym={sym} /> : (
    <div className="flex rounded-md bg-slate-100 p-0.5" title="Nguồn giá Binance (bot giao dịch trên Futures)">
      {COIN_MARKETS.map((m) => <button key={m} onClick={() => setMkt(m)} className={`rounded px-1.5 py-px text-[10.5px] font-extrabold ${mkt === m ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{MARKETS[m].label}</button>)}
    </div>);
  const otherSrc = !fx && usedMkt !== mkt && <span className="text-[10.5px] font-semibold text-amber-600">chỉ có trên {MARKETS[usedMkt].label}</span>;
  // Xem lại quá khứ: không hiện giá hôm nay (biết trước giá thì tập vào lệnh mất ý nghĩa)
  const priceEl = replay ? <span className="whitespace-nowrap text-[12px] font-bold text-slate-400">Đang xem lại</span> : <span className={`${!embedded ? "text-2xl" : slim ? "text-[17px]" : "text-2xl sm:text-xl sm:leading-tight"} font-extrabold tabular-nums text-slate-900 transition-opacity ${stale ? "opacity-30" : ""}`}>{px(price)}</span>;
  const chgEl = !replay && tick?.sym === sym && <span className={`whitespace-nowrap ${slim ? "text-[12px]" : "text-[13px]"} font-bold ${tick.chg >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{sPct(tick.chg)} <span className={`font-semibold text-slate-400 ${slim ? (tight ? "hidden" : "max-sm:hidden land:hidden") : ""}`}>{fx ? "hôm nay" : "24h"}</span></span>;
  const layoutEl = <LayoutPicker n={grid.n} setN={setLayout} />;
  const tfEl = <TfPicker tf={tf} setTf={(k) => { setTf(k); setRange(null); }} fx={fx} />;
  const tfFit = (align) => <TfPicker fit align={align} tf={tf} setTf={(k) => { setTf(k); setRange(null); }} fx={fx} />;
  const toolsSpan = !replay && <span ref={setToolsEl} className={slim ? "flex shrink-0 items-center" : "hidden items-center sm:flex"} />;
  const reloadEl = <button onClick={() => load(false)} disabled={loading} aria-label="Tải lại giá" className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>;
  const cmpEl = !multi && !replay && <CompareButton value={cmpOn ? cmpPick.sym : ""} onOpen={openCompare} />;
  const bellEl = isOwner && <AlertPop store={alertStore} pair={pairOf(sym)} market={usedMkt} price={price} fx={fx} />;
  const btEl = (
    <button onClick={() => setReplay((r) => !r)} aria-pressed={replay} title={replay ? "Thoát backtest, về biểu đồ thường" : "Backtest: tua lại nến tự trade, hoặc chạy luật tự động"}
      className={`flex items-center gap-1 rounded-lg border p-1.5 text-[12px] font-bold ${replay ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
      <Rewind size={14} /><span className={btnText}>Backtest</span>
    </button>);
  const fullEl = (
    <button onClick={full ? exitFull : enterFull} title={full ? "Thoát toàn màn hình (Esc)" : "Biểu đồ toàn màn hình"} aria-label={full ? "Thoát toàn màn hình" : "Biểu đồ toàn màn hình"}
      className={`flex items-center gap-1 rounded-lg border p-1.5 text-[12px] font-bold ${full ? "border-indigo-300 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
      {full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}<span className={full ? "" : btnText}>{full ? "Thoát" : "Toàn màn hình"}</span>
    </button>);
  const moreRows = (<>
    <div className="flex items-center justify-between gap-2 px-2 py-1 text-[12.5px] font-bold text-slate-600">Số ô {layoutEl}</div>
    <MoreRow icon={RefreshCw} label="Tải lại giá" onClick={() => load(false)} disabled={loading} />
  </>);
  // Nút ít dùng nằm trong "⋯" khi thanh hẹp (điện thoại cầm dọc, xoay ngang, cửa sổ máy tính hẹp)
  const extraRows = (<>
    <div className="flex items-center justify-between gap-2 px-2 py-1 text-[12.5px] font-bold text-slate-600">Nguồn giá {srcEl}</div>
    {!multi && !replay && <MoreRow icon={GitCompareArrows} label={cmpOn ? `Đang so với ${cmpPick.sym}` : "So sánh mã"} onClick={() => setCmpAt(null)} />}
    {!multi && <MoreRow icon={Spline} label={emaOff(tags) ? "Hiện 2 đường EMA" : "Ẩn 2 đường EMA"} onClick={() => toggleEma(setTags)} />}
    {!multi && <MoreRow icon={Focus} label="Căn lại biểu đồ" onClick={() => chartApi.current?.refit()} />}
  </>);
  const smallMore = slim && (phone || land) && (
    <ChartMore>
      {extraRows}
      {moreRows}
      <MoreRow icon={Rewind} label={replay ? "Thoát backtest" : "Backtest"} onClick={() => setReplay((r) => !r)} />
      {!land && <MoreRow icon={Maximize2} label="Toàn màn hình" onClick={enterFull} />}
    </ChartMore>);
  const headBar = slim ? (land ? (
    // Xoay ngang: chỉ 1 hàng, chừa chiều cao cho biểu đồ
    <div className="flex items-center gap-1.5">
      {symEl}{priceEl}{chgEl}
      <div className="flex min-w-0 flex-1 items-center">{!multi && tfFit("justify-end")}</div>
      {toolsSpan}{!multi && bellEl}{smallMore}{headEnd}
    </div>
  ) : phone ? (<>
    <div className="flex items-center gap-1.5">
      {symEl}{priceEl}{chgEl}
      <span className="ml-auto flex shrink-0 items-center gap-1.5">
        {headEnd}
        {smallMore}
      </span>
    </div>
    {!multi && (
      <div className="mt-1 flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center">{tfFit("justify-start")}</div>
        {toolsSpan}
        {bellEl}
      </div>)}
  </>) : (
    // Máy tính: luôn 1 hàng
    <div ref={setHeadBox} className="flex items-center gap-x-2">
      {symEl}{(multi || !tight) && <>{cmpEl}{srcEl}</>}{otherSrc}{priceEl}{chgEl}
      <div className="flex min-w-0 flex-1 items-center justify-end">{multi ? layoutEl : tfFit("justify-end")}</div>
      <div className="flex shrink-0 items-center gap-1.5">
        {!multi && toolsSpan}
        {bellEl}{btEl}{fullEl}
        {!multi && <ChartMore>{tight && extraRows}{moreRows}</ChartMore>}
        {headEnd}
      </div>
    </div>
  )) : (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {full && phone && <span className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10">{fullEl}</span>}
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">{symEl}{!phone && cmpEl}{srcEl}{otherSrc}</div>
        <div className="flex items-baseline gap-2">{priceEl}{chgEl}</div>
      </div>
      <div className="no-scrollbar flex items-center gap-1.5 max-sm:-mx-3 max-sm:w-[calc(100%+1.5rem)] max-sm:overflow-x-auto max-sm:overflow-y-hidden max-sm:overscroll-x-contain max-sm:px-3 sm:flex-wrap [&>*]:shrink-0">
        {phone && cmpEl}
        {layoutEl}
        {!multi && <>{tfEl}{toolsSpan}{reloadEl}</>}
        {full && bellEl}
        {btEl}{!(full && phone) && fullEl}
      </div>
    </div>
  );
  return (
    <div className="space-y-3">
      {/* Thanh chọn coin: tìm + danh sách theo dõi (1 dòng, cuộn ngang) — trang Thị trường mới: nằm ở khung phải */}
      {!embedded && <Card className="!p-2.5">
        <div className="flex items-center gap-2">
          <div className="flex w-36 shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5 sm:w-52">
            <Search size={14} className="shrink-0 text-slate-400" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setQErr(""); setQNote(""); }} onKeyDown={(e) => { if (e.key === "Enter") pickSym(q); }} placeholder={fx ? "Mã MT5 + Enter (XAUUSD…)" : "Mã coin + Enter"} className="w-full bg-transparent text-[13px] uppercase outline-none placeholder:normal-case" />
            {qBusy && <Loader2 size={13} className="shrink-0 animate-spin text-slate-400" />}
          </div>
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {watch.map((w) => (
              <span key={w} className={`flex shrink-0 items-center rounded-lg text-[12px] font-bold ${w === sym ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600 hover:bg-amber-100"}`}>
                <button onClick={() => setSym(w)} className="px-2.5 py-1">{w}</button>
                {extraWatch.includes(w) && w !== sym && <button aria-label="Đóng" title="Đóng" onClick={() => removeWatch(w)} className="-ml-1 pr-1.5 text-slate-400 hover:text-rose-600"><X size={11} /></button>}
              </span>
            ))}
          </div>
        </div>
        {qErr && <div className="mt-1.5 flex items-center gap-1.5 text-[12px] font-semibold text-rose-600"><AlertTriangle size={13} className="shrink-0" /> {qErr}</div>}
        {qNote && <div className="mt-1.5 text-[12px] font-semibold text-amber-600">{qNote}</div>}
      </Card>}

      {fx && needsMt5(sym) && <Mt5FeedBar feed={feed} sym={sym} />}

      {!embedded && signals}

      <div className={embedded ? "grid grid-cols-1 gap-3" : "grid grid-cols-1 gap-3 xl:grid-cols-3"}>
        {/* Biểu đồ */}
        <FullPortal on={full}>
        <Card className={full ? "chart-full !p-3 fixed inset-0 z-[90] flex min-w-0 flex-col overflow-y-auto !rounded-none pt-[max(0.75rem,env(safe-area-inset-top))]" : embedded ? "min-w-0 !rounded-lg !p-0.5" : `!p-3 min-w-0 ${multi ? "xl:col-span-3" : "xl:col-span-2"}`}>
          {headBar}
          {cmpAt !== undefined && <ComparePop at={cmpAt} onClose={() => setCmpAt(undefined)} options={cmpOptions} value={cmpOn ? cmpPick.sym : ""} current={sym} onPick={setCmpPick} />}
          {isOwner && !sideDraw && !(slim && phone && !replay && !multi) && <div className="mt-2">{drawBar(false)}</div>}
          {replay && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <div role="tablist" className="flex rounded-lg bg-slate-100 p-0.5">
                {[["manual", "Tua lại nến · tự trade"], ["rule", "Theo luật · tự động"]].map(([k, l]) => (
                  <button key={k} role="tab" aria-selected={btMode === k} onClick={() => setBtMode(k)} className={`rounded-md px-2.5 py-1 text-[12px] font-bold ${btMode === k ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{l}</button>
                ))}
              </div>
              <button onClick={() => setReplay(false)} className="ml-auto flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-bold text-slate-500 hover:bg-slate-100"><X size={13} /> Về biểu đồ thường</button>
            </div>
          )}
          {replay && btMode === "rule" ? (
            <Suspense fallback={<BtLoading />}><RuleBacktest sym={sym} tf={tf} market={usedMkt} fx={fx} watch={watch} tags={tags} onEma={() => toggleEma(setTags)} full={full} /></Suspense>
          ) : replay ? (
            <Suspense fallback={<BtLoading />}><ReplayTrainer key={`${sym}-${tf}-${usedMkt}`} sym={sym} tf={tf} market={usedMkt} fx={fx} draw={isOwner ? { ...drawFor({ sym, tf }), onLineAlert: undefined } : undefined} tags={tags} onEma={() => toggleEma(setTags)} onExit={() => setReplay(false)} onSave={isOwner ? saveReplay : undefined} saved={replaySaved} full={full} immersive={phone || land} toolBar={isOwner ? drawBar(false) : null} /></Suspense>
          ) : multi ? (
            <div className={slim ? "mt-1" : "mt-2"}>
              <div className={sideDraw ? "flex gap-0.5" : ""}>
              {sideDraw && drawBar(true)}
              <div className={sideDraw ? "min-w-0 flex-1" : ""}>
              <ChartGrid fit={slim} full={full} extraFor={isOwner ? (c, t) => { const e = fx && eaOn ? eaOverlay(eaData, c, TF[t].ms / 1000) : null; return { marks: e?.marks || NONE, lines: [...(e?.lines || []), ...alertLines(c)] }; } : undefined} onEma={() => toggleEma(setTags)} grid={grid} setGrid={setGrid} mkt={fx ? "mt5" : mkt} watch={watch} tags={tags} active={active} aiFor={aiFor} drawFor={drawFor} onActive={onActiveCell} flowOn={flowOn} />
              </div>
              </div>
              {(() => {
                const small = phone || land; // điện thoại: gộp vào 1 nút như biểu đồ 1 ô, nút chọn lưới nằm trên cùng
                const layout = <GridOptions grid={grid} setGrid={applyPreset} sym={sym} tf={tf} forex={fx} />;
                const rows = (<>
                  <TagBar tags={tags} setTags={setTags} compact={grid.n >= 4 && !grid.labels} extra={small ? null : layout} />
                  {!fx && <FlowBar on={flowOn} setOn={setFlowOn} fut={flowFut} w={whale} grid={grid.n >= 4} />}
                </>);
                return small ? <LayerFold legend={layout}>{rows}</LayerFold> : rows;
              })()}
            </div>
          ) : err ? (
            <div role="alert" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-6 text-sm font-semibold text-rose-600"><AlertTriangle size={16} className="shrink-0" /> <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{err}</span>
              {/* 03/12: lỗi tải nến (mất mạng / Binance chặn) trước chỉ báo chữ đỏ, phải đổi mã rồi quay lại mới tải lại */}
              <button onClick={() => load(false)} disabled={loading} className="flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-white px-3 text-[12.5px] font-bold text-rose-700 ring-1 ring-rose-200 disabled:opacity-50"><RefreshCw size={13} className={loading ? "animate-spin" : ""} /> Thử lại</button></div>
          ) : (
            <div className={full ? "relative mt-2 flex flex-col sm:min-h-0 sm:flex-1" : slim ? "relative mt-1" : "relative mt-2"}>
              {stale && loading && <div className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl bg-white/70 text-[13px] font-bold text-slate-500 backdrop-blur-[1px]"><Loader2 size={16} className="animate-spin" /> Đang tải {sym} {TF[tf].label}…</div>}
              <div ref={setChartBox} className={full ? "flex gap-1.5 sm:min-h-0 sm:flex-1" : slim ? "flex gap-0.5" : "flex gap-1.5"}>
                {sideDraw && drawBar(true)}
                <div className={full ? "flex min-w-0 flex-1 flex-col sm:min-h-0" : "min-w-0 flex-1"}>
                <CandleChart compare={cmpProp} onEma={() => toggleEma(setTags)} candles={data.ltf} e20={ta?.series.e20 || NONE} e50={ta?.series.e50 || NONE} events={ta?.series.events || NONE} marks={fx ? eaView?.marks || NONE : botMarks} lines={lines} precision={prec} fitKey={data.key} tags={tags} draw={drawFor({ sym, tf })} flow={flow} className={full ? "min-h-[calc(100dvh-250px)] w-full flex-1 sm:min-h-[260px]" : slim && land ? "h-[calc(100dvh-var(--chart-top,60px)-36px-env(safe-area-inset-bottom,0px))] min-h-[200px] w-full" : embedded ?"h-[calc(100dvh-var(--chart-top,150px)-92px-env(safe-area-inset-bottom,0px))] min-h-[320px] w-full sm:h-[calc(100dvh-var(--chart-top,215px)-33px)] sm:min-h-[420px] sm:max-lg:h-[calc(100dvh-var(--chart-top,215px)-110px)]" : "h-[min(62dvh,520px)] w-full sm:h-[560px]"} wrapClass={full ? "relative flex w-full flex-col sm:min-h-0 sm:flex-1" : embedded ? "relative w-full" : "relative -mx-3 w-[calc(100%+1.5rem)] sm:mx-0 sm:w-full"} lean={slim && (phone || tight)} resizeKey={full ? undefined : "main"} panDefault={full} onOlder={loadOlder} toolsEl={toolsEl} apiRef={chartApi} keys title={`${fx ? sym : `${sym}/USDT`} · ${TF[tf].label}`} footer={<RangeBar fx={fx} on={range?.label} onRange={goRange} onDate={goDate} />} />
                </div>
              </div>
              {slim && phone && isOwner && <div className="mt-2">{drawBar(false)}</div>}
              <LayerFold legend={<>
                  {eaView && eaView.marks.length > 0 && <span><span className="text-emerald-500">▲</span><span className="text-rose-500">▼</span> lệnh EA L/S · ● thoát ±R{eaView.stat.open > 0 && <> · <span className="text-indigo-500">━</span> EA đang mở</>}</span>}
                  {botList.length > 0 && <span><span className="text-emerald-500">▲</span><span className="text-rose-500">▼</span> lệnh bot L/S · ● thoát ±R{botStat.open > 0 && <> · <span className="text-indigo-500">━</span> Bot vào</>}</span>}
                <GridOptions grid={grid} setGrid={applyPreset} sym={sym} tf={tf} forex={fx} />
              </>}>
                <TagBar tags={tags} setTags={setTags} />
                {(!fx || fxFlow) && <FlowBar on={flowOn} setOn={setFlowOn} fut={flowFut} w={whale} />}
              </LayerFold>
            </div>
          )}
          {/* Lệnh EA MT5 trên biểu đồ Forex */}
          {fx && isOwner && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-100 pt-1.5 text-[11px]">
              <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-600">
                <input type="checkbox" checked={eaOn} onChange={(e) => { setEaOn(e.target.checked); ls.set("qws_fx_ea", e.target.checked); }} />
                <Bot size={13} className="text-indigo-500" /> Hiện lệnh EA MT5
              </label>
              {eaOn && !eaData.loaded ? <span className="flex items-center gap-1 text-slate-400"><Loader2 size={11} className="animate-spin" /> Đang tải lệnh EA…</span>
                : eaOn && eaView && (eaView.stat.n + eaView.stat.pend === 0 ? <span className="text-slate-400">EA chưa có lệnh nào ở {sym}{EA_SYMS.includes(sym) ? "" : ` (EA chỉ giao dịch ${EA_SYMS.join(", ")})`}.</span>
                : <span className="text-slate-500">{eaView.stat.n} lệnh {sym}: <b className="text-emerald-600">{eaView.stat.win} thắng</b> · <b className="text-rose-600">{eaView.stat.loss} thua</b>{eaView.stat.open ? <> · <b className="text-violet-600">{eaView.stat.open} đang mở</b></> : null}{eaView.stat.pend ? <> · <b className="text-amber-600">{eaView.stat.pend} lệnh chờ</b></> : null} · tổng <b className={eaView.stat.sumR >= 0 ? "text-emerald-600" : "text-rose-600"}>{sR(eaView.stat.sumR, 1)}</b></span>)}
            </div>
          )}
          {/* Lệnh bot demo trên biểu đồ (các cặp của bot × M5/M15) */}
          {session && botEligible && isOwner && !multi && (
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-100 pt-1.5 text-[11px]">
                <label className="flex cursor-pointer items-center gap-1.5 font-bold text-slate-600">
                  <input type="checkbox" checked={botOn} onChange={(e) => { setBotOn(e.target.checked); ls.set("qws_mkt_bot", e.target.checked); }} />
                  <Bot size={13} className="text-emerald-500" /> Hiện lệnh bot demo
                </label>
                {botOn && (!inSess ? <span className="text-slate-400">Phiên demo không chạy {sym} {TF[tf].label}.</span>
                  : bot.err && !botList.length ? <span className="font-semibold text-rose-600">Không tính được lệnh demo: {bot.err}</span>
                  : bot.busy && bot.key !== sessKey ? <span className="flex items-center gap-1 text-slate-400"><Loader2 size={11} className="animate-spin" /> Đang tính lệnh demo…</span>
                  : <span className="text-slate-500">
                      {botStat.n} lệnh {sym} {TF[tf].label}: <b className="text-emerald-600">{botStat.win} thắng</b> · <b className="text-rose-600">{botStat.loss} thua</b>{botStat.open ? <> · <b className="text-violet-600">{botStat.open} đang mở</b></> : null} · tổng <b className={botStat.sumR >= 0 ? "text-emerald-600" : "text-rose-600"}>{sR(botStat.sumR, 1)}</b>
                      {botStat.n > botStat.inView && <span className="text-slate-400"> · {botStat.inView} lệnh trong 300 nến đang hiện</span>}
                      {bot.busy && <Loader2 size={11} className="ml-1 inline animate-spin text-slate-400" />}
                    </span>)}
            </div>
          )}
        </Card>
        </FullPortal>

        {/* Khung AI + các tab dưới đều nói về giá hôm nay → ẩn (không gỡ, giữ kết quả) khi đang xem lại */}
        {aiSlot ? createPortal(<div className={replay ? "hidden" : ""}>{aiCard}</div>, aiSlot) : <div className={replay ? "hidden" : "min-w-0"}>{aiCard}</div>}
      </div>

      {embedded ? (
        // 09/12 (sếp: "nâng lên 10/10"): dưới biểu đồ trước là 5 khối xếp chồng (~2 màn) → 1 thanh tab, mỗi lúc 1 khối
        <div className={replay ? "hidden" : "space-y-2"}>
          <div role="tablist" aria-label="Phân tích dưới biểu đồ" className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
            {TABS.map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTabK(k)}
                className={`min-h-[34px] shrink-0 rounded-lg px-3 text-[12.5px] font-bold ${tab === k ? "bg-white text-indigo-600 shadow" : "text-slate-500 hover:text-slate-800"}`}>{l}</button>
            ))}
          </div>
          {tab === "score" && signals}
          {tab === "ind" && (indCard || <PanelLoading h={160} />)}
          {tab === "sig" && sigCard}
          {tab === "hist" && <Suspense fallback={<PanelLoading h={56} />}><AiHistory open recs={analyses} active={active} sym={sym} symKey={fx ? sym : `${sym}USDT`} onOpen={openAnalysis} /></Suspense>}
          {tab === "alert" && isOwner && <Suspense fallback={<PanelLoading />}><PriceAlerts store={alertStore} pair={fx ? sym : `${sym}USDT`} market={usedMkt} price={price} fx={fx} /></Suspense>}
        </div>
      ) : (<>
      {/* 03/12: grid-cols-1 (= minmax(0,1fr)) — cột ngầm định "auto" bị nội dung dài kéo rộng hơn màn hình ~13px trên điện thoại 390px */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        {indCard}
        {sigCard}
      </div>
      {/* Lịch sử phân tích AI (cloud, tự chấm) + cảnh báo giá (chủ) */}
      <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-3">
        <Suspense fallback={<PanelLoading h={56} />}><AiHistory recs={analyses} active={active} sym={sym} symKey={fx ? sym : `${sym}USDT`} onOpen={openAnalysis} className={isOwner ? "xl:col-span-2" : "xl:col-span-3"} /></Suspense>
        {isOwner && <Suspense fallback={<PanelLoading />}><PriceAlerts store={alertStore} pair={fx ? sym : `${sym}USDT`} market={usedMkt} price={price} fx={fx} /></Suspense>}
      </div>
      </>)}
    </div>
  );
}
