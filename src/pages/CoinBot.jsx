import { Activity, AlertTriangle, Bell, Bot, Brain, History, Info, Loader2, Play, Radio, RefreshCw, ShieldAlert, Square, Trash2 } from "lucide-react";
import { Badge, Card } from "../components/ui.jsx";
import OwnerWait from "../components/OwnerWait.jsx";
import BotSignalBoard from "../components/BotSignalBoard.jsx";
import InfoTip from "../components/InfoTip.jsx";
import { MIN_RR, TFS, cfgOf, finalize } from "../lib/paperBot.js";
import { MONTH_TARGET, demoCacheGet, monthLabel, monthOf, shareDemoRun, useUsdVnd, weakStreams } from "../lib/coinShared.js";
import { Term } from "../components/Term.jsx";
import { ask } from "../components/ConfirmDialog.jsx";
import { fmtNum, timeLeft } from "../lib/format.js";
import { statsMoney } from "../lib/liveStats.js";
import { runSessionAsync } from "../lib/botRunner.js";
import { useData } from "../lib/store.jsx";
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { onTabKey } from "../lib/tabKeys.js";
import { viReason } from "../lib/glossary.js";
import { BotChart } from "../components/coinbot/BotChart.jsx";
import { EDIT_TFS, FollowNote, Num, OpenCard, SignalFunnel, Title, ago, confirmLiveFollow, dt, hm, pct, px, rr, setupName, side, tone, tpLbl, usd, useLive, useLiveFollow } from "../components/coinbot/botShared.jsx";
// 03/12: Demo tải nhanh hơn — phần chỉ cần khi bấm (tab Lịch sử / Thống kê / Tối ưu, biểu đồ vốn recharts, form cài đặt) tách file tải lười
const BotEquity = lazy(() => import("../components/coinbot/BotEquity.jsx"));
import TradeWhyModal, { MarketWhy } from "../components/coinbot/TradeWhyModal.jsx";
import TradeRules from "../components/coinbot/TradeRules.jsx";
const BotHistoryTab = lazy(() => import("../components/coinbot/BotHistoryTab.jsx"));
const BotStatsTab = lazy(() => import("../components/coinbot/BotStatsTab.jsx"));
const BotOptTab = lazy(() => import("../components/coinbot/BotOptTab.jsx"));
const setupPart = (k) => lazy(() => import("../components/coinbot/BotSetup.jsx").then((m) => ({ default: m[k] })));
const SetupForm = setupPart("SetupForm"), CoinsEditor = setupPart("CoinsEditor"), Sw3Rules = setupPart("Sw3Rules");
// 03/12: thứ tự tab (phím ←/→ chuyển tab)
const BOT_TABS = ["chart", "history", "stats", "opt"];
const tabFb = <div className="flex items-center justify-center gap-2 py-12 text-[12.5px] text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang mở…</div>;
const setupFb = <Card><div className="flex items-center justify-center gap-2 py-12 text-[12.5px] text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang mở form cài đặt phiên Demo…</div></Card>;

// Tab "Demo tự động": bot giao dịch GIẢ LẬP Futures theo bộ kiến thức — chạy từ ngày bắt đầu tới nay và tiếp tục theo
// từng nến mới cho tới khi chủ bấm Dừng. Phiên lưu ở settings.paperBot; kết quả tính lại từ nến Binance (luật cố định
// nên mở app lúc nào cũng ra đúng kết quả như bot chạy liên tục 24/7).
// Realtime: WebSocket Binance Futures (nến đang chạy) → lệnh mở nhảy lãi/lỗ từng giây, chạm SL/TP đóng ngay; nến đóng → bot xét tín hiệu mới.
// Tự tối ưu: walk-forward (paperBot.js) — chạy song song "Luật gốc" để so sánh.

// 25/11/2026 sếp chốt PHƯƠNG ÁN B+ cho Demo + bot thật (báo cáo ~/Desktop/Kiem-tra-chien-luoc-coin.html, kiểm 2019–2026):
// 38 mã · rủi ro 1,5% (20 mã mới 0,75%) · tối đa 15 lệnh · chốt 20% (thay 1/3) ở +0,75R · chỉ vào khi phá vỡ ≥ 0,5 ATR (thay 0,3).
const BP_COINS2 = ["FIL", "AAVE", "APT", "ARB", "OP", "INJ", "SUI", "ICP", "HBAR", "ALGO", "VET", "SAND", "AXS", "EGLD", "THETA", "GRT", "CRV", "LDO", "RUNE", "ZEC"];
const isBP = (c) => BP_COINS2.every((x) => c.coins.includes(x)) && c.sw?.brkAtr >= 0.5 && Math.abs((c.sw?.partFrac ?? 1 / 3) - 0.2) < 1e-9;
const bpCfg = (raw = {}) => { const b = cfgOf({ cfg: raw }); return { ...raw, coins: [...new Set([...b.coins, ...BP_COINS2])], riskPct: 1.5, riskByCoin: Object.fromEntries(BP_COINS2.map((c) => [c, 0.75])), maxOpen: 15, sw: { ...(raw.sw || {}), partFrac: 0.2, brkAtr: 0.5 } }; };

export default function CoinBot({ active: visible = true }) {
  const { settings = {}, setSettings, isOwner, ownerPending, perms = [], myEmail } = useData();
  const follow = useLiveFollow();
  // Nhật ký thay đổi luật (21/10): mỗi lần tắt/bật cặp, khung, sửa cặp, phiên mới, dừng → ghi ai đổi, lúc nào, kèm số liệu LÚC ĐỔI
  // để sau đối chiếu "sau khi đổi" tốt lên hay xấu đi. Giữ 100 dòng gần nhất (settings.paperBotLog).
  const saveWithLog = (paperBot, what, reason = "") => {
    let snap = null;
    try { snap = { n: all.n, winRate: all.winRate, avgR: all.avgR, eq: eqNow }; } catch { /* chưa có kết quả */ }
    const row = { at: Date.now(), by: myEmail || "", what, snap, ...(reason ? { reason: String(reason).slice(0, 200) } : {}) };
    setSettings({ paperBot, paperBotLog: [row, ...(Array.isArray(settings.paperBotLog) ? settings.paperBotLog : [])].slice(0, 100) });
  };
  const canView = isOwner || perms.includes("coinDemo"); // thành viên được cấp quyền: CHỈ XEM (không dừng / phiên mới / sửa cặp)
  const session = settings.paperBot || null;
  const [raw, setRaw] = useState(null);
  const [rawOld, setRawOld] = useState(null); // bản cũ: cùng phiên nhưng chưa có luật vào đẹp — để so sánh
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [config, setConfig] = useState(false);
  const [filter, setFilter] = useState("all");
  const [hStream, setHStream] = useState("all"); // lọc lịch sử theo cặp|khung
  const [hMonth, setHMonth] = useState("all"); // lọc lịch sử theo tháng (giờ VN)
  const histScroll = useRef(0);
  const [showN, setShowN] = useState(40);
  const [view, setView] = useState("auto");
  const [tab, setTab] = useState("chart");
  const [showRules, setShowRules] = useState(false), [editCoins, setEditCoins] = useState(null), [editTfs, setEditTfs] = useState([]);
  const tfName = (l) => l.map((x) => TFS[x]?.label || x).join(", ");
  // 14/11: sửa rủi ro & giới hạn ngay trên phiên đang chạy (giữ ngày bắt đầu) — Demo tính lại, bot thật "theo Demo" áp dụng ~5 phút
  const RISK_F = [["riskPct", "Rủi ro / lệnh", "%", 0.1, 5, 0.25], ["maxOpen", "Tối đa lệnh mở", "", 1, 20, 1], ["dailyStopPct", "Dừng ngày khi lỗ (0 = không dừng)", "%", 0, 20, 0.5], ["maxLev", "Đòn bẩy tối đa", "x", 1, 125, 1]];
  const [editRisk, setEditRisk] = useState(null);
  const saveRisk = async () => {
    const nv = Object.fromEntries(RISK_F.map(([k]) => [k, Number(editRisk[k])]));
    const bad = RISK_F.find(([k, , , lo, hi]) => !(nv[k] >= lo && nv[k] <= hi));
    if (bad) return setErr(`${bad[1]} phải trong khoảng ${bad[3]}–${bad[4]}`);
    nv.maxOpen = Math.round(nv.maxOpen); nv.maxLev = Math.round(nv.maxLev);
    const ch = RISK_F.filter(([k]) => Number(cfg[k]) !== nv[k]).map(([k, l, u]) => `${l.replace(/ \(.*\)/, "")}: ${cfg[k]}${u} → ${nv[k]}${u}`);
    // 22/11 sếp: mọi mã chạm SL thua bằng nhau → bỏ mức rủi ro riêng theo mã (rỗng = mọi mã dùng chung "Rủi ro / lệnh")
    const hadByCoin = Object.keys(cfg.riskByCoin || {}).length > 0;
    if (editRisk.same && hadByCoin) { nv.riskByCoin = {}; ch.push(`Mọi mã cùng rủi ro ${nv.riskPct}% (bỏ mức riêng ${Object.keys(cfg.riskByCoin).length} mã)`); }
    if (!ch.length) return setEditRisk(null);
    if (!(await confirmLiveFollow(session.cfg, { ...(session.cfg || {}), ...nv }))) return;
    const ans = await ask(`Lưu rủi ro & giới hạn?\n${ch.map((x) => "• " + x).join("\n")}\nDemo tính lại từ ${dt(session.startAt)} (giữ nguyên ngày bắt đầu); bot thật đang "theo Demo" áp dụng trong ~5 phút.`, { ok: "Lưu & chạy lại", input: "Lý do (không bắt buộc)…" });
    if (!ans) return;
    saveWithLog({ ...session, cfg: { ...(session.cfg || {}), ...nv }, createdAt: Date.now() }, `Rủi ro & giới hạn: ${ch.join(" · ")}`, ans.text);
    setEditRisk(null);
  };
  const saveCoins = async () => {
    if (!editCoins?.length || !editTfs.length) return;
    const added = editCoins.filter((x) => !cfg.coins.includes(x)), removed = cfg.coins.filter((x) => !editCoins.includes(x));
    const tfAdd = editTfs.filter((x) => !cfg.tfs.includes(x)), tfDel = cfg.tfs.filter((x) => !editTfs.includes(x));
    const tfs = EDIT_TFS.filter((x) => editTfs.includes(x));
    const nextCfg = { ...(session.cfg || {}), coins: editCoins, tfs, offStreams: (session.cfg?.offStreams || []).filter((k) => tfs.includes(k.split("|")[1])) };
    if (!(await confirmLiveFollow(session.cfg, nextCfg))) return; // 02/12: trước sửa cặp/khung không hỏi dù bot TIỀN THẬT đang theo Demo
    const ans = await ask(`Lưu: cặp ${editCoins.join(", ")} · khung ${tfName(tfs)}?${added.length ? `\nThêm cặp: ${added.join(", ")}` : ""}${removed.length ? `\nXoá cặp: ${removed.join(", ")}` : ""}${tfAdd.length ? `\nThêm khung: ${tfName(tfAdd)}` : ""}${tfDel.length ? `\nBỏ khung: ${tfName(tfDel)}` : ""}\nDemo chạy lại từ đầu phiên với cấu hình mới; bot thật áp dụng trong ~5 phút.`, { ok: "Lưu & chạy lại", input: "Lý do đổi (không bắt buộc)…" }); if (!ans) return;
    const what = [added.length || removed.length ? `Sửa cặp: ${editCoins.join(", ")}${added.length ? ` (thêm ${added.join(", ")})` : ""}${removed.length ? ` (bỏ ${removed.join(", ")})` : ""}` : "", tfAdd.length || tfDel.length ? `Khung: ${tfName(tfs)}${tfAdd.length ? ` (thêm ${tfName(tfAdd)})` : ""}${tfDel.length ? ` (bỏ ${tfName(tfDel)})` : ""}` : ""].filter(Boolean).join(" · ");
    saveWithLog({ ...session, cfg: nextCfg, createdAt: Date.now() }, what, ans.text);
    setEditCoins(null);
  };
  // Tắt 1 cặp từ bảng "nên giữ hay tắt" (cùng cơ chế Thêm/sửa cặp: Demo chạy lại, bot thật áp dụng ~5 phút)
  const removeCoin = async (c) => {
    const next = cfg.coins.filter((x) => x !== c), offNext = (cfg.offStreams || []).filter((k) => !k.startsWith(c + "|"));
    if (!next.length) return;
    if (!(await confirmLiveFollow(session.cfg, { ...(session.cfg || {}), coins: next, offStreams: offNext }))) return;
    const ans = await ask(`Tắt cặp ${c} khỏi bot?\nCòn lại: ${next.join(", ")}.\nDemo chạy lại từ đầu phiên với danh sách mới; bot thật áp dụng trong ~5 phút (lệnh ${c} đang mở trên sàn — nếu có — vẫn giữ SL/TP tới khi đóng). Bật lại được ở "Thêm/sửa cặp".`, { ok: `Tắt ${c}`, danger: true, input: "Lý do (không bắt buộc)…" }); if (!ans) return;
    saveWithLog({ ...session, cfg: { ...(session.cfg || {}), coins: next, offStreams: offNext }, createdAt: Date.now() }, `Tắt cặp ${c}`, ans.text);
  };
  // Tắt / bật RIÊNG 1 khung của 1 cặp (cfg.offStreams) — Demo chạy lại, bot thật áp dụng ~5 phút
  const toggleStream = async (c, tf) => {
    const key = `${c}|${tf}`, cur = cfg.offStreams || [], on = cur.includes(key);
    const next = on ? cur.filter((x) => x !== key) : [...cur, key];
    if (!on && cfg.coins.every((x) => cfg.tfs.every((t) => next.includes(`${x}|${t}`)))) return setErr("Không tắt được: đây là khung cuối cùng còn chạy — bot cần ít nhất 1 khung."); // 02/12: trước bấm không có phản hồi
    const lbl = `${c} ${TFS[tf].label}`;
    if (!(await confirmLiveFollow(session.cfg, { ...(session.cfg || {}), offStreams: next }))) return;
    const ans = await ask(on ? `Bật lại ${lbl}?\nDemo chạy lại từ đầu phiên; bot thật áp dụng trong ~5 phút.` : `Tắt riêng ${lbl}?\nBot không quét / không vào lệnh ở khung này nữa (các khung khác của ${c} vẫn chạy). Demo chạy lại từ đầu phiên; bot thật áp dụng trong ~5 phút. Bật lại được ngay tại bảng này.`, { ok: on ? `Bật ${lbl}` : `Tắt ${lbl}`, danger: !on, input: "Lý do (không bắt buộc)…" }); if (!ans) return;
    saveWithLog({ ...session, cfg: { ...(session.cfg || {}), offStreams: next }, createdAt: Date.now() }, `${on ? "Bật lại" : "Tắt khung"} ${lbl}`, ans.text);
  };
  const [focus, setFocus] = useState(null);
  const [openPick, setOpenPick] = useState(null); // 13/12: bấm "Luật lệnh" ở thẻ lệnh đang mở → popup đủ luật
  const [sel, setSel] = useState({ coin: "BTC", tf: "15m" });
  const [toast, setToast] = useState(null);
  const running = useRef(false), lastRun = useRef(0), hits = useRef(new Map()), prevSt = useRef(null), debounce = useRef(null);
  const cfg = cfgOf(session);
  const toBP = async () => {
    const nc = bpCfg(session.cfg || {});
    if (!(await confirmLiveFollow(session.cfg, nc))) return;
    const ans = await ask(`Chuyển Demo + bot thật sang phương án B+?\n• 38 mã (thêm ${BP_COINS2.length} mã mới)\n• Rủi ro 1,5%/lệnh, ${BP_COINS2.length} mã mới 0,75%\n• Tối đa 15 lệnh mở\n• Chốt 20% thay 1/3 ở +0,75R\n• Chỉ vào khi phá vỡ ≥ 0,5 ATR\nDemo tính lại từ ${dt(session.startAt)} (giữ ngày bắt đầu); bot thật đang theo Demo áp dụng trong ~5 phút. Lần đầu tải nến 38 mã mất 2–3 phút.`, { ok: "Chuyển sang B+", input: "Lý do (không bắt buộc)…" });
    if (!ans) return;
    saveWithLog({ ...session, cfg: nc, createdAt: Date.now() }, "Chuyển sang phương án B+: 38 mã · rủi ro 1,5% (20 mã mới 0,75%) · tối đa 15 lệnh · chốt 20% · phá vỡ ≥ 0,5 ATR", ans.text);
  };
  const active = !!session && !session.stoppedAt && canView && visible; // tab ẩn → tắt giá realtime + tính lại (đỡ tốn pin)

  const sessRef = useRef(session); sessRef.current = session;
  const again = useRef(false);
  const run = async () => {
    if (!sessRef.current) return;
    if (running.current) { again.current = true; return; } // phiên đổi giữa chừng → chạy lại sau khi xong
    running.current = true; setErr("");
    const ss = sessRef.current, same = () => sessRef.current?.createdAt === ss.createdAt && sessRef.current?.stoppedAt === ss.stoppedAt;
    try {
      // 03/12: shareDemoRun — thanh so sánh / Tổng quan / Thị trường dùng chung lượt này (trước mỗi nơi tự chạy thêm 1 lượt) + tự lưu bản nhớ
      const r = await shareDemoRun(ss, runSessionAsync(ss, (m) => setBusy(m)));
      if (same()) { setRaw(r); lastRun.current = Date.now(); setRawOld(null); }
    }
    catch (e) { setErr(e.message || String(e)); }
    running.current = false; setBusy("");
    if (again.current || !same()) { again.current = false; run(); }
  };
  const { live, shown, ver, status } = useLive(active, cfg.coins, cfg.tfs, () => { clearTimeout(debounce.current); debounce.current = setTimeout(run, 2500); });

  // Nâng phiên đang chạy lên v4 theo yêu cầu (20/10): chạy lại 3 tháng gần nhất, bỏ H4 (kiểm tra: bỏ H4 tốt hơn nhẹ)
  useEffect(() => {
    if (!isOwner || !session || session.stoppedAt || (session.cfg?.cfgVer || 1) >= 4) return;
    const c = cfgOf(session), tfs = c.tfs.filter((x) => x !== "4h");
    setSettings({ paperBot: { ...session, startAt: Date.now() - 90 * 86400000, createdAt: Date.now(), cfg: { ...c, tfs: tfs.length ? tfs : c.tfs } } });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.createdAt]);
  useEffect(() => {
    setRaw(null); setRawOld(null); hits.current = new Map(); prevSt.current = null;
    if (!session) return;
    // Hiện NGAY kết quả lần trước (đúng phiên) trong lúc tính lại ngầm — không phải chờ tải 25 luồng nến
    const ss = session;
    demoCacheGet(ss).then((c) => { if (c && sessRef.current?.createdAt === ss.createdAt && sessRef.current?.stoppedAt === ss.stoppedAt) setRaw((cur) => cur || c); });
    run(); /* eslint-disable-next-line */
  }, [session?.createdAt, session?.stoppedAt]);
  // Bản cũ (chưa lọc vào đẹp) chỉ để so sánh → CHỈ tính khi mở tab Thống kê (đỡ tốn máy)
  const oldBusy = useRef(false);
  useEffect(() => {
    if (tab !== "stats" || !raw || rawOld || oldBusy.current || !session) return;
    const c0 = cfgOf(session); if (!(c0.maxExtAtr > 0 || c0.minSlAtr > 0 || c0.keyVolume > 0)) return;
    oldBusy.current = true;
    runSessionAsync({ ...session, cfg: { ...c0, maxExtAtr: 0, minSlAtr: 0, keyVolume: 0, sigVol: false, noEngulf: false, d1Bias: false } }).then(setRawOld).catch(() => {}).finally(() => { oldBusy.current = false; });
  }, [tab, raw, rawOld]); // eslint-disable-line react-hooks/exhaustive-deps
  const oldFin = useMemo(() => (rawOld ? finalize(rawOld, null) : null), [rawOld]);
  // Dự phòng khi mất WebSocket: mỗi phút xét nến mới (đang có realtime thì 5 phút/lần)
  useEffect(() => {
    if (!active) return undefined;
    const t = setInterval(() => { if (!document.hidden && Date.now() - lastRun.current > (status === "live" ? 300000 : 55000)) run(); }, 60000);
    return () => clearInterval(t); /* eslint-disable-next-line */
  }, [active, status, session?.createdAt]);
  useEffect(() => () => clearTimeout(debounce.current), []);
  useEffect(() => { if (visible && session && Date.now() - lastRun.current > 60000) run();   }, [visible]); // mở lại tab → cập nhật ngay

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const res = useMemo(() => finalize(raw, active ? live.current : null, hits.current), [raw, ver, active]);
  const isBase = view === "base" || !cfg.adaptive;
  const P = res ? (isBase ? res.basePortfolio : res.portfolio) : null;
  const vnd = useUsdVnd();
  const list = useMemo(() => (res ? (isBase ? res.baseTrades : res.trades) : []), [res, isBase]);

  // Phát hiện mở/đóng lệnh mới (danh mục chính) → thông báo nổi
  useEffect(() => {
    if (!res) return;
    const rows = res.portfolio.trades.filter((t) => t.status !== "skip"), cur = new Map(rows.map((t) => [t.id, t.status]));
    if (prevSt.current) {
      const evs = [];
      for (const t of rows) {
        const was = prevSt.current.get(t.id);
        if (!was && t.status === "open") evs.push({ text: `Mở ${t.side === 1 ? "MUA" : "BÁN"} ${t.coin} ${TFS[t.tf].label} @ ${px(t.entry)} · cắt lỗ ${px(t.curSl)} · ${tpLbl(t)} ${px(t.tp)}`, ok: true });
        if (was === "open" && t.status === "done") evs.push({ text: `Đóng ${t.coin} ${TFS[t.tf].label} · ${viReason(t.reason)} ${rr(t.r)} (${usd(t.pnl)})`, ok: t.r >= 0 });
      }
      if (evs.length) { setToast({ ...evs[evs.length - 1], more: evs.length - 1, at: Date.now() }); try { navigator.vibrate?.(60); } catch { /* bỏ qua */ } }
    }
    prevSt.current = cur;
  }, [res]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 9000); return () => clearTimeout(t); }, [toast]);

  const all = useMemo(() => statsMoney(list), [list]);
  // 03/12: biểu đồ vốn (recharts) vẽ lại tối đa ~5 giây/lần thay vì mỗi nhịp giá 1 giây — lệnh mở vẫn nhảy từng giây ở thẻ Lệnh đang mở
  const eqTick = Math.floor(ver / 5);
  const eqData = useMemo(() => {
    if (!res) return null;
    const pick = isBase ? res.basePortfolio : res.portfolio, pnlNow = pick.equity + pick.unrealized - cfg.capital;
    return { curveA: res.portfolio.curve.map((p) => ({ t: p.t, eq: Math.round(p.eq * 100) / 100 })), curveB: res.basePortfolio.curve.map((p) => ({ t: p.t, eq: Math.round(p.eq * 100) / 100 })), P: pick, pnl: pnlNow };
  }, [raw, eqTick, isBase, active, res?.at]); // eslint-disable-line react-hooks/exhaustive-deps
  const { curveA = [], curveB = [], P: eqP = null, pnl: eqPnl = null } = eqData || {};
  // mở biểu đồ đúng luồng của lệnh được chọn
  const showOnChart = (t) => { if (tab === "history") histScroll.current = window.scrollY; setSel({ coin: t.coin, tf: t.tf }); setFocus(t); setTab("chart"); try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch { /* bỏ qua */ } };
  const backToHistory = () => { setTab("history"); setTimeout(() => { try { window.scrollTo({ top: histScroll.current }); } catch { /* bỏ qua */ } }, 60); };
  const selInit = useRef(false);
  useEffect(() => { // mặc định: luồng có lệnh gần nhất
    if (!res || selInit.current) return; selInit.current = true;
    const last = [...res.portfolio.trades].filter((t) => t.status !== "skip").sort((a, b) => b.entryAt - a.entryAt)[0], c0 = cfgOf(session);
    setSel(last ? { coin: last.coin, tf: last.tf } : { coin: c0.coins[0], tf: c0.tfs[c0.tfs.length - 1] });
  }, [res]); // eslint-disable-line react-hooks/exhaustive-deps
  const chartTrades = useMemo(() => (P ? P.trades.filter((x) => x.coin === sel.coin && x.tf === sel.tf && x.status !== "skip") : []), [P, sel]);
  const chartPending = useMemo(() => (res && active ? res.pending || [] : []).filter((x) => x.coin === sel.coin && x.tf === sel.tf), [res?.pending, active, sel]); // eslint-disable-line react-hooks/exhaustive-deps
  // 03/12: đếm lệnh theo luồng 1 lần (trước mỗi nút cặp × khung tự lọc cả danh sách lệnh, ~76 nút × 2 lần lọc mỗi giây)
  const streamInfo = useMemo(() => {
    const n = new Map(), op = new Set();
    for (const x of P ? P.trades : []) { if (x.status === "skip") continue; const k = `${x.coin}|${x.tf}`; n.set(k, (n.get(k) || 0) + 1); if (x.status === "open") op.add(k); }
    return { n, op, total: [...n.values()].reduce((a, b) => a + b, 0), skip: P ? P.trades.length - [...n.values()].reduce((a, b) => a + b, 0) : 0 };
  }, [P]);
  const feed = useMemo(() => {
    if (!P) return [];
    const ev = [];
    for (const t of P.trades) { if (t.status === "skip") continue; ev.push({ t: t.entryAt, kind: "open", tr: t }); if (t.exitAt) ev.push({ t: t.exitAt, kind: "close", tr: t }); }
    return ev.sort((a, b) => b.t - a.t).slice(0, 12);
  }, [P]);

  if (ownerPending) return <OwnerWait />;
  if (!canView) return <Card><div className="text-sm text-slate-500">Bạn chưa được cấp quyền xem Demo tự động.</div></Card>;
  if (!isOwner && !session) return <Card><div className="py-8 text-center text-sm text-slate-500">Chủ workspace chưa tạo phiên Demo.</div></Card>;
  // 06/11: xoá lịch sử Demo (sếp yêu cầu, làm lại phương pháp mới) — giữ 1 bản dự phòng ẩn settings.paperBotArchive để khôi phục nếu bấm nhầm
  const archive = isOwner && !session ? settings.paperBotArchive : null;
  const restore = async () => { if (await ask(`Khôi phục phiên Demo đã xoá lúc ${dt(archive.removedAt)}?`, { ok: "Khôi phục" })) { saveWithLog(archive.session, "Khôi phục lịch sử Demo"); setSettings({ paperBotArchive: null }); } };
  if (!session || (config && isOwner)) return <>{archive?.session && <Card className="!p-3 mb-3"><div className="flex flex-wrap items-center gap-2 text-[12px] text-slate-500"><History size={14} className="text-slate-400" /> Đã xoá lịch sử Demo lúc <b className="text-slate-700">{dt(archive.removedAt)}</b> — app còn giữ 1 bản dự phòng. <button onClick={restore} className="font-bold text-indigo-600">Khôi phục</button></div></Card>}<Suspense fallback={setupFb}><SetupForm initial={session?.cfg} follow={follow} onStart={async (s) => { if (!(await confirmLiveFollow(session?.cfg, s.cfg))) return; if (session && isOwner) setSettings({ paperBotArchive: { session, removedAt: Date.now() } }); /* 06/11: phiên mới không xoá mất phiên cũ — giữ bản dự phòng */ saveWithLog(s, `Phiên mới: ${(s.cfg?.coins || []).join("/")} · ${(s.cfg?.tfs || []).map((x) => TFS[x]?.label || x).join(" ")} · rủi ro ${s.cfg?.riskPct ?? "?"}%`); setConfig(false); }} onCancel={session ? () => setConfig(false) : null} /></Suspense></>;

  const wipe = async () => {
    const n = P ? P.trades.filter((t) => t.status !== "skip").length : null;
    if (!(await ask(`Xoá lịch sử giao dịch Demo?\n${n != null ? `${n} lệnh` : "Toàn bộ lệnh"} từ ${dt(session.startAt)} sẽ không hiện nữa (Demo, Tổng quan Coin, biểu đồ). Bot thật không bị ảnh hưởng.\nApp giữ 1 bản dự phòng ẩn — bấm "Khôi phục" nếu cần lấy lại.`, { ok: "Xoá lịch sử", danger: true }))) return;
    setSettings({ paperBotArchive: { session, removedAt: Date.now() } });
    saveWithLog(null, "Xoá lịch sử Demo");
  };
  const stop = async () => { const ans = await ask("Dừng phiên demo?\nBot ngừng mở lệnh mới; lệnh đang mở được tính lãi/lỗ theo giá lúc dừng. Kết quả giữ lại để xem, bấm “Phiên mới” để chạy lại.\nBot thật KHÔNG dừng theo — muốn dừng bot thật vào tab Bot thật.", { ok: "Dừng phiên", danger: true, input: "Lý do (không bắt buộc)…" }); if (ans) saveWithLog({ ...session, stoppedAt: Date.now() }, "Dừng phiên Demo", ans.text); };
  const eqNow = P ? P.equity + P.unrealized : null, pnl = eqNow != null ? eqNow - cfg.capital : null;
  const open = P ? P.trades.filter((t) => t.status === "open") : [];
  const st = { live: ["bg-emerald-500 animate-pulse", "Realtime"], connecting: ["bg-amber-400", "Đang nối giá…"], reconnect: ["bg-amber-500 animate-pulse", "Mất kết nối, đang nối lại…"], off: ["bg-slate-300", "Không realtime"] }[status];

  return (
    <div className="space-y-3">
      {isOwner && !session.stoppedAt && !isBP(cfg) && (
        <Card className="!p-3 border border-emerald-200">
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-0 flex-1 text-[12.5px] leading-snug text-slate-600"><b className="text-slate-800">Phương án B+</b> (đã kiểm 2019–2026): 38 mã · rủi ro 1,5% (20 mã mới 0,75%) · tối đa 15 lệnh · chốt 20% · chỉ vào khi phá vỡ ≥ 0,5 ATR. Áp cho Demo và bot thật đang theo Demo.</div>
            <button onClick={toBP} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[12.5px] font-bold text-white"><Play size={13} /> Chuyển sang B+</button>
          </div>
        </Card>
      )}
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Bot size={18} className="text-emerald-500" />
          <span className="text-[14px] font-extrabold text-slate-800">Bot demo · Futures</span>
          {isOwner && <FollowNote mode={follow} compact />}
          {session.stoppedAt ? <Badge tone="slate">Đã dừng</Badge> : <span className="flex items-center gap-1 rounded-full bg-sky-50 px-2 py-0.5 text-[11px] font-bold text-sky-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-500" /> Đang chạy</span>}
          {cfg.adaptive && <span className="flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-[11px] font-bold text-violet-700"><Brain size={11} /> Tự tối ưu</span>}
          <div className="ml-auto flex gap-1.5">
            <button onClick={run} disabled={!!busy} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px] font-bold text-slate-600 disabled:opacity-50"><RefreshCw size={13} className={busy ? "animate-spin" : ""} /> Cập nhật</button>
            {!isOwner ? <span className="rounded-lg bg-sky-50 px-2.5 py-1.5 text-[12px] font-bold text-sky-700">Chỉ xem</span> : session.stoppedAt ? <><button onClick={wipe} className="flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1.5 text-[12px] font-bold text-rose-600 hover:bg-rose-50"><Trash2 size={13} /> Xoá lịch sử</button><button onClick={() => setConfig(true)} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[12px] font-bold text-white"><Play size={13} /> Phiên mới</button></>
              : <button onClick={stop} className="flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-[12px] font-bold text-white"><Square size={12} /> Dừng</button>}
          </div>
        </div>
        <div className="mt-1 text-[11.5px] text-slate-500 [overflow-wrap:anywhere]">
          Từ <b>{dt(session.startAt)}</b>{session.stoppedAt ? <> đến <b>{dt(session.stoppedAt)}</b></> : <> · đã chạy {ago(session.startAt)}</>} · {cfg.coins.join(", ")} · {cfg.tfs.map((x) => TFS[x].label).join(" ")}{cfg.offStreams?.length ? <span className="text-amber-600"> (tắt {cfg.offStreams.map((k) => { const [c, t] = k.split("|"); return `${c} ${TFS[t]?.label || t}`; }).join(", ")})</span> : null} · rủi ro {cfg.riskPct}%/lệnh{Object.keys(cfg.riskBySetup || {}).length ? ` (${Object.entries(cfg.riskBySetup).map(([k, x]) => `${k} ${fmtNum(Math.min(x, cfg.riskPct), 2, 0)}%`).join(", ")})` : ""} · tối đa {cfg.maxOpen} lệnh <button onClick={() => setShowRules((v) => !v)} className="font-bold text-indigo-600">{showRules ? "Ẩn luật ▴" : "Xem luật ▾"}</button>{isOwner && !session.stoppedAt && <> · <button onClick={() => { setEditTfs([...cfg.tfs]); setEditCoins((v) => (v ? null : [...cfg.coins])); }} className="font-bold text-indigo-600">{editCoins ? "Đóng sửa ▴" : "Thêm/sửa cặp & khung ▾"}</button> · <button onClick={() => setEditRisk((v) => (v ? null : Object.fromEntries(RISK_F.map(([k]) => [k, cfg[k]]))))} className="font-bold text-indigo-600">{editRisk ? "Đóng ▴" : "Sửa rủi ro & đòn bẩy ▾"}</button></>}
          {editRisk && (
            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
              <div className="mb-1.5 text-[12.5px] font-extrabold text-slate-800">Rủi ro & giới hạn (Demo + bot thật đang theo Demo)</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{RISK_F.map(([k, l, u, lo, hi, st]) => (
                <label key={k} className="block min-w-0"><span className="mb-0.5 block text-[11.5px] font-semibold text-slate-500">{l}</span>
                  <span className="flex items-center gap-1"><input id={`risk-${k}`} type="number" inputMode="decimal" min={lo} max={hi} step={st} value={editRisk[k] ?? ""} onChange={(e) => setEditRisk((o) => ({ ...o, [k]: e.target.value }))} className="w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm" /><span className="text-[11px] text-slate-400">{u}</span></span></label>
              ))}</div>
              {Object.keys(cfg.riskByCoin || {}).length > 0 && <label className="mt-2 flex items-start gap-2 text-[12px] text-slate-700"><input id="risk-same" type="checkbox" checked={!!editRisk.same} onChange={(e) => setEditRisk((o) => ({ ...o, same: e.target.checked }))} className="mt-0.5" /><span><b>Mọi mã cùng mức rủi ro</b> — chạm SL thua bằng nhau. Hiện {Object.keys(cfg.riskByCoin).join(", ")} đang để riêng {fmtNum(Math.min(cfg.riskPct, Object.values(cfg.riskByCoin)[0]), 2, 0)}%.</span></label>}
              <div className="mt-1 text-[11px] leading-snug text-slate-500">Đòn bẩy là trần khối lượng; bot thật tự hạ đòn bẩy trên sàn từng lệnh để giá thanh lý luôn xa hơn SL.</div>
              <div className="mt-2 flex gap-2">
                <button onClick={() => setEditRisk(null)} className="flex-1 rounded-lg border border-slate-200 bg-white py-2 text-[12px] font-bold text-slate-600">Huỷ</button>
                <button onClick={saveRisk} className="flex-1 rounded-lg bg-indigo-600 py-2 text-[12px] font-bold text-white">Lưu & chạy lại</button>
              </div>
            </div>
          )}
          {editCoins && (
            <div className="mt-2 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
              <div className="mb-1.5 text-[12.5px] font-extrabold text-slate-800">Cặp bot giao dịch (Demo + bot thật)</div>
              <Suspense fallback={tabFb}><CoinsEditor coins={editCoins} onChange={setEditCoins} /></Suspense>
              <div className="mb-1.5 mt-3 text-[12.5px] font-extrabold text-slate-800">Khung giờ vào lệnh</div>
              <div className="flex flex-wrap gap-1.5">{EDIT_TFS.map((k) => { const on = editTfs.includes(k); return <button key={k} onClick={() => setEditTfs((l) => (on ? l.filter((x) => x !== k) : [...l, k]))} className={`rounded-lg px-3 py-1.5 text-[12px] font-bold ${on ? "bg-slate-900 text-white" : "bg-white text-slate-500 ring-1 ring-slate-200"}`}>{TFS[k].label}</button>; })}</div>
              <div className="mt-1 text-[11px] leading-snug text-slate-500">Khung lớn (H1, H4) ít tín hiệu hơn nhiều; bài kiểm thử gần nhất xem ở thẻ Phễu tín hiệu. Tắt riêng 1 khung của 1 cặp: Thống kê → "Tắt khung".</div>
              <div className="mt-2 flex gap-2">
                <button onClick={() => setEditCoins(null)} className="flex-1 rounded-lg border border-slate-200 bg-white py-2 text-[12px] font-bold text-slate-600">Huỷ</button>
                <button disabled={!editTfs.length || (editCoins.join() === cfg.coins.join() && [...editTfs].sort().join() === [...cfg.tfs].sort().join())} onClick={saveCoins} className="flex-1 rounded-lg bg-indigo-600 py-2 text-[12px] font-bold text-white disabled:opacity-40">Lưu & chạy lại</button>
              </div>
              <div className="mt-1 text-[11px] leading-snug text-slate-500">Lưu xong Demo chạy lại từ {dt(session.startAt)} với danh sách cặp mới (cặp xoá → lệnh demo của cặp đó biến mất). Bot thật nhận trong ~5 phút; lệnh/vị thế đang mở của cặp vừa xoá vẫn được bot quản lý (SL/TP) tới khi đóng.</div>
            </div>
          )}
          {showRules && cfg.strategy === "sw3" && <div className="mt-1 rounded-lg border border-indigo-100 bg-indigo-50/40 p-3"><Suspense fallback={tabFb}><Sw3Rules cfg={cfg} /></Suspense></div>}
          {showRules && cfg.strategy !== "sw3" && <div className="mt-1 rounded-lg bg-slate-50 p-2 leading-relaxed">Luật đang áp dụng (v{cfg.cfgVer}){cfg.maxFeeR > 0 ? ` · bỏ lệnh phí > ${cfg.maxFeeR}R` : ""} · vào lệnh chờ{cfg.maxExtAtr > 0 ? ` · không đuổi >${cfg.maxExtAtr} ATR` : ""}{cfg.minSlAtr > 0 ? ` · SL ≥${cfg.minSlAtr} ATR` : ""}{cfg.streakN > 0 ? ` · thua ${cfg.streakN} lệnh liền → rủi ro ${fmtNum(cfg.streakRiskPct, 2, 0)}% tới khi thắng lại` : ""}{cfg.keyVolume > 0 ? ` · tại Key Volume${cfg.keyVolume > 1 ? ` top ${cfg.keyVolume}` : ""}` : ""}{cfg.sigVol ? " · nến tín hiệu vol > TB20" : ""}{cfg.noEngulf ? " · không đuổi sau engulfing" : ""}{cfg.htfFilter ? ` · thuận khung lớn ${cfg.tfs.map((x) => `${TFS[x].label}→${TFS[TFS[x].htf].label}`).join(", ")}` : ""}{cfg.d1Bias ? " · bias D1 (chỉ thuận xu hướng D1)" : ""}{cfg.sigVol ? " · vol nến tín hiệu > TB20" : ""} · rủi ro {cfg.streakN > 0 ? "" : "cố định "}{fmtNum(cfg.riskPct, 2, 0)}%/lệnh{Object.keys(cfg.riskBySetup || {}).length ? ` (${Object.entries(cfg.riskBySetup).map(([k, v]) => `${k} ${fmtNum(Math.min(v, cfg.riskPct), 2, 0)}%`).join(", ")})` : ""} · R:R ≥ 1:{String(MIN_RR).replace(".", ",")}{cfg.adaptive ? ` · tối ưu ${cfg.lookback} lệnh/thận trọng ${cfg.confK}${cfg.tfGate ? "/nghỉ khung lỗ" : ""}` : ""}</div>}
          {busy && <span className="ml-1 inline-flex items-center gap-1 text-indigo-600"><Loader2 size={11} className="animate-spin" />{busy}</span>}
          {res && !busy && <span className="text-slate-400"> · bot xét nến lúc {dt(res.at)}</span>}
          {res && busy && <span className="text-slate-400"> · đang hiện kết quả lúc {dt(res.at)}</span>}
        </div>
        {active && (
          <div className="mt-2 grid grid-cols-3 items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-2 sm:flex sm:flex-wrap sm:gap-x-4">
            <span className="col-span-3 flex items-center gap-1.5 text-[11px] font-bold text-slate-500"><span className={`h-2 w-2 rounded-full ${st[0]}`} /><Radio size={12} /> {st[1]}</span>
            {cfg.coins.map((c) => { const s = shown.current[c], fresh = s && Date.now() - s.at < 1500; return (
              <span key={c} title={s ? `${c} ${px(s.c)}` : c} className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-md px-1 py-0.5 text-[11.5px] font-extrabold tabular-nums sm:px-1.5 sm:text-[12.5px] transition-colors duration-500 ${fresh ? (s.dir > 0 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700") : "text-slate-800"}`}>
                <span className="mr-1 text-[10px] font-bold text-slate-400 sm:text-[10.5px]">{c}</span>{s ? px(s.c) : "…"}{s?.dir ? <span className={`hidden sm:inline ${s.dir > 0 ? "text-emerald-500" : "text-rose-500"}`}>{s.dir > 0 ? " ▲" : " ▼"}</span> : null}
              </span>
            ); })}
          </div>
        )}
        {toast && <div className={`mt-2 flex items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-bold ${toast.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}><Bell size={14} className="shrink-0" /> {toast.text}{toast.more ? <span className="font-normal opacity-70"> (+{toast.more} sự kiện)</span> : null}<span className="ml-auto text-[11px] font-normal opacity-60">{hm(toast.at)}</span></div>}
        {err && res && <div role="alert" className="mt-2 flex items-center gap-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">Tính lại lỗi: {err} · đang hiện kết quả lúc {dt(res.at)}</span><button onClick={() => { setErr(""); run(); }} disabled={!!busy} className="flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-white px-2 font-bold text-rose-700 ring-1 ring-rose-200 disabled:opacity-50"><RefreshCw size={12} /> Thử lại</button></div>}
        {err && !res && busy && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600">{err}</div>}
      </Card>

      {!res ? (err && !busy
        ? <Card><div className="py-10 text-center"><div className="text-[14px] font-extrabold text-rose-600">Chưa tải được dữ liệu Binance</div><div className="mt-1 text-[12px] text-slate-500">{err}</div><button onClick={run} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white"><RefreshCw size={14} /> Thử lại</button></div></Card>
        : <Card><div className="py-12 text-center text-sm text-slate-400"><div className="flex items-center justify-center gap-2"><Loader2 size={16} className="animate-spin" /> {busy || "Đang chạy lại dữ liệu…"}</div><div className="mt-1 text-[11.5px]">Lần đầu cần tải ~3 tháng nến (vài chục nghìn nến) — các lần sau chỉ tải phần mới, mở rất nhanh.</div></div></Card>) : (<>
        {(() => { // Tóm tắt 1 dòng: đang làm gì · lệnh gần nhất · nhịp lệnh · tiến độ tháng này so với mục tiêu
          const tr = P.trades.filter((t) => t.status !== "skip"), last = tr.slice().sort((a, b) => b.entryAt - a.entryAt)[0];
          const weeks = Math.max(1, (Date.now() - session.startAt) / (7 * 86400000)), mNow = tr.filter((t) => monthOf(t.entryAt) === monthOf(Date.now())).length;
          return (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-white px-3 py-2 text-[12.5px] text-slate-600 shadow-sm">
              <b className={open.length ? "text-emerald-700" : "text-slate-700"}>{session.stoppedAt ? "Phiên đã dừng" : open.length ? `Đang mở ${open.length} lệnh` : "Đang chờ tín hiệu"}</b>
              {last && <span>Lệnh gần nhất <b className="text-slate-800">{last.coin} {TFS[last.tf].label}</b> · {dt(last.entryAt)}</span>}
              <span>TB <b className="text-slate-800">{fmtNum(tr.length / weeks, 1, 0)}</b> lệnh/tuần</span>
              <span className={mNow >= MONTH_TARGET ? "font-bold text-emerald-700" : ""}>{monthLabel(monthOf(Date.now()))}: <b>{mNow}/{MONTH_TARGET}</b> lệnh</span>
            </div>
          );
        })()}
        {(() => { // Cảnh báo sớm: khung / cặp × khung đang âm 30 ngày gần nhất → mở bảng "nên giữ hay tắt"
          const w = weakStreams(P.trades, cfg); if (!w.tfs.length && !w.pairs.length) return null;
          return (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-900">
              <AlertTriangle size={14} className="shrink-0 text-amber-600" />
              <b>30 ngày qua đang âm:</b>
              {w.tfs.map((x) => <span key={x.tf}>khung <b>{TFS[x.tf].label}</b> ({x.n} lệnh, {rr(x.avgR)})</span>)}
              {w.pairs.slice(0, 4).map((x) => <span key={x.coin + x.tf} className="rounded bg-white/60 px-1.5">{x.coin} {TFS[x.tf].label} · {x.n} lệnh · {rr(x.avgR)}</span>)}
              <button onClick={() => setTab("stats")} className="ml-auto rounded-lg bg-amber-600 px-2.5 py-1 text-[11.5px] font-bold text-white">Xem nên giữ hay tắt</button>
            </div>
          );
        })()}
        {cfg.adaptive && (
          <div className="flex gap-1 rounded-xl bg-slate-100 p-1">
            {[["auto", "Bot tự tối ưu", Brain], ["base", "So sánh: không tự tối ưu", Bot]].map(([k, l, I]) => <button key={k} onClick={() => { setView(k); setShowN(40); if (k === "base" && filter === "reject") setFilter("all"); }} className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12.5px] font-bold ${view === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}><I size={14} /> {l}</button>)}
          </div>
        )}

        <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4 xl:grid-cols-8">
          <Num label="Vốn hiện tại" v={usd(eqNow)} sub={`vốn đầu ${usd(cfg.capital, 0)}${open.length ? ` · ${open.length} lệnh mở` : ""}`} />
          <Num label="Lãi / lỗ" v={usd(pnl)} sub={`${pct((pnl / cfg.capital) * 100)}${P.unrealized ? ` · tạm tính ${usd(P.unrealized)}` : ""}`} tone={tone(pnl)} />
          <Num label="Tỉ lệ thắng" v={all.winRate != null ? `${fmtNum(all.winRate, 1, 1)}%` : "—"} sub={`${all.wins} thắng · ${all.losses} thua · ${all.bes} hoà`} />
          <Num label="Lệnh đã đóng" v={all.n} sub={`${streamInfo.skip} bị danh mục bỏ`} className="hidden sm:block" />
          <Num label={<Term k="avgR" />} v={rr(all.avgR)} sub="kỳ vọng, đã trừ phí" tone={tone(all.avgR)} className="hidden sm:block" />
          <Num label={<Term k="pf" />} v={all.pf == null ? "—" : all.pf === Infinity ? "∞" : fmtNum(all.pf, 2, 2)} sub=">1 là có lãi" tone={all.pf >= 1 ? "text-emerald-600" : "text-rose-600"} className="hidden sm:block" />
          <Num label={<Term k="dd" />} v={`${fmtNum(P.maxDD, 1, 1)}%`} sub={usd(-P.maxDDUsd)} tone={P.maxDD > 20 ? "text-rose-600" : "text-slate-900"} />
          <Num label="Chuỗi thua dài nhất" v={all.worstStreak} sub={`thắng liền nhiều nhất ${all.bestStreak}`} className="hidden sm:block" />
        </div>
        {(() => { // Chuỗi thua đang diễn ra + luật v9 (giảm rủi ro) đã đỡ được bao nhiêu
          const done = P.trades.filter((t) => t.status === "done").sort((a, b) => a.exitAt - b.exitAt);
          let run = 0; for (let i = done.length - 1; i >= 0 && done[i].pnl < 0; i--) run++;
          const red = done.filter((t) => t.reducedRisk && t.pnl < 0), lost = red.reduce((x, t) => x - t.pnl, 0), full = cfg.streakRiskPct > 0 ? (lost * cfg.riskPct) / cfg.streakRiskPct : lost;
          if (!(cfg.streakN > 0) || (run < cfg.streakN && !red.length)) return null;
          return (
            <div className={`border-t px-3 py-2 text-[12px] leading-snug ${run >= cfg.streakN ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-100 bg-white text-slate-600"}`}>
              {run >= cfg.streakN ? <><b>Đang thua {run} lệnh liền</b> (từ {dt(done[done.length - run].exitAt)}) → lệnh tiếp theo rủi ro <b>{fmtNum(cfg.streakRiskPct, 2, 0)}%</b> thay vì {fmtNum(cfg.riskPct, 2, 0)}%, thắng 1 lệnh thì trở lại {fmtNum(cfg.riskPct, 2, 0)}%. </> : null}
              Luật giảm rủi ro sau {cfg.streakN} lệnh thua đã áp cho <b>{red.length}</b> lệnh thua: mất {usd(lost)} thay vì khoảng {usd(full)} (đỡ {usd(full - lost)}).
            </div>
          );
        })()}

        <div role="tablist" aria-label="Demo tự động" className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none]">
          {[["chart", "Biểu đồ & lệnh", "Biểu đồ"], ["history", `Lịch sử lệnh (${streamInfo.total})`, `Lịch sử (${streamInfo.total})`], ["stats", "Thống kê", "Thống kê"], ["opt", "Tối ưu & bài học", "Tối ưu"]].map(([k, l, m]) => <button key={k} role="tab" aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} onKeyDown={(e) => onTabKey(e, BOT_TABS, tab, setTab)} onClick={() => setTab(k)} className={`min-h-[36px] flex-1 whitespace-nowrap rounded-lg px-2 py-2 text-[12.5px] font-bold sm:px-3 ${tab === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}><span className="sm:hidden">{m}</span><span className="hidden sm:inline">{l}</span></button>)}
        </div>

        {tab === "chart" && (<>
        <BotSignalBoard cfg={cfg} trades={P.trades} pending={res.pending || []} live={live} ver={ver} active={active} stopped={!!session.stoppedAt} sel={sel}
          onPick={(c, t) => { setSel({ coin: c, tf: t }); setFocus(null); setTimeout(() => document.getElementById("bot-chart")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} />
        <SignalFunnel res={res} P={P} />
        {(() => { // Vì sao chưa có lệnh: 48 giờ không có lệnh mới → tổng hợp tín hiệu bị bỏ 7 ngày qua theo lý do
          const lastEntry = Math.max(0, ...P.trades.filter((t) => t.status !== "skip").map((t) => t.entryAt));
          if (Date.now() - lastEntry < 48 * 3600000 || !res.skipLog?.length) return null;
          const wk = res.skipLog.filter((x) => Date.now() - x.t < 7 * 86400000), by = {};
          const LES = "bị bài học từ lệnh thua chặn (tự bảo vệ sau chuỗi thua)";
          for (const x of wk) { const k = /^bài học/.test(x.why) ? LES : x.why; by[k] = (by[k] || 0) + 1; }
          // 27/10: tín hiệu bị bài học chặn vẫn được theo dõi "bóng" → cho sếp thấy nếu vào thì ra sao (chặn đúng hay chặn oan)
          const blk = (res.rejected || []).filter((t) => Date.now() - t.signalAt < 7 * 86400000 && /^bài học/.test(t.why || "") && t.r != null);
          const blkR = blk.reduce((a, t) => a + t.r, 0), blkLoss = blk.filter((t) => t.r < 0).length;
          const near = wk.filter((x) => x.why !== "ngược xu hướng khung lớn").slice(0, 5);
          return (
            <Card className="!p-3">
              <Title icon={Info}>Vì sao chưa có lệnh?</Title>
              <div className="text-[12.5px] text-slate-600">Lệnh gần nhất: <b>{lastEntry ? dt(lastEntry) : "chưa có"}</b>. 7 ngày qua có <b>{res.skipLog.length >= 400 && wk.length === res.skipLog.length ? `hơn ${wk.length}` : wk.length}</b> tín hiệu thô nhưng đều bị luật lọc bỏ — bình thường khi thị trường không có điểm vào đẹp (bot chỉ vào khi đủ mọi điều kiện).</div>
              {blk.length > 0 && <div className={`mt-1.5 rounded-lg px-2.5 py-1.5 text-[12px] ${blkR < 0 ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}><b>{blk.length}</b> tín hiệu đạt đủ luật nhưng bị <b>bài học từ lệnh thua</b> chặn. Nếu đã vào: {blkLoss} lệnh thua, {blk.length - blkLoss} lệnh thắng, tổng <b>{rr(blkR)}</b> → {blkR < 0 ? "chặn ĐÚNG, đã tránh được lỗ." : "chặn hơi oan — bài học sẽ tự gỡ khi các tín hiệu bị chặn thắng trở lại."} Không phải bot hỏng: kiểm thử 3 kỳ, tắt bài học thì lãi giảm (TB 279$ → 177$/kỳ) và sụt vốn tăng (24% → 31%).</div>}
              <div className="mt-1.5 flex flex-wrap gap-1.5">{Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, v]) => <span key={k} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11.5px] text-slate-600">{k}: <b>{v}</b></span>)}</div>
              {near.length > 0 && <div className="mt-2 space-y-0.5">{near.map((x, i) => <div key={i} className="text-[11.5px] text-slate-500"><span className="tabular-nums text-slate-400">{dt(x.t)}</span> {side(x.side)} <b>{x.coin} {TFS[x.tf].label}</b> {setupName(x.setup)} — bỏ vì {x.why}</div>)}</div>}
            </Card>
          );
        })()}
        <div id="bot-chart" className="scroll-mt-20" />
        <Card className="!p-0 overflow-hidden">
          {/* 03/12: điện thoại — 38 mã × khung = ~76 nút trước xếp thành ~15 hàng đẩy biểu đồ xuống tận dưới; giờ 1 hàng vuốt ngang (trong khung, trang không tràn) */}
          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-3 py-2 [scrollbar-width:thin] sm:flex-wrap">
            {cfg.coins.flatMap((c) => cfg.tfs.map((t) => [c, t])).map(([c, t]) => { const on = sel.coin === c && sel.tf === t, k = `${c}|${t}`, n = streamInfo.n.get(k) || 0, op = streamInfo.op.has(k); return (
              <button key={c + t} aria-pressed={on} onClick={() => { setSel({ coin: c, tf: t }); setFocus(null); }} className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{c} {TFS[t].label} <span className={on ? "text-white/60" : "text-slate-400"}>{n}</span>{op && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />}</button>
            ); })}
            <span className="ml-auto hidden text-[11px] text-slate-400 sm:inline">▲▼ vào lệnh · ● thoát (xanh lãi, đỏ lỗ)</span>
          </div>
          <div className="px-3 pt-1 text-[11px] text-slate-400 sm:hidden">{sel.coin} {TFS[sel.tf]?.label} · ▲▼ vào lệnh · ● thoát (xanh lãi, đỏ lỗ)</div>
          <BotChart coin={sel.coin} tf={sel.tf} startAt={session.startAt} rawAt={res.at} trades={chartTrades} pending={chartPending} live={live} ver={ver} focus={focus && focus.coin === sel.coin && focus.tf === sel.tf ? focus : null} trail={raw?.sw3Levels} />
          {focus && <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-slate-100 bg-indigo-50/50 px-3 py-2 text-[12px]">{side(focus.side)}<b>{focus.coin} {TFS[focus.tf].label}</b><span className="text-slate-500">{setupName(focus.setup)}</span><span className="tabular-nums">vào {px(focus.entry)} · cắt lỗ {px(focus.sl)} · {tpLbl(focus)} {px(focus.tp)}</span><span className={`font-extrabold ${tone(focus.r ?? focus.uR)}`}>{focus.exitAt ? `${viReason(focus.reason)} ${rr(focus.r)}` : `đang mở ${rr(focus.uR)}`}</span><button onClick={() => setFocus(null)} className="ml-auto text-[11px] font-bold text-indigo-600">Bỏ chọn</button>{histScroll.current > 0 && <button onClick={backToHistory} className="rounded-lg bg-white px-2.5 py-1.5 text-[11.5px] font-bold text-indigo-600 ring-1 ring-indigo-100">← Về lịch sử</button>}</div>}
          {focus && focus.setup === "SW3" && <div className="border-t border-slate-100 bg-indigo-50/30 px-3 py-2"><TradeRules t={focus} lv={focus.exitAt ? null : raw?.sw3Levels?.[focus.coin]} klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} /><div className="mt-2"><MarketWhy t={focus} klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} /></div></div>}
        </Card>

        {open.length > 0 && (
          <Card className="!p-3">
            <Title right={active && status === "live" ? <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />giá realtime</span> : null}>Lệnh đang mở ({open.length})</Title>
            <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{open.map((t) => <OpenCard key={t.id} t={t} lv={raw?.sw3Levels?.[t.coin]} onOpen={setOpenPick} />)}</div>
          </Card>
        )}
        {openPick && (() => { const t = open.find((x) => x.id === openPick.id) || openPick; return <TradeWhyModal t={t} lv={t.exitAt ? null : raw?.sw3Levels?.[t.coin]} klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} onClose={() => setOpenPick(null)} onChart={() => { setOpenPick(null); showOnChart(t); }} />; })()}

        {res.pending?.length > 0 && active && (
          <Card className="!p-3">
            <Title>Lệnh chờ đang đặt ({res.pending.length}) · khớp khi giá xuyên qua, hết hạn thì huỷ</Title>
            <div className="space-y-1">{res.pending.map((p) => { const cur = live.current[`px|${p.coin}`], d = cur ? ((cur - p.lim) / p.lim) * 100 * p.side : null; return (
              <div key={p.id} className="rounded-lg bg-amber-50/70 px-2.5 py-1.5 text-[12px]">
                <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">{side(p.side)}<b>{p.coin} {TFS[p.tf].label}</b><span className="min-w-0 truncate text-slate-500">{setupName(p.setup)}</span><span className="ml-auto shrink-0 tabular-nums">Chờ ở <b>{px(p.lim)}</b></span></div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums text-[11.5px] text-slate-500">
                  {d != null && <span className="rounded-md bg-white px-1.5 font-bold text-slate-800">Giá {px(cur)}</span>}
                  {d != null && <span>còn cách {fmtNum(Math.max(0, d), 2, 2)}%</span>}
                  <span className="text-rose-500">Cắt lỗ {px(p.sl)}</span>
                  <span className="ml-auto text-[11px] text-slate-400"><b className="font-bold text-amber-600">{timeLeft(p.until)}</b> · huỷ lúc {dt(p.until)}</span>
                </div>
              </div>
            ); })}</div>
          </Card>
        )}

        <div className="grid gap-3 xl:grid-cols-3">
          <Suspense fallback={<Card className="!p-3 xl:col-span-2"><div className="h-60 animate-pulse rounded-lg bg-slate-50" /></Card>}><BotEquity cfg={cfg} curveA={curveA} curveB={curveB} P={eqP} pnl={eqPnl} active={active} /></Suspense>
          <Card className="!p-3">
            <Title icon={Activity}>Hoạt động gần đây</Title>
            <div className="space-y-1">{feed.length ? feed.map((e, i) => { const t = e.tr, fresh = Date.now() - e.t < 15 * 60000; return (
              <div key={i} className={`flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] ${fresh ? "bg-amber-50" : ""}`}>
                <span className="w-[74px] shrink-0 tabular-nums text-[11px] text-slate-400">{dt(e.t)}</span>
                {e.kind === "open" ? <span className="min-w-0 truncate">{side(t.side)} <b>{t.coin} {TFS[t.tf].label}</b> <span className="text-slate-500">@ {px(t.entry)}</span>{t.reducedRisk && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-700">rủi ro {fmtNum(cfg.streakRiskPct, 2, 0)}%</span>}</span>
                  : <span className="min-w-0 truncate"><span className="font-bold text-slate-600">Đóng</span> <b>{t.coin} {TFS[t.tf].label}</b> <span className="text-slate-500">{viReason(t.reason)}</span>{t.reducedRisk && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-bold text-amber-700">rủi ro {fmtNum(cfg.streakRiskPct, 2, 0)}%</span>}</span>}
                {e.kind === "close" && <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${tone(t.pnl)}`}>{usd(t.pnl)}</span>}
              </div>
            ); }) : <div className="text-[12px] leading-snug text-slate-500">Chưa có lệnh — bot đang chờ tín hiệu đạt đủ luật (trung bình vài lệnh mỗi tuần). Lệnh mới hiện ở đây và trên biểu đồ; bảng tín hiệu phía trên cho biết cặp nào sắp đạt.</div>}</div>
          </Card>
        </div>
        </>)}

        {tab === "history" && (<>
        <Suspense fallback={tabFb}><BotHistoryTab P={P} res={res} cfg={cfg} isBase={isBase} raw={raw} active={active} status={status} focus={focus} vnd={vnd} showOnChart={showOnChart} klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} filter={filter} setFilter={setFilter} hStream={hStream} setHStream={setHStream} hMonth={hMonth} setHMonth={setHMonth} showN={showN} setShowN={setShowN} /></Suspense>
        </>)}

        {tab === "stats" && (<>
        <Suspense fallback={tabFb}><BotStatsTab P={P} res={res} list={list} all={all} cfg={cfg} isBase={isBase} canEdit={isOwner && !session.stoppedAt} removeCoin={removeCoin} toggleStream={toggleStream} rawOld={rawOld} oldFin={oldFin} /></Suspense>
        </>)}

        {tab === "opt" && (<>
        <Suspense fallback={tabFb}><BotOptTab res={res} list={list} cfg={cfg} log={settings.paperBotLog} /></Suspense>
        </>)}

        <div className="flex items-start gap-2 px-3 text-[11px] leading-snug text-slate-400 sm:px-0">
          <ShieldAlert size={13} className="mt-0.5 shrink-0" />
          <span>Lệnh ẢO trên dữ liệu thật Binance Futures — không phải tư vấn đầu tư. <InfoTip label="Cách bot demo tính">Không đặt lệnh thật, khoá Binance vẫn chỉ đọc. Luật: chỉ nến đã đóng mới ra tín hiệu, chỉ vào lệnh chờ ở giá đóng nến tín hiệu (khớp khi giá xuyên qua, hết hạn thì huỷ), không đuổi giá, SL ngoài vùng nhiễu, SL &amp; TP cùng chạm 1 nến tính THUA, bỏ lệnh SL &gt; 4 ATR hoặc SL quá sát. Phí: vào lệnh chờ 0,02%, chốt lời 0,02%, cắt lỗ 0,05% + trượt giá, và phí FUNDING thật của Binance (BTC/ETH mỗi 8h, XAU mỗi 4h) khi giữ lệnh qua mốc funding. Lệnh mở theo giá realtime: chạm SL/TP là đóng ngay. Bộ tự tối ưu chỉ học từ lệnh đã đóng trước thời điểm quyết định. Kết quả quá khứ không đảm bảo tương lai — chỉ để kiểm tra phương pháp, không phải tư vấn đầu tư.</InfoTip></span>
        </div>
      </>)}
    </div>
  );
}
