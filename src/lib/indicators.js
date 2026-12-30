// Bộ chỉ báo thông dụng (30/12, sếp: "cần đủ 10 điểm") — hàm thuần, tính trên chuỗi nến, chỉnh được tham số.
// Mỗi chỉ báo: calc(nến, tham số) → { <đường>: [số | null] } cùng độ dài nến. null = chưa đủ dữ liệu (biểu đồ để trống).
// pane=false vẽ đè lên nến; pane=true vẽ ở tầng phụ. RSI / MACD vẫn bật bằng prefs.rsi / prefs.macd như trước.

const nil = (n) => new Array(n).fill(null);
const col = (c, k) => c.map((x) => x[k]);
const num = (v) => (v == null || !isFinite(v) ? null : v);
const zip = (a, b, f) => a.map((x, i) => (x == null || b[i] == null ? null : num(f(x, b[i], i))));
const map = (a, f) => a.map((x, i) => (x == null ? null : num(f(x, i))));

// Cửa sổ p giá trị liên tiếp đều có số → f(mảng, từ, đến)
function roll(a, p, f) {
  const out = nil(a.length);
  let run = 0;
  for (let i = 0; i < a.length; i++) {
    run = a[i] == null ? 0 : run + 1;
    if (run >= p) out[i] = num(f(a, i - p + 1, i));
  }
  return out;
}
export const sma = (a, p) => roll(a, p, (v, s, e) => { let t = 0; for (let i = s; i <= e; i++) t += v[i]; return t / p; });
export const sum = (a, p) => roll(a, p, (v, s, e) => { let t = 0; for (let i = s; i <= e; i++) t += v[i]; return t; });
export const highest = (a, p) => roll(a, p, (v, s, e) => { let m = -Infinity; for (let i = s; i <= e; i++) if (v[i] > m) m = v[i]; return m; });
export const lowest = (a, p) => roll(a, p, (v, s, e) => { let m = Infinity; for (let i = s; i <= e; i++) if (v[i] < m) m = v[i]; return m; });
export const wma = (a, p) => roll(a, p, (v, s) => { let t = 0; for (let k = 0; k < p; k++) t += v[s + k] * (k + 1); return t / ((p * (p + 1)) / 2); });
export const stdev = (a, p) => roll(a, p, (v, s, e) => { let m = 0; for (let i = s; i <= e; i++) m += v[i]; m /= p; let q = 0; for (let i = s; i <= e; i++) q += (v[i] - m) ** 2; return Math.sqrt(q / p); });
// Trung bình luỹ tiến: mồi bằng SMA của p giá trị đầu, rồi y = y + k·(x − y)
function smooth(a, p, k) {
  const out = nil(a.length);
  let y = null, seed = 0, n = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    if (x == null) continue;
    if (y == null) { seed += x; n++; if (n === p) { y = seed / p; out[i] = y; } continue; }
    y += k * (x - y); out[i] = y;
  }
  return out;
}
export const ema = (a, p) => smooth(a, p, 2 / (p + 1));
export const rma = (a, p) => smooth(a, p, 1 / p);

const typical = (c) => c.map((x) => (x.high + x.low + x.close) / 3);
const change = (a, n = 1) => a.map((x, i) => (i < n || x == null || a[i - n] == null ? null : x - a[i - n]));
const trueRange = (c) => c.map((x, i) => (i === 0 ? x.high - x.low : Math.max(x.high - x.low, Math.abs(x.high - c[i - 1].close), Math.abs(x.low - c[i - 1].close))));
const atrOf = (c, p) => rma(trueRange(c), p);
const hma = (a, p) => wma(zip(wma(a, Math.max(1, Math.round(p / 2))), wma(a, p), (x, y) => 2 * x - y), Math.max(1, Math.round(Math.sqrt(p))));
const rsiOf = (a, p) => {
  const d = change(a), up = rma(map(d, (x) => Math.max(0, x)), p), dn = rma(map(d, (x) => Math.max(0, -x)), p);
  return zip(up, dn, (u, v) => (v === 0 ? 100 : 100 - 100 / (1 + u / v)));
};
const stochOf = (src, hi, lo, p) => { const H = highest(hi, p), L = lowest(lo, p); return src.map((x, i) => (x == null || H[i] == null || L[i] == null ? null : H[i] === L[i] ? 50 : ((x - L[i]) / (H[i] - L[i])) * 100)); };
const clv = (x) => (x.high === x.low ? 0 : (2 * x.close - x.low - x.high) / (x.high - x.low));
const cum = (a) => { let t = 0; return a.map((x) => (t += x || 0)); };
// Ngày theo UTC (giống cách Binance cắt nến ngày) — VWAP và điểm xoay đặt lại theo mốc này
const dayOf = (t) => Math.floor(t / 86400);

function vwapDay(c) {
  const out = nil(c.length);
  let d = null, pv = 0, v = 0;
  for (let i = 0; i < c.length; i++) {
    if (dayOf(c[i].time) !== d) { d = dayOf(c[i].time); pv = 0; v = 0; }
    pv += ((c[i].high + c[i].low + c[i].close) / 3) * (c[i].volume || 0); v += c[i].volume || 0;
    out[i] = v ? pv / v : null;
  }
  return out;
}
// Điểm xoay cổ điển: tính từ cao / thấp / đóng của NGÀY trước, vẽ ngang suốt ngày hôm sau
function pivotsDay(c) {
  const keys = ["p", "r1", "s1", "r2", "s2", "r3", "s3"], out = Object.fromEntries(keys.map((k) => [k, nil(c.length)]));
  let d = null, cur = null, prev = null;
  for (let i = 0; i < c.length; i++) {
    const x = c[i];
    if (dayOf(x.time) !== d) { prev = cur; d = dayOf(x.time); cur = { h: x.high, l: x.low, c: x.close }; }
    else { cur.h = Math.max(cur.h, x.high); cur.l = Math.min(cur.l, x.low); cur.c = x.close; }
    if (!prev) continue;
    const P = (prev.h + prev.l + prev.c) / 3, R = prev.h - prev.l;
    out.p[i] = P; out.r1[i] = 2 * P - prev.l; out.s1[i] = 2 * P - prev.h; out.r2[i] = P + R; out.s2[i] = P - R; out.r3[i] = prev.h + 2 * (P - prev.l); out.s3[i] = prev.l - 2 * (prev.h - P);
  }
  return out;
}
function superTrend(c, p, m) {
  const a = atrOf(c, p), up = nil(c.length), down = nil(c.length);
  let U = null, L = null, dir = 1;
  for (let i = 0; i < c.length; i++) {
    if (a[i] == null) continue;
    const mid = (c[i].high + c[i].low) / 2, bu = mid + m * a[i], bl = mid - m * a[i], pc = i ? c[i - 1].close : c[i].close;
    U = U == null || bu < U || pc > U ? bu : U;
    L = L == null || bl > L || pc < L ? bl : L;
    if (dir === 1 && c[i].close < L) dir = -1; else if (dir === -1 && c[i].close > U) dir = 1;
    if (dir === 1) up[i] = L; else down[i] = U;
  }
  return { up, down };
}
function psar(c, step, max) {
  const out = nil(c.length);
  if (c.length < 3) return out;
  let long = c[1].close >= c[0].close, sar = long ? c[0].low : c[0].high, ep = long ? c[0].high : c[0].low, af = step;
  for (let i = 1; i < c.length; i++) {
    sar += af * (ep - sar);
    const a = c[i - 1], b = c[Math.max(0, i - 2)];
    sar = long ? Math.min(sar, a.low, b.low) : Math.max(sar, a.high, b.high);
    if (long ? c[i].low < sar : c[i].high > sar) { long = !long; sar = ep; ep = long ? c[i].high : c[i].low; af = step; }
    else if (long ? c[i].high > ep : c[i].low < ep) { ep = long ? c[i].high : c[i].low; af = Math.min(max, af + step); }
    out[i] = sar;
  }
  return out;
}
function adxOf(c, p) {
  const pdm = c.map((x, i) => { if (!i) return null; const u = x.high - c[i - 1].high, d = c[i - 1].low - x.low; return u > d && u > 0 ? u : 0; });
  const mdm = c.map((x, i) => { if (!i) return null; const u = x.high - c[i - 1].high, d = c[i - 1].low - x.low; return d > u && d > 0 ? d : 0; });
  const tr = rma(trueRange(c).map((v, i) => (i ? v : null)), p);
  const pdi = zip(rma(pdm, p), tr, (a, b) => (b ? (100 * a) / b : 0)), mdi = zip(rma(mdm, p), tr, (a, b) => (b ? (100 * a) / b : 0));
  return { adx: rma(zip(pdi, mdi, (a, b) => (a + b ? (100 * Math.abs(a - b)) / (a + b) : 0)), p), pdi, mdi };
}
function aroonOf(c, p) {
  const up = nil(c.length), down = nil(c.length);
  for (let i = p; i < c.length; i++) {
    let hi = i - p, lo = i - p;
    for (let j = i - p; j <= i; j++) { if (c[j].high >= c[hi].high) hi = j; if (c[j].low <= c[lo].low) lo = j; }
    up[i] = (100 * (p - (i - hi))) / p; down[i] = (100 * (p - (i - lo))) / p;
  }
  return { up, down };
}
const mid = (c, p) => zip(highest(col(c, "high"), p), lowest(col(c, "low"), p), (h, l) => (h + l) / 2);

// Màu mặc định xoay vòng khi thêm nhiều đường cùng loại
export const IND_COLORS = ["#38bdf8", "#f59e0b", "#a78bfa", "#34d399", "#fb7185", "#facc15", "#22d3ee", "#f472b6"];
const P = (k, label, def, min = 1, max = 500, step = 1) => ({ k, label, def, min, max, step });
const LEN = (def) => P("n", "Số nến", def, 1, 500);
const one = (k = "v", extra = {}) => [{ k, ...extra }];
const ma = (id, name, note, def, fn) => ({ id, name, note, group: "Đường trung bình", pane: false, params: [LEN(def)], lines: one(), calc: (c, p) => ({ v: fn(c, p.n) }) });

export const INDICATORS = [
  ma("sma", "SMA", "Trung bình đơn giản", 20, (c, n) => sma(col(c, "close"), n)),
  ma("ema", "EMA", "Trung bình luỹ thừa", 20, (c, n) => ema(col(c, "close"), n)),
  ma("wma", "WMA", "Trung bình có trọng số", 20, (c, n) => wma(col(c, "close"), n)),
  ma("hma", "HMA", "Trung bình Hull, bám giá nhanh", 21, (c, n) => hma(col(c, "close"), n)),
  ma("vwma", "VWMA", "Trung bình theo khối lượng", 20, (c, n) => zip(sum(c.map((x) => x.close * x.volume), n), sum(col(c, "volume"), n), (a, b) => (b ? a / b : null))),
  ma("rma", "SMMA", "Trung bình làm mượt (Wilder)", 14, (c, n) => rma(col(c, "close"), n)),
  ma("dema", "DEMA", "EMA kép, giảm trễ", 20, (c, n) => { const a = ema(col(c, "close"), n); return zip(a, ema(a, n), (x, y) => 2 * x - y); }),
  ma("tema", "TEMA", "EMA ba lớp", 20, (c, n) => { const a = ema(col(c, "close"), n), b = ema(a, n), d = ema(b, n); return a.map((x, i) => (d[i] == null ? null : 3 * x - 3 * b[i] + d[i])); }),
  ma("lsma", "LSMA", "Đường hồi quy trượt", 25, (c, n) => roll(col(c, "close"), n, (v, s) => { let sx = 0, sy = 0, sxy = 0, sxx = 0; for (let k = 0; k < n; k++) { sx += k; sy += v[s + k]; sxy += k * v[s + k]; sxx += k * k; } const m = (n * sxy - sx * sy) / (n * sxx - sx * sx || 1); return (sy - m * sx) / n + m * (n - 1); })),
  { id: "vwap", name: "VWAP", note: "Giá trung bình theo khối lượng trong ngày", group: "Đường trung bình", pane: false, params: [], lines: one(), calc: (c) => ({ v: vwapDay(c) }) },

  { id: "bb", name: "Bollinger Bands", note: "Dải lệch chuẩn quanh trung bình", group: "Kênh và xu hướng", pane: false, params: [LEN(20), P("m", "Độ lệch", 2, 0.1, 10, 0.1)],
    lines: [{ k: "up" }, { k: "mid", dash: 2 }, { k: "low" }], calc: (c, p) => { const cl = col(c, "close"), m = sma(cl, p.n), s = stdev(cl, p.n); return { up: zip(m, s, (a, b) => a + p.m * b), mid: m, low: zip(m, s, (a, b) => a - p.m * b) }; } },
  { id: "kc", name: "Keltner", note: "Kênh theo biến động ATR", group: "Kênh và xu hướng", pane: false, params: [LEN(20), P("m", "Hệ số ATR", 2, 0.1, 10, 0.1)],
    lines: [{ k: "up" }, { k: "mid", dash: 2 }, { k: "low" }], calc: (c, p) => { const m = ema(col(c, "close"), p.n), a = atrOf(c, p.n); return { up: zip(m, a, (x, y) => x + p.m * y), mid: m, low: zip(m, a, (x, y) => x - p.m * y) }; } },
  { id: "dc", name: "Donchian", note: "Đỉnh đáy cao nhất / thấp nhất N nến", group: "Kênh và xu hướng", pane: false, params: [LEN(20)],
    lines: [{ k: "up" }, { k: "mid", dash: 2 }, { k: "low" }], calc: (c, p) => ({ up: highest(col(c, "high"), p.n), mid: mid(c, p.n), low: lowest(col(c, "low"), p.n) }) },
  { id: "env", name: "Envelope", note: "Dải phần trăm quanh trung bình", group: "Kênh và xu hướng", pane: false, params: [LEN(20), P("m", "Lệch %", 2.5, 0.1, 50, 0.1)],
    lines: [{ k: "up" }, { k: "mid", dash: 2 }, { k: "low" }], calc: (c, p) => { const m = sma(col(c, "close"), p.n); return { up: map(m, (x) => x * (1 + p.m / 100)), mid: m, low: map(m, (x) => x * (1 - p.m / 100)) }; } },
  { id: "st", name: "Supertrend", note: "Đường bám xu hướng theo ATR", group: "Kênh và xu hướng", pane: false, params: [LEN(10), P("m", "Hệ số ATR", 3, 0.5, 20, 0.5)],
    lines: [{ k: "up", color: "#10b981", w: 2 }, { k: "down", color: "#f43f5e", w: 2 }], calc: (c, p) => superTrend(c, p.n, p.m) },
  { id: "psar", name: "Parabolic SAR", note: "Chấm đảo chiều theo xu hướng", group: "Kênh và xu hướng", pane: false, params: [P("s", "Bước", 0.02, 0.001, 0.5, 0.001), P("m", "Tối đa", 0.2, 0.01, 1, 0.01)],
    lines: one("v", { dots: true }), calc: (c, p) => ({ v: psar(c, p.s, p.m) }) },
  // Ichimoku: mây vẽ trước 26 nến (shift dương = đẩy sang tương lai), đường trễ lùi 26 nến
  { id: "ichi", name: "Ichimoku", note: "Mây Ichimoku", group: "Kênh và xu hướng", pane: false, params: [P("a", "Chuyển đổi", 9), P("b", "Cơ sở", 26), P("c", "Mây B", 52), P("d", "Dịch", 26)],
    lines: [{ k: "tenkan", color: "#38bdf8" }, { k: "kijun", color: "#fb7185" }, { k: "spanA", color: "#34d399", shift: "d" }, { k: "spanB", color: "#f59e0b", shift: "d" }, { k: "chikou", color: "#a78bfa", shift: "-d" }],
    calc: (c, p) => { const tenkan = mid(c, p.a), kijun = mid(c, p.b); return { tenkan, kijun, spanA: zip(tenkan, kijun, (x, y) => (x + y) / 2), spanB: mid(c, p.c), chikou: col(c, "close") }; } },
  { id: "pivot", name: "Điểm xoay (Pivot)", note: "Mốc P, R, S từ ngày hôm trước · khung dưới 1 ngày", group: "Kênh và xu hướng", pane: false, params: [],
    lines: [{ k: "p", color: "#94a3b8" }, { k: "r1", color: "#fb7185" }, { k: "s1", color: "#34d399" }, { k: "r2", color: "#fb7185", dash: 2 }, { k: "s2", color: "#34d399", dash: 2 }, { k: "r3", color: "#fb7185", dash: 1 }, { k: "s3", color: "#34d399", dash: 1 }].map((l) => ({ ...l, step: true })), calc: (c) => pivotsDay(c) },

  { id: "stoch", name: "Stochastic", note: "Vị trí giá trong biên độ N nến", group: "Dao động", pane: true, params: [LEN(14), P("k", "Làm mượt %K", 3), P("d", "%D", 3)],
    lines: [{ k: "k" }, { k: "d", color: "#f59e0b" }], levels: [80, 20], calc: (c, p) => { const k = sma(stochOf(col(c, "close"), col(c, "high"), col(c, "low"), p.n), p.k); return { k, d: sma(k, p.d) }; } },
  { id: "stochrsi", name: "Stochastic RSI", note: "Stochastic tính trên RSI", group: "Dao động", pane: true, params: [LEN(14), P("k", "%K", 3), P("d", "%D", 3)],
    lines: [{ k: "k" }, { k: "d", color: "#f59e0b" }], levels: [80, 20], calc: (c, p) => { const r = rsiOf(col(c, "close"), p.n), k = sma(stochOf(r, r, r, p.n), p.k); return { k, d: sma(k, p.d) }; } },
  { id: "cci", name: "CCI", note: "Lệch khỏi giá điển hình", group: "Dao động", pane: true, params: [LEN(20)], lines: one(), levels: [100, -100],
    calc: (c, p) => { const tp = typical(c), m = sma(tp, p.n); return { v: tp.map((x, i) => { if (m[i] == null) return null; let d = 0; for (let j = i - p.n + 1; j <= i; j++) d += Math.abs(tp[j] - m[i]); d /= p.n; return d ? (x - m[i]) / (0.015 * d) : 0; }) }; } },
  { id: "willr", name: "Williams %R", note: "Quá mua / quá bán", group: "Dao động", pane: true, params: [LEN(14)], lines: one(), levels: [-20, -80],
    calc: (c, p) => ({ v: map(stochOf(col(c, "close"), col(c, "high"), col(c, "low"), p.n), (x) => x - 100) }) },
  { id: "roc", name: "ROC", note: "Phần trăm thay đổi sau N nến", group: "Dao động", pane: true, params: [LEN(9)], lines: one(), levels: [0],
    calc: (c, p) => { const cl = col(c, "close"); return { v: cl.map((x, i) => (i < p.n || !cl[i - p.n] ? null : ((x - cl[i - p.n]) / cl[i - p.n]) * 100)) }; } },
  { id: "mom", priceUnit: true, name: "Momentum", note: "Chênh giá sau N nến", group: "Dao động", pane: true, params: [LEN(10)], lines: one(), levels: [0], calc: (c, p) => ({ v: change(col(c, "close"), p.n) }) },
  { id: "ao", priceUnit: true, name: "Awesome Oscillator", note: "SMA 5 trừ SMA 34 của giá giữa", group: "Dao động", pane: true, params: [], lines: one("v", { hist: true }), levels: [0],
    calc: (c) => { const m = c.map((x) => (x.high + x.low) / 2); return { v: zip(sma(m, 5), sma(m, 34), (a, b) => a - b) }; } },
  { id: "tsi", name: "TSI", note: "Chỉ số sức mạnh thật", group: "Dao động", pane: true, params: [P("a", "Dài", 25), P("b", "Ngắn", 13), P("s", "Tín hiệu", 13)], lines: [{ k: "v" }, { k: "s", color: "#f59e0b" }], levels: [0],
    calc: (c, p) => { const d = change(col(c, "close")), v = zip(ema(ema(d, p.a), p.b), ema(ema(map(d, Math.abs), p.a), p.b), (a, b) => (b ? (100 * a) / b : 0)); return { v, s: ema(v, p.s) }; } },
  { id: "ppo", name: "PPO", note: "MACD tính theo phần trăm", group: "Dao động", pane: true, params: [P("a", "Nhanh", 12), P("b", "Chậm", 26), P("s", "Tín hiệu", 9)], lines: [{ k: "h", hist: true }, { k: "v" }, { k: "s", color: "#f59e0b" }], levels: [0],
    calc: (c, p) => { const cl = col(c, "close"), v = zip(ema(cl, p.a), ema(cl, p.b), (a, b) => (b ? (100 * (a - b)) / b : 0)), s = ema(v, p.s); return { v, s, h: zip(v, s, (a, b) => a - b) }; } },
  { id: "uo", name: "Ultimate Oscillator", note: "Dao động gộp 3 chu kỳ", group: "Dao động", pane: true, params: [P("a", "Ngắn", 7), P("b", "Vừa", 14), P("c", "Dài", 28)], lines: one(), levels: [70, 30],
    calc: (c, p) => { const bp = c.map((x, i) => (i ? x.close - Math.min(x.low, c[i - 1].close) : null)), tr = trueRange(c).map((v, i) => (i ? v : null)); const avg = (n) => zip(sum(bp, n), sum(tr, n), (a, b) => (b ? a / b : 0)); const A = avg(p.a), B = avg(p.b), C = avg(p.c); return { v: C.map((x, i) => (x == null || A[i] == null || B[i] == null ? null : (100 * (4 * A[i] + 2 * B[i] + x)) / 7)) }; } },
  { id: "cmo", name: "CMO", note: "Động lượng Chande", group: "Dao động", pane: true, params: [LEN(14)], lines: one(), levels: [50, -50],
    calc: (c, p) => { const d = change(col(c, "close")), u = sum(map(d, (x) => Math.max(0, x)), p.n), v = sum(map(d, (x) => Math.max(0, -x)), p.n); return { v: zip(u, v, (a, b) => (a + b ? (100 * (a - b)) / (a + b) : 0)) }; } },
  { id: "trix", name: "TRIX", note: "Độ dốc EMA ba lớp", group: "Dao động", pane: true, params: [LEN(18)], lines: one(), levels: [0],
    calc: (c, p) => { const e = ema(ema(ema(col(c, "close"), p.n), p.n), p.n); return { v: e.map((x, i) => (x == null || !e[i - 1] ? null : ((x - e[i - 1]) / e[i - 1]) * 10000)) }; } },
  { id: "dpo", name: "DPO", note: "Giá đã khử xu hướng", group: "Dao động", pane: true, params: [LEN(21)], lines: one(), levels: [0],
    calc: (c, p) => { const cl = col(c, "close"), m = sma(cl, p.n), k = Math.floor(p.n / 2) + 1; return { v: cl.map((x, i) => (m[i - k] == null ? null : x - m[i - k])) }; } },

  { id: "adx", name: "ADX / DMI", note: "Độ mạnh xu hướng", group: "Xu hướng (tầng phụ)", pane: true, params: [LEN(14)], lines: [{ k: "adx", color: "#f59e0b", w: 2 }, { k: "pdi", color: "#10b981" }, { k: "mdi", color: "#f43f5e" }], levels: [25], calc: (c, p) => adxOf(c, p.n) },
  { id: "aroon", name: "Aroon", note: "Thời gian kể từ đỉnh / đáy", group: "Xu hướng (tầng phụ)", pane: true, params: [LEN(14)], lines: [{ k: "up", color: "#10b981" }, { k: "down", color: "#f43f5e" }], calc: (c, p) => aroonOf(c, p.n) },
  { id: "vortex", name: "Vortex", note: "VI+ và VI−", group: "Xu hướng (tầng phụ)", pane: true, params: [LEN(14)], lines: [{ k: "p", color: "#10b981" }, { k: "m", color: "#f43f5e" }],
    calc: (c, p) => { const tr = sum(trueRange(c).map((v, i) => (i ? v : null)), p.n); return { p: zip(sum(c.map((x, i) => (i ? Math.abs(x.high - c[i - 1].low) : null)), p.n), tr, (a, b) => (b ? a / b : 0)), m: zip(sum(c.map((x, i) => (i ? Math.abs(x.low - c[i - 1].high) : null)), p.n), tr, (a, b) => (b ? a / b : 0)) }; } },

  { id: "atr", priceUnit: true, name: "ATR", note: "Biên độ dao động trung bình", group: "Biến động", pane: true, params: [LEN(14)], lines: one(), calc: (c, p) => ({ v: atrOf(c, p.n) }) },
  { id: "bbp", name: "Bollinger %B", note: "Giá nằm đâu trong dải", group: "Biến động", pane: true, params: [LEN(20), P("m", "Độ lệch", 2, 0.1, 10, 0.1)], lines: one(), levels: [1, 0],
    calc: (c, p) => { const cl = col(c, "close"), m = sma(cl, p.n), s = stdev(cl, p.n); return { v: cl.map((x, i) => (m[i] == null || !s[i] ? null : (x - (m[i] - p.m * s[i])) / (2 * p.m * s[i]))) }; } },
  { id: "bbw", name: "Bollinger Width", note: "Độ rộng dải (nén / bung)", group: "Biến động", pane: true, params: [LEN(20), P("m", "Độ lệch", 2, 0.1, 10, 0.1)], lines: one(),
    calc: (c, p) => { const cl = col(c, "close"); return { v: zip(stdev(cl, p.n), sma(cl, p.n), (s, m) => (m ? (2 * p.m * s) / m : null)) }; } },
  { id: "hv", name: "Biến động lịch sử", note: "Độ lệch chuẩn lợi suất, % mỗi nến", group: "Biến động", pane: true, params: [LEN(20)], lines: one(),
    calc: (c, p) => { const cl = col(c, "close"), r = cl.map((x, i) => (i && cl[i - 1] > 0 && x > 0 ? Math.log(x / cl[i - 1]) : null)); return { v: map(stdev(r, p.n), (x) => x * 100) }; } },

  { id: "volma", name: "Khối lượng + TB", note: "Cột khối lượng và đường trung bình", group: "Khối lượng", pane: true, params: [LEN(20)], lines: [{ k: "vol", hist: true, color: "#64748b" }, { k: "ma", color: "#f59e0b" }],
    calc: (c, p) => ({ vol: col(c, "volume"), ma: sma(col(c, "volume"), p.n) }) },
  { id: "obv", name: "OBV", note: "Khối lượng cộng dồn theo chiều giá", group: "Khối lượng", pane: true, params: [], lines: one(),
    calc: (c) => ({ v: cum(c.map((x, i) => (!i ? 0 : x.close > c[i - 1].close ? x.volume : x.close < c[i - 1].close ? -x.volume : 0))) }) },
  { id: "ad", name: "A/D", note: "Tích luỹ / phân phối", group: "Khối lượng", pane: true, params: [], lines: one(), calc: (c) => ({ v: cum(c.map((x) => clv(x) * x.volume)) }) },
  { id: "cmf", name: "CMF", note: "Dòng tiền Chaikin", group: "Khối lượng", pane: true, params: [LEN(20)], lines: one(), levels: [0],
    calc: (c, p) => ({ v: zip(sum(c.map((x) => clv(x) * x.volume), p.n), sum(col(c, "volume"), p.n), (a, b) => (b ? a / b : 0)) }) },
  { id: "mfi", name: "MFI", note: "RSI có tính khối lượng", group: "Khối lượng", pane: true, params: [LEN(14)], lines: one(), levels: [80, 20],
    calc: (c, p) => { const tp = typical(c), up = sum(tp.map((x, i) => (!i ? null : x > tp[i - 1] ? x * c[i].volume : 0)), p.n), dn = sum(tp.map((x, i) => (!i ? null : x < tp[i - 1] ? x * c[i].volume : 0)), p.n); return { v: zip(up, dn, (a, b) => (b ? 100 - 100 / (1 + a / b) : 100)) }; } },
  { id: "efi", name: "Force Index", note: "Lực giá nhân khối lượng", group: "Khối lượng", pane: true, params: [LEN(13)], lines: one(), levels: [0],
    calc: (c, p) => ({ v: ema(c.map((x, i) => (i ? (x.close - c[i - 1].close) * x.volume : null)), p.n) }) },
];
export const IND = Object.fromEntries(INDICATORS.map((d) => [d.id, d]));

// Danh sách đang bật (lưu trong prefs.ind): [{ u, id, p, color }] — bỏ mục lạ / tham số sai, tối đa 12
export const MAX_IND = 12;
const clamp = (v, def, a, b) => { const n = Number(v); return isFinite(n) && v !== "" && v != null ? Math.min(b, Math.max(a, n)) : def; };
export function cleanInd(list) {
  return (Array.isArray(list) ? list : []).filter((x) => x && IND[x.id]).slice(0, MAX_IND).map((x, i) => ({
    u: String(x.u || `${x.id}-${i}`), id: x.id, color: typeof x.color === "string" ? x.color : IND_COLORS[i % IND_COLORS.length],
    p: Object.fromEntries(IND[x.id].params.map((q) => [q.k, clamp(x.p?.[q.k], q.def, q.min, q.max)])),
  }));
}
export function addInd(list, id) {
  const cur = cleanInd(list);
  if (!IND[id] || cur.length >= MAX_IND) return cur;
  const used = new Set(cur.map((x) => x.color));
  return cleanInd([...cur, { u: `${id}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, id, color: IND_COLORS.find((c) => !used.has(c)) || IND_COLORS[cur.length % IND_COLORS.length], p: {} }]);
}
export const indLabel = (x) => { const d = IND[x.id]; if (!d) return ""; const v = d.params.map((q) => String(x.p?.[q.k] ?? q.def).replace(".", ",")); return v.length ? `${d.name} ${v.join(" · ")}` : d.name; };
// Độ dịch thời gian (số nến) của 1 đường: Ichimoku đẩy mây tới trước / đường trễ lùi lại
export const shiftOf = (line, p) => (line.shift === "d" ? p.d : line.shift === "-d" ? -p.d : 0);
