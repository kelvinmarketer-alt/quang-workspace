// Tách từ pages/CoinMarket.jsx (28/11/2026) — chỉ di chuyển mã, logic giữ nguyên.
import { AlarmClock, AlertTriangle, ChevronDown, Loader2, Search } from "lucide-react";
import { createPortal } from "react-dom";
import { mergeCmd } from "../../lib/coinShared.js";
import { supabase } from "../../lib/supabase.js";
import { Suspense, lazy, useEffect, useRef, useState } from "react";
// 03/12: ô Cảnh báo giá tách file riêng, tải lười (nằm cuối trang / chỉ mở khi bấm chuông) → Thị trường mở nhanh hơn
const PriceAlerts = lazy(() => import("./PriceAlerts.jsx"));

export function usePriceAlerts(active) {
  const [alerts, setAlerts] = useState(null);
  const [lines, setLines] = useState([]); // 30/12: cảnh báo theo đường vẽ (command.lineAlerts)
  const [err, setErr] = useState(""), [missing, setMissing] = useState(false), [busy, setBusy] = useState(false);
  const alive = useRef(true); // màn đã đóng → bỏ kết quả tải về sau
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const readCmd = async () => {
    const { data, error } = await supabase.from("qws_live_bot").select("data").eq("id", "command").maybeSingle();
    if (error) { if (/qws_live_bot|relation|does not exist|schema cache/i.test(error.message) && alive.current) setMissing(true); throw error; }
    if (alive.current) setMissing(false);
    return data?.data || {};
  };
  const load = async () => { try { const d = await readCmd(); if (!alive.current) return; setAlerts(Array.isArray(d.priceAlerts) ? d.priceAlerts : []); setLines(Array.isArray(d.lineAlerts) ? d.lineAlerts : []); setErr(""); } catch (e) { if (alive.current) setErr(e.message || String(e)); } };
  useEffect(() => {
    if (!active) return undefined;
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 120000); // xem cảnh báo nào máy chủ vừa báo
    return () => clearInterval(t);
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (key, set, fn) => {
    setBusy(true); setErr("");
    try {
      let next = [];
      const { error } = await mergeCmd((cur) => { next = fn(Array.isArray(cur[key]) ? cur[key] : []); return { [key]: next }; }, null, { stamp: false });
      if (error) throw error;
      set(next);
      return true;
    } catch (e) { setErr(e.message || String(e)); return false; }
    finally { setBusy(false); }
  };
  const write = (fn) => save("priceAlerts", setAlerts, fn);
  const writeLines = (fn) => save("lineAlerts", setLines, fn);
  const add = ({ symbol, market, op, price, note = "" }) => write((list) => [...list, { id: `pa_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, symbol, market, op, price, note: String(note).trim().slice(0, 120), createdAt: Date.now(), firedAt: null }]);
  return { alerts, lines, err, setErr, missing, busy, load, write, writeLines, add };
}

// Dải trạng thái nguồn giá MT5 (chỉ ở thị trường Forex): cầu nối trên máy bàn còn gửi giá không
export function Mt5FeedBar({ feed, sym }) {
  const { q, err, loaded, ts, online } = feed;
  const age = ts ? Math.round((Date.now() - ts) / 1000) : null;
  if (!loaded) return null;
  if (err && !q) return <div className="flex items-start gap-2 rounded-xl bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-700"><AlertTriangle size={14} className="mt-0.5 shrink-0" /> Không đọc được dữ liệu MT5: {err}</div>;
  if (!q) return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] leading-snug text-amber-900">
      <div className="flex items-center gap-1.5 font-extrabold"><AlertTriangle size={14} /> {sym ? `${sym} chưa có nguồn giá công khai — cần cầu nối MT5` : "Cầu nối giá MT5 chưa chạy"}</div>
      <div className="mt-1">Trên máy bàn Windows: mở MT5, rồi chạy <b>bridge\mt5_market.py</b> (hoặc bấm <b>cai-cau-noi-gia.bat</b> để tự chạy mỗi lần đăng nhập). Vài giây sau tab này có giá + nến. Hướng dẫn chi tiết: file <b>bridge/HUONG-DAN-GIA-MT5.md</b> trong repo quang-workspace.</div>
    </div>
  );
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl px-3 py-1.5 text-[12px] font-semibold ${online ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
      <span className="flex items-center gap-1.5 font-extrabold"><span className={`h-2 w-2 rounded-full ${online ? "animate-pulse bg-emerald-500" : "bg-amber-500"}`} />{online ? "MT5 đang gửi giá" : "MT5 mất liên lạc"}</span>
      <span>{age != null ? (age < 90 ? `cập nhật ${age} giây trước` : `lần cuối ${Math.round(age / 60)} phút trước`) : ""}</span>
      {!online && <span>Máy bàn / MT5 đang tắt — biểu đồ hiện dữ liệu lần cuối. Vàng, bạc, dầu, EURUSD, GBPUSD không cần MT5.</span>}
      {online && q.live === false && <span>Chợ đang đóng cửa (cuối tuần / ngoài giờ) — giá là phiên cuối.</span>}
      {online && q.live !== false && <span className="text-emerald-700/70">Khối lượng là tick volume (không phải khối lượng khớp thật) · không có mua/bán chủ động</span>}
    </div>
  );
}

// Nút chuông ở biểu đồ toàn màn hình (27/11): mở ô Cảnh báo giá (thêm / xem / xoá) mà không phải thoát ra
export function AlertPop({ store, pair, market, price, fx }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => { if (box.current && !box.current.contains(e.target) && !e.target.closest?.('[role="dialog"]')) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  const n = [...(store.alerts || []), ...(store.lines || [])].filter((a) => a && !a.firedAt && (a.market === "mt5") === fx).length;
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} title="Cảnh báo giá" aria-label="Cảnh báo giá"
        className={`flex items-center gap-1 rounded-lg border p-1.5 text-[12px] font-bold ${open ? "border-amber-300 bg-amber-50 text-amber-600" : "border-slate-200 text-slate-500 hover:bg-slate-50"}`}>
        <AlarmClock size={14} />{n > 0 && <span className="tabular-nums">{n}</span>}
      </button>
      {open && <div className="absolute right-0 top-full z-[95] mt-1 max-h-[75dvh] w-[min(22rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl shadow-2xl"><Suspense fallback={<div className="rounded-xl bg-white p-4 text-center text-[12px] text-slate-400">Đang mở…</div>}><PriceAlerts store={store} pair={pair} market={market} price={price} fx={fx} className="pop-solid !p-3" /></Suspense></div>}
    </div>
  );
}

// Toàn màn hình: đưa khung biểu đồ ra thẳng <body> (27/11 — nằm trong trang thì thanh đầu trang / thanh bên có thể đè lên)
export function FullPortal({ on, children }) { return on && typeof document !== "undefined" ? createPortal(children, document.body) : children; }

// Chọn mã ngay trong biểu đồ toàn màn hình (27/11): bấm tên mã → ô tìm + danh sách theo dõi; gõ mã mới + Enter → kiểm tra sàn rồi chuyển
export function SymPicker({ sym, watch, fx, onPick, onSearch, busy, err }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState("");
  const box = useRef(null);
  useEffect(() => {
    if (!open) return;
    const off = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("pointerdown", off);
    return () => document.removeEventListener("pointerdown", off);
  }, [open]);
  useEffect(() => { setOpen(false); }, [sym]); // gõ mã mới → kiểm tra sàn xong, đổi mã → đóng danh sách
  const k = q.trim().toUpperCase(), list = watch.filter((w) => !k || w.includes(k));
  const go = (w) => { onPick(w); setOpen(false); setQ(""); };
  return (
    <div ref={box} className="relative">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="listbox" title="Đổi mã"
        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[14px] font-extrabold text-slate-800 hover:border-indigo-300">
        {fx ? sym : `${sym}/USDT`}<ChevronDown size={14} className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute left-0 top-full z-[95] mt-1 w-64 rounded-xl border border-slate-200 bg-white p-2 shadow-2xl">
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
            <Search size={14} className="shrink-0 text-slate-400" />
            <input id="fs-sym-search" autoFocus value={q} onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { if (list.length === 1 && !watch.includes(k)) go(list[0]); else if (watch.includes(k)) go(k); else if (k) { onSearch(k); setQ(""); } } if (e.key === "Escape") { e.stopPropagation(); setOpen(false); } }}
              placeholder={fx ? "Tìm hoặc gõ mã MT5 + Enter" : "Tìm hoặc gõ mã coin + Enter"} className="w-full bg-transparent text-[13px] uppercase outline-none placeholder:normal-case" />
            {busy && <Loader2 size={13} className="shrink-0 animate-spin text-slate-400" />}
          </div>
          {err && <div className="mt-1 text-[11.5px] font-semibold text-rose-600">{err}</div>}
          <div role="listbox" className="mt-1.5 grid max-h-[50vh] grid-cols-3 gap-1 overflow-y-auto">
            {list.map((w) => (
              <button key={w} role="option" aria-selected={w === sym} onClick={() => go(w)}
                className={`truncate rounded-md px-1.5 py-1.5 text-[12px] font-bold ${w === sym ? "bg-amber-500 text-white" : "bg-slate-100 text-slate-600 hover:bg-amber-100"}`}>{w}</button>
            ))}
            {!list.length && k && <button onClick={() => { onSearch(k); setQ(""); }} className="col-span-3 rounded-md bg-indigo-50 px-2 py-1.5 text-left text-[12px] font-bold text-indigo-600">Mở mã {k} →</button>}
          </div>
        </div>
      )}
    </div>
  );
}
