// 01/12/2026 — trang Thị trường kiểu TradingView: giá 24h cho danh sách theo dõi + danh sách mã để GỢI Ý khi gõ tìm.
// Coin: 1 lần gọi Binance Futures /ticker/24hr (~800 mã, ~70KB nén) = vừa là danh sách gợi ý, vừa là giá ban đầu;
// sau đó WebSocket miniTicker (giá chạy từng giây) cho riêng các mã đang theo dõi. Mã chỉ có trên Spot → hỏi REST 30 giây/lần.
// Forex/CFD: lấy từ cầu nối MT5 (mt5Source.js, 6 giây/lần) — xem useMt5Feed.
import { useEffect, useState } from "react";

const FAPI = "https://fapi.binance.com/fapi/v1";
const SAPI = "https://api.binance.com/api/v3";

const rowOf = (t, src) => {
  const price = +t.lastPrice, open = +t.openPrice;
  return { price, open, high: +t.highPrice, low: +t.lowPrice, chg: price - open, pct: open ? ((price - open) / open) * 100 : 0, qv: +t.quoteVolume, src };
};

// Toàn bộ mã USDT trên Futures (nhớ 60 giây, dùng chung mọi chỗ)
let ALL = null;
export function loadFuturesAll(force = false) {
  if (!force && ALL && Date.now() - ALL.at < 60000) return ALL.p;
  const p = fetch(`${FAPI}/ticker/24hr`).then((r) => { if (!r.ok) throw new Error(`Binance lỗi ${r.status}`); return r.json(); }).then((list) => {
    const m = new Map();
    for (const t of list) if (/USDT$/.test(t.symbol) && +t.lastPrice > 0) m.set(t.symbol.replace(/USDT$/, ""), rowOf(t, "futures"));
    return m;
  });
  ALL = { at: Date.now(), p };
  p.catch(() => { if (ALL?.p === p) ALL = null; });
  return p;
}

// Danh sách mã coin để gợi ý (base, giá, %, khối lượng) — sắp theo khối lượng giao dịch
export function useCoinUniverse(active) {
  const [list, setList] = useState([]);
  useEffect(() => {
    if (!active) return undefined;
    let dead = false;
    loadFuturesAll().then((m) => { if (!dead) setList([...m.entries()].map(([base, r]) => ({ base, ...r })).sort((a, b) => b.qv - a.qv)); }).catch(() => {});
    return () => { dead = true; };
  }, [active]);
  return list;
}

// Giá 24h realtime cho các mã đang theo dõi: { [base]: {price, open, high, low, chg, pct, qv, src} }
export function useCoinQuotes(bases, active) {
  const [q, setQ] = useState({});
  const key = [...new Set(bases)].sort().join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    if (!active || !list.length) return undefined;
    let dead = false, ws = null, retry = null, buf = {};
    const onFut = new Set();
    loadFuturesAll().then((m) => {
      if (dead) return;
      const snap = {};
      for (const b of list) { const r = m.get(b); if (r) { snap[b] = r; onFut.add(b); } }
      setQ((o) => ({ ...o, ...snap }));
    }).catch(() => {});
    const open = () => {
      const st = list.map((b) => `${b.toLowerCase()}usdt@miniTicker`).join("/");
      try { ws = new WebSocket(`wss://fstream.binance.com/market/stream?streams=${st}`); } catch { return; }
      ws.onmessage = (e) => {
        try {
          const d = JSON.parse(e.data)?.data; if (!d?.s) return;
          const price = +d.c, o = +d.o;
          buf[d.s.replace(/USDT$/, "")] = { price, open: o, high: +d.h, low: +d.l, chg: price - o, pct: o ? ((price - o) / o) * 100 : 0, qv: +d.q, src: "futures" };
        } catch { /* bỏ qua tin lỗi */ }
      };
      ws.onclose = () => { if (!dead) retry = setTimeout(open, 5000); };
    };
    open();
    const flush = setInterval(() => { if (Object.keys(buf).length) { const b = buf; buf = {}; setQ((o) => ({ ...o, ...b })); } }, 1000);
    // mã không có trên Futures → Spot REST
    const spot = async () => {
      const miss = list.filter((b) => !onFut.has(b));
      for (const b of miss) {
        try { const r = await fetch(`${SAPI}/ticker/24hr?symbol=${b}USDT`); if (r.ok && !dead) { const t = await r.json(); setQ((o) => ({ ...o, [b]: rowOf(t, "spot") })); } } catch { /* mạng lỗi → lần sau */ }
      }
    };
    const t0 = setTimeout(spot, 1500), t1 = setInterval(() => { if (!document.hidden) spot(); }, 30000);
    return () => { dead = true; clearTimeout(retry); clearTimeout(t0); clearInterval(t1); clearInterval(flush); try { ws?.close(); } catch { /* bỏ qua */ } };
  }, [key, active]);
  return q;
}

// Giá Forex/CFD từ gói giá MT5 (feed.q.q[mã] = { bid, ask, digits, f: { "1d": [t,o,h,l,c,v] } })
export function fxQuote(feedQ, sym) {
  const x = feedQ?.q?.[sym];
  if (!x || !x.bid) return null;
  const d1 = x.f?.["1d"], open = d1?.[1] || null, price = x.bid;
  return { price, open, high: d1?.[2] ?? null, low: d1?.[3] ?? null, chg: open ? price - open : null, pct: open ? ((price - open) / open) * 100 : null, digits: x.digits ?? null, spread: x.spread ?? null, src: "mt5" };
}

// Tên dễ đọc
const COIN_NAMES = { BTC: "Bitcoin", ETH: "Ethereum", BNB: "BNB", SOL: "Solana", XRP: "XRP", ADA: "Cardano", DOGE: "Dogecoin", LTC: "Litecoin", XAU: "Vàng (hợp đồng Binance)", XAUT: "Tether Gold", PAXG: "PAX Gold", TRX: "TRON", LINK: "Chainlink", AVAX: "Avalanche", DOT: "Polkadot", TON: "Toncoin", SUI: "Sui", ARB: "Arbitrum", OP: "Optimism", ATOM: "Cosmos", NEAR: "NEAR", APT: "Aptos", PEPE: "Pepe", SHIB: "Shiba Inu", UNI: "Uniswap", BCH: "Bitcoin Cash", ETC: "Ethereum Classic", FIL: "Filecoin", INJ: "Injective", HYPE: "Hyperliquid" };
const FX_NAMES = { XAUUSD: "Vàng / Đô la Mỹ", XAGUSD: "Bạc / Đô la Mỹ", XTIUSD: "Dầu WTI", XBRUSD: "Dầu Brent", EURUSD: "Euro / Đô la Mỹ", GBPUSD: "Bảng Anh / Đô la Mỹ", USDJPY: "Đô la Mỹ / Yên Nhật", AUDUSD: "Đô la Úc / Đô la Mỹ", USDCAD: "Đô la Mỹ / Đô la Canada", USDCHF: "Đô la Mỹ / Franc Thuỵ Sĩ", NZDUSD: "Đô la NZ / Đô la Mỹ", BTCUSD: "Bitcoin (CFD)", ETHUSD: "Ethereum (CFD)", US500: "Chỉ số S&P 500", USTEC: "Chỉ số Nasdaq 100", US30: "Chỉ số Dow Jones", JP225: "Chỉ số Nikkei 225", US2000: "Chỉ số Russell 2000", DE40: "Chỉ số DAX Đức", UK100: "Chỉ số FTSE 100" };
export const nameOf = (v, sym) => (v === "forex" ? FX_NAMES[sym] || sym : COIN_NAMES[sym] ? `${COIN_NAMES[sym]} / Tether` : `${sym} / Tether`);

// Gợi ý: khớp đầu mã trước, rồi khớp trong mã / tên; mã đang theo dõi lên trước khi cùng mức khớp
export function suggest(qRaw, { coins = [], fx = [], watched = new Set(), limit = 8 }) {
  const q = String(qRaw || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/USDT$/, "");
  if (!q) return [];
  const score = (v, sym) => {
    // Tên: chỉ khớp ĐẦU TỪNG TỪ (gõ "vang" ra Vàng) — không khớp giữa từ: "eth" từng ra XAUT vì tên "Tether Gold"
    const words = (v === "forex" ? FX_NAMES[sym] || "" : COIN_NAMES[sym] || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    const s = sym === q ? 0 : sym.startsWith(q) ? 1 : sym.includes(q) ? 2 : words.some((w) => w.startsWith(q)) ? 3 : 9;
    return s === 9 ? null : s * 2 - (watched.has(`${v}:${sym}`) ? 1 : 0);
  };
  const out = [];
  for (const c of coins) { const s = score("coin", c.base); if (s != null) out.push({ v: "coin", sym: c.base, s, i: out.length, pct: c.pct, price: c.price }); }
  for (const f of fx) { const s = score("forex", f); if (s != null) out.push({ v: "forex", sym: f, s, i: out.length }); }
  return out.sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit);
}
