// 24/12/2026: phần dùng chung của tab "Bot Forex" (CoinMT5.jsx, ForexBoard.jsx, ForexResults.jsx)
export const V_NAME = { XAUUSD: "Vàng", XAGUSD: "Bạc", XTIUSD: "Dầu", USDJPY: "Yên Nhật", US500: "S&P 500", USTEC: "Nasdaq", DE40: "DAX Đức", BTCUSD: "Bitcoin", ETHUSD: "Ethereum", JP225: "Nikkei", US2000: "Russell" };
export const isQws = (x) => x.slot >= 0;
export const isKTrade = (x) => !isQws(x) && /^K /.test(x.name || "");

// Giờ lệnh cầu nối gửi lên (t, t_in, t_out) là GIỜ MÁY CHỦ IC Markets (New York + 7 giờ) ghi dưới dạng mốc thời gian, không phải UTC
// → hiện muộn 2 giờ (3 giờ khi Mỹ đổi giờ mùa hè) và lệch nến trên biểu đồ (nến đã là UTC). Đổi về UTC ở app, cùng công thức với to_utc của bridge/mt5_market.py.
const H = 3600000;
const sunday = (y, m, n) => { const d = new Date(Date.UTC(y, m, 1)).getUTCDay(); return 1 + ((7 - d) % 7) + (n - 1) * 7; };
export function srvOffsetH(utc) { // giờ máy chủ − UTC
  const y = new Date(utc).getUTCFullYear();
  return utc >= Date.UTC(y, 2, sunday(y, 2, 2), 7) && utc < Date.UTC(y, 10, sunday(y, 10, 1), 6) ? 3 : 2;
}
export const srvToUtc = (t) => { if (!t) return t; const ms = t < 1e12 ? t * 1000 : t; return ms - srvOffsetH(ms - 2 * H) * H; };
export const utcStatus = (st) => (st ? { ...st, positions: (st.positions || []).map((p) => ({ ...p, t: srvToUtc(p.t) })), orders: (st.orders || []).map((o) => ({ ...o, t: srvToUtc(o.t) })) } : st);
export const utcHistory = (h) => (h ? { ...h, trades: (h.trades || []).map((x) => ({ ...x, t_in: srvToUtc(x.t_in), t_out: srvToUtc(x.t_out) })) } : h); // h.equity vốn đã là UTC

// Ghi chú đóng lệnh của MT5 ("[sl 3598.84]") → tiếng Việt
export const howVi = (how, pnl) => (/\bsl\b/i.test(how || "") ? (pnl > 0 ? "Cắt lỗ đã dời, khoá lời" : "Chạm cắt lỗ") : /\btp\b/i.test(how || "") ? "Chạm chốt lời" : how || "Bot đóng theo luật");

// Lệnh MT5 (đã đổi giờ) → dạng lệnh chung của app (thống kê liveStats.js, biểu đồ LiveProChart.jsx)
export const toTrade = (x) => ({
  id: String(x.id), coin: x.sym, side: x.side, setup: x.name || "", entry: x.open, exit: x.exit, sl: x.sl ?? null, qty: x.vol, riskUsd: x.risk ?? null, pnl: x.pnl ?? null,
  r: x.R ?? (x.risk ? x.pnl / x.risk : null), entryAt: x.t_in, exitAt: x.closed ? x.t_out : null, status: x.closed ? "done" : "part", how: x.how || "", partial: !!x.partial, slot: x.slot,
});
export const toOpen = (p) => ({ id: String(p.ticket), coin: p.sym, side: p.side, setup: p.name || "", entry: p.open, sl: p.sl, curSl: p.sl, tp: p.tp, entryAt: p.t, exitAt: null, status: "open", r: null });
export const toPending = (o) => ({ id: String(o.ticket), coin: o.sym, side: o.side, setup: o.name || "", lim: o.price, sl: o.sl, tp: o.tp, signalAt: o.t });
