// 05/12 sếp: "giao diện bên demo có gì thì bên tiền thật phải có cái đó" → tab Bot thật dùng lại đúng các khối của Demo
// (bảng tín hiệu, phễu tín hiệu, biểu đồ nến kèm mức vào / cắt lỗ / chốt) nhưng số liệu là LỆNH THẬT của bot:
// lệnh đang mở + lệnh chờ lấy từ dòng status (st.active), lệnh đã đóng lấy từ dòng history. Không đụng logic bot.
import { useEffect, useMemo, useState } from "react";
import BotSignalBoard from "../BotSignalBoard.jsx";
import { BotChart } from "./BotChart.jsx";
import { SignalFunnel } from "./botShared.jsx";
import { Card } from "../ui.jsx";
import { TFS } from "../../lib/paperBot.js";
import { normLive } from "../../lib/liveStats.js";
import { demoFromCache } from "../../lib/coinShared.js";

// Danh sách cặp / khung bot thật đang chạy (cfgSummary bot gửi lên) + cặp còn lệnh dù đã bị xoá khỏi danh sách
export function liveCfg(st) {
  const c = st?.cfgSummary || {}, act = Object.values(st?.active || {});
  const coins = [...new Set([...(Array.isArray(c.coins) ? c.coins : []), ...act.map((a) => a?.coin).filter(Boolean)])];
  const tfs = [...new Set([...(Array.isArray(c.tfs) ? c.tfs : []), ...act.map((a) => a?.tf)])].filter((t) => TFS[t]);
  return { coins, tfs: tfs.length ? tfs : ["4h"], cfgVer: c.cfgVer, sw: c.sw, rr: c.rr, offStreams: Array.isArray(c.offStreams) ? c.offStreams : [] };
}

// Lệnh thật → đúng dạng lệnh của Demo (để bảng tín hiệu / biểu đồ đọc được). price: { COIN: giá realtime }
export function liveTrades(st, hist, price = {}) {
  const ids = new Set(), trades = [], pending = [];
  for (const [sym, a] of Object.entries(st?.active || {})) {
    if (!a?.coin || !TFS[a.tf]) continue;
    const s = Number(a.side) === -1 ? -1 : 1, lim = Number(a.lim), sl = Number(a.sl), dist = Number(a.dist) > 0 ? Number(a.dist) : Math.abs(lim - sl), id = String(a.id || sym);
    ids.add(id);
    if (a.stage === "open") {
      const p = price[a.coin];
      trades.push({ id, coin: a.coin, tf: a.tf, side: s, setup: a.setup, entry: lim, sl: lim - s * dist, curSl: sl, tp: Number(a.tp), entryAt: Number(a.openedAt) || Number(a.signalAt) || Date.now(), status: "open", part: a.partDone ? a.partFrac ?? 0.2 : 0, partFrac: a.partFrac, uR: p != null && dist > 0 ? ((p - lim) * s) / dist : null });
    } else {
      pending.push({ id, coin: a.coin, tf: a.tf, side: s, setup: a.setup, lim, sl, tp: Number(a.tp), signalAt: Number(a.signalAt) || Number(a.placedAt) || Date.now(), until: Number(a.until) || null, fallbackAt: Number(a.fallbackAt) || null, limEntry: !!a.limEntry, partFrac: a.partFrac });
    }
  }
  for (const t0 of Array.isArray(hist?.trades) ? hist.trades : []) {
    if (!t0?.coin || t0.setup === "TEST" || (t0.mode && t0.mode !== st?.mode)) continue;
    const t = normLive(t0, st?.mode);
    if (t.exitAt == null || t.entryAt == null || !TFS[t.tf] || ids.has(String(t.id))) continue;
    trades.push({ ...t, id: String(t.id ?? `${t.coin}-${t.entryAt}`), status: "done" });
  }
  return { trades, pending };
}

const H4 = 4 * 3600000;
export default function LiveBoard({ st, hist, session, live, shown, ver, active, stopped }) {
  const cfg = useMemo(() => liveCfg(st), [st]);
  const price = {}; for (const c of cfg.coins) { const s = shown.current[c]; if (s) price[c] = s.c; }
  const { trades, pending } = useMemo(() => liveTrades(st, hist, price), [st, hist, ver]); // eslint-disable-line react-hooks/exhaustive-deps
  // Kết quả Demo đã lưu trong máy (KHÔNG tự chạy lại phiên Demo) → phễu tín hiệu + mốc dời cắt lỗ (cùng luật, cùng nến với bot thật)
  const [demo, setDemo] = useState(null);
  useEffect(() => {
    if (!active || !session) return undefined;
    let off = false;
    const get = () => demoFromCache(session).then((c) => { if (!off) setDemo(c); });
    get(); const t = setInterval(() => { if (!document.hidden) get(); }, 300000);
    return () => { off = true; clearInterval(t); };
  }, [active, session]);
  const trail = demo?.fin && Date.now() - demo.at < H4 ? demo.fin.sw3Levels : null; // bản lưu cũ hơn 1 nến H4 → không vẽ mốc (có thể đã đổi)

  const firstOpen = trades.find((t) => t.status === "open");
  const [pick, setPick] = useState(null);
  const sel = pick && cfg.coins.includes(pick.coin) && cfg.tfs.includes(pick.tf) ? pick : firstOpen ? { coin: firstOpen.coin, tf: firstOpen.tf } : { coin: cfg.coins[0], tf: cfg.tfs[0] };
  const counts = useMemo(() => { const n = new Map(), op = new Set(); for (const t of trades) { const k = `${t.coin}|${t.tf}`; n.set(k, (n.get(k) || 0) + 1); if (t.status === "open") op.add(k); } for (const p of pending) op.add(`${p.coin}|${p.tf}`); return { n, op }; }, [trades, pending]);
  // Nến tải từ ~90 ngày trước (hoặc từ lệnh thật đầu tiên nếu sớm hơn); làm tròn theo ngày để bộ nhớ đệm nến dùng lại được
  const startAt = useMemo(() => { const first = Math.min(Date.now() - 90 * 86400000, ...trades.map((t) => t.entryAt).filter(Number.isFinite)); return Math.floor(first / 86400000) * 86400000; }, [trades.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!sel.coin) return null;
  const chartTrades = trades.filter((t) => t.coin === sel.coin && t.tf === sel.tf);
  const chartPending = pending.filter((p) => p.coin === sel.coin && p.tf === sel.tf);
  const nLive = trades.length;

  return (<>
    <BotSignalBoard cfg={cfg} trades={trades} pending={pending} live={live} ver={ver} active={active} stopped={stopped} sel={sel}
      onPick={(c, t) => { setPick({ coin: c, tf: t }); setTimeout(() => document.getElementById("live-chart")?.scrollIntoView({ behavior: "auto", block: "start" }), 50); }} />
    {demo?.fin && (
      <div>
        <SignalFunnel res={demo.fin} P={demo.fin.portfolio} />
        <div className="px-3 pt-1 text-[11px] leading-snug text-slate-400 sm:px-1">Tín hiệu đếm từ phiên Demo (bot thật dùng cùng luật, cùng nến nên nhận đúng các tín hiệu này). Bot thật đã vào <b className="text-slate-600">{nLive}</b> lệnh — chi tiết ở “Kết quả lệnh thật”.</div>
      </div>
    )}
    <div id="live-chart" className="scroll-mt-20" />
    <Card className="!p-0 overflow-hidden">
      <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b border-slate-100 px-3 py-2 [scrollbar-width:thin] sm:flex-wrap">
        {cfg.coins.flatMap((c) => cfg.tfs.map((t) => [c, t])).map(([c, t]) => { const on = sel.coin === c && sel.tf === t, k = `${c}|${t}`; return (
          <button key={k} aria-pressed={on} onClick={() => setPick({ coin: c, tf: t })} className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[12px] font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"}`}>{c} {TFS[t].label} <span className={on ? "text-white/60" : "text-slate-400"}>{counts.n.get(k) || 0}</span>{counts.op.has(k) && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400 align-middle" />}</button>
        ); })}
        <span className="ml-auto hidden text-[11px] text-slate-400 sm:inline">lệnh THẬT · ▲▼ vào lệnh · ● thoát (xanh lãi, đỏ lỗ)</span>
      </div>
      <div className="px-3 pt-1 text-[11px] text-slate-400 sm:hidden">{sel.coin} {TFS[sel.tf]?.label} · lệnh THẬT · ▲▼ vào lệnh · ● thoát</div>
      <BotChart coin={sel.coin} tf={sel.tf} startAt={startAt} rawAt={Math.floor(Date.now() / 900000)} trades={chartTrades} pending={chartPending} live={live} ver={ver} focus={null} trail={trail} />
    </Card>
  </>);
}
