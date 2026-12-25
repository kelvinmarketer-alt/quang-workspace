import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { Wallet, Loader2, Bot, LayoutDashboard, ShieldCheck, Cpu, ChevronDown } from "lucide-react";
import { useData } from "../lib/store.jsx";
import { useOwnerUi } from "../lib/ownerUi.js";
import { fmtNum } from "../lib/format.js";
import { cfgOf } from "../lib/paperBot.js";
import { supabase } from "../lib/supabase.js";
const CoinInvest = lazy(() => import("./CoinInvest.jsx"));
// Tab "Thị trường" (biểu đồ + AI) tải lười — không làm nặng tab Đầu tư
// 09/12/2026 (sếp): bỏ hẳn tab "Demo tự động" — chỉ còn Bot thật (luật + danh sách mã lưu riêng cho bot, xem CoinLive)
// Tab "Bot thật": theo dõi bot giao dịch chạy trên VPS (chỉ chủ)
const CoinLive = lazy(() => import("./CoinLive.jsx"));
// Tab "EA MT5" (07/11, chỉ chủ): EA QWS_Gop chạy trong MT5 trên máy bàn — bảng Supabase qws_mt5_bot
const CoinMT5 = lazy(() => import("./CoinMT5.jsx"));

// 09/11: gộp "Demo tự động" + "Bot thật" → tab "Trade COIN" (công tắc Demo | Bot thật bên trong); "EA MT5" → "Trade Forex".
// Khoá cũ (bot / live / mt5) vẫn dùng được trong link thông báo + nhớ tab → tự đổi sang tab mới.
// 01/12/2026 sếp chốt: "Thị trường" tách thành mục menu riêng /thi-truong (kiểu TradingView) → Coin còn 3 tab:
// Tổng quan · Bot Coin (Demo | Thật) · Bot Forex. Link cũ ?tab=market|fxmarket (thông báo cảnh báo giá) → chuyển sang /thi-truong.
const COIN_TABS = ["overview", "invest", "trade", "forex"];
const LEGACY = { bot: { tab: "trade", sub: "live" }, live: { tab: "trade", sub: "live" }, mt5: { tab: "forex" }, market: { go: "/thi-truong" }, fxmarket: { go: "/thi-truong?v=forex" } };
const route = (t) => (COIN_TABS.includes(t) ? { tab: t } : LEGACY[t] || null);
// Tab "Tổng quan" (chỉ chủ): tài sản + bot thật + demo + cảnh báo giá trong 1 màn hình
const CoinOverview = lazy(() => import("./CoinOverview.jsx"));

// Quy tắc quản trị rủi ro — luôn hiện cuối module (21/10, tham khảo viaitrading).
// 01/11: tab Bot thật đọc rủi ro / lệnh mở / dừng ngày / đòn bẩy BOT ĐANG DÙNG (dòng status) — bot đặt riêng thì khác Demo
function RiskRules({ live = false }) {
  const { settings = {} } = useData();
  const [bot, setBot] = useState(null), [lrules, setRules] = useState(null);
  useEffect(() => {
    if (!live) return undefined;
    let off = false;
    supabase.from("qws_live_bot").select("id,data").in("id", ["status", "command"]).then(({ data }) => { if (off) return; const row = (id) => (data || []).find((r) => r.id === id)?.data; setBot(row("status")?.settings || null); setRules(row("command")?.config?.rules?.cfg ? row("command").config.rules : null); });
    return () => { off = true; };
  }, [live]);
  const base = cfgOf(lrules || settings.paperBot || null); // 09/12: luật bot thật lưu riêng (command.config.rules)
  const own = live && bot ? Object.fromEntries(["riskPct", "maxOpen", "dailyStopPct", "maxLev"].filter((k) => bot[k] != null).map((k) => [k, Number(bot[k])])) : {};
  const c = { ...base, ...own, ...(live && bot && own.riskPct != null && own.riskPct !== base.riskPct ? { riskBySetup: {} } : {}) };
  const diff = live && bot && ["riskPct", "maxOpen", "dailyStopPct", "maxLev"].some((k) => own[k] != null && own[k] !== Number(base[k]));
  const rules = c.strategy === "sw3" ? [ // SW3 (06/11): không có TP cố định / không đuổi giá — quản lý bằng chốt một phần (B+: 20%) + dời SL
    ["Rủi ro", `${fmtNum(c.riskPct, 2, 0)}% vốn / lệnh${Object.keys(c.riskByCoin || {}).length ? ` (${Object.keys(c.riskByCoin).length} mã mới ${fmtNum(Math.min(c.riskPct, Object.values(c.riskByCoin)[0]), 2, 0)}%)` : ""}`], ["Cùng lúc", `tối đa ${c.maxOpen} lệnh, mỗi mã 1`],
    ...(c.sw?.entry === "lim" ? [["Điểm vào", "lệnh chờ M15 0,25 ATR · 4 giờ chưa khớp → thị trường"]] : []), ["Dừng ngày", Number(c.dailyStopPct) > 0 ? `khi lỗ ${fmtNum(c.dailyStopPct, 1, 0)}%` : "không dừng ngày"],
    ["Cắt lỗ", `${fmtNum(c.sw?.stopAtr, 1, 0)} ATR H4, luôn đặt trên sàn`], ["Chốt lời", `${Math.round((c.sw?.partFrac || 0.2) * 100)}% ở +${fmtNum(c.sw?.partR, 2, 0)}R rồi hoà vốn`], ["Phần còn lại", `dời SL theo đáy/đỉnh ${c.sw?.trailN} nến H4`],
    ["Xu hướng", "thuận EMA200 H4 + BTC EMA50 D1"], ["Ví", "chỉ Futures, không đụng Spot"],
  ] : [
    ["Rủi ro",`${fmtNum(c.riskPct, 1, 0)}% vốn / lệnh${Object.keys(c.riskBySetup || {}).length ? ` (${Object.entries(c.riskBySetup).map(([k, v]) => `${k} ${fmtNum(Math.min(v, c.riskPct), 1, 0)}%`).join(", ")})` : ""}`], ["Cùng lúc", `tối đa ${c.maxOpen} lệnh`], ["Dừng ngày", `khi lỗ ${fmtNum(c.dailyStopPct, 1, 0)}%`],
    ["Chốt lời", `R:R 1:${fmtNum(c.rr, 1, 0)}`], ["Cắt lỗ", `SL ≥ ${fmtNum(c.minSlAtr, 1, 0)} ATR, luôn đặt`], ["Không đuổi giá", `≤ ${fmtNum(c.maxExtAtr, 1, 0)} ATR từ EMA50`],
    ...(c.d1Bias ? [["Xu hướng", "chỉ thuận D1"]] : []), ["Ví", "chỉ Futures, không đụng Spot"],
  ];
  return (
    // 09/12 (đợt 2): khung vàng luôn mở → gập sẵn, màu trung tính (không phải cảnh báo). Tab Bot thật đã có "Luật & phiên bản" nên không hiện khung này.
    <details className="group rounded-2xl border border-slate-100 bg-white p-3 sm:p-4">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-[12px] font-extrabold uppercase tracking-wide text-slate-500 [&::-webkit-details-marker]:hidden"><ShieldCheck size={16} className="shrink-0" /><span className="min-w-0 flex-1">Quy tắc quản trị rủi ro & bảo vệ vốn (bot v{c.cfgVer}){live && <span className="normal-case tracking-normal font-bold text-slate-400">· {bot ? (diff ? "bot thật đang đặt riêng, khác Demo" : "bot thật đang dùng") : "đang đọc bot…"}</span>}</span><ChevronDown size={18} className="shrink-0 text-slate-400 transition-transform group-open:rotate-180" /></summary>
      <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
        {rules.map(([k, v]) => <div key={k} className="rounded-lg bg-slate-50 px-2.5 py-1.5"><div className="text-[10.5px] font-bold uppercase text-slate-400">{k}</div><div className="text-[12.5px] font-extrabold text-slate-800">{v}</div></div>)}
      </div>
      <div className="mt-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[12px] font-semibold text-slate-500">“Phân tích do hệ thống/AI hỗ trợ · chỉ để tham khảo · không phải tư vấn đầu tư · giao dịch có rủi ro.”</div>
    </details>
  );
}

export default function Coin() {
  const { isOwner: ownerReal, perms = [] } = useData();
  // 01/12 (CLS 0,44): chủ app chưa xác định → trước đây rơi tạm sang tab khác (+ khung Quy tắc rủi ro) rồi nhảy về tab nhớ.
  // Nay giữ thanh tab theo lần trước + khung chờ, chưa vẽ nội dung cho tới khi biết chủ.
  const { ownerUi, pending } = useOwnerUi();
  const isOwner = pending ? ownerUi : ownerReal;
  // Tab theo quyền (21/10): chủ thấy hết; thành viên thấy tab được cấp (Tổng quan Coin luôn chỉ chủ)
  const allowTab = { overview: isOwner, invest: !isOwner && perms.includes("coinInvest"), /* 10/11: chủ — Đầu tư gộp vào Tổng quan; tài khoản phụ có quyền Đầu tư vẫn thấy tab riêng */ trade: isOwner || perms.includes("coinLive"), forex: isOwner };
  const allowSub = { live: isOwner || perms.includes("coinLive") };
  // ?tab=live|bot|mt5|trade|forex|market|invest (vd link từ thông báo đẩy) → mở đúng tab; không có thì nhớ tab lần trước
  const [sp, setSp] = useSearchParams();
  const qTab = sp.get("tab");
  const first = useMemo(() => { // lúc mở trang: link ?tab → nhớ tab lần trước → Tổng quan
    let r = route(qTab);
    if (!r || r.go) { try { const m = route(localStorage.getItem("qws_coin_tab")); if (!r) r = m?.go ? null : m; } catch { /* bỏ qua */ } }
    return r?.go ? { tab: "overview", go: r.go } : r || { tab: "overview" };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState(first.tab);
  const [, setSub] = useState("live"); // 09/12: chỉ còn Bot thật (link cũ ?tab=bot cũng mở Bot thật)
  // Tab đã mở thì GIỮ mounted (ẩn bằng class hidden) → Demo tự động/Thị trường không phải tính lại khi quay lại
  const [seen, setSeen] = useState(() => ({ [first.tab]: true, ...(first.tab === "trade" ? { live: true } : {}) }));
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* bỏ qua */ } };
  const pickSub = (v) => { setSub(v); setSeen((x) => (x[v] ? x : { ...x, [v]: true })); lsSet("qws_trade_sub", v); };
  const nav = useNavigate();
  useEffect(() => { if (first.go) nav(first.go, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (t) => {
    const r = route(t); if (!r) return;
    if (r.go) { nav(r.go); return; }
    setTab(r.tab); setSeen((x) => (x[r.tab] ? x : { ...x, [r.tab]: true })); lsSet("qws_coin_tab", r.tab);
    if (r.sub) pickSub(r.sub);
  };
  // Đang ở trang Coin mà bấm link ?tab=… → chuyển tab, rồi xoá tham số để lần bấm sau (cùng link) vẫn ăn
  useEffect(() => {
    if (!qTab) return;
    pick(qTab);
    const nx = new URLSearchParams(sp); nx.delete("tab"); setSp(nx, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qTab]);
  // Tab không được phép (người khác / lúc chưa xác định chủ) → rơi về tab đầu tiên được xem
  const cur = allowTab[tab] ? tab : tab === "invest" && isOwner ? "overview" : COIN_TABS.find((k) => allowTab[k]) || null;
  const subCur = "live";
  // 10/11: cầu nối MT5 chưa chạy (không có dữ liệu trong 3 ngày) → ẩn tab Trade Forex + Thị trường Forex khỏi thanh tab.
  // Vẫn mở được bằng link ?tab=forex (vd để xem hướng dẫn cài); cầu nối chạy lại thì tab tự hiện.
  const [fxLive, setFxLive] = useState(null);
  useEffect(() => {
    if (!isOwner) return undefined;
    let dead = false;
    supabase.from("qws_mt5_bot").select("updated_at").in("id", ["status", "mkq"]).then(({ data }) => {
      if (dead) return;
      const last = Math.max(0, ...(data || []).map((r) => Date.parse(r.updated_at) || 0));
      setFxLive(Date.now() - last < 3 * 86400000);
    }, () => { if (!dead) setFxLive(false); });
    return () => { dead = true; };
  }, [isOwner]);
  const showTab = { ...allowTab, forex: allowTab.forex && (fxLive === true || cur === "forex") };
  const fb = <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Đang tải…</div>;
  if (!pending && !cur) return <Navigate to="/thi-truong" replace />; // tài khoản phụ chỉ có quyền Thị trường
  return (
    <div className="bento space-y-3 p-3 sm:space-y-4 sm:p-5">
      <div className="flex items-stretch gap-1 sm:gap-2">
      <div className={`flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-none bg-white/70 p-1 shadow-sm [scrollbar-width:none] sm:grid sm:overflow-visible sm:rounded-2xl ${["", "sm:grid-cols-1", "sm:grid-cols-2", "sm:grid-cols-3", "sm:grid-cols-4", "sm:grid-cols-5"][COIN_TABS.filter((k) => showTab[k]).length] || "sm:grid-cols-5"}`}>
        {[["overview", "Tổng quan", LayoutDashboard, "Tổng quan"], ["invest", "Đầu tư", Wallet, "Đầu tư"], ["trade", "Bot Coin", Bot, "Bot Coin"], ["forex", "Bot Forex", Cpu, "Bot Forex"]].filter(([k]) => showTab[k]).map(([k, label, Icon, short]) => (
          <button key={k} onClick={() => pick(k)} className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[11px] font-extrabold transition sm:flex-row sm:gap-1.5 sm:py-2 sm:text-sm ${cur === k ? "tab-active bg-indigo-600 text-white shadow" : "text-slate-500 hover:text-slate-800"}`}>
            <Icon size={16} className="shrink-0" /> <span className="whitespace-nowrap sm:hidden">{short}</span><span className="hidden whitespace-nowrap sm:inline">{label}</span>
          </button>
        ))}
      </div>
      </div>
      {/* 01/12 (CLS): khung nội dung cao tối thiểu 1 màn hình → nội dung tải dần không đẩy khung Quy tắc rủi ro đang nhìn thấy */}
      <div className="min-h-[calc(100dvh-9rem)] space-y-3 sm:space-y-4">
      {pending ? fb : (<>
      {isOwner && (seen.overview || cur === "overview") && <div className={cur === "overview" ? "" : "hidden"}><Suspense fallback={fb}><CoinInvest active={cur === "overview"} slot={<CoinOverview active={cur === "overview"} go={pick} noAssets />} /></Suspense></div>}
      {allowTab.invest && (seen.invest || cur === "invest") && <div className={cur === "invest" ? "" : "hidden"}><Suspense fallback={fb}><CoinInvest active={cur === "invest"} /></Suspense></div>}
      {allowTab.trade && (seen.trade || cur === "trade") && (
        <div className={cur === "trade" ? "space-y-3" : "hidden"}>
          {allowSub.live && (seen.live || subCur === "live") && <div className={subCur === "live" ? "" : "hidden"}><Suspense fallback={fb}><CoinLive active={cur === "trade" && subCur === "live"} /></Suspense></div>}
        </div>
      )}
      {isOwner && (seen.forex || cur === "forex") && <div className={cur === "forex" ? "" : "hidden"}><Suspense fallback={fb}><CoinMT5 active={cur === "forex"} /></Suspense></div>}
      </>)}
      </div>
      {!pending && cur && cur !== "invest" && cur !== "forex" && cur !== "trade" && <RiskRules />}
    </div>
  );
}

// Ô số trên khung tổng (nền tối)
