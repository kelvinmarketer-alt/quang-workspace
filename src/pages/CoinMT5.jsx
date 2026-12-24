import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Square, Play, Loader2, RefreshCw, Server, ScrollText, ChevronDown, ShieldAlert, Radio, Activity, ListChecks } from "lucide-react";
import { Badge, Card } from "../components/ui.jsx";
import { supabase } from "../lib/supabase.js";
import { ask } from "../components/ConfirmDialog.jsx";
import { useData } from "../lib/store.jsx";
import { fmtUsd, fmtUsdSigned, fmtPx, fmtNum } from "../lib/format.js";
import { Fold } from "../components/Fold.jsx";
import ForexBoard from "../components/coinbot/ForexBoard.jsx";
import ForexResults from "../components/coinbot/ForexResults.jsx";
import { monthLabel, monthOf, useUsdVnd } from "../lib/coinShared.js";
import { outcomeOf } from "../lib/liveStats.js";
import { useMt5Feed } from "../lib/mt5Source.js";
import { V_NAME, howVi, isKTrade, isQws, toOpen, toPending, toTrade, utcHistory, utcStatus } from "../lib/mt5Bot.js";
import { usePoll } from "../lib/usePoll.js";

// 07/11/2026 — Tab "EA MT5" (chỉ chủ): theo dõi EA QWS_Gop chạy trong MT5 trên máy bàn (tài khoản demo IC Markets).
// Cầu nối C:\mt5-research\bridge\mt5_bridge.py ghi bảng Supabase qws_mt5_bot: 'status' (~30 giây), 'history' (lịch sử lệnh + đường vốn).
// App ghi dòng 'command' ({stop}) → cầu nối chuyển cho EA. App KHÔNG giao dịch.
// 21/11/2026: sếp thay QWS_Gop bằng EA Victor V5 nguyên bản (8 mã, 2,72% × hệ số mã, magic 5700–5735). Nhận biết qua status.ea.ea === "Victor V5";
// lệnh Victor có slot = -1, tên "V5 phá đỉnh XAUUSD"…; thống kê theo mã (sym). Lịch sử QWS cũ (slot 0–5) vẫn còn, tách riêng. Không có trường ea → hiển thị QWS_Gop như cũ.
// 24/12/2026: sếp thay Victor V5 bằng Bot K (5 mã, 8 kiểu lệnh, magic 5900–5979). Nhận biết qua status.ea.ten === "Bot K" (trường ea.ea vẫn là "Victor V5" cho bản app cũ);
// 24/12/2026 (sáng): bot chung "Bot K + BTC 1%" (K\BotK_BTC1): thêm BTCUSD, 11 kiểu lệnh, magic 5980–5990, lãi tháng K và BTC tính riêng; status.ea.ten = "Bot K + BTC 1%".
// 24/12/2026 (11:19): thay bằng bản cân bằng (K\BotK_BTC_v4), cùng mã và magic; status.ea.ten = "Bot K + BTC 1% (cân bằng)".
// 24/12/2026 (chiều): sếp muốn bố cục giống tab Bot Coin → đầu trang · 4 ô số · dòng tóm tắt · bảng tín hiệu · biểu đồ · lệnh đang mở · hoạt động · kết quả (4 tab) · luật + nhật ký.
// lệnh Bot K có slot = -1, tên bắt đầu "K " ("K phá biên XAUUSD"…). Dùng chung khung hiển thị theo mã với Victor; lệnh Victor + QWS cũ gom vào `old`.
const T = "qws_mt5_bot";
const SLOTS = ["D vàng", "D BTC", "D ETH", "US500 sốc", "Nikkei sốc", "Russell lệch"];
const SYMS = ["XAUUSD", "BTCUSD", "ETHUSD", "US500", "JP225", "US2000"];
const V_SYMS = ["XAUUSD", "XAGUSD", "XTIUSD", "USDJPY", "US500", "USTEC", "JP225", "US2000"];
// Kết quả Strategy Tester 01/2018 → 11/2026, vốn 1.000$ (mt5-research/reports/von_1000.html, mục 0)
const BT = { cagr: 25.1, month: 2.03, mdd: 9.4, win: 57.4, perMonth: 6.6, pf: 2.0 };
// Victor luật gốc 2,72%, vốn 1.000$, 2018 → 20/11/2026 — mô phỏng Python (mt5-research/reports/victor_1k.html mục 01, 04, 05)
const BT_V = { mdd: 77.2, low: 297, win: 52, perMonth: 55 };
// Bot K + BTC 1% (cân bằng): Strategy Tester MT5 trên chính EA này, vốn 1.000$ — năm 2026 (01/01 → 22/12): 5.181$, 1.088 lệnh, thắng 39,1%; sụt sâu nhất lấy từ lần chạy 2020–2026
const BT_K = { mdd: 32, end: 5181, win: 39, perMonth: 91 };
const START_BAL = 1000;
const ago = (t) => { if (!t) return "—"; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "vừa xong" : m < 60 ? `${m} phút trước` : m < 2880 ? `${Math.round(m / 60)} giờ trước` : `${Math.round(m / 1440)} ngày trước`; };
const dt = (t) => { if (!t) return "—"; const d = new Date(t); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const tone = (v) => (v == null || !isFinite(v) ? "text-slate-900" : v >= 0 ? "text-emerald-600" : "text-rose-600");
const side = (s) => <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-extrabold text-white ${s === 1 ? "bg-emerald-500" : "bg-rose-500"}`}>{s === 1 ? "MUA" : "BÁN"}</span>;
const fmtR = (v) => (v == null || !isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${fmtNum(v, 2)}R`);
const Title = ({ icon: I, children, right }) => <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{I && <I size={13} className="text-indigo-500" />}{children}{right && <span className="ml-auto normal-case tracking-normal">{right}</span>}</div>;
const Num = ({ label, v, sub, t = "text-slate-900" }) => <div className="min-w-0 bg-white px-3 py-2.5"><div className="break-words text-[10px] font-bold uppercase leading-tight tracking-wide text-slate-400">{label}</div><div className={`break-words text-lg font-extrabold leading-snug tabular-nums ${t}`}>{v}</div>{sub && <div className="break-words text-[11px] leading-snug text-slate-400">{sub}</div>}</div>;

// 02/12: ghi CÓ KIỂM TRA updated_at (như mergeCmd) — trước đọc-gộp-ghi thẳng, 2 máy bấm cùng lúc là mất lệnh của 1 bên.
async function writeCmd(patch) {
  for (let i = 0; i < 4; i++) {
    const cur = await supabase.from(T).select("data,updated_at").eq("id", "command").maybeSingle();
    if (cur.error) return { error: cur.error };
    const row = { data: { ...(cur.data?.data || {}), ...(typeof patch === "function" ? patch(cur.data?.data || {}) : patch), at: Date.now() }, updated_at: new Date().toISOString() };
    if (!cur.data) {
      const r = await supabase.from(T).insert({ id: "command", ...row });
      if (!r.error || !/duplicate|conflict/i.test(r.error.message || "")) return r;
      continue;
    }
    const r = await supabase.from(T).update(row).eq("id", "command").eq("updated_at", cur.data.updated_at).select("id");
    if (r.error || r.data?.length) return r;
  }
  return { error: new Error("Máy khác đang ghi lệnh cho bot cùng lúc — bấm lại sau vài giây") };
}

const grp = (g) => { const rs = g.map((x) => x.R).filter((r) => r != null && isFinite(r)); return { n: g.length, win: g.length ? (g.filter((x) => x.pnl > 0).length / g.length) * 100 : null, pnl: g.reduce((s, x) => s + (x.pnl || 0), 0), avgR: rs.length ? rs.reduce((s, r) => s + r, 0) / rs.length : null }; };
const total = (done) => {
  const n = done.length, wins = done.filter((x) => x.pnl > 0).length;
  const gp = done.filter((x) => x.pnl > 0).reduce((s, x) => s + x.pnl, 0), gl = -done.filter((x) => x.pnl < 0).reduce((s, x) => s + x.pnl, 0);
  return { n, win: n ? (wins / n) * 100 : null, pnl: done.reduce((s, x) => s + (x.pnl || 0), 0), pf: gl > 0 ? gp / gl : null };
};

// vSlots (status.ea.slots của Victor V5 / Bot K) → thống kê theo mã cho lệnh của EA đang chạy; lịch sử EA cũ gom vào `old`.
export function mt5Stats(trades = [], vSlots = null, botK = false) {
  const done = trades.filter((x) => x.closed);
  if (vSlots) {
    const mine = botK ? isKTrade : (x) => !isQws(x);
    const vic = done.filter(mine);
    const syms = vSlots.length ? vSlots.map((s) => s.sym) : V_SYMS;
    const bySlot = syms.map((sym, k) => ({ k, sym, name: V_NAME[sym] || sym, ...grp(vic.filter((x) => x.sym === sym)) }));
    return { ...total(vic), bySlot, old: total(done.filter((x) => !mine(x))) };
  }
  const bySlot = SLOTS.map((name, k) => ({ k, name, ...grp(done.filter((x) => x.slot === k)) }));
  return { ...total(done), bySlot };
}

export default function CoinMT5({ active }) {
  const { isOwner } = useData();
  const [st, setSt] = useState(null), [hist, setHist] = useState(null), [cmd, setCmd] = useState(null);
  const [missing, setMissing] = useState(false), [err, setErr] = useState(""), [busy, setBusy] = useState(false), [note, setNote] = useState(""), [loaded, setLoaded] = useState(false), [openPos, setOpenPos] = useState({});
  // 03/12: giờ app đọc lần gần nhất + đang đọc (nút Làm mới quay)
  const [loadedAt, setLoadedAt] = useState(0), [loading, setLoading] = useState(false);
  // 03/12: usePoll — ẩn tab không gọi, hiện lại gọi bù ngay; ok() = false khi đã có lượt mới hơn → bỏ phản hồi cũ về muộn
  const loadSeq = useRef(0);
  const load = async (ok = () => true) => {
    const me = ++loadSeq.current; setLoading(true);
    try {
      const { data, error } = await supabase.from(T).select("id,data,updated_at").in("id", ["status", "history", "command"]); // 24/12: chỉ 3 hàng này — trước đọc cả bảng, kèm toàn bộ nến MT5, 20 giây/lần
      if (!ok()) return;
      if (error) { if (/qws_mt5_bot|relation|does not exist|schema cache/i.test(error.message)) setMissing(true); else setErr(error.message); return; }
      setMissing(false); setErr("");
      const row = (id) => (data || []).find((r) => r.id === id)?.data || null;
      setSt(utcStatus(row("status"))); setHist(utcHistory(row("history"))); setCmd(row("command")); setLoaded(true); setLoadedAt(Date.now());
    } catch (e) { if (ok()) setErr(e.message || String(e)); }
    finally { if (me === loadSeq.current) setLoading(false); } // 03/12: lượt MỚI NHẤT xong là tắt vòng quay (kể cả khi đã ngừng đọc định kỳ)
  };
  const reload = usePoll(load, 20000, !!active);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(""), 12000); return () => clearTimeout(t); }, [note]);
  const trades = useMemo(() => hist?.trades || [], [hist]);
  const isK = /^Bot K/.test(st?.ea?.ten || "") || st?.ea?.ea === "Bot K";
  const isV = isK || st?.ea?.ea === "Victor V5"; // khung hiển thị theo mã (Victor V5 hoặc Bot K)
  const btV = isK ? BT_K : BT_V;
  const vSlots = isV ? (st.ea.slots || []) : null;
  const vKey = vSlots ? vSlots.map((s) => s.sym).join(",") : "";
  const S = useMemo(() => mt5Stats(trades, vSlots, isK), [trades, vKey, isK]); // eslint-disable-line react-hooks/exhaustive-deps
  const eq = useMemo(() => (hist?.equity || []).map((p) => ({ t: p.t, eq: p.eq, bal: p.bal })), [hist]);
  const vnd = useUsdVnd();
  // Lệnh của bot đang chạy / các bot trước, dạng chung của app
  const mineF = isK ? isKTrade : isV ? (x) => !isQws(x) : () => true;
  const mine = useMemo(() => trades.filter(mineF).map(toTrade), [trades, isK, isV]); // eslint-disable-line react-hooks/exhaustive-deps
  const old = useMemo(() => trades.filter((x) => !mineF(x)).map(toTrade), [trades, isK, isV]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = useMemo(() => mine.filter((t) => t.exitAt != null), [mine]);
  const openT = useMemo(() => (st?.positions || []).map(toOpen), [st]), pendT = useMemo(() => (st?.orders || []).map(toPending), [st]);
  // Khoá nguồn cho lịch: "q<slot>" cho QWS cũ, "v:<mã>" cho Victor V5, "k:<mã>" cho Bot K.
  const srcOf = useCallback((t) => {
    if (t.slot >= 0) return { k: `q${t.slot}`, l: isV ? `QWS ${SLOTS[t.slot]}` : SLOTS[t.slot] };
    const k = /^K /.test(t.setup);
    return { k: `${k ? "k" : "v"}:${t.coin}`, l: `${k ? "K" : "V5"} ${V_NAME[t.coin] || t.coin}` };
  }, [isV]);
  // Giá từ cầu nối (6 giây/lần). Mã bot đánh mà cầu nối chưa tải (vd DE40) → xin thêm 1 lần, cầu nối tự nhận trong ~30 giây
  const feed = useMt5Feed(!!active && !!st);
  const asked = useRef(false);
  useEffect(() => {
    if (!active || !isOwner || asked.current || !feed.online || !vKey) return;
    const need = vKey.split(",").filter((x) => !feed.ok.includes(x) && !feed.missing.includes(x));
    if (!need.length) return;
    asked.current = true;
    writeCmd((c) => ({ watch: [...new Set([...(Array.isArray(c.watch) ? c.watch : []), ...need])].slice(-30) })).then((x) => { if (x?.error) asked.current = false; }, () => { asked.current = false; });
  }, [active, isOwner, feed.online, feed.ts, vKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const setStop = async (stop) => {
    const ok = await ask(stop ? "Dừng EA MT5?\nEA huỷ lệnh CHỜ và không mở lệnh mới. Vị thế đang mở vẫn giữ nguyên SL/TP." : "Cho EA MT5 chạy lại?\nEA tiếp tục vào lệnh theo tín hiệu mới.", { ok: stop ? "Dừng EA" : "Chạy lại", danger: stop });
    if (!ok) return;
    setBusy(true);
    const { error } = await writeCmd({ stop });
    setBusy(false);
    if (error) setErr(error.message); else { setNote(stop ? "Đã gửi lệnh Dừng — EA áp dụng trong ~30–60 giây." : "Đã cho EA chạy lại."); load(); }
  };

  if (missing) return (
    <Card className="!p-4">
      <div className="flex items-center gap-2 text-[15px] font-extrabold text-slate-800"><Server size={17} className="text-indigo-500" /> EA MT5 chưa được kết nối</div>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12.5px] leading-snug text-slate-600">
        <li>Chạy file <b>supabase/SETUP-MT5-BOT.sql</b> (repo quang-workspace) ở Supabase → SQL Editor để tạo bảng <code>qws_mt5_bot</code>.</li>
        <li>Trên máy bàn: bấm <b>C:\mt5-research\bridge\cai-cau-noi.bat</b> (cầu nối tự chạy mỗi khi đăng nhập Windows).</li>
        <li>MT5 mở sẵn, EA <b>Bot K + BTC 1% (cân bằng)</b> (K\BotK_BTC_v4) gắn trên chart, bật Algo Trading. Quay lại đây: trạng thái hiện trong ~30 giây.</li>
      </ol>
    </Card>
  );
  if (!loaded || !st) return <Card><div className="flex flex-wrap items-center justify-center gap-2 py-12 text-sm text-slate-400">{err ? <><span role="alert" className="text-rose-600 [overflow-wrap:anywhere]">Không đọc được trạng thái EA: {err}</span><button onClick={reload} className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-3 text-[12.5px] font-bold text-slate-600 hover:bg-slate-50"><RefreshCw size={13} /> Thử lại</button></> : loaded ? "Bảng đã có nhưng cầu nối chưa gửi trạng thái — kiểm tra cầu nối trên máy bàn (bridge.log)." : <><Loader2 size={16} className="animate-spin" /> Đang tải…</>}</div></Card>;

  const fresh = st.ts && Date.now() - st.ts < 150000;
  const online = fresh && st.online;
  const a = st.account || {}, ea = st.ea || {};
  const eaFresh = st.eaAgeS != null && st.eaAgeS < 180;
  // 24/12: đỉnh tính trên CẢ tài khoản (cùng gốc với "vốn đầu 1.000$") — trước lấy đỉnh riêng của bot vừa thay nên luôn báo sụt 0,0% dù vốn từng cao hơn
  const peak = Math.max(START_BAL, Number(ea.peak) || 0, Number(a.balance) || 0, ...eq.map((p) => Number(p.bal) || 0)), dd = a.balance ? (1 - a.balance / peak) * 100 : null;
  const stopped = ea.stop ?? cmd?.stop;
  const spanDays = (g) => (g.length ? Math.max(1, (Date.now() - Math.min(...g.map((x) => x.t_in))) / 864e5) : null);
  const days = spanDays(trades);
  const vTrades = isK ? trades.filter(isKTrade) : isV ? trades.filter((x) => !isQws(x)) : trades;
  const rateDays = spanDays(vTrades); // số lệnh/tháng chỉ tính EA đang chạy
  const growth = a.balance ? (a.balance / START_BAL - 1) * 100 : null;
  const open = st.positions || [], pend = st.orders || [];
  const brake = isV ? 1 : ea.brake;
  const brakeTxt = brake == null ? "—" : brake >= 1 ? "không phanh" : brake <= 0 ? "DỪNG 30 ngày" : `rủi ro ×${fmtNum(brake, 2)}`;
  const riskBase = ea.riskBase ?? 2.72;

  const syms = vSlots ? S.bySlot.map((x) => x.sym) : [...SYMS];
  const px = {}; for (const x of new Set([...syms, ...open.map((p) => p.sym)])) { const q = feed.online ? feed.q?.q?.[x]?.bid : null; px[x] = q ?? open.find((p) => p.sym === x)?.cur ?? null; }
  const botName = isK ? st.ea.ten || "Bot K" : isV ? "EA Victor V5" : "EA QWS_Gop";
  const month = monthOf(Date.now()), monthT = done.filter((t) => monthOf(t.exitAt) === month), monthWin = monthT.filter((t) => outcomeOf(t) === 1).length;
  const lastT = done.reduce((m, t) => (!m || t.exitAt > m.exitAt ? t : m), null);
  const lastE = [...openT, ...mine].reduce((m, t) => (t.entryAt && (!m || t.entryAt > m.entryAt) ? t : m), null);
  const up = (a.equity || 0) - (a.balance || 0), perM = isV ? btV.perMonth : BT.perMonth;
  const feedOff = feed.loaded && !feed.online;
  // Hoạt động gần đây: ghép từ lệnh đang mở, lệnh chờ và lịch sử (cầu nối không gửi riêng từng sự kiện)
  const acts = [...openT.map((t) => ({ at: t.entryAt, ev: "in", t })), ...pendT.map((t) => ({ at: t.signalAt, ev: "wait", t })), ...[...mine, ...old].flatMap((t) => [{ at: t.entryAt, ev: "in", t }, ...(t.exitAt ? [{ at: t.exitAt, ev: "out", t }] : [])])].filter((x) => x.at).sort((x, y) => y.at - x.at).slice(0, 8);
  const cell = (lbl, v, cls = "text-slate-700") => <span className="flex min-w-0 flex-col leading-tight"><span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">{lbl}</span><b className={`truncate tabular-nums ${cls}`}>{v}</b></span>;
  const pairsTable = (<>
        {isV ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12.5px]">
              <thead><tr className="text-left text-[10.5px] uppercase text-slate-400"><th className="py-1">Mã</th><th className="text-right">Rủi ro/lệnh</th><th className="text-right">Tối đa</th><th className="text-right">Đang mở</th><th className="text-right">Lệnh</th><th className="text-right">Thắng</th><th className="text-right">R TB</th><th className="text-right">Lãi</th></tr></thead>
              <tbody>
                {S.bySlot.map((s) => {
                  const sl = (ea.slots || []).find((z) => z.sym === s.sym) || {};
                  return (
                    <tr key={s.sym} className="border-t border-slate-100">
                      <td className="py-1.5"><b>{s.sym}</b> <span className="text-[11px] text-slate-400">{s.name}</span></td>
                      <td className="text-right tabular-nums">{sl.risk != null ? `${fmtNum(sl.risk, 2)}%` : "—"}</td>
                      <td className="text-right tabular-nums">{sl.max ?? "—"}</td>
                      <td className={`text-right tabular-nums ${sl.open ? "font-bold text-indigo-600" : ""}`}>{sl.open ?? "—"}</td>
                      <td className="text-right tabular-nums">{s.n}</td><td className="text-right tabular-nums">{s.win != null ? `${fmtNum(s.win, 0)}%` : "—"}</td>
                      <td className={`text-right tabular-nums ${tone(s.avgR)}`}>{fmtR(s.avgR)}</td><td className={`text-right font-bold tabular-nums ${tone(s.pnl)}`}>{s.n ? fmtUsdSigned(s.pnl) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="mt-1 text-[11px] leading-snug text-slate-400">{isK ? `Rủi ro/lệnh = mức cao nhất của mã, tính theo % số dư; lệnh điểm thấp hoặc khi tháng đã đủ lãi thì đánh nhỏ hơn.` : `Rủi ro/lệnh = ${fmtNum(riskBase, 2)}% số dư × hệ số mã.`} Tối đa = số lệnh cùng mã được mở cùng lúc.{S.old?.n ? ` Lịch sử ${isK ? "các bot trước 24/12" : "QWS_Gop trước 21/11"}: ${S.old.n} lệnh, ${fmtUsdSigned(S.old.pnl)} — không tính vào bảng này.` : ""}</div>
          </div>
        ) : <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-[12.5px]">
            <thead><tr className="text-left text-[10.5px] uppercase text-slate-400"><th className="py-1">Ngăn</th><th>Mã</th><th className="text-right">Rủi ro/lệnh</th><th className="text-right">Lệnh</th><th className="text-right">Thắng</th><th className="text-right">R TB</th><th className="text-right">Lãi</th><th className="text-right">Trạng thái</th></tr></thead>
            <tbody>
              {S.bySlot.map((s) => {
                const sl = (ea.slots || [])[s.k] || {};
                const off = sl.offUntil && sl.offUntil * 1000 > Date.now();
                return (
                  <tr key={s.k} className="border-t border-slate-100">
                    <td className="py-1.5 font-bold">{s.name}</td><td>{SYMS[s.k]}</td>
                    <td className="text-right tabular-nums">{sl.risk != null ? `${fmtNum(sl.risk * (brake ?? 1), 2)}%` : "—"}</td>
                    <td className="text-right tabular-nums">{s.n}</td><td className="text-right tabular-nums">{s.win != null ? `${fmtNum(s.win, 0)}%` : "—"}</td>
                    <td className={`text-right tabular-nums ${tone(s.avgR)}`}>{fmtR(s.avgR)}</td><td className={`text-right font-bold tabular-nums ${tone(s.pnl)}`}>{s.n ? fmtUsdSigned(s.pnl) : "—"}</td>
                    <td className="text-right text-[11px]">{sl.en === false ? <span className="text-slate-400">tắt</span> : off ? <span className="text-amber-600">tạm tắt tới {dt(sl.offUntil * 1000)}</span> : <span className="text-emerald-600">bật</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>}
  </>);
  const compare = (<>
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-200 sm:grid-cols-4">
          {isK
            ? <Num label="Kiểm thử năm 2026" v={`1.000$ → ${fmtNum(BT_K.end, 0)}$`} sub={`Strategy Tester MT5 · 2020–2026 từng sụt ${BT_K.mdd}%`} />
            : isV
            ? <Num label="Kiểm thử luật gốc 2018–2026" v={`sụt tối đa ${fmtNum(BT_V.mdd, 0)}%`} sub={`1.000$ có lúc còn ${BT_V.low}$ · mô phỏng`} t="text-rose-600" />
            : <Num label="Kiểm thử 2018–2026" v={`+${BT.cagr}%/năm`} sub={`~${fmtNum(BT.month, 1)}%/tháng · sụt tối đa ${fmtNum(BT.mdd, 1)}%`} />}
          <Num label="Thực tế: tăng trưởng" v={growth != null ? `${growth >= 0 ? "+" : ""}${fmtNum(growth, 2)}%` : "—"} sub={days ? `sau ${fmtNum(days, 0)} ngày${isK ? " (cả các bot cũ)" : isV ? " (cả QWS cũ)" : ""}` : "chưa có lệnh"} t={tone(growth)} />
          <Num label="Thắng" v={S.win != null ? `${fmtNum(S.win, 0)}%` : "—"} sub={`kiểm thử ${fmtNum(isV ? btV.win : BT.win, 0)}%`} />
          <Num label="Số lệnh / tháng" v={rateDays ? fmtNum((S.n / rateDays) * 30.4, 1) : "—"} sub={`kiểm thử ~${isV ? btV.perMonth : BT.perMonth}`} />
        </div>
        <div className="mt-2 flex items-start gap-1.5 text-[11.5px] leading-snug text-slate-500"><ShieldAlert size={13} className="mt-0.5 shrink-0 text-amber-500" />{isK
          ? "Bot K + BTC thắng ít lệnh (khoảng 39%), lãi đến từ một số ít lệnh lớn nên sẽ có chuỗi thua dài. Cần ít nhất 1–2 tháng mới so được với kiểm thử; số kiểm thử rất nhạy với vốn đầu và số lô làm tròn, kết quả thật có thể thấp hơn. Kết quả quá khứ không đảm bảo tương lai."
          : isV
          ? "Victor vào lệnh dày (~55 lệnh/tháng) nên vài tuần đã có đủ lệnh để so. Số kiểm thử Victor là mô phỏng Python (chưa chạy Strategy Tester); luật gốc không phanh, không dừng ngày nên sụt vốn có thể rất sâu. Kết quả quá khứ không đảm bảo tương lai."
          : "Cần vài tháng (≥ 30–50 lệnh) mới so được với kiểm thử; vài tuần đầu lệch nhiều là bình thường. Kết quả quá khứ không đảm bảo tương lai."}</div>
  </>);

  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Radio size={18} className={online ? "text-emerald-500" : "text-slate-400"} />
          <span className="text-[14px] font-extrabold text-slate-800">{botName} · MT5</span>
          {a.demo != null && <Badge tone={a.demo ? "sky" : "rose"}>{a.demo ? "DEMO" : "TIỀN THẬT"} · {a.login}</Badge>}
          {online ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Đang chạy</span>
            : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{st.online === false && fresh ? st.reason || "MT5 không chạy" : `Mất liên lạc · báo lần cuối ${ago(st.ts)}`}</span>}
          {stopped && <Badge tone="rose">ĐANG DỪNG</Badge>}
          {online && st.algo === false && <Badge tone="rose">Algo Trading đang TẮT</Badge>}
          {online && !eaFresh && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Bot không báo trạng thái ({st.eaAgeS != null ? `${Math.round(st.eaAgeS / 60)} phút` : "chưa có"}), có thể chưa gắn vào biểu đồ MT5</span>}
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            <button onClick={reload} aria-label="Làm mới trạng thái EA" title="Làm mới" className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
            {isOwner && (stopped
              ? <button disabled={busy} onClick={() => setStop(false)} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"><Play size={13} /> Chạy lại</button>
              : <button disabled={busy} onClick={() => setStop(true)} className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"><Square size={12} /> Dừng bot</button>)}
          </div>
        </div>
        <div className="mt-1 text-[11.5px] text-slate-500">{isK ? `Rủi ro tối đa ${fmtNum(riskBase, 2, 0)}%/lệnh (BTC gốc 1%) · không dừng ngày · tháng lỗ 25% thì ngừng vào lệnh mới` : isV ? `Rủi ro ${fmtNum(riskBase, 2)}% × hệ số mỗi lệnh · không dừng ngày` : `Phanh sụt vốn: ${brakeTxt} · ${ea.dailyStop === 0 ? "không dừng ngày" : `dừng ngày khi lỗ ${fmtNum(ea.dailyStop ?? 2, 1)}%`}`}<span className="text-slate-400"> · app đọc lúc {loadedAt ? new Date(loadedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—"}</span></div>
        {note && <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-[12px] font-bold text-emerald-700">{note}</div>}
        {err && <div role="alert" className="mt-2 flex items-center gap-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{err} · đang hiện số lần trước</span><button onClick={() => { setErr(""); reload(); }} className="flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-white px-2 font-bold text-rose-700 ring-1 ring-rose-200"><RefreshCw size={12} /> Thử lại</button></div>}
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-slate-100 pt-2">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-500"><span className={`h-2 w-2 rounded-full ${feed.online ? "bg-emerald-500" : feedOff ? "bg-slate-300" : "bg-amber-400"}`} /><Radio size={12} /> {feed.online ? "Giá MT5" : feedOff ? "Giá tạm dừng" : "Đang nối giá…"}</span>
          {[...new Set(open.map((p) => p.sym))].map((x) => <span key={x} className="rounded-md px-1.5 py-0.5 text-[12.5px] font-extrabold tabular-nums text-slate-800 ring-1 ring-amber-300"><span className="mr-1 text-[10.5px] font-bold text-slate-400">{x}</span>{px[x] != null ? fmtPx(px[x]) : "…"}</span>)}
          <span className="text-[11px] text-slate-400">{open.length ? `giá ${new Set(open.map((p) => p.sym)).size} mã đang có lệnh` : "chưa mã nào có lệnh"} · bot theo dõi {syms.length} mã</span>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 sm:grid-cols-4">
        <Num label="Số dư tài khoản" v={fmtUsd(a.balance)} sub={<>{Math.abs(up) >= 0.01 ? <span className="block font-bold text-slate-600">Gồm lãi đang chạy {fmtUsd(a.equity)} <span className={tone(up)}>({fmtUsdSigned(up)})</span></span> : null}vốn đầu {fmtUsd(START_BAL, 0)} · {growth != null ? `${growth >= 0 ? "+" : ""}${fmtNum(growth, 2)}%` : "—"} · đỉnh {fmtUsd(peak, 0)}, đang thấp hơn {dd != null ? `${fmtNum(Math.max(0, dd), 1)}%` : "—"}</>} />
        <Num label="Lãi/lỗ hôm nay" v={ea.todayPnl == null ? "—" : fmtUsdSigned(ea.todayPnl)} t={tone(ea.todayPnl)} />
        <Num label="Lệnh chờ / đang mở" v={`${pend.length} / ${open.length}`} />
        <Num label={`Lệnh ${monthLabel(month).toLowerCase()}`} v={monthT.length} sub={monthT.length ? `thắng ${fmtNum((monthWin / monthT.length) * 100, 0)}% · kiểm thử ~${perM} lệnh/tháng` : `bot đang chạy · kiểm thử ~${perM} lệnh/tháng`} />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-white px-3 py-2 text-[12.5px] text-slate-600 shadow-sm">
        <b className={open.length ? "text-emerald-700" : "text-slate-700"}>{stopped ? "Bot đang dừng" : open.length ? `Đang mở ${open.length} lệnh${pend.length ? ` · ${pend.length} lệnh chờ` : ""}` : pend.length ? `${pend.length} lệnh chờ khớp` : "Đang chờ tín hiệu"}</b>
        {lastE ? <span>Lệnh gần nhất <b className="text-slate-800">{lastE.coin}</b> · {dt(lastE.entryAt)}</span> : <span>Bot đang chạy chưa có lệnh nào</span>}
        {rateDays >= 7 && <span>TB <b className="text-slate-800">{fmtNum(((mine.length + open.length) / rateDays) * 7, 1)}</b> lệnh/tuần</span>}
      </div>

      <ForexBoard syms={syms} slots={vSlots || []} done={done} open={openT} pending={pendT} raw={open} px={px} active={!!active} stopped={!!stopped} />

      <Card className="!p-3">
        <Title right={feed.online && open.length ? <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />giá MT5</span> : null}>Lệnh chờ & vị thế ({open.length + pend.length})</Title>
        {!open.length && !pend.length ? (
          <div className="py-3 text-center text-[12px] text-slate-400">Chưa có lệnh. Bot đang chờ tín hiệu đạt đủ luật (kiểm thử trung bình ~{perM} lệnh/tháng). Lệnh chờ và lệnh đang chạy sẽ hiện ngay tại đây.
            {lastT && <div className="mt-1.5 text-slate-500">Lệnh gần nhất: <b className="text-slate-700">{lastT.coin}</b> {lastT.side === 1 ? "MUA" : "BÁN"} · {howVi(lastT.how, lastT.pnl)} <b className={tone(lastT.pnl)}>{fmtUsdSigned(lastT.pnl)}</b> · đóng {dt(lastT.exitAt)}</div>}
          </div>
        ) : (
          <div className="space-y-1.5">
            {open.map((p) => { const ex = !!openPos[p.ticket], lock = p.sl && (p.sl - p.open) * p.side >= 0; return (
              <div key={p.ticket} className="rounded-xl border border-slate-100 bg-slate-50/60 text-[12px]">
                <button type="button" onClick={() => setOpenPos((o) => ({ ...o, [p.ticket]: !o[p.ticket] }))} aria-expanded={ex} className="grid w-full grid-cols-4 items-center gap-x-2 gap-y-1.5 rounded-xl p-2.5 text-left hover:bg-slate-100/70 sm:grid-cols-[minmax(150px,1.4fr)_repeat(7,minmax(0,1fr))_16px]">
                  <span className="col-span-3 flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap sm:col-span-1">{side(p.side)}<b className="shrink-0">{p.sym}</b><Badge tone="emerald">Đang mở</Badge></span>
                  <ChevronDown size={15} className={`justify-self-end text-slate-400 transition sm:order-last ${ex ? "rotate-180" : ""}`} />
                  {cell("Giá", fmtPx(px[p.sym] ?? p.cur))}{cell("Vào", fmtPx(p.open))}{cell("Cắt lỗ", p.sl ? fmtPx(p.sl) : "—", "text-rose-500")}{cell("Chốt lời", p.tp ? fmtPx(p.tp) : "theo luật", "text-emerald-600")}
                  {cell("Lãi/lỗ", fmtUsdSigned(p.pnl), tone(p.pnl))}{cell("R", p.risk && !lock ? fmtR(p.pnl / p.risk) : "—", tone(p.pnl))}{cell("Lot", fmtNum(p.vol, 2))}
                </button>
                {ex && <div className="flex flex-wrap gap-x-4 gap-y-0.5 border-t border-slate-100 px-2.5 py-2 text-[11.5px] tabular-nums text-slate-600"><span>Kiểu lệnh <b>{p.name}</b></span><span>Mở lúc {dt(p.t)}</span>{p.risk ? <span>{lock ? "Cắt lỗ đã dời, khoá lãi khoảng" : "Chạm cắt lỗ hiện tại thì lỗ khoảng"} {fmtUsd(p.risk)}</span> : null}{p.swap ? <span>Phí qua đêm {fmtUsdSigned(p.swap)}</span> : null}<span className="text-slate-400">Bot tự dời cắt lỗ và đóng theo luật</span></div>}
              </div>
            ); })}
            {pend.map((o) => (
              <div key={o.ticket} className="grid grid-cols-4 items-center gap-x-2 gap-y-1.5 rounded-xl border border-dashed border-slate-200 p-2.5 text-[12px] sm:grid-cols-[minmax(150px,1.4fr)_repeat(7,minmax(0,1fr))_16px]">
                <span className="col-span-4 flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap sm:col-span-1">{side(o.side)}<b className="shrink-0">{o.sym}</b><Badge tone="amber">Chờ</Badge></span>
                {cell("Giá", px[o.sym] != null ? fmtPx(px[o.sym]) : "—")}{cell("Chờ ở", fmtPx(o.price))}{cell("Cắt lỗ", o.sl ? fmtPx(o.sl) : "—", "text-rose-500")}{cell("Lot", fmtNum(o.vol, 2))}<span className="col-span-2 min-w-0">{cell("Đặt lúc", dt(o.t))}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {acts.length > 0 && (
        <Card className="!p-3">
          <Title icon={Activity} right={acts.some((e) => old.includes(e.t)) ? <span className="text-[11px] text-slate-400">có lệnh của bot trước</span> : null}>Hoạt động gần đây</Title>
          <div className="space-y-1">{acts.map((e, i) => (
            <div key={i} className={`flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] ${Date.now() - e.at < 15 * 60000 ? "bg-amber-50" : ""}`}>
              <span className="w-[74px] shrink-0 text-[11px] tabular-nums text-slate-400">{dt(e.at)}</span>
              <span className="min-w-0 truncate">{e.ev === "out" ? <><span className="font-bold text-slate-600">Đóng</span> <b>{e.t.coin}</b> <span className="text-slate-500">{howVi(e.t.how, e.t.pnl)} · {e.t.setup}</span></> : <>{side(e.t.side)} <b>{e.t.coin}</b> <span className="text-slate-500">{e.ev === "wait" ? "đặt lệnh chờ" : "vào lệnh"} @ {fmtPx(e.ev === "wait" ? e.t.lim : e.t.entry)} · {e.t.setup}</span></>}</span>
              {e.ev === "out" && <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${tone(e.t.pnl)}`}>{fmtUsdSigned(e.t.pnl)}</span>}
            </div>
          ))}</div>
        </Card>
      )}

      <ForexResults mine={mine} old={old} botName={botName} balance={a.balance} equity={eq} srcOf={srcOf} rate={vnd} pairs={pairsTable} nPairs={syms.length} compare={compare} />

      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:[&>*:has(>button[aria-expanded=true])]:col-span-2">
        {isK && <Fold ns="qws_fxbot_open" id="rules" icon={ListChecks} title="Luật bot" summary={`${syms.length} mã · tối đa ${fmtNum(riskBase, 2, 0)}%/lệnh`}>
          <ul className="list-disc space-y-1 pl-5 text-[12.5px] leading-snug text-slate-600">
            <li><b>Mã đánh:</b> {syms.map((x) => `${x} (${V_NAME[x] || x})`).join(", ")}. Tín hiệu tính trên nến M5.</li>
            <li><b>Rủi ro:</b> mỗi lệnh tối đa {fmtNum(riskBase, 2, 0)}% số dư, BTC gốc 1%. Lệnh điểm cao đánh to hơn, điểm thấp đánh nhỏ hơn. Với vốn nhỏ, lô nhỏ nhất của sàn có thể làm vài lệnh vượt mức này một chút.</li>
            <li><b>BTC:</b> tổng rủi ro các lệnh BTC đang mở tối đa 4%, bỏ khoảng 20% tín hiệu yếu nhất, không vào lệnh mới cuối tuần.</li>
            <li><b>US500 và Nasdaq:</b> lệnh theo đà trong ngày chốt một nửa khi lãi 0,5R.</li>
            <li><b>Theo tháng:</b> lãi đủ mốc (K 3%, BTC 2%) thì đánh nhỏ lại để giữ lãi. Tháng đang âm thì lệnh nhỏ được tăng 1,5 lần nhưng vẫn trong trần. Lỗ 25% trong tháng thì ngừng vào lệnh mới.</li>
          </ul>
        </Fold>}
        <Fold ns="qws_fxbot_open" id="log" icon={ScrollText} title="Nhật ký bot" summary={(st.log || []).length ? `${st.log.length} dòng cuối` : "chưa có"}>
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-2.5 text-[11px] leading-snug text-slate-100">{(st.log || []).slice().reverse().join("\n") || "—"}</pre>
          <div className="mt-1 text-[11px] text-slate-400">Giờ trong nhật ký là giờ máy chủ sàn. Máy chủ {a.server || "—"} · cầu nối {st.bridge?.version || "—"} chạy từ {dt(st.bridge?.startedAt)} · đòn bẩy 1:{a.leverage || "—"} · ký quỹ {a.marginLevel ? `${fmtNum(a.marginLevel, 0)}%` : "—"}</div>
        </Fold>
      </div>

      <div className="flex items-start gap-2 px-3 text-[11px] leading-snug text-slate-400 sm:px-0">
        <ShieldAlert size={13} className="mt-0.5 shrink-0" />
        <span>Không phải tư vấn đầu tư. Bot chạy trong MT5 trên máy bàn; app chỉ đọc trạng thái và gửi lệnh Dừng / Chạy lại. Dừng bot không đóng lệnh đang mở.</span>
      </div>
    </div>
  );
}
