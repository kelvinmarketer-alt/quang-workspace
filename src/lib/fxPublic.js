// 09/12/2026 sếp: "phần thị trường forex tôi k muốn phụ thuộc vào MT5 đang treo máy"
// → mã có nguồn CÔNG KHAI lấy thẳng từ trình duyệt, không cần máy bàn, không cần khoá:
//   • Binance Futures (hợp đồng TradFi, chạy 24/7, có khối lượng mua/bán thật): vàng, bạc, bạch kim, dầu WTI/Brent, khí, BTC, ETH
//   • Kraken (cặp tiền pháp định thật, khối lượng không tách mua/bán): EURUSD, GBPUSD, AUDUSD, USDCAD, USDCHF
// Mã KHÔNG có nguồn công khai đủ tốt (USDJPY trên Kraken chênh mua–bán ~4 yên; chỉ số US500/USTEC/JP225/US2000) → vẫn dùng cầu nối MT5 khi máy bàn bật.
// Cả hai nguồn đều cho trình duyệt gọi thẳng (CORS mở) — đã thử 09/12. Giá vàng Binance lệch IC Markets vài giá (hợp đồng vĩnh cửu).
// Chọn nguồn "MT5" ở biểu đồ Forex (qws_fx_src = "mt5") → mọi mã quay về MT5 như trước.
import { useEffect, useRef, useState } from "react";

const FAPI = "https://fapi.binance.com/fapi/v1";
const KRAKEN = "https://api.kraken.com/0/public";

export const FX_PUBLIC = {
  XAUUSD: { src: "binance", pair: "XAUUSDT", digits: 2 },
  XAGUSD: { src: "binance", pair: "XAGUSDT", digits: 3 },
  XPTUSD: { src: "binance", pair: "XPTUSDT", digits: 2 },
  XPDUSD: { src: "binance", pair: "XPDUSDT", digits: 2 },
  XTIUSD: { src: "binance", pair: "CLUSDT", digits: 2 },
  XBRUSD: { src: "binance", pair: "BZUSDT", digits: 2 },
  XNGUSD: { src: "binance", pair: "NATGASUSDT", digits: 3 },
  BTCUSD: { src: "binance", pair: "BTCUSDT", digits: 1 },
  ETHUSD: { src: "binance", pair: "ETHUSDT", digits: 2 },
  EURUSD: { src: "kraken", pair: "EURUSD", digits: 5 },
  GBPUSD: { src: "kraken", pair: "GBPUSD", digits: 5 },
  AUDUSD: { src: "kraken", pair: "AUDUSD", digits: 5 },
  USDCAD: { src: "kraken", pair: "USDCAD", digits: 5 },
  USDCHF: { src: "kraken", pair: "USDCHF", digits: 5 },
};

const LS = "qws_fx_src";
export function fxSourcePref() { try { return localStorage.getItem(LS) === "\"mt5\"" || localStorage.getItem(LS) === "mt5" ? "mt5" : "public"; } catch { return "public"; } }
export function setFxSourcePref(v) { try { localStorage.setItem(LS, JSON.stringify(v === "mt5" ? "mt5" : "public")); } catch { /* bỏ qua */ } }

// Nguồn công khai của mã (null = dùng MT5)
export const fxPub = (sym) => (fxSourcePref() === "mt5" ? null : FX_PUBLIC[String(sym || "").toUpperCase()] || null);
export const srcName = (sym) => { const p = fxPub(sym); return p ? (p.src === "binance" ? `Binance · ${p.pair}` : `Kraken · ${p.pair.slice(0, 3)}/${p.pair.slice(3)}`) : "MT5 · IC Markets"; };
export const srcShort = (sym) => { const p = fxPub(sym); return p ? (p.src === "binance" ? "Binance" : "Kraken") : "MT5"; };
export const needsMt5 = (sym) => !fxPub(sym);

const KR_INT = { "5m": 5, "15m": 15, "30m": 30, "1h": 60, "4h": 240, "1d": 1440, "1w": 10080 };
const errNo = (msg, extra) => Object.assign(new Error(msg), extra);

// ---- Nến: định dạng chung của app { time(giây), open, high, low, close, volume, buy, sell, nf? } ----
async function binanceKlines(pair, interval, limit, opts) {
  const q = `symbol=${pair}&interval=${interval}&limit=${Math.min(1500, limit)}${opts.startTime != null ? `&startTime=${Math.floor(opts.startTime)}` : ""}${opts.endTime != null ? `&endTime=${Math.floor(opts.endTime)}` : ""}`;
  const r = await fetch(`${FAPI}/klines?${q}`);
  if (!r.ok) throw errNo(r.status === 400 ? `Binance không có ${pair}` : `Binance lỗi ${r.status}`, { badSymbol: r.status === 400 });
  return (await r.json()).map((k) => { const volume = +k[5], buy = +k[9]; return { time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume, buy, sell: Math.max(0, volume - buy) }; });
}
async function krakenKlines(pair, interval, limit, opts) {
  const iv = KR_INT[interval];
  if (!iv) throw errNo(`Kraken không có khung ${interval}`, { badSymbol: true });
  const r = await fetch(`${KRAKEN}/OHLC?pair=${pair}&interval=${iv}${opts.startTime != null ? `&since=${Math.floor(opts.startTime / 1000) - 1}` : ""}`);
  if (!r.ok) throw new Error(`Kraken lỗi ${r.status}`);
  const j = await r.json();
  if (j.error?.length) throw errNo(`Kraken: ${j.error[0]}`, { badSymbol: /Unknown asset pair/i.test(j.error[0]) });
  const k = Object.keys(j.result || {}).find((x) => x !== "last");
  let bars = (j.result?.[k] || []).map((a) => { const v = +a[6]; return { time: +a[0], open: +a[1], high: +a[2], low: +a[3], close: +a[4], volume: v, buy: v / 2, sell: v / 2, nf: true }; });
  if (opts.endTime != null) bars = bars.filter((b) => b.time * 1000 <= opts.endTime);
  return opts.startTime != null ? bars.slice(0, limit) : bars.slice(-limit);
}
export function pubKlines(sym, interval, limit = 300, opts = {}) {
  const p = fxPub(sym);
  return p.src === "binance" ? binanceKlines(p.pair, interval, limit, opts) : krakenKlines(p.pair, interval, limit, opts);
}

// ---- Giá + % ----
export async function pubTicker(sym) {
  const p = fxPub(sym);
  if (p.src === "binance") {
    const r = await fetch(`${FAPI}/ticker/24hr?symbol=${p.pair}`);
    if (!r.ok) return null;
    const t = await r.json();
    return { price: +t.lastPrice, chg: +t.priceChangePercent, vol: +t.quoteVolume };
  }
  const m = (await krakenTickers([p.pair]))[p.pair];
  return m ? { price: m.price, chg: m.pct, vol: 0, spread: m.ask - m.bid, ask: m.ask } : null;
}
// Kraken Ticker nhiều cặp 1 lần. Kraken trả khoá lạ (ZEURZUSD) → khớp theo tiền tệ
const krKey = (k) => k.replace(/^X|^Z/, "").replace(/Z(USD|CAD|CHF|JPY|EUR|GBP)$/, "$1");
async function krakenTickers(pairs) {
  const r = await fetch(`${KRAKEN}/Ticker?pair=${pairs.join(",")}`);
  if (!r.ok) throw new Error(`Kraken lỗi ${r.status}`);
  const j = await r.json(), out = {};
  for (const [k, t] of Object.entries(j.result || {})) {
    const want = pairs.find((p) => p === k || p === krKey(k) || k.replace(/[XZ]/g, "") === p.replace(/[XZ]/g, ""));
    if (!want) continue;
    const price = +t.c[0], open = +t.o, bid = +t.b[0], ask = +t.a[0];
    out[want] = { price, open, high: +t.h[1], low: +t.l[1], chg: price - open, pct: open ? ((price - open) / open) * 100 : 0, bid, ask };
  }
  return out;
}

// ---- Danh sách theo dõi: giá công khai cho các mã Forex có nguồn (Binance: 3 giây/lần qua REST gộp 1 lần gọi; Kraken: 10 giây/lần) ----
export function usePubFxQuotes(syms, active) {
  const [q, setQ] = useState({});
  const key = [...new Set(syms)].filter((s) => fxPub(s)).sort().join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!active || !list.length) return undefined;
    let dead = false;
    const bin = list.filter((s) => fxPub(s).src === "binance"), kr = list.filter((s) => fxPub(s).src === "kraken");
    const goBin = async () => {
      if (!bin.length) return;
      try {
        const all = await Promise.all(bin.map((s) => fetch(`${FAPI}/ticker/24hr?symbol=${fxPub(s).pair}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)));
        if (dead) return;
        const snap = {};
        all.forEach((t, i) => { if (t) { const price = +t.lastPrice, open = +t.openPrice; snap[bin[i]] = { price, open, high: +t.highPrice, low: +t.lowPrice, chg: price - open, pct: open ? ((price - open) / open) * 100 : 0, digits: FX_PUBLIC[bin[i]].digits, spread: null, src: "binance" }; } });
        setQ((o) => ({ ...o, ...snap }));
      } catch { /* mạng lỗi → lần sau */ }
    };
    const goKr = async () => {
      if (!kr.length) return;
      try {
        const m = await krakenTickers(kr.map((s) => fxPub(s).pair));
        if (dead) return;
        const snap = {};
        for (const s of kr) { const x = m[fxPub(s).pair]; if (x) snap[s] = { ...x, digits: FX_PUBLIC[s].digits, spread: x.ask - x.bid, src: "kraken" }; }
        setQ((o) => ({ ...o, ...snap }));
      } catch { /* mạng lỗi → lần sau */ }
    };
    goBin(); goKr();
    const t1 = setInterval(() => { if (!document.hidden) goBin(); }, 5000);
    const t2 = setInterval(() => { if (!document.hidden) goKr(); }, 10000);
    return () => { dead = true; clearInterval(t1); clearInterval(t2); };
  }, [key, active]);
  return q;
}

// ---- Nến đang chạy cho mã Kraken (không mở WebSocket — hỏi REST 5 giây/lần, lấy nến cuối) ----
export function useKrakenLive(sym, interval, enabled, onBar) {
  const cb = useRef(onBar); cb.current = onBar;
  useEffect(() => {
    const p = enabled ? fxPub(sym) : null;
    if (!p || p.src !== "kraken" || !KR_INT[interval]) return undefined;
    let dead = false;
    const go = async () => {
      if (document.hidden) return;
      try { const b = await krakenKlines(p.pair, interval, 2, {}); if (!dead && b.length) cb.current(b[b.length - 1]); } catch { /* lần sau */ }
    };
    const t = setInterval(go, 5000);
    return () => { dead = true; clearInterval(t); };
  }, [sym, interval, enabled]);
}
