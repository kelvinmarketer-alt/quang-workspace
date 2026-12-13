// 03/12: tách từ pages/CoinBot.jsx và TẢI LƯỜI — chỉ di chuyển phần hiển thị, logic bot giữ nguyên.
import { useDeferredValue, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { Card } from "../ui.jsx";
import PnlCalendar from "../PnlCalendar.jsx";
import { TFS } from "../../lib/paperBot.js";
import { MONTH_TARGET, monthLabel, monthOf } from "../../lib/coinShared.js";
import { fmtNum } from "../../lib/format.js";
import { outcomeOf } from "../../lib/liveStats.js";
import { viReason } from "../../lib/glossary.js";
import { OpenCard, Title, dt, px, rr, setupName, side, tone, tpLbl, usd } from "./botShared.jsx";
import TradeWhyModal from "./TradeWhyModal.jsx";

// Lọc lịch sử (thuần, có kiểm thử): theo trạng thái / cặp|khung / tháng, mới nhất trước
export function filterTrades(P, res, { filter, hStream, hMonth }) {
  if (!P) return [];
  const src = filter === "reject" ? (res?.rejected || []).map((t) => ({ ...t, status: "reject" })) : P.trades;
  return src.filter((t) => hStream === "all" || `${t.coin}|${t.tf}` === hStream || t.coin === hStream).filter((t) => hMonth === "all" || monthOf(t.entryAt) === hMonth).filter((t) => (filter === "all" ? t.status !== "skip" : filter === "open" ? t.status === "open" : filter === "skip" ? t.status === "skip" : filter === "reject" ? true : t.status === "done" && outcomeOf(t) === (filter === "win" ? 1 : -1))).sort((a, b) => b.entryAt - a.entryAt);
}

export default function BotHistoryTab({ P: livePos, res: liveRes, cfg, isBase, raw, active, status, focus, vnd, showOnChart, klFrom, filter, setFilter, hStream, setHStream, hMonth, setHMonth, showN, setShowN }) {
  // 03/12: danh sách dài lọc/sắp xếp lại theo giá realtime → ưu tiên thấp (useDeferredValue), gõ/bấm không bị khựng
  const P = useDeferredValue(livePos), res = useDeferredValue(liveRes);
  const [pick, setPick] = useState(null); // 06/12: bấm 1 lệnh → popup chi tiết ngay tại chỗ (trước: nhảy lên biểu đồ)
  const open = useMemo(() => (P ? P.trades.filter((t) => t.status === "open") : []), [P]);
  const taken = useMemo(() => filterTrades(P, res, { filter, hStream, hMonth }), [P, res, filter, hStream, hMonth]);
  // 13/11: lịch lãi/lỗ theo ngày đóng lệnh (kiểu Binance), tách theo setup
  const calItems = useMemo(() => (P ? P.trades.filter((t) => t.status === "done" && t.exitAt != null && t.pnl != null).map((t) => ({ t: t.exitAt, v: t.pnl, src: t.setup, label: `${t.side === 1 ? "LONG" : "SHORT"} ${t.coin} ${TFS[t.tf]?.label || t.tf} · ${setupName(t.setup)}` })) : []), [P]);
  const calSources = useMemo(() => [...new Set(calItems.map((x) => x.src))].map((k) => ({ k, l: setupName(k) })), [calItems]);
  // Tổng theo tháng (lệnh đã vào, theo cặp đang lọc): số lệnh · thắng · lãi/lỗ $
  const months = useMemo(() => {
    if (!P) return [];
    const m = new Map();
    for (const t of P.trades) {
      if (t.status === "skip" || !(hStream === "all" || `${t.coin}|${t.tf}` === hStream || t.coin === hStream)) continue;
      const k = monthOf(t.entryAt), x = m.get(k) || { k, n: 0, win: 0, done: 0, pnl: 0 };
      x.n++; if (t.status === "done") { x.done++; if (outcomeOf(t) === 1) x.win++; x.pnl += t.pnl || 0; }
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => (a.k < b.k ? 1 : -1));
  }, [P, hStream]);
  // Xuất lịch sử đang lọc ra CSV (mở được bằng Excel, giữ tiếng Việt)
  const exportCsv = () => {
    const head = ["Vào lúc", "Cặp", "Khung", "Hướng", "Setup", "Giá vào", "SL", "TP", "Kết thúc", "Giá thoát", "Lúc thoát", "R", "Lãi/lỗ $", "Trạng thái"];
    const iso = (t) => (t ? new Date(t + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "");
    const rows = taken.map((t) => [iso(t.entryAt), t.coin, TFS[t.tf].label, t.side === 1 ? "LONG" : "SHORT", setupName(t.setup), t.entry, t.sl, t.tp, t.reason || "", t.exit ?? "", iso(t.exitAt), (t.r ?? t.uR)?.toFixed(2) ?? "", t.pnl != null ? t.pnl.toFixed(2) : "", t.status]);
    const csv = "\ufeff" + [head, ...rows].map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `lich-su-lenh-demo-${new Date().toISOString().slice(0, 10)}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  if (!P) return null;
  return (<>
  {open.length > 0 && (
    <Card className="!p-3">
      <Title right={active && status === "live" ? <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />giá realtime</span> : null}>Lệnh đang mở ({open.length})</Title>
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{open.map((t) => <OpenCard key={t.id} t={t} lv={raw?.sw3Levels?.[t.coin]} onOpen={setPick} />)}</div>
    </Card>
  )}

  <PnlCalendar title="Lịch lãi/lỗ bot demo" items={calItems} sources={calSources} rate={vnd} note="Tính theo ngày ĐÓNG lệnh (giờ VN), đã trừ phí. Bấm 1 ngày để xem từng lệnh." />

  <Card className="!p-3">
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Lịch sử lệnh</span>
      {[["all", "Tất cả"], ["win", "Thắng"], ["loss", "Thua"], ["open", "Đang mở"], ["skip", "Bị bỏ (danh mục)"], ...(cfg.adaptive && !isBase ? [["reject", "Bị loại"]] : [])].map(([k, l]) => <button key={k} onClick={() => { setFilter(k); setShowN(40); }} className={`rounded-md px-2.5 py-1.5 text-[11.5px] font-bold ${filter === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
      <span className="ml-auto text-[11px] text-slate-400">{taken.length} lệnh · bấm 1 lệnh để xem vì sao vào / vì sao đóng</span>
    </div>
    <div className="mb-2 flex flex-wrap items-center gap-1.5">
      <select value={hStream} onChange={(e) => { setHStream(e.target.value); setShowN(40); }} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600">
        <option value="all">Mọi cặp · mọi khung</option>
        {cfg.coins.map((c) => <option key={c} value={c}>{c} · mọi khung</option>)}
        {cfg.coins.flatMap((c) => cfg.tfs.map((t) => <option key={c + t} value={`${c}|${t}`}>{c} {TFS[t].label}</option>))}
      </select>
      <select value={hMonth} onChange={(e) => { setHMonth(e.target.value); setShowN(40); }} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600">
        <option value="all">Mọi tháng</option>
        {months.map((m) => <option key={m.k} value={m.k}>{monthLabel(m.k)}</option>)}
      </select>
      <button onClick={exportCsv} disabled={!taken.length} className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-slate-600 disabled:opacity-40">Xuất CSV</button>
    </div>
    {months.length > 0 && (
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">{months.map((m) => (
        <button key={m.k} onClick={() => { setHMonth(hMonth === m.k ? "all" : m.k); setShowN(40); }} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left ${hMonth === m.k ? "border-indigo-300 bg-indigo-50" : "border-slate-100 bg-slate-50 hover:border-slate-200"}`}>
          <div className="text-[10.5px] font-bold text-slate-500">{monthLabel(m.k)}</div>
          <div className="text-[12px] tabular-nums"><b className={m.n >= MONTH_TARGET ? "text-emerald-700" : "text-slate-700"}>{m.n} lệnh</b>{m.done ? <span className="text-slate-400"> · thắng {fmtNum((m.win / m.done) * 100, 0, 0)}%</span> : null}</div>
          <div className={`text-[12px] font-extrabold tabular-nums ${tone(m.pnl)}`}>{m.done ? usd(m.pnl) : "—"}</div>
        </button>
      ))}</div>
    )}
    <div className="divide-y divide-slate-100">{taken.slice(0, showN).map((t) => { const R = t.r ?? t.uR, dim = t.status === "skip" || t.status === "reject"; return (
      <button key={t.id} onClick={() => setPick(t)} className={`block w-full px-1 py-2 text-left hover:bg-slate-50 ${t.liveExit ? "bg-amber-50/60" : ""} ${focus?.id === t.id ? "bg-indigo-50/70" : ""}`}>
        <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12.5px] sm:gap-2">
          {side(t.side)}<b>{t.coin}</b><span className="text-slate-400">{TFS[t.tf].label}</span><span className="hidden min-w-0 truncate text-slate-500 sm:inline">{setupName(t.setup)}</span>
          {t.status === "open" && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[10.5px] font-bold text-amber-700">ĐANG MỞ</span>}
          {t.reducedRisk && t.status !== "skip" && t.status !== "reject" && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[10.5px] font-bold text-amber-700">rủi ro {fmtNum(cfg.streakRiskPct, 2, 0)}%</span>}
          <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${dim ? "text-slate-400" : tone(R)}`}>{rr(R)}</span>
          <span className={`shrink-0 text-right font-extrabold sm:w-[72px] tabular-nums ${dim ? "text-slate-300" : tone(t.pnl)}`}>{dim ? "—" : usd(t.pnl)}</span>
        </div>
        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums text-slate-500">
          <span>{dt(t.entryAt)} · vào {px(t.entry)}</span><span className="hidden text-rose-500 sm:inline">Cắt lỗ {px(t.sl)}</span><span className="hidden text-emerald-600 sm:inline">{tpLbl(t)} {px(t.tp)}</span>
          <span>{t.status === "skip" ? `bỏ: ${t.why}` : t.status === "reject" ? `loại: ${t.why} · nếu vào: ${viReason(t.reason)}` : t.exitAt ? `${viReason(t.reason)} @ ${px(t.exit)} · ${dt(t.exitAt)}${t.liveExit ? " (realtime)" : ""}` : `giá ${px(t.last)}`}</span>
        </div>
        {t.why3 && <div className="mt-0.5 hidden text-[11px] sm:block leading-snug text-slate-400">Tiêu chí lúc vào: {t.why3} · <span className="font-semibold text-indigo-500">bấm xem vì sao vào / vì sao đóng (kèm diễn biến thị trường thật)</span></div>}
        {t.lesson && <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-rose-700/80 sm:line-clamp-none">Rút kinh nghiệm: {t.lesson}</div>}
      </button>
    ); })}</div>
    {!taken.length && <div className="py-6 text-center text-[12px] text-slate-400">Chưa có lệnh nào.</div>}
    {taken.length > showN && <button onClick={() => setShowN((n) => n + 100)} className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-slate-50 py-2 text-[12px] font-bold text-slate-500"><ChevronDown size={14} /> Xem thêm ({taken.length - showN})</button>}
  </Card>
  {pick && <TradeWhyModal t={P.trades.find((x) => x.id === pick.id) || pick} lv={pick.exitAt ? null : raw?.sw3Levels?.[pick.coin]} klFrom={klFrom} onClose={() => setPick(null)} onChart={() => { const t = pick; setPick(null); showOnChart(t); }} />}
  </>);
}
