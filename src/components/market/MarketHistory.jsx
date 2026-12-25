// 03/12: tách từ MarketPanels.jsx — Bộ kiến thức AI + Lịch sử phân tích AI nằm CUỐI trang Thị trường nên tải lười
// (không chặn biểu đồ hiện lên). Chỉ di chuyển mã, logic giữ nguyên.
import { BookOpen, ChevronDown, History } from "lucide-react";
import { Card } from "../ui.jsx";
import { useFoldState } from "../Fold.jsx";
import { KNOWLEDGE, KNOWLEDGE_SOURCES } from "../../lib/tradeKnowledge.js";
import { MARKETS, TF } from "../../lib/ta.js";
import { cachedGrade, gradeRecord, gradeSummary } from "../../lib/aiGrade.js";
import { dt, sR } from "./marketUtil.jsx";
import { fmtPct } from "../../lib/format.js";
import { px } from "../CoinCharts.jsx";
import { useEffect, useRef, useState } from "react";

// Bộ kiến thức AI đang dùng (tổng hợp từ tài liệu EA + 86 slide VSA trên Drive)
export function KnowledgePanel() {
  const [open, setOpen] = useState(false);
  const [sec, setSec] = useState(null);
  return (
    <div className="mt-3 rounded-xl border border-slate-100">
      <button onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2 text-left">
        <BookOpen size={15} className="text-indigo-500" />
        <span className="flex-1 text-[13px] font-extrabold text-slate-700">Bộ kiến thức AI đang dùng · {KNOWLEDGE.reduce((n, k) => n + k.rules.length, 0)} quy tắc</span>
        <ChevronDown size={16} className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="space-y-1.5 border-t border-slate-100 p-3">
          <div className="text-[11px] text-slate-400">Nguồn: {KNOWLEDGE_SOURCES.join(" · ")}</div>
          {KNOWLEDGE.map((k) => (
            <div key={k.key} className="rounded-lg bg-slate-50">
              <button onClick={() => setSec(sec === k.key ? null : k.key)} aria-expanded={sec === k.key} className="flex w-full items-center justify-between px-2.5 py-1.5 text-left text-[12px] font-bold text-slate-700">
                {k.title} <span className="text-slate-400">{k.rules.length} {sec === k.key ? "▲" : "▼"}</span>
              </button>
              {sec === k.key && <ul className="space-y-1 px-3 pb-2 text-[12px] text-slate-600">{k.rules.map((r, i) => <li key={i} className="list-disc ml-3">{r}</li>)}</ul>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// Lịch sử phân tích AI (settings.coinAnalyses — lưu cloud, mọi máy thấy) + tự chấm đúng/sai theo nến sau lúc phân tích.
// Chỉ chấm khi khung này hiện trên màn hình (lười); kết quả giữ trong bộ nhớ (lib/aiGrade.js).
export const OUTCOME = { miss: ["Không khớp", "bg-amber-50 text-amber-700"], tp: ["Chạm TP", "bg-emerald-50 text-emerald-700"], sl: ["Chạm SL", "bg-rose-50 text-rose-700"], open: ["Chưa chạm", "bg-slate-100 text-slate-600"], none: ["Không có kèo", "bg-slate-50 text-slate-400"], error: ["Lỗi tải nến", "bg-amber-50 text-amber-700"] };
// 09/12: dưới 10 kèo có kết quả thì "Đúng 0 · Sai 0 · đúng 0%" gây hiểu nhầm → chỉ ghi tiến độ
const MIN_GRADED = 10;
export function AiHistory({ recs, active, sym, symKey, onOpen, className = "", open: forceOpen = false }) {
  const box = useRef(null);
  const [seen, setSeen] = useState(false);
  const [grades, setGrades] = useState(() => Object.fromEntries(recs.map((r) => [r.id, cachedGrade(r)]).filter(([, g]) => g)));
  const [only, setOnly] = useState(false);
  const [showN, setShowN] = useState(8);
  const [open0, setOpen] = useFoldState("qws_mkt_open", "aiHist", false);
  const open = forceOpen || open0; // 09/12: trong thanh tab dưới biểu đồ luôn mở // 28/11: gập sẵn (≈1.300px trên điện thoại), nhớ lựa chọn
  useEffect(() => {
    if (seen) return undefined;
    if (typeof IntersectionObserver === "undefined" || !box.current) { setSeen(true); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setSeen(true); io.disconnect(); } }, { rootMargin: "200px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, [seen]);
  const sig = recs.map((r) => r.id).join("|");
  useEffect(() => {
    if (!seen || !active || !recs.length) return undefined;
    let off = false;
    const run = () => {
      const queue = [...recs];
      const worker = async () => {
        while (queue.length && !off) {
          const r = queue.shift();
          try { const g = await gradeRecord(r); if (!off) setGrades((o) => (o[r.id] === g ? o : { ...o, [r.id]: g })); }
          catch { if (!off) setGrades((o) => (o[r.id] ? o : { ...o, [r.id]: { outcome: "error" } })); }
        }
      };
      Promise.all([worker(), worker(), worker()]); // 3 yêu cầu song song — nhẹ cho giới hạn Binance
    };
    run();
    const t = setInterval(() => { if (!document.hidden) run(); }, 5 * 60000); // lệnh chưa chạm → chấm lại
    return () => { off = true; clearInterval(t); };
  }, [seen, active, sig]); // eslint-disable-line react-hooks/exhaustive-deps
  const list = only ? recs.filter((r) => r.symbol === symKey) : recs;
  const sum = gradeSummary(list, grades);
  // 12/11 sếp chốt: lệnh không khớp entry = không vào lệnh → ẩn khỏi danh sách, chỉ ghi số đã ẩn
  const shown = list.filter((r) => grades[r.id]?.outcome !== "miss");
  // 25/12: chưa chấm xong thì chưa ghi số — trước vài giây đầu hiện "Đúng 1 · Sai 1 (19)" rồi mới nhảy sang số thật
  const pending = list.filter((r) => r.side && !grades[r.id]).length, wait = seen && pending > 0, few = sum.ok + sum.bad < MIN_GRADED;
  const note = !list.length || !seen ? "" : wait ? `Đang chấm ${pending} lần…` : few ? `${sum.ok + sum.bad}/${MIN_GRADED} có kết quả` : open ? "" : `Đúng ${sum.ok} · Sai ${sum.bad}`;
  return (
    <Card className={`!p-3 ${className}`}>
      <button ref={box} type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="flex shrink-0 items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400"><History size={13} className="text-indigo-500" /> Lịch sử phân tích AI{pending ? "" : ` (${shown.length})`}</span>
        <span className="min-w-0 truncate text-[11px] font-semibold text-slate-400">{note}</span>
        {!forceOpen && <ChevronDown size={15} className={`ml-auto shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />}
      </button>
      {open && <>
      <div className="mt-2 flex">
        <div className="ml-auto flex rounded-md bg-slate-100 p-0.5 text-[10.5px] font-bold">
          {[[false, "Tất cả"], [true, sym]].map(([k, l]) => <button key={String(k)} onClick={() => { setOnly(k); setShowN(8); }} className={`rounded px-1.5 py-0.5 ${only === k ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{l}</button>)}
        </div>
      </div>
      {list.length > 0 && !pending && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-emerald-700">Đúng {sum.ok}</span>
          <span className="rounded-md bg-rose-50 px-1.5 py-0.5 text-rose-700">Sai {sum.bad}</span>
          <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-slate-600">Chưa rõ {sum.unk}</span>
          
          {sum.winRate != null && sum.ok + sum.bad >= MIN_GRADED && <span className="text-slate-600">Tỉ lệ đúng <b className={sum.winRate >= 50 ? "text-emerald-600" : "text-rose-600"}>{fmtPct(sum.winRate, 0)}</b></span>}
          {sum.avgR != null && <span className="text-slate-600">R TB <b className={sum.avgR >= 0 ? "text-emerald-600" : "text-rose-600"}>{sR(sum.avgR)}</b></span>}
          {sum.none > 0 && <span className="font-semibold text-slate-400">{sum.none} lần không có kèo</span>}
          {sum.miss > 0 && <span className="font-semibold text-slate-400">Đã ẩn {sum.miss} lần không khớp entry</span>}
        </div>
      )}
      {!shown.length ? (
        <div className="mt-2 rounded-lg bg-slate-50 px-3 py-4 text-center text-[12px] text-slate-500">Chưa có lần phân tích nào được lưu{only ? ` cho ${sym}` : ""}. Mỗi lần bấm <b>Phân tích</b>, kết quả gọn (hướng, vào/SL/TP) được lưu lên cloud để chấm đúng/sai.</div>
      ) : (
        <ul className="mt-1.5 divide-y divide-slate-100">
          {shown.slice(0, showN).map((r) => {
            const g = grades[r.id], base = (r.symbol || "").replace(/USDT$/, "");
            const [lab, cls] = !r.side ? OUTCOME.none : g ? OUTCOME[g.outcome] || OUTCOME.open : ["Đang chấm…", "bg-slate-50 text-slate-400"];
            const rTxt = g && (g.outcome === "tp" || g.outcome === "sl") ? ` ${sR(g.r, 1)}` : g?.outcome === "open" && g.filled && g.r != null ? ` · tạm ${sR(g.r, 1)}` : "";
            return (
              <li key={r.id} className="py-2">
                <div className="flex items-center gap-1.5">
                  {r.side && <span className={`rounded px-1.5 py-0.5 text-[10px] font-extrabold text-white ${r.side === "LONG" ? "bg-emerald-500" : "bg-rose-500"}`}>{r.side}</span>}
                  <button onClick={() => onOpen(r)} className="min-w-0 truncate text-[12.5px] font-extrabold text-slate-800 hover:text-indigo-600">{base} {TF[r.tf]?.label || r.tf}</button>
                  <span className={`ml-auto shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-extrabold ${cls}`}>{lab}{rTxt}{g?.expired ? " (hết 100 nến)" : ""}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap gap-x-2 text-[11px] text-slate-500">
                  <span className="text-slate-400">{MARKETS[r.market]?.label || "Spot"} · {dt(r.at)}</span>
                  {r.side && <span className="font-mono">Vào {px(r.entry)} · SL {px(r.sl)} · TP {px(r.tp)}</span>}
                  {r.side && g && g.outcome === "open" && !g.filled && <span className="font-semibold text-amber-600">chưa khớp entry</span>}
                </div>
                {r.summary && <div className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-slate-500">{r.summary}</div>}
              </li>
            );
          })}
        </ul>
      )}
      {shown.length > showN && <button onClick={() => setShowN((n) => n + 12)} className="mt-1 w-full rounded-lg bg-slate-50 py-1.5 text-[12px] font-bold text-slate-600 hover:bg-slate-100">Xem thêm {Math.min(12, shown.length - showN)} lần</button>}
      <div className="mt-2 text-[10.5px] leading-snug text-slate-400 [text-wrap-style:pretty]">Tự chấm theo nến sau lúc phân tích (tối đa 100 nến cùng khung), chỉ tính khi giá đã về điểm vào: khớp rồi chạm TP1 = đúng, khớp rồi chạm SL = sai; giá chạy tới TP/SL trước khi khớp = không vào lệnh → ẩn, không tính; nến khớp lệnh chỉ xét SL, cùng 1 nến chạm cả hai → tính SL. R = (TP1 − vào) ÷ (vào − SL). Lưu 60 lần gần nhất trên cloud, mọi máy đều thấy.</div>
      </>}
    </Card>
  );
}

// Cảnh báo giá (chỉ chủ): lưu ở Supabase qws_live_bot, dòng 'command' → data.priceAlerts. Máy chủ (Worker Cloudflare qws-monitor) kiểm tra 5 phút/lần và gửi thông báo đẩy.
// Ghi: LUÔN đọc lại dòng command mới nhất rồi ghi gộp {...data, priceAlerts} → không mất khoá/cấu hình/stop của bot thật.
// Kho cảnh báo giá dùng chung (27/11): thẻ "Cảnh báo giá", đường cảnh báo trên biểu đồ, công cụ chuông, ô cảnh báo ở toàn màn hình
// — cùng 1 nguồn command.priceAlerts (máy chủ qws-bot kiểm tra 5 phút/lần rồi gửi thông báo đẩy)
