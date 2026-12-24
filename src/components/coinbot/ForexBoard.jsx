// 24/12/2026 (sếp: tab Bot Forex "hiển thị tương tự bố cục như tab bot coin"): bảng tín hiệu + biểu đồ của bot MT5, cùng bố cục với LiveBoard.jsx.
// Giá và nến lấy từ cầu nối MT5 (đúng giá bot giao dịch, không dùng Binance). Chỉ đọc, không đặt lệnh.
import { Suspense, lazy, useMemo, useState } from "react";
import { ChevronDown, Clock, Loader2, Radar, Zap } from "lucide-react";
import { Card } from "../ui.jsx";
import { useFoldState } from "../Fold.jsx";
import InfoTip from "../InfoTip.jsx";
import { fmtNum, fmtPx, fmtUsdSigned } from "../../lib/format.js";
import { V_NAME, howVi } from "../../lib/mt5Bot.js";
const LiveProChart = lazy(() => import("./LiveProChart.jsx"));

const STATUS = {
  open: ["ĐANG CÓ LỆNH", "border-emerald-300 bg-emerald-50 text-emerald-700"],
  pend: ["CHỜ KHỚP", "border-amber-300 bg-amber-50 text-amber-700"],
  wait: ["CHƯA CÓ LỆNH", "border-slate-200 bg-slate-50 text-slate-500"],
  stop: ["ĐÃ DỪNG", "border-slate-200 bg-slate-100 text-slate-500"],
};
const ORDER = { open: 0, pend: 1, wait: 2, stop: 3 };
const GRID = "md:grid-cols-[170px_1fr_150px]";
const tone = (v) => (v >= 0 ? "text-emerald-600" : "text-rose-600");
const dt = (t) => { if (!t) return "—"; const d = new Date(t), p = (n) => String(n).padStart(2, "0"); return `${p(d.getDate())}/${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`; };

// syms: mã bot đánh · slots: {sym, risk, max} · done/open/pending: lệnh của bot đang chạy (dạng chung, xem lib/mt5Bot.js) · raw: vị thế gốc (có pnl) · px: { MÃ: giá }
const narrow = () => { try { return window.matchMedia("(max-width: 767px)").matches; } catch { return false; } }; // chỉ xét bề ngang màn hình
export default function ForexBoard({ syms, slots = [], done, open, pending, raw = [], px, active, stopped }) {
  // 24/12: điện thoại — chưa có lệnh nào thì gập bảng (như Bot Coin), có lệnh thì mở sẵn
  const [boardOpen, setBoardOpen] = useFoldState("qws_fxbot_open", "board", raw.length + pending.length > 0 || !narrow());
  const [pick, setPick] = useState(null);
  const rows = syms.map((sym) => {
    const op = raw.filter((p) => p.sym === sym), pe = pending.filter((o) => o.coin === sym), mine = done.filter((t) => t.coin === sym);
    const last = mine.reduce((a, t) => (!a || t.exitAt > a.exitAt ? t : a), null);
    return { sym, op, pe, last, n: mine.length, sl: slots.find((s) => s.sym === sym) || {}, st: op.length ? "open" : stopped ? "stop" : pe.length ? "pend" : "wait" };
  }).sort((a, b) => ORDER[a.st] - ORDER[b.st]);
  const sel = pick && syms.includes(pick) ? pick : rows[0]?.sym;
  const chartTrades = useMemo(() => [...done, ...open].filter((t) => t.coin === sel), [done, open, sel]);
  const chartPending = useMemo(() => pending.filter((p) => p.coin === sel), [pending, sel]);
  const nSt = (k) => rows.filter((r) => r.st === k).length;
  const show = (sym) => { setPick(sym); setTimeout(() => document.getElementById("fx-chart")?.scrollIntoView?.({ behavior: "auto", block: "start" }), 50); };
  if (!sel) return null;

  return (<>
    <Card className="!p-0 overflow-hidden">
      <div className={`flex flex-wrap items-center gap-2 px-3 py-2 ${boardOpen ? "border-b border-slate-100" : ""}`}>
        <Radar size={15} className="text-cyan-500" />
        <span className="text-[13px] font-extrabold uppercase tracking-wide text-slate-800">Bảng tín hiệu bot</span>
        <InfoTip label="Giải thích bảng tín hiệu"><b className="text-slate-800">Bảng này đọc thế nào?</b><br />Mỗi dòng là 1 mã bot đang theo dõi.<br /><b>ĐANG CÓ LỆNH</b>: bot đang giữ lệnh mã này.<br /><b>CHỜ KHỚP</b>: bot đã đặt lệnh chờ, giá chạm thì khớp.<br /><b>CHƯA CÓ LỆNH</b>: chưa có tín hiệu đạt đủ luật. Dòng chữ bên cạnh là lệnh gần nhất đã đóng của mã đó, để tham khảo.</InfoTip>
        <span className="text-[11px] text-slate-400">{nSt("open")} đang có lệnh · {nSt("pend")} chờ khớp · {nSt("wait")} chưa có lệnh{boardOpen ? " · bấm dòng để xem biểu đồ" : ""}</span>
        <button type="button" onClick={() => setBoardOpen(!boardOpen)} aria-expanded={boardOpen} className="ml-auto flex min-h-[28px] items-center gap-1 text-[11px] font-bold text-slate-400">{boardOpen ? "Thu gọn" : "Xem tín hiệu"}<ChevronDown size={16} className={`transition ${boardOpen ? "rotate-180" : ""}`} /></button>
      </div>
      {boardOpen && <>
        <div className={`hidden gap-3 border-b border-slate-100 px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-400 md:grid ${GRID}`}><span>Mã</span><span>Lệnh theo luật bot</span><span className="text-right">Rủi ro / lệnh</span></div>
        <div className="divide-y divide-slate-100">{rows.map((r) => { const [label, cls] = STATUS[r.st]; return (
          <button key={r.sym} type="button" onClick={() => show(r.sym)} className={`grid w-full gap-1.5 px-3 py-2 text-left hover:bg-slate-50 md:items-center md:gap-3 ${GRID} ${sel === r.sym ? "bg-slate-50/60" : ""}`}>
            <span className="flex items-center gap-2 md:block">
              <span className="whitespace-nowrap"><b className="text-[13.5px] text-slate-800">{r.sym}</b> <span className="text-[11px] text-slate-400">{V_NAME[r.sym] || ""}</span></span>
              <span className="ml-auto text-[12px] font-bold tabular-nums text-slate-600 md:ml-0 md:block">{px[r.sym] != null ? fmtPx(px[r.sym]) : "—"}</span>
            </span>
            <span className="min-w-0 space-y-1 text-[11.5px]">
              {r.op.map((p) => (
                <span key={p.ticket} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                  <span className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10.5px] font-extrabold ${p.side === 1 ? "bg-emerald-500/15 text-emerald-600" : "bg-rose-500/15 text-rose-600"}`}><Zap size={11} />{p.side === 1 ? "MUA" : "BÁN"}</span>
                  <span className={`rounded border px-1.5 text-[10px] font-extrabold ${cls}`}>{label}</span>
                  <span className="text-slate-500">{p.name}</span><span>vào <b className="text-amber-500">{fmtPx(p.open)}</b></span>{p.sl ? <span className="text-rose-600">Cắt lỗ <b>{fmtPx(p.sl)}</b></span> : null}
                  <b className={tone(p.pnl)}>{fmtUsdSigned(p.pnl)}</b>
                </span>
              ))}
              {r.pe.map((o) => <span key={o.id} className="flex flex-wrap items-center gap-x-2 tabular-nums"><span className={`rounded border px-1.5 text-[10px] font-extrabold ${STATUS.pend[1]}`}>CHỜ KHỚP</span><b className={o.side === 1 ? "text-emerald-600" : "text-rose-600"}>{o.side === 1 ? "MUA" : "BÁN"}</b><span className="text-slate-500">{o.setup}</span><span>chờ <b className="text-amber-500">{fmtPx(o.lim)}</b></span></span>)}
              {!r.op.length && !r.pe.length && <span className="flex items-center gap-2 text-slate-500"><Clock size={12} className="shrink-0 text-slate-400" /><span className="min-w-0"><span className="font-semibold text-slate-600">{stopped ? "Bot đang dừng" : "Chờ tín hiệu đạt đủ luật"}</span>{r.last ? <> · lệnh gần nhất: {dt(r.last.entryAt)} {r.last.side === 1 ? "MUA" : "BÁN"} → <b className={tone(r.last.pnl)}>{howVi(r.last.how, r.last.pnl)} {fmtUsdSigned(r.last.pnl)}</b></> : " · bot chưa đánh lệnh nào ở mã này"}</span></span>}
            </span>
            <span className="text-[11.5px] tabular-nums text-slate-500 md:text-right">{r.sl.risk != null ? <>tối đa <b className="text-slate-700">{fmtNum(r.sl.risk, 2, 0)}%</b></> : "—"}{r.sl.max != null ? <span className="text-slate-400 md:block"><span className="md:hidden"> · </span>{r.sl.max} lệnh cùng lúc</span> : null}</span>
          </button>
        ); })}</div>
      </>}
    </Card>

    <div id="fx-chart" className="scroll-mt-20" />
    <Card className="!p-0 overflow-hidden">
      <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-3 py-2 [scrollbar-width:thin]">
        {rows.map((r) => { const on = sel === r.sym, busy = r.op.length || r.pe.length; return (
          <button key={r.sym} type="button" aria-pressed={on} onClick={() => setPick(r.sym)} className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{r.sym} <span className={on ? "text-white/60" : "text-slate-400"}>{r.n + r.op.length}</span>{busy ? <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" /> : null}</button>
        ); })}
      </div>
      <div className="border-b border-slate-100 px-3 py-1 text-[10.5px] text-slate-400">Số sau tên mã = số lệnh bot đang chạy đã vào (đã đóng + đang mở) · <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" /> = đang có lệnh mở hoặc lệnh chờ</div>
      <Suspense fallback={<div className="flex h-[420px] items-center justify-center gap-2 text-[13px] font-bold text-slate-400"><Loader2 size={16} className="animate-spin" /> Đang mở biểu đồ…</div>}>
        <LiveProChart fx coin={sel} baseTf="5m" trades={chartTrades} pending={chartPending} active={active} />
      </Suspense>
    </Card>
  </>);
}
