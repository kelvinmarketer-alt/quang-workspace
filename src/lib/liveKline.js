// Nến đang chạy realtime qua WebSocket Binance (08/11: tab Thị trường trước chỉ tải lại REST 1 phút/lần → chart đứng giá).
// Futures dùng đường /market/stream (đường /stream cũ không còn gửi dữ liệu — thử 07–08/11). Nhiều ô cùng mã+khung dùng chung 1 kết nối.
import { useEffect, useRef } from "react";
import { pairOf } from "./ta.js";
import { useMt5Live } from "./mt5Source.js";
import { openStream } from "./wsStream.js";
import { fxPub, useKrakenLive } from "./fxPublic.js";

const AGG_N = { "3M": 3, "6M": 6, "12M": 12 };
const CONN = new Map(); // key → { subs, close } — 02/12: ẩn tab tạm ngắt, rớt mạng nối lại chờ tăng dần (wsStream.js)

function join(pair, interval, fut, cb) {
  const key = `${fut ? "f" : "s"}|${pair}|${interval}`;
  let c = CONN.get(key);
  if (!c) {
    const st = `${pair.toLowerCase()}@kline_${interval}`;
    const url = fut ? `wss://fstream.binance.com/market/stream?streams=${st}` : `wss://stream.binance.com:9443/stream?streams=${st}`;
    const subs = new Set();
    c = { subs, close: null };
    c.close = openStream(url, (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch { return; }
      const k = (m.data || m).k; if (!k) return;
      const volume = +k.v, buy = +k.V;
      const bar = { time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume, buy, sell: Math.max(0, volume - buy) };
      subs.forEach((f) => f(bar, k.x));
    });
    CONN.set(key, c);
  }
  c.subs.add(cb);
  return () => {
    c.subs.delete(cb);
    if (!c.subs.size) { c.close(); CONN.delete(key); }
  };
}

// Ghép nến realtime vào mảng nến REST: cùng giờ mở → thay nến cuối; nến mới → thêm vào, giữ nguyên độ dài
export function mergeBar(candles, bar) {
  if (!candles.length) return candles;
  const last = candles[candles.length - 1];
  if (bar.agg) { // 06/12: nến 3/6/12 tháng gộp — nến tháng đang chạy ghép vào nhóm cuối
    if (bar.time === last.time) { const volume = (last._pv || 0) + bar.volume, buy = (last._pb || 0) + bar.buy; return [...candles.slice(0, -1), { ...last, high: Math.max(last.high, bar.high), low: Math.min(last.low, bar.low), close: bar.close, volume, buy, sell: Math.max(0, volume - buy) }]; }
    if (bar.time > last.time) return [...candles.slice(1), { ...bar, agg: undefined, _pv: 0, _pb: 0 }];
    return candles;
  }
  if (bar.time === last.time) return [...candles.slice(0, -1), bar];
  if (bar.time > last.time) return [...candles.slice(1), bar];
  return candles;
}

// Gọi onBars(fn) tối đa 1 lần / every ms với nến mới nhất; nến vừa ĐÓNG thì đẩy ngay
export function useLiveKline(sym, interval, market, enabled, onBar, every = 1000) {
  const cb = useRef(onBar); cb.current = onBar;
  // 09/12: Forex có nguồn công khai → Binance qua WebSocket như coin, Kraken hỏi REST 5 giây/lần; còn lại cầu nối MT5 (6 giây/lần)
  const pub = market === "mt5" ? fxPub(sym) : null;
  useMt5Live(sym, interval, enabled && market === "mt5" && !pub, onBar, every);
  useKrakenLive(sym, interval, enabled && pub?.src === "kraken", onBar);
  const pair = pub?.src === "binance" ? pub.pair : null;
  useEffect(() => {
    if (!enabled || !sym || !interval || !market || (market === "mt5" && !pair)) return;
    let pend = null, timer = null;
    const flush = () => { timer = null; if (pend) { const b = pend; pend = null; cb.current(b); } };
    const n = AGG_N[interval];
    const off = join(pair || pairOf(sym), n ? "1M" : interval, !!pair || market === "futures", (bar, closed) => {
      if (n) { const d = new Date(bar.time * 1000), m = d.getUTCMonth(); bar = { ...bar, agg: n, time: Date.UTC(d.getUTCFullYear(), m - (m % n), 1) / 1000 }; }
      pend = bar;
      if (closed) { clearTimeout(timer); flush(); } else if (!timer) timer = setTimeout(flush, every);
    });
    return () => { off(); clearTimeout(timer); };
  }, [sym, interval, market, enabled, every, pair]);
}
