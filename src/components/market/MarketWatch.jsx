// 01/12/2026 — khung phải trang Thị trường (kiểu TradingView): ô tìm mã có GỢI Ý (mã Binance + mã MT5 đang có),
// danh sách theo dõi Coin + Forex (giá · thay đổi · %, giá coin chạy từng giây), khung chi tiết mã đang chọn.
import { needsMt5, srcName } from "../../lib/fxPublic.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, Search, X } from "lucide-react";
import { fmtNum, fmtShort } from "../../lib/format.js";
import { px } from "./marketUtil.jsx";
// 03/12: kiểm tra mã (ta.js ~30KB) chỉ tải khi gõ mã lạ → khung danh sách theo dõi mở nhanh, không chờ file biểu đồ
const symbolExists = (...a) => import("../../lib/ta.js").then((m) => m.symbolExists(...a));
import { nameOf, suggest } from "../../lib/marketFeed.js";

const fmtP = (v, digits) => (v == null || !isFinite(v) ? "—" : digits != null ? fmtNum(v, digits, digits) : px(v));
const sign = (v) => (v > 0 ? "+" : "");
const tone = (v) => (v == null ? "text-slate-400" : v > 0 ? "text-emerald-600" : v < 0 ? "text-rose-600" : "text-slate-500");
const Badge = ({ v }) => <span className={`shrink-0 rounded px-1 py-px text-[9.5px] font-extrabold ${v === "forex" ? "bg-indigo-50 text-indigo-600" : "bg-amber-50 text-amber-600"}`}>{v === "forex" ? "FOREX" : "COIN"}</span>;
const Mark = ({ v, sym, small }) => <span className={`flex ${small ? "h-5 w-5 text-[9px]" : "h-6 w-6 text-[10px]"} shrink-0 items-center justify-center rounded-full font-extrabold ${v === "forex" ? "bg-indigo-100 text-indigo-700" : "bg-amber-100 text-amber-700"}`}>{sym.slice(0, v === "forex" ? 2 : 1)}</span>;

// inline = dùng trong hộp tìm nhanh (gõ phím bất kỳ): danh sách nằm ngay dưới ô, chọn xong / Esc thì đóng hộp
export function SymSearch({ coins, fxList, watched, onChoose, canFx, initial = "", inline = false, onClose }) {
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(inline);
  const id = inline ? "mkt-quick" : "mkt-search";
  const [hi, setHi] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const box = useRef(null);
  const items = useMemo(() => suggest(q, { coins, fx: canFx ? fxList : [], watched }), [q, coins, fxList, watched, canFx]);
  useEffect(() => { setHi(0); }, [q]);
  useEffect(() => {
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, []);
  const choose = async (it) => {
    setErr("");
    const done = (v, x) => { onChoose(v, x); setQ(""); setOpen(false); onClose?.(); };
    if (it) { done(it.v, it.sym); return; }
    // gõ mã không có trong gợi ý + Enter → hỏi sàn (coin: Spot; forex: cầu nối MT5)
    const x = q.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/USDT$/, "");
    if (!x || busy) return;
    setBusy(true);
    try {
      if (await symbolExists(x, "spot")) done("coin", x);
      else if (canFx && (await symbolExists(x, "mt5"))) done("forex", x);
      else setErr(`Không tìm thấy mã ${x} trên Binance${canFx ? " lẫn MT5" : ""}`);
    } catch (e) { setErr(e.message || "Không kiểm tra được mã — thử lại"); }
    setBusy(false);
  };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setHi((h) => Math.min(h + 1, items.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); choose(items[hi] || null); }
    else if (e.key === "Escape") { setOpen(false); e.currentTarget.blur(); onClose?.(); }
  };
  return (
    <div ref={box} className="relative z-30">{/* z-30: khung có hiệu ứng (transform) → ô gợi ý phải nổi trên danh sách bên dưới */}
      <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 focus-within:border-amber-400">
        <Search size={15} className="shrink-0 text-slate-400" />
        <input id={id} autoFocus={inline} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); setErr(""); }} onFocus={() => setOpen(true)} onKeyDown={onKey}
          placeholder={canFx ? "Tìm mã: BTC, XAUUSD, EURUSD…" : "Tìm mã coin: BTC, SOL…"} autoComplete="off" spellCheck={false}
          role="combobox" aria-expanded={open && items.length > 0} aria-controls={`${id}-list`} aria-label="Tìm mã"
          className="w-full min-w-0 bg-transparent text-[13px] font-semibold uppercase outline-none placeholder:font-normal placeholder:normal-case placeholder:text-slate-400" />
        {busy ? <Loader2 size={14} className="shrink-0 animate-spin text-slate-400" /> : q && <button type="button" aria-label="Xoá ô tìm" onClick={() => { setQ(""); setErr(""); }} className="shrink-0 text-slate-400 hover:text-slate-600"><X size={14} /></button>}
      </label>
      {open && q && (
        <div id={`${id}-list`} role="listbox" className={inline ? "mt-1 overflow-hidden rounded-xl" : "mkt-pop absolute inset-x-0 top-full z-40 mt-1 overflow-hidden rounded-xl shadow-xl"}>
          {items.length ? items.map((it, i) => {
            const on = watched.has(`${it.v}:${it.sym}`);
            return (
              <button key={`${it.v}:${it.sym}`} type="button" role="option" aria-selected={i === hi} onMouseEnter={() => setHi(i)} onClick={() => choose(it)}
                className={`flex w-full items-center gap-2 px-2.5 py-2 text-left ${i === hi ? "bg-amber-50" : ""}`}>
                <Mark v={it.v} sym={it.sym} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5"><b className="text-[13px] text-slate-800">{it.v === "coin" ? `${it.sym}USDT` : it.sym}</b><Badge v={it.v} />{on && <Check size={12} className="text-emerald-500" aria-label="Đang theo dõi" />}</span>
                  <span className="block truncate text-[11px] text-slate-400">{nameOf(it.v, it.sym)}</span>
                </span>
                {it.price != null && <span className="text-right text-[11.5px] tabular-nums"><span className="block font-bold text-slate-700">{px(it.price)}</span><span className={`block font-semibold ${tone(it.pct)}`}>{sign(it.pct)}{fmtNum(it.pct, 2, 2)}%</span></span>}
              </button>
            );
          }) : <div className="px-3 py-3 text-[12px] text-slate-500">Không có mã nào khớp trong danh sách — bấm <b>Enter</b> để hỏi sàn mã “{q.toUpperCase()}”.</div>}
        </div>
      )}
      {err && <div className="mt-1 text-[11.5px] font-semibold text-rose-600">{err}</div>}
    </div>
  );
}

function Row({ v, sym, q, on, onPick, onRemove }) {
  const d = q?.digits ?? null;
  return (
    <div className={`group relative flex items-center rounded-lg ${on ? "bg-amber-50 ring-1 ring-amber-300" : "hover:bg-slate-50"}`}>
      <button type="button" onClick={() => onPick(v, sym)} aria-current={on ? "true" : undefined}
        className="grid min-w-0 flex-1 grid-cols-[minmax(84px,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.7fr)] xl:grid-cols-[minmax(84px,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)] items-center gap-1 px-1.5 py-1.5 text-left text-[12.5px] tabular-nums">
        <span className="flex min-w-0 items-center gap-1"><Mark v={v} sym={sym} small /><b className="truncate text-slate-800" title={sym}>{sym}</b></span>
        <span className="truncate text-right font-semibold text-slate-700">{fmtP(q?.price, d)}</span>
        <span className={`truncate text-right xl:hidden ${tone(q?.chg)}`}>{q?.chg == null ? "—" : `${sign(q.chg)}${fmtP(q.chg, d)}`}</span>
        <span className={`truncate text-right font-bold ${tone(q?.pct)}`}>{q?.pct == null ? "—" : `${sign(q.pct)}${fmtNum(q.pct, 2, 2)}%`}</span>
      </button>
      {onRemove && <button type="button" aria-label={`Bỏ ${sym} khỏi danh sách`} title="Bỏ khỏi danh sách" onClick={() => onRemove(sym)}
        className="absolute -left-1 top-1/2 hidden -translate-y-1/2 rounded-full bg-white p-0.5 text-slate-400 shadow ring-1 ring-slate-200 hover:text-rose-600 group-hover:block group-focus-within:block"><X size={11} /></button>}
    </div>
  );
}

export function Detail({ sel, q, feedOnline }) {
  const fx = sel.v === "forex", d = q?.digits ?? null;
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2">
        <Mark v={sel.v} sym={sel.sym} />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5"><b className="text-[15px] text-slate-900">{fx ? sel.sym : `${sel.sym}USDT`}</b><Badge v={sel.v} /></div>
          <div className="truncate text-[11.5px] text-slate-500">{nameOf(sel.v, sel.sym)} · {fx ? srcName(sel.sym) : q?.src === "spot" ? "Binance Spot" : "Binance Futures"}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-baseline gap-x-2">
        <span className="text-[26px] font-extrabold leading-none tabular-nums text-slate-900">{fmtP(q?.price, d)}</span>
        <span className="text-[11px] font-bold text-slate-400">{fx ? "" : "USDT"}</span>
      </div>
      <div className={`text-[13px] font-bold tabular-nums ${tone(q?.chg)}`}>{q?.chg == null ? "—" : `${sign(q.chg)}${fmtP(q.chg, d)}  ${sign(q.pct)}${fmtNum(q.pct, 2, 2)}%`} <span className="font-semibold text-slate-400">{fx ? "trong ngày" : "24 giờ"}</span></div>
      {fx && needsMt5(sel.sym) && <div className={`flex items-center gap-1.5 text-[11.5px] font-semibold ${feedOnline ? "text-emerald-600" : "text-amber-600"}`}><span className={`h-1.5 w-1.5 rounded-full ${feedOnline ? "bg-emerald-500" : "bg-amber-500"}`} />{feedOnline ? "Đang nhận giá từ máy bàn" : "Máy bàn chưa gửi giá — đang hiện giá cuối"}</div>}
      <div className="grid grid-cols-2 gap-1.5 text-[11.5px]">
        <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="font-bold uppercase text-slate-400">Cao {fx ? "ngày" : "24h"}</div><div className="font-extrabold tabular-nums text-slate-700">{fmtP(q?.high, d)}</div></div>
        <div className="rounded-lg bg-slate-50 px-2 py-1.5"><div className="font-bold uppercase text-slate-400">Thấp {fx ? "ngày" : "24h"}</div><div className="font-extrabold tabular-nums text-slate-700">{fmtP(q?.low, d)}</div></div>
        {q?.high != null && q?.low != null && q.high > q.low && q.price != null && (
          <div className="col-span-2 px-0.5" title="Giá hiện tại nằm ở đâu trong biên độ cao–thấp">
            <div className="relative h-1.5 rounded-full bg-gradient-to-r from-rose-200 via-slate-200 to-emerald-200"><span className="absolute top-1/2 h-3 w-1 -translate-y-1/2 rounded bg-slate-700" style={{ left: `calc(${Math.min(100, Math.max(0, ((q.price - q.low) / (q.high - q.low)) * 100))}% - 2px)` }} /></div>
          </div>
        )}
        {!fx && <div className="col-span-2 rounded-lg bg-slate-50 px-2 py-1.5"><div className="font-bold uppercase text-slate-400">Khối lượng 24h</div><div className="font-extrabold tabular-nums text-slate-700">{q?.qv ? `${fmtShort(q.qv)} USDT` : "—"}</div></div>}
        {fx && q?.spread != null && <div className="col-span-2 rounded-lg bg-slate-50 px-2 py-1.5"><div className="font-bold uppercase text-slate-400">Chênh mua–bán (spread)</div><div className="font-extrabold tabular-nums text-slate-700">{fmtNum(q.src === "kraken" ? q.spread * 10 ** (d ?? 5) : q.spread, 0)} điểm</div></div>}
      </div>
    </div>
  );
}

// 03/12 (sếp: "phần chọn mã khó scroll" trên điện thoại): khung danh sách cao 28% màn hình tự cuộn bên trong trang đang cuộn
// → ngón tay hay "kẹt" trong khung. Điện thoại: 1 hàng thẻ mã VUỐT NGANG (không tranh cuộn dọc với trang) + nút mở bảng đầy đủ (không cuộn lồng).
function Chip({ v, sym, q, on, onPick }) {
  return (
    <button type="button" onClick={() => onPick(v, sym)} aria-current={on ? "true" : undefined}
      className={`flex shrink-0 snap-start flex-col items-start rounded-xl px-3 py-1.5 text-left tabular-nums ring-1 ${on ? "bg-amber-50 ring-amber-300" : "bg-white ring-slate-200"}`}>
      <b className="text-[12.5px] text-slate-800">{sym}</b>
      <span className={`text-[11.5px] font-bold ${tone(q?.pct)}`}>{q?.pct == null ? "—" : `${sign(q.pct)}${fmtNum(q.pct, 2, 2)}%`}</span>
    </button>
  );
}

export default function MarketWatch({ sel, onPick, coinWatch, fxWatch, coinExtra, fxExtra, onRemove, coinQ, fxQ, universe, fxList, canFx, feedOnline, onChoose }) {
  const watched = useMemo(() => new Set([...coinWatch.map((s) => `coin:${s}`), ...fxWatch.map((s) => `forex:${s}`)]), [coinWatch, fxWatch]);
  const [full, setFull] = useState(false); // điện thoại: bảng giá đầy đủ (mặc định chỉ hàng thẻ vuốt ngang)
  const Head = ({ children, right }) => <div className="flex items-center justify-between px-2 pb-1 pt-2 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400"><span>{children}</span>{right}</div>;
  return (
    <div className="space-y-2">
      <SymSearch coins={universe} fxList={fxList} watched={watched} onChoose={onChoose} canFx={canFx} />
      <div className="sm:hidden">
        <div className="no-scrollbar -mx-1 flex snap-x gap-1.5 overflow-x-auto px-1 py-1" style={{ touchAction: "pan-x pan-y" }}>{/* py-1: viền thẻ (ring) không bị khung cắt */}
          {canFx && fxWatch.map((s) => <Chip key={`f${s}`} v="forex" sym={s} q={fxQ[s]} on={sel.v === "forex" && sel.sym === s} onPick={onPick} />)}
          {coinWatch.map((s) => <Chip key={`c${s}`} v="coin" sym={s} q={coinQ[s]} on={sel.v === "coin" && sel.sym === s} onPick={onPick} />)}
        </div>
        <button type="button" onClick={() => setFull((x) => !x)} aria-expanded={full} className="mt-1 w-full rounded-lg py-1.5 text-[12px] font-bold text-indigo-600">{full ? "Thu gọn bảng giá" : "Xem bảng giá đầy đủ"}</button>
      </div>
      <div className={full ? "" : "hidden sm:block"}>
        <div className="grid grid-cols-[minmax(84px,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)_minmax(0,0.7fr)] xl:grid-cols-[minmax(84px,1.1fr)_minmax(0,1fr)_minmax(0,0.8fr)] gap-1 border-b border-slate-100 px-1.5 pb-1 text-[10.5px] font-bold text-slate-400">
          <span>Mã</span><span className="text-right">Giá</span><span className="text-right xl:hidden">Th.đổi</span><span className="text-right">%</span>
        </div>
        <div className="sm:max-h-[28vh] sm:overflow-y-auto sm:overscroll-contain xl:max-h-[46vh]">
          <Head>Coin · Binance</Head>
          {coinWatch.map((s) => <Row key={`c${s}`} v="coin" sym={s} q={coinQ[s]} on={sel.v === "coin" && sel.sym === s} onPick={onPick} onRemove={coinExtra.includes(s) ? (x) => onRemove("coin", x) : null} />)}
          {canFx && (<>
            <Head right={fxWatch.some(needsMt5) ? <span title="Vàng, bạc, dầu, EURUSD, GBPUSD… lấy giá công khai (Binance/Kraken), không cần máy bàn. Chỉ số và USDJPY vẫn cần MT5." className={`flex items-center gap-1 normal-case tracking-normal ${feedOnline ? "text-emerald-600" : "text-slate-400"}`}><span className={`h-1.5 w-1.5 rounded-full ${feedOnline ? "bg-emerald-500" : "bg-slate-300"}`} />{feedOnline ? "MT5 đang bật" : "MT5 tắt · chỉ số chờ"}</span> : null}>Forex · Binance, Kraken</Head>
            {fxWatch.map((s) => <Row key={`f${s}`} v="forex" sym={s} q={fxQ[s]} on={sel.v === "forex" && sel.sym === s} onPick={onPick} onRemove={fxExtra.includes(s) ? (x) => onRemove("forex", x) : null} />)}
          </>)}
        </div>
      </div>
    </div>
  );
}
