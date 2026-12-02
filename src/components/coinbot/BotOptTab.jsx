// 03/12: tách từ pages/CoinBot.jsx và TẢI LƯỜI — chỉ di chuyển phần hiển thị, logic bot giữ nguyên.
import { useDeferredValue, useMemo, useState } from "react";
import { Brain } from "lucide-react";
import { Badge, Card } from "../ui.jsx";
import { LEVELS, TFS } from "../../lib/paperBot.js";
import { fmtNum } from "../../lib/format.js";
import { statsMoney } from "../../lib/liveStats.js";
import { RulesLog, Title, dt, f2, rr, setupName, tone, usd } from "./botShared.jsx";

export default function BotOptTab({ res: liveRes, list: liveList, cfg, log }) {
  const res = useDeferredValue(liveRes), list = useDeferredValue(liveList);
  const [optAll, setOptAll] = useState(false);
  const sAuto = useMemo(() => statsMoney(res.trades), [res]), sBase = useMemo(() => statsMoney(res.baseTrades), [res]), sRej = useMemo(() => statsMoney(res.rejected), [res]);
  const optOn = res.optState.filter((o) => o.take && o.level >= 0).length, optOff = res.optState.filter((o) => !o.take).length;
  return (<>
  <RulesLog log={log} list={list} />
  {cfg.adaptive && cfg.learnLoss && (
    <Card className="!p-3">
      <Title icon={Brain}>Rút kinh nghiệm từ lệnh thua</Title>
      {(() => {
        const m = res.metaNow || {}, line = (x, name) => !x ? null : x.mb == null
          ? <div className="text-[12px] text-slate-500">• {name}: <b>đang thu thập</b> ({x.b || 0} tín hiệu bị chặn, cần ≥ {cfg.lessonMin} để kiểm chứng)</div>
          : <div className={`text-[12px] ${x.ok ? "text-emerald-700" : "text-amber-700"}`}>• {name}: <b>{x.ok ? "ĐANG ÁP DỤNG" : "CHỈ QUAN SÁT"}</b> — tín hiệu bị chặn TB <b>{rr(x.mb)}</b> so với tín hiệu được vào <b>{rr(x.mk)}</b> ({x.b} lệnh gần nhất){x.ok ? " → chặn đúng, giúp giảm lỗ." : " → chặn chưa đúng (lệnh bị chặn lại tốt hơn), nên chưa dùng để chặn."}</div>;
        return <div className="space-y-1 rounded-lg bg-slate-50 p-2.5">{line(m.lesson, "Bài học từ lệnh thua")}{line(m.opt, "Bộ tối ưu (tắt ô / nghỉ khung)")}
          <div className="text-[11px] text-slate-400">Mỗi lệnh thua, hệ thống xem đặc điểm của lệnh (ADX, biến động, khoảng cách EMA50, độ rộng SL, phiên, hướng, độ dốc EMA50, thân nến…). Đặc điểm nào {cfg.lessonN} lệnh gần nhất thua rõ (≤ −0,2R) thành bài học. Bài học chỉ được dùng để chặn khi chính nó chứng minh được là đúng.</div></div>;
      })()}
      <div className="mt-2 grid gap-3 md:grid-cols-2">
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Bài học hiện có ({res.lessonsActive.length})</div>
          {res.lessonsActive.length ? <div className="space-y-0.5">{res.lessonsActive.map((l) => <div key={l.k} className="flex items-center gap-2 text-[12px]"><span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{l.label}</span><span className="shrink-0 tabular-nums text-slate-400">{l.n} lệnh · thắng {fmtNum(l.win, 0, 0)}%</span><span className={`shrink-0 font-bold tabular-nums ${tone(l.exp)}`}>{rr(l.exp)}</span></div>)}</div> : <div className="text-[12px] text-slate-400">Chưa có đặc điểm nào thua rõ rệt.</div>}
        </div>
        <div>
          <div className="mb-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Nhật ký học ({res.lessons.length})</div>
          <div className="max-h-44 space-y-0.5 overflow-y-auto">{[...res.lessons].reverse().slice(0, 40).map((l, i) => (
            <div key={i} className="text-[11.5px] leading-snug"><span className="tabular-nums text-slate-400">{dt(l.t)}</span> <b className={l.on ? "text-rose-700" : "text-emerald-700"}>{l.on ? "Học" : "Gỡ"}</b> {l.label} <span className="text-slate-400">({l.n} lệnh, {rr(l.exp)}){l.from ? ` · từ lệnh thua ${l.from}` : ""}</span></div>
          ))}</div>
        </div>
      </div>
    </Card>
  )}

  {cfg.adaptive && (
    <div className="grid gap-3 xl:grid-cols-3">
      <Card className="!p-3">
        <Title icon={Brain}>Tự tối ưu so với Luật gốc</Title>
        <table className="w-full text-[12px]">
          <thead><tr className="border-b border-slate-100 text-left text-[10px] uppercase text-slate-400"><th className="py-1.5 pr-2" /><th className="py-1.5 pr-2 text-right text-violet-600">Tự tối ưu</th><th className="py-1.5 pr-2 text-right">Luật gốc</th><th className="py-1.5 text-right">Bị loại*</th></tr></thead>
          <tbody>{[
            ["Lệnh", (s) => s.n], ["Tỉ lệ thắng", (s) => (s.winRate == null ? "—" : `${fmtNum(s.winRate, 0, 0)}%`)], ["R TB", (s) => rr(s.avgR), true], ["Hệ số lãi", (s) => (s.pf === Infinity ? "∞" : f2(s.pf))], ["Tổng R", (s) => fmtNum(s.totalR, 1, 1), true],
          ].map(([l, f, col]) => (
            <tr key={l} className="border-b border-slate-50">
              <td className="py-1.5 pr-2 font-bold text-slate-600">{l}</td>
              {[sAuto, sBase, sRej].map((s, i) => <td key={i} className={`py-1.5 pr-2 text-right font-bold tabular-nums ${col ? tone(s.avgR) : i === 0 ? "text-violet-700" : "text-slate-700"}`}>{f(s)}</td>)}
            </tr>
          ))}
            <tr className="border-b border-slate-50"><td className="py-1.5 pr-2 font-bold text-slate-600">Vốn / sụt vốn</td><td className="py-1.5 pr-2 text-right tabular-nums text-violet-700">{usd(res.portfolio.equity + res.portfolio.unrealized, 0)} / {fmtNum(res.portfolio.maxDD, 0, 0)}%</td><td className="py-1.5 pr-2 text-right tabular-nums">{usd(res.basePortfolio.equity + res.basePortfolio.unrealized, 0)} / {fmtNum(res.basePortfolio.maxDD, 0, 0)}%</td><td /></tr>
          </tbody>
        </table>
        <div className="mt-2 space-y-1 text-[11.5px] leading-snug text-slate-500">
          <div>* Bị loại = tín hiệu bộ tối ưu bỏ qua, tính <b>nếu vẫn vào</b> theo luật gốc.</div>
          {sRej.n >= 10 && sAuto.n >= 10 && <div className={`font-bold ${sRej.avgR < sAuto.avgR ? "text-emerald-700" : "text-rose-700"}`}>{sRej.avgR < sAuto.avgR ? `✓ Bộ tối ưu loại đúng: tín hiệu bị bỏ TB ${rr(sRej.avgR)} < lệnh được vào ${rr(sAuto.avgR)}.` : `✗ Bộ tối ưu đang loại nhầm: tín hiệu bị bỏ TB ${rr(sRej.avgR)} ≥ lệnh được vào ${rr(sAuto.avgR)} — đang bám nhiễu, cần thêm dữ liệu.`}</div>}
          <div>Học thêm {res.learned} tín hiệu trong {cfg.warmupDays} ngày trước ngày bắt đầu · hiện bật {optOn} ô, tắt {optOff} ô.</div>
        </div>
      </Card>
      <Card className="!p-3 xl:col-span-2">
        <Title icon={Brain} right={<button onClick={() => setOptAll((v) => !v)} aria-expanded={optAll} className="min-h-[28px] rounded-md px-1.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-50">{optAll ? "Thu gọn" : `Xem tất cả (${res.optState.length})`}</button>}>Bộ tối ưu đang quyết định</Title>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-[12px]">
            <thead><tr className="border-b border-slate-100 text-left text-[10px] uppercase text-slate-400"><th className="py-1.5 pr-2">Cặp · khung · setup</th><th className="py-1.5 pr-2">Trạng thái</th><th className="py-1.5 pr-2">Cấu hình chọn</th><th className="py-1.5 pr-2 text-right">Kỳ vọng</th><th className="py-1.5 pr-2 text-right">Thắng</th><th className="py-1.5 pr-2 text-right">Mẫu</th><th className="py-1.5">Học từ</th></tr></thead>
            <tbody>{(optAll ? res.optState : res.optState.slice(0, 10)).map((o) => (
              <tr key={o.cell} className="border-b border-slate-50">
                <td className="py-1.5 pr-2"><b>{o.coin}</b> {TFS[o.tf].label} <span className="text-slate-500">{setupName(o.setup)}</span></td>
                <td className="py-1.5 pr-2">{o.level < 0 ? <Badge tone="slate">Đang học</Badge> : o.take ? <Badge tone="emerald">Bật</Badge> : <Badge tone="rose">Tắt</Badge>}</td>
                <td className="py-1.5 pr-2 text-slate-600">{o.level < 0 ? "gốc" : o.variant}</td>
                <td className={`py-1.5 pr-2 text-right font-bold tabular-nums ${tone(o.exp)}`}>{o.exp == null ? "—" : rr(o.exp)}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{o.win == null ? "—" : `${fmtNum(o.win, 0, 0)}%`}</td>
                <td className="py-1.5 pr-2 text-right tabular-nums">{o.n}</td>
                <td className="py-1.5 text-[11px] text-slate-400">{o.level < 0 ? `cần ≥ ${cfg.minSample} lệnh` : LEVELS[o.level]}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {res.optLog.length > 0 && (<>
          <div className="mt-3 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Nhật ký tối ưu ({res.optLog.length} lần điều chỉnh)</div>
          <div className="mt-1 max-h-48 space-y-0.5 overflow-y-auto">{[...res.optLog].reverse().slice(0, 40).map((e, i) => (
            <div key={i} className="flex flex-wrap items-center gap-x-2 text-[11.5px]">
              <span className="tabular-nums text-slate-400">{dt(e.t)}</span>
              <b>{e.coin} {TFS[e.tf].label} {setupName(e.setup)}</b>
              {e.take ? <span className="font-bold text-emerald-700">{e.prevOn === false ? "Bật lại" : e.first ? "Bật" : "Đổi"} → {e.level < 0 ? "luật gốc (chưa đủ mẫu)" : e.variant}</span> : <span className="font-bold text-rose-700">Tắt</span>}
              {e.exp != null && <span className="text-slate-400">kỳ vọng {rr(e.exp)} / {e.n} lệnh · {LEVELS[e.level]}</span>}
            </div>
          ))}</div>
        </>)}
      </Card>
    </div>
  )}
  {!cfg.adaptive && <Card><div className="text-[12px] text-slate-500">Phiên này tắt tự tối ưu.</div></Card>}
  </>);
}
