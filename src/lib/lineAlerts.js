// Cảnh báo theo ĐƯỜNG VẼ (30/12): giá chạm đường ngang / xu hướng / kênh / vùng giá thì máy chủ báo về điện thoại.
// App lưu toạ độ đường vào command.lineAlerts (khoá riêng, tách khỏi priceAlerts: máy chủ bản cũ không hiểu thì bỏ qua,
// không báo nhầm). Máy chủ (qws-bot/cf-monitor/worker.js) tính lại đường đang ở giá nào bằng ĐÚNG công thức lineValueAt này —
// sửa công thức thì sửa cả hai nơi.

export const ALERTABLE = { hline: 1, hray: 1, trend: 1, ray: 1, xline: 1, channel: 1, rect: 1 };
const NAME = { hline: "đường ngang", hray: "tia ngang", trend: "đường xu hướng", ray: "tia", xline: "đường kéo dài", channel: "kênh", rect: "vùng giá" };
const EDGE = { a: "cạnh gốc", b: "cạnh song song", top: "mép trên", bottom: "mép dưới" };
export const lineName = (a) => `${NAME[a.kind] || "đường vẽ"}${a.edge ? ` (${EDGE[a.edge]})` : ""}`;

// Chợ Forex nghỉ: thứ Sáu 22:00 UTC → Chủ nhật 22:00 UTC (48 giờ). Mốc = thứ Sáu 02/01/1970 22:00 UTC.
const WEEK = 604800, OFF = 172800, ANCHOR = 165600;
export function tradingSec(t) {
  const u = t - ANCHOR, w = Math.floor(u / WEEK);
  return t - (w * OFF + Math.min(u - w * WEEK, OFF));
}
// Biểu đồ có bỏ trống cuối tuần không (Forex/CFD): đường vẽ đi theo SỐ NẾN nên phải bỏ cuối tuần khi tính theo giờ
export function weekendGap(candles) {
  const n = candles?.length || 0;
  if (n < 50 || candles[n - 1].time - candles[n - 2].time > 86400) return false;
  return !candles.slice(-400).some((c) => { const d = new Date(c.time * 1000); return d.getUTCDay() === 6; });
}

// Giá của đường tại thời điểm t (giây). log = đường được vẽ trên thang giá log (thẳng theo log giá)
export function lineValueAt(line, t) {
  const { t1, p1, t2, p2, log, wk } = line;
  if (p1 === p2) return p1;
  const x = wk ? tradingSec : (v) => v, span = x(t2) - x(t1);
  if (!span) return p1;
  const k = (x(t) - x(t1)) / span;
  return log && p1 > 0 && p2 > 0 ? Math.exp(Math.log(p1) + k * (Math.log(p2) - Math.log(p1))) : p1 + k * (p2 - p1);
}

// Một hình vẽ → các đường cần canh. Hình không canh được (đường dọc đứng, tia chỉ về quá khứ…) → []
export function linesOf(d, { log = false, wk = false } = {}) {
  if (!d || !ALERTABLE[d.type]) return [];
  const flags = { ...(log ? { log: true } : {}), ...(wk ? { wk: true } : {}) };
  const seg = (a, b, from, edge = "") => ({ edge, line: { t1: a.t, p1: a.price, t2: b.t, p2: b.price, ...(from != null ? { from } : {}), ...flags } });
  const flat = (price, from, edge = "") => seg({ t: from ?? 0, price }, { t: from ?? 0, price }, from, edge);
  if (d.type === "hline") return d.price > 0 ? [flat(d.price, null)] : [];
  if (!d.p1) return [];
  if (d.type === "hray") return [flat(d.p1.price, d.p1.t)];
  if (!d.p2 || d.p1.t === d.p2.t) return [];
  const from = Math.min(d.p1.t, d.p2.t);
  if (d.type === "trend") return [seg(d.p1, d.p2, from)];
  if (d.type === "ray") return d.p2.t > d.p1.t ? [seg(d.p1, d.p2, from)] : [];
  if (d.type === "xline") return [seg(d.p1, d.p2, null)];
  if (d.type === "rect") return [flat(Math.max(d.p1.price, d.p2.price), from, "top"), flat(Math.min(d.p1.price, d.p2.price), from, "bottom")];
  if (!d.p3) return []; // kênh song song: cạnh thứ hai là cạnh gốc dời tới điểm thứ 3
  const base = seg(d.p1, d.p2, from, "a"), at3 = lineValueAt(base.line, d.p3.t);
  const useLog = log && at3 > 0 && d.p3.price > 0;
  const shift = (v) => (useLog ? v * (d.p3.price / at3) : v + (d.p3.price - at3));
  return [base, seg({ t: d.p1.t, price: shift(d.p1.price) }, { t: d.p2.t, price: shift(d.p2.price) }, from, "b")];
}

// Danh sách cảnh báo cho 1 hình: giá đang DƯỚI đường → báo khi lên chạm (≥), đang trên → báo khi xuống chạm (≤)
export function alertsFor(d, { symbol, market, price, now = Date.now(), log, wk, ops = {} }) {
  return linesOf(d, { log, wk }).map(({ edge, line }, i) => {
    const v = lineValueAt(line, Math.max(now / 1000, line.from ?? 0));
    const op = price > 0 ? (price < v ? ">=" : "<=") : ops[edge] || ">=";
    return { id: `la_${now.toString(36)}${i}${Math.random().toString(36).slice(2, 6)}`, symbol, market, op, price: v, kind: d.type, edge, drawId: d.id, line, createdAt: now, firedAt: null };
  }).filter((a) => a.price > 0);
}

const sameLines = (list, next) => list.length === next.length && next.every((n) => list.some((a) => a.edge === n.edge && JSON.stringify(a.line) === JSON.stringify(n.line)));

// Hình vẽ của 1 mã vừa đổi (prev → next): hình bị xoá thì bỏ cảnh báo đang chờ, hình bị kéo đi thì cảnh báo đi theo.
// Trả null = không có gì đổi (đổi màu, độ dày…). Chỉ xoá khi hình CÓ trong prev mà mất ở next — cảnh báo đặt từ máy khác không bị đụng.
export function syncLineAlerts(alerts, prev, next, { symbol, price, now = Date.now() }) {
  const ids = new Set(), add = [];
  for (const old of prev || []) {
    const mine = (alerts || []).filter((a) => a && !a.firedAt && a.drawId === old.id && a.symbol === symbol);
    if (!mine.length) continue;
    const cur = (next || []).find((d) => d.id === old.id);
    if (cur) {
      const flags = { log: !!mine[0].line?.log, wk: !!mine[0].line?.wk };
      if (sameLines(mine, linesOf(cur, flags))) continue;
      add.push(...alertsFor(cur, { symbol, market: mine[0].market, price, now, ...flags, ops: Object.fromEntries(mine.map((a) => [a.edge, a.op])) }));
    }
    ids.add(old.id);
  }
  return ids.size ? { drop: [...ids], add } : null;
}
export const applySync = (list, { drop, add }, symbol) => [...list.filter((a) => a.firedAt || a.symbol !== symbol || !drop.includes(a.drawId)), ...add];
