// 03/12: tách từ MarketAlerts.jsx (tải lười) — chỉ di chuyển mã, logic giữ nguyên.
import { Bell, Loader2, Plus, Trash2 } from "lucide-react";
import { Card } from "../ui.jsx";
import { MARKETS } from "../../lib/ta.js";
import { ask } from "../ConfirmDialog.jsx";
import { dt, parseNum, pct, sPct } from "./marketUtil.jsx";
import { isSubscribed } from "../../lib/push.js";
import { px } from "../CoinCharts.jsx";
import { lineName } from "../../lib/lineAlerts.js";
import { useEffect, useRef, useState } from "react";

export default function PriceAlerts({ store, pair, market, price, fx = false, className = "!p-3" }) {
  const { alerts, lines, err, setErr, missing, busy, write, writeLines } = store;
  const [op, setOp] = useState(">="), [opTouched, setOpTouched] = useState(false), [val, setVal] = useState(""), [note, setNote] = useState("");
  const [push, setPush] = useState(null);
  const prefilled = useRef("");
  useEffect(() => { // máy này đã bật thông báo đẩy chưa (serviceWorker.ready có thể treo nếu chưa đăng ký → chờ tối đa 3 giây)
    let off = false;
    Promise.race([isSubscribed(), new Promise((ok) => setTimeout(() => ok(null), 3000))]).then((v) => { if (!off) setPush(v); }, () => { if (!off) setPush(false); });
    return () => { off = true; };
  }, []);
  useEffect(() => { // đổi coin → điền sẵn giá hiện tại
    if (price && prefilled.current !== pair) { prefilled.current = pair; setVal(String(price)); setOp(">="); setOpTouched(false); }
  }, [pair, price]);
  const num = parseNum(val);
  useEffect(() => { if (!opTouched && num > 0 && price) setOp(num >= price ? ">=" : "<="); }, [num, price, opTouched]);
  const add = async () => {
    if (!(num > 0)) { setErr("Nhập giá hợp lệ"); return; }
    if (await store.add({ symbol: pair, market, op, price: num, note })) setNote("");
  };
  const del = async (a) => {
    const what = a.line ? `chạm ${lineName(a)}` : `${a.op === ">=" ? "≥" : "≤"} ${px(a.price)}`;
    if (await ask(`Xoá cảnh báo ${a.symbol} ${what}?`, { ok: "Xoá", danger: true })) (a.line ? writeLines : write)((list) => list.filter((x) => x.id !== a.id));
  };
  const same = num > 0 && price && Math.abs(num - price) < 1e-9;
  const already = num > 0 && price && !same && (op === ">=" ? price >= num : price <= num);
  const sorted = [...(alerts || []), ...(lines || [])].filter((a) => a && (a.market === "mt5") === fx).sort((a, b) => (!a.firedAt === !b.firedAt ? (b.createdAt || 0) - (a.createdAt || 0) : a.firedAt ? 1 : -1));
  const nActive = sorted.filter((a) => !a.firedAt).length;
  return (
    <Card className={className}>
      <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400"><Bell size={13} className="text-amber-500" /> Cảnh báo giá{alerts ? ` · ${nActive} đang chờ` : ""}</div>
      {missing ? (
        <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-2 text-[12px] text-amber-800">Chưa có bảng <b>qws_live_bot</b> trên Supabase — xem hướng dẫn ở tab <b>Bot thật</b>.</div>
      ) : (<>
        <div className="mt-2 text-[11.5px] text-slate-500"><b className="text-slate-700">{pair}</b> · {MARKETS[market]?.label} · giá hiện tại <b className="text-slate-700">{px(price)}</b></div>
        <div className="mt-1.5 flex gap-1.5">
          <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5">
            {[">=", "<="].map((o) => <button key={o} onClick={() => { setOp(o); setOpTouched(true); }} className={`rounded-md px-2.5 py-1 text-[13px] font-extrabold ${op === o ? "bg-white shadow " + (o === ">=" ? "text-emerald-600" : "text-rose-600") : "text-slate-500"}`}>{o === ">=" ? "≥" : "≤"}</button>)}
          </div>
          <input value={val} onChange={(e) => { setVal(e.target.value); setErr(""); }} inputMode="decimal" placeholder="Giá" className="w-full min-w-0 rounded-lg border border-slate-200 px-2 py-1.5 font-mono text-[13px] outline-none focus:border-indigo-300" />
        </div>
        <div className="mt-1.5 flex gap-1.5">
          <input value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Ghi chú (tuỳ chọn)" className="w-full min-w-0 rounded-lg border border-slate-200 px-2 py-1.5 text-[12.5px] outline-none focus:border-indigo-300" />
          <button onClick={add} disabled={busy || !(num > 0)} className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">{busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Thêm</button>
        </div>
        {num > 0 && price ? <div className={`mt-1 text-[11px] ${already ? "font-semibold text-amber-600" : "text-slate-400"}`}>{same ? "Đang điền giá hiện tại — sửa thành mức giá muốn được báo." : already ? "Giá hiện tại đã thoả điều kiện — sẽ báo ở lần kiểm tra tới." : `Báo khi ${pair.replace(/USDT$/, "")} ${op === ">=" ? "lên ≥" : "xuống ≤"} ${px(num)} (cách ${sPct(pct(num, price))}).`}</div> : null}
        {err && <div className="mt-1.5 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[12px] font-semibold text-rose-600">{err}</div>}
        {alerts == null ? (
          <div className="mt-2 flex items-center gap-1.5 text-[12px] text-slate-400"><Loader2 size={13} className="animate-spin" /> Đang tải…</div>
        ) : sorted.length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 border-t border-slate-100">
            {sorted.map((a) => (
              <li key={a.id} className={`flex items-center gap-2 py-1.5 ${a.firedAt ? "opacity-60" : ""}`}>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-extrabold text-slate-800">{(a.symbol || "").replace(/USDT$/, "")} {a.line ? <span className="text-amber-600">chạm {lineName(a)}</span> : <><span className={a.op === ">=" ? "text-emerald-600" : "text-rose-600"}>{a.op === ">=" ? "≥" : "≤"}</span> <span className="font-mono">{px(a.price)}</span></>} <span className="text-[10.5px] font-semibold text-slate-400">{MARKETS[a.market]?.label}</span></div>
                  {a.note && <div className="truncate text-[11px] text-slate-500">{a.note}</div>}
                </div>
                <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold ${a.firedAt ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{a.firedAt ? `Đã báo ${dt(a.firedAt)}` : "Đang chờ"}</span>
                <button onClick={() => del(a)} disabled={busy} title="Xoá" className="shrink-0 rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"><Trash2 size={13} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="mt-2 text-[10.5px] leading-snug text-slate-400">
          Máy chủ kiểm tra <b>5 phút/lần</b> rồi gửi <b>thông báo đẩy</b> — cần bật ở Cài đặt → Thông báo đẩy.{fx ? " Giá lấy từ cầu nối MT5 (kể cả cú chạm trong nến M5 vừa qua); cầu nối tắt hoặc chợ đóng cửa thì không báo." : ""}{" "}
          {push === true ? <span className="font-semibold text-emerald-600">Máy này đã bật ✓</span> : push === false ? <span className="font-semibold text-amber-600">Máy này chưa bật.</span> : null}
        </div>
      </>)}
    </Card>
  );
}
