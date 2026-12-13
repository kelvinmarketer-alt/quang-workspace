// 06/12/2026 (sếp): bấm "vì sao vào / vì sao đóng" ở Lịch sử lệnh → mở POPUP ngay tại chỗ (trước nhảy lên biểu đồ, mất chỗ đang xem).
// Popup gồm: vì sao vào / vì sao không đặt TP cố định / vì sao đóng (theo luật) + "Thị trường thực tế lúc đó" đọc từ nến H4 thật
// của mã + BTC (lib/tradeMarket.js). Nút "Xem trên biểu đồ" vẫn giữ cách cũ cho ai cần.
import { useEffect, useRef, useState } from "react";
import { BarChart3, Loader2, X } from "lucide-react";
import { TFS, loadKlines, symOf } from "../../lib/paperBot.js";
import { marketWhy } from "../../lib/tradeMarket.js";
import { fmtNum } from "../../lib/format.js";
import { viReason } from "../../lib/glossary.js";
import TradeRules from "./TradeRules.jsx";
import { TradeWhy, exitWhyText, dt, px, rr, setupName, side, tone, tpLbl, usd } from "./botShared.jsx";

const H4 = TFS["4h"].ms;

export function MarketWhy({ t, klFrom }) {
  const [st, setSt] = useState({ loading: true });
  useEffect(() => {
    let off = false;
    setSt({ loading: true });
    const from = Number.isFinite(klFrom) ? Math.min(klFrom, t.entryAt - 260 * H4) : t.entryAt - 260 * H4; // cùng mốc phiên Demo → dùng lại bộ đệm nến
    Promise.all([loadKlines(symOf(t.coin), "4h", from), t.coin === "BTC" ? null : loadKlines("BTCUSDT", "4h", from).catch(() => null)])
      .then(([K, B]) => { if (!off) setSt({ m: marketWhy(t, K, t.coin === "BTC" ? K : B) }); })
      .catch((e) => { if (!off) setSt({ err: e.message || "Không tải được nến" }); });
    return () => { off = true; };
  }, [t.id, t.exitAt, klFrom]); // eslint-disable-line react-hooks/exhaustive-deps
  const sec = "rounded-lg bg-white/70 px-2.5 py-2 ring-1 ring-slate-100";
  if (st.loading) return <div className={`${sec} flex items-center gap-2 text-[11.5px] text-slate-400`}><Loader2 size={13} className="animate-spin" />Đang đọc nến H4 thật của {t.coin} và BTC…</div>;
  if (st.err || !st.m) return <div className={`${sec} text-[11.5px] text-slate-400`}>Chưa đọc được diễn biến thị trường{st.err ? `: ${st.err}` : " (thiếu dữ liệu nến)"}.</div>;
  const m = st.m, d = (h) => (h >= 48 ? `${fmtNum(h / 24, 1, 0)} ngày` : `${Math.round(h)} giờ`);
  return (
    <div className={`${sec} text-[11.5px] leading-snug text-slate-600`}>
      <b className="text-slate-800">4. {t.exitAt ? "Thị trường thực tế lúc đó" : "Thị trường thực tế tới giờ"}</b> <span className="text-slate-400">(nến H4 thật của {t.coin}{t.coin === "BTC" ? "" : " + BTC"})</span>
      <p className="mt-1 font-semibold text-slate-800">{m.verdict}</p>
      {m.notes.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-4">{m.notes.map((x, i) => <li key={i}>{x}</li>)}</ul>}
      {m.hindsight && <p className="mt-1.5 rounded-md bg-amber-50 px-2 py-1 text-amber-900"><b>Nhìn lại:</b> {m.hindsight}</p>}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-slate-400">
        <span>Giữ lệnh {d(m.heldH)}</span>
        <span>Đỉnh lãi +{fmtNum(m.peakR, 2, 2)}R @ {px(m.peak)} · {dt(m.peakAt)}</span>
        {m.btcAll != null && t.coin !== "BTC" && <span>BTC cả lệnh {m.btcAll >= 0 ? "+" : ""}{fmtNum(m.btcAll, 1, 1)}%</span>}
      </div>
    </div>
  );
}

// 07/12 (sếp): dùng chung cho Lịch sử lệnh TIỀN THẬT — demo = lệnh Demo cùng tín hiệu (lấy lý do vào lệnh + so giá); không có onChart → ẩn nút biểu đồ.
export default function TradeWhyModal({ t, lv, klFrom, onClose, onChart, demo, live }) {
  const closeRef = useRef(onClose); closeRef.current = onClose; // giá realtime làm vẽ lại liên tục → không gắn lại phím Esc mỗi lần
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") closeRef.current(); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k); // không khoá cuộn body: khoá làm trang nhảy về đầu → đóng popup mất chỗ đang xem
  }, []);
  const R = t.r ?? t.uR, dim = t.status === "skip" || t.status === "reject";
  return (
    <div className="fixed inset-0 z-[90] flex overscroll-contain items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={`Chi tiết lệnh ${t.coin}`}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div className="relative flex max-h-[92vh] w-full max-w-5xl flex-col rounded-t-2xl bg-slate-50 shadow-2xl sm:rounded-2xl">
        <div className="flex items-center gap-2 border-b border-slate-200 bg-white px-3 py-2.5 sm:rounded-t-2xl">
          {side(t.side)}<b className="text-[14px]">{t.coin}</b><span className="text-[12px] text-slate-400">{TFS[t.tf]?.label || t.tf}</span>
          <span className="hidden min-w-0 truncate text-[12px] text-slate-500 sm:inline">{setupName(t.setup)}</span>
          <span className={`ml-auto shrink-0 text-[14px] font-extrabold tabular-nums ${dim ? "text-slate-400" : tone(R)}`}>{rr(R)}</span>
          <span className={`shrink-0 text-[14px] font-extrabold tabular-nums ${dim ? "text-slate-300" : tone(t.pnl)}`}>{dim ? "—" : usd(t.pnl)}</span>
          <button onClick={onClose} aria-label="Đóng" className="ml-1 grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
          <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] tabular-nums text-slate-500">
            <span>{dt(t.entryAt)} · vào <b className="text-slate-700">{px(t.entry)}</b></span>
            <span className="text-rose-500">Cắt lỗ {px(t.sl)}</span>
            <span className="text-emerald-600">{tpLbl(t)} {px(t.tp)}</span>
            <span>{t.exitAt ? <>{viReason(t.reason)} @ <b className="text-slate-700">{px(t.exit)}</b> · {dt(t.exitAt)}</> : `đang mở · giá ${px(t.last)}`}</span>
          </div>
          {live && demo && <div className="rounded-lg bg-indigo-50/70 px-2.5 py-1.5 text-[11.5px] leading-snug text-indigo-900"><b>Demo cùng tín hiệu:</b> vào {px(demo.entry)}{demo.exitAt ? <> → {viReason(demo.reason)} @ {px(demo.exit)} ({rr(demo.r)})</> : " · Demo vẫn đang giữ lệnh"} · bot thật vào {px(t.entry)}{t.entry > 0 && demo.entry > 0 ? ` (lệch ${fmtNum(Math.abs(((t.entry - demo.entry) / demo.entry) * 100), 2, 2)}% ${(t.entry - demo.entry) * t.side > 0 ? "— giá xấu hơn" : "— giá tốt hơn hoặc bằng"})` : ""}.</div>}
          {t.setup === "SW3" && Number.isFinite(t.entry) ? <TradeRules t={t} lv={lv} klFrom={klFrom} /> /* 13/12 sếp duyệt: đủ luật vào · dời SL · chốt lời */
            : t.why3 ? <TradeWhy t={t} lv={lv} wide />
            : t.exitAt ? <div className="rounded-lg bg-white/70 px-2.5 py-2 text-[11.5px] leading-snug text-slate-600 ring-1 ring-slate-100"><b className="text-slate-800">Vì sao đóng lệnh</b><p className="mt-1"><b>{viReason(t.reason)}</b> @ {px(t.exit)} · {dt(t.exitAt)}<br />{exitWhyText(t)}</p>{live && <p className="mt-1 text-slate-400">Chưa có chi tiết "vì sao vào" — máy này chưa có kết quả Demo đã lưu (mở tab Demo tự động một lần để có).</p>}</div> : null}
          {t.status !== "skip" && t.status !== "reject" && <MarketWhy t={t} klFrom={klFrom} />}
          {t.lesson && <div className="rounded-lg bg-rose-50 px-2.5 py-2 text-[11.5px] leading-snug text-rose-800"><b>Rút kinh nghiệm:</b> {t.lesson}</div>}
        </div>
        <div className="flex gap-2 border-t border-slate-200 bg-white px-3 py-2.5 sm:rounded-b-2xl">
          {onChart && <button onClick={onChart} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-[13px] font-bold text-slate-600 hover:bg-slate-50 sm:flex-none sm:px-4"><BarChart3 size={15} />Xem trên biểu đồ</button>}
          <button onClick={onClose} className="flex-1 rounded-xl bg-slate-900 py-2.5 text-[13px] font-bold text-white sm:ml-auto sm:flex-none sm:px-6">Đóng</button>
        </div>
      </div>
    </div>
  );
}
