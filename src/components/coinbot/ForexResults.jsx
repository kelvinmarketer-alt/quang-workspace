// 24/12/2026: "Kết quả lệnh bot" của tab Bot Forex — cùng bố cục với LiveResults (Bot Coin): Tổng quan · Theo mã · Lịch lãi/lỗ · Lịch sử lệnh.
// Mặc định chỉ tính bot ĐANG CHẠY; lệnh của các bot trước nằm ở nút riêng, không cộng lẫn.
import { useMemo, useState } from "react";
import { BarChart3, ChevronDown } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from "recharts";
import { Fold } from "../Fold.jsx";
import { Term } from "../Term.jsx";
import PnlCalendar from "../PnlCalendar.jsx";
import { downloadCSV, fmtNum, fmtPct, fmtPx, fmtUsd, fmtUsdSigned } from "../../lib/format.js";
import { liveSummary, outcomeOf } from "../../lib/liveStats.js";
import { monthLabel, monthOf } from "../../lib/coinShared.js";
import { howVi } from "../../lib/mt5Bot.js";

const p2 = (n) => String(n).padStart(2, "0");
const dt = (t) => { if (!t) return "—"; const d = new Date(t); return `${p2(d.getDate())}/${p2(d.getMonth() + 1)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
const dayVN = (t) => new Date(t + 7 * 3600000).toISOString().slice(0, 10);
const isoVN = (t) => (t ? new Date(t + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "");
const fmtR = (v) => (v == null || !isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${fmtNum(v, 2)}R`);
const tone = (v) => (v == null || !isFinite(v) ? "text-slate-900" : v >= 0 ? "text-emerald-600" : "text-rose-600");
const Num = ({ label, v, sub, t = "text-slate-900" }) => <div className="min-w-0 bg-white px-3 py-2.5"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div><div className={`break-words text-lg font-extrabold leading-snug tabular-nums ${t}`}>{v}</div>{sub && <div className="break-words text-[11px] leading-snug text-slate-400">{sub}</div>}</div>;
const Sub = ({ children }) => <div className="mt-3 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{children}</div>;
const chip = (on) => `rounded-md px-2.5 py-1.5 text-[11.5px] font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`;

// mine / old: lệnh dạng chung (đã đóng hoặc đóng một phần) · srcOf: nhãn nguồn cho lịch · pairs, compare: khối dựng sẵn ở CoinMT5.jsx
export default function ForexResults({ mine, old, botName, balance, equity, srcOf, rate, pairs, nPairs, compare }) {
  const [tab, setTab0] = useState(() => { try { return JSON.parse(localStorage.getItem("qws_fxbot_rtab")) || "sum"; } catch { return "sum"; } });
  const setTab = (k) => { setTab0(k); try { localStorage.setItem("qws_fxbot_rtab", JSON.stringify(k)); } catch { /* bỏ qua */ } };
  const [scope, setScope] = useState("mine"), [filter, setFilter] = useState("all"), [sym, setSym] = useState("all"), [mon, setMon] = useState("all"), [showN, setShowN] = useState(60);
  const list = scope === "old" ? old : mine;
  const closed = useMemo(() => list.filter((t) => t.exitAt != null), [list]);
  const S = useMemo(() => liveSummary(closed, scope === "mine" ? balance : null), [closed, scope, balance]);
  const calItems = useMemo(() => closed.filter((t) => t.pnl != null).map((t) => ({ t: t.exitAt, v: +t.pnl, src: srcOf(t).k, label: `${t.side === 1 ? "MUA" : "BÁN"} ${t.coin} · ${t.setup}` })), [closed, srcOf]);
  const calSources = useMemo(() => [...new Map(closed.map((t) => [srcOf(t).k, srcOf(t)])).values()], [closed, srcOf]);
  const days = useMemo(() => { const m = new Map(); for (const t of closed) { const d = dayVN(t.exitAt); m.set(d, (m.get(d) || 0) + (t.pnl || 0)); } return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => ({ d, v: Math.round(v * 100) / 100 })); }, [closed]);
  const months = useMemo(() => {
    const m = new Map();
    for (const t of closed) { if (sym !== "all" && t.coin !== sym) continue; const k = monthOf(t.exitAt), x = m.get(k) || { k, n: 0, win: 0, loss: 0, pnl: 0 }, o = outcomeOf(t); x.n++; if (o === 1) x.win++; else if (o === -1) x.loss++; x.pnl += t.pnl || 0; m.set(k, x); }
    return [...m.values()].sort((a, b) => (a.k < b.k ? 1 : -1));
  }, [closed, sym]);
  const shown = useMemo(() => list.filter((t) => (sym === "all" || t.coin === sym) && (mon === "all" || monthOf(t.exitAt ?? t.entryAt) === mon) && (filter === "all" || (t.exitAt != null && outcomeOf(t) === (filter === "win" ? 1 : -1))))
    .sort((a, b) => (b.exitAt ?? b.entryAt ?? 0) - (a.exitAt ?? a.entryAt ?? 0)), [list, sym, mon, filter]);
  const syms = [...new Set(list.map((t) => t.coin))].sort();
  const reset = () => { setSym("all"); setMon("all"); setFilter("all"); setShowN(60); };
  const last = mine.reduce((a, t) => (t.exitAt && (!a || t.exitAt > a) ? t.exitAt : a), 0);
  const mineClosed = mine.filter((t) => t.exitAt != null), minePnl = mineClosed.reduce((s, t) => s + (t.pnl || 0), 0), mineWin = mineClosed.filter((t) => outcomeOf(t) === 1).length;
  // Hệ số lãi tính theo TIỀN (liveSummary tính theo R → các bot trước rủi ro mỗi lệnh khác nhau, ra <1 dù tổng tiền lãi)
  const gain = closed.reduce((s, t) => s + Math.max(0, t.pnl || 0), 0), lost = closed.reduce((s, t) => s - Math.min(0, t.pnl || 0), 0);
  const pfV = lost ? gain / lost : gain ? Infinity : null, pf = pfV == null ? "—" : pfV === Infinity ? "∞" : fmtNum(pfV, 2);
  const exportCsv = () => downloadCSV(`lich-su-bot-forex-${new Date().toISOString().slice(0, 10)}`, [
    ["Mở lúc", "Đóng lúc", "Mã", "Hướng", "Kiểu lệnh", "Giá vào", "Giá ra", "Cắt lỗ", "Lot", "Rủi ro $", "R", "Lãi/lỗ $", "Kết thúc", "Mã lệnh"],
    ...shown.map((t) => [isoVN(t.entryAt), isoVN(t.exitAt), t.coin, t.side === 1 ? "MUA" : "BÁN", t.setup, String(t.entry ?? ""), String(t.exit ?? ""), String(t.sl ?? ""), String(t.qty ?? ""), t.riskUsd, t.r, t.pnl, howVi(t.how, t.pnl), t.id]),
  ]);
  const none = <div className="py-5 text-center text-[12.5px] text-slate-400">{scope === "mine" ? "Bot đang chạy chưa đóng lệnh nào. Số liệu hiện ngay khi có lệnh đầu tiên." : "Không có lệnh của bot cũ."}</div>;

  return (
    <Fold ns="qws_fxbot_open" id="results" def icon={BarChart3} title="Kết quả lệnh bot" summary={mineClosed.length ? `${mineClosed.length} lệnh · ${fmtUsdSigned(minePnl)} · thắng ${fmtPct((mineWin / mineClosed.length) * 100, 0)} · gần nhất ${dt(last)}` : "bot đang chạy chưa đóng lệnh nào"}>
      <div role="tablist" aria-label="Kết quả lệnh bot" className="no-scrollbar mb-3 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {[["sum", "Tổng quan"], ["pairs", `Theo mã (${nPairs})`], ["cal", "Lịch lãi/lỗ"], ["history", `Lịch sử lệnh (${list.length})`]].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`min-h-[32px] shrink-0 rounded-lg px-3 text-[12.5px] font-bold ${tab === k ? "bg-white text-indigo-600 shadow" : "text-slate-500 hover:text-slate-800"}`}>{l}</button>
        ))}
      </div>
      {tab !== "pairs" && old.length > 0 && (
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {[["mine", `Bot đang chạy (${mine.length})`], ["old", `Các bot trước (${old.length})`]].map(([k, l]) => <button key={k} type="button" aria-pressed={scope === k} onClick={() => { setScope(k); reset(); }} className={chip(scope === k)}>{l}</button>)}
        </div>
      )}

      {tab === "sum" && (<>
        {closed.length ? (
          <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 sm:grid-cols-4">
            <Num label="Lãi / lỗ tổng" v={fmtUsdSigned(S.total)} sub={`TB ${fmtUsdSigned(S.expUsd)}/lệnh`} t={tone(S.total)} />
            <Num label="Tỉ lệ thắng" v={fmtPct(S.winRate)} sub={`${S.wins} thắng · ${S.losses} thua · ${S.bes} hoà`} />
            <Num label={<Term k="avgR" />} v={fmtR(S.avgR)} sub="đã trừ phí" t={tone(S.avgR)} />
            <Num label={<Term k="pf" />} v={pf} sub=">1 là có lãi" t={pfV == null ? undefined : pfV >= 1 ? "text-emerald-600" : "text-rose-600"} />
            <Num label="Sụt vốn lớn nhất" v={fmtUsd(S.maxDDUsd ? -S.maxDDUsd : 0)} sub={S.maxDDPct != null ? `${fmtPct(S.maxDDPct)} vốn, tính theo lệnh đã đóng` : "tính theo lệnh đã đóng"} t={S.maxDDPct > 20 ? "text-rose-600" : undefined} />
            <Num label="Chuỗi thua dài nhất" v={S.worstStreak} sub={`thắng liền nhiều nhất ${S.bestStreak}`} />
            <Num label="Số lệnh" v={closed.length} sub={S.first ? `từ ${dt(S.first)}` : null} />
            <Num label="Thắng TB / Thua TB" v={<>{fmtR(S.avgWin)} <span className="text-slate-300">/</span> <span className="text-rose-600">{fmtR(S.avgLoss)}</span></>} sub={`lớn nhất ${fmtR(S.maxWin)}`} />
          </div>
        ) : none}
        <Sub>Đường vốn tài khoản{old.length ? " (gồm cả các bot trước)" : ""}</Sub>
        {equity.length < 2 ? <div className="py-3 text-center text-[12.5px] text-slate-400">Cầu nối lưu số dư mỗi 15 phút, đường vốn hiện khi có đủ điểm.</div> : (
          <div className="mt-1 h-52 sm:h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={equity} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => dt(t).slice(0, 5)} tick={{ fontSize: 10 }} minTickGap={30} />
                <YAxis domain={["auto", "auto"]} tick={{ fontSize: 10 }} width={62} tickFormatter={(v) => fmtUsd(v, 0)} />
                <Tooltip labelFormatter={(t) => dt(t)} formatter={(v, n) => [fmtUsd(v), n === "eq" ? "Gồm lãi đang chạy" : "Số dư"]} />
                <Line type="monotone" dataKey="eq" stroke="#94a3b8" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                <Line type="monotone" dataKey="bal" stroke="#6366f1" strokeWidth={2} dot={false} isAnimationActive={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
        {days.length > 1 && (<>
          <Sub>Lãi/lỗ theo ngày · {days.filter((d) => d.v > 0).length}/{days.length} ngày lãi</Sub>
          <div className="h-24">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={days}>
                <XAxis dataKey="d" tickFormatter={(d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`} tick={{ fontSize: 10 }} minTickGap={20} />
                <Tooltip formatter={(v) => [fmtUsdSigned(v), "Lãi/lỗ"]} labelFormatter={(d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`} />
                <ReferenceLine y={0} stroke="#cbd5e1" />
                <Bar dataKey="v" isAnimationActive={false}>{days.map((d) => <Cell key={d.d} fill={d.v >= 0 ? "#10b981" : "#f43f5e"} />)}</Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>)}
        <Sub>So với kiểm thử</Sub>
        <div className="mt-1">{compare}</div>
      </>)}

      {tab === "pairs" && pairs}

      {tab === "cal" && <PnlCalendar bare key={scope} title={scope === "old" ? "Lịch lãi/lỗ các bot trước" : `Lịch lãi/lỗ · ${botName}`} items={calItems} sources={calSources} rate={rate} note="Tính theo ngày ĐÓNG lệnh (giờ VN), đã trừ phí. Bấm 1 ngày để xem từng lệnh." />}

      {tab === "history" && (!list.length ? none : (<>
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          {[["all", "Tất cả"], ["win", "Thắng"], ["loss", "Thua"]].map(([k, l]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => { setFilter(k); setShowN(60); }} className={chip(filter === k)}>{l}</button>)}
          <span className="ml-auto text-[11px] text-slate-400">{shown.length} lệnh</span>
        </div>
        <div className="mb-2 flex flex-wrap items-center gap-1.5">
          <select aria-label="Lọc theo mã" value={sym} onChange={(e) => { setSym(e.target.value); setShowN(60); }} className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600"><option value="all">Mọi mã</option>{syms.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <select aria-label="Lọc theo tháng" value={mon} onChange={(e) => { setMon(e.target.value); setShowN(60); }} className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600"><option value="all">Mọi tháng</option>{months.map((x) => <option key={x.k} value={x.k}>{monthLabel(x.k)}</option>)}</select>
          <button type="button" onClick={exportCsv} disabled={!shown.length} className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-slate-600 disabled:opacity-40">Xuất CSV</button>
        </div>
        {months.length > 0 && <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">{months.map((x) => (
          <button key={x.k} type="button" aria-pressed={mon === x.k} onClick={() => { setMon(mon === x.k ? "all" : x.k); setShowN(60); }} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left ${mon === x.k ? "border-indigo-300 bg-indigo-50" : "border-slate-100 bg-slate-50"}`}>
            <span className="block text-[10.5px] font-bold text-slate-500">{monthLabel(x.k)}</span>
            <span className="block text-[12px] tabular-nums"><b className="text-slate-700">{x.n} lệnh</b><span className="text-slate-400"> · thắng {fmtNum((x.win / x.n) * 100, 0, 0)}%</span></span>
            <span className="block text-[10.5px] tabular-nums text-slate-400">{x.win} thắng · {x.n - x.win - x.loss} hoà · {x.loss} thua</span>
            <span className={`block text-[12px] font-extrabold tabular-nums ${tone(x.pnl)}`}>{fmtUsdSigned(x.pnl)}</span>
          </button>
        ))}</div>}
        <div className="divide-y divide-slate-100">{shown.slice(0, showN).map((t) => (
          <div key={t.id} className="px-1 py-2">
            <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12.5px] sm:gap-2">
              <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-extrabold text-white ${t.side === 1 ? "bg-emerald-500" : "bg-rose-500"}`}>{t.side === 1 ? "MUA" : "BÁN"}</span><b>{t.coin}</b><span className="min-w-0 truncate text-slate-500">{t.setup}</span>
              {t.exitAt == null && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[10.5px] font-bold text-amber-700">CÒN MỞ MỘT PHẦN</span>}
              <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${tone(t.pnl)}`}>{fmtR(t.r)}</span>
              <span className={`shrink-0 text-right font-extrabold tabular-nums sm:w-[84px] ${tone(t.pnl)}`}>{t.pnl == null ? "—" : fmtUsdSigned(t.pnl)}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums text-slate-500">
              <span>{dt(t.entryAt)} · {fmtPx(t.entry)} → {t.exit != null ? fmtPx(t.exit) : "…"}</span><span>{fmtNum(t.qty, 2)} lot</span>
              {t.sl ? <span className="text-rose-500">Cắt lỗ {fmtPx(t.sl)}</span> : null}
              {t.exitAt && <span>{howVi(t.how, t.pnl)}{t.partial ? " · có chốt một phần" : ""} · {dt(t.exitAt)}</span>}
              {t.riskUsd != null && <span className="text-slate-400">rủi ro {fmtUsd(t.riskUsd)}</span>}
            </div>
          </div>
        ))}</div>
        {!shown.length && <div className="py-6 text-center text-[12px] text-slate-400">Không có lệnh nào khớp bộ lọc.</div>}
        {shown.length > showN && <button type="button" onClick={() => setShowN((n) => n + 100)} className="mt-2 flex min-h-[36px] w-full items-center justify-center gap-1 rounded-lg bg-slate-50 text-[12px] font-bold text-slate-500"><ChevronDown size={14} /> Xem thêm ({shown.length - showN} lệnh cũ hơn)</button>}
      </>))}
    </Fold>
  );
}
