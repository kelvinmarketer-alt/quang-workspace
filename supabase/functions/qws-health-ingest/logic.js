// Đọc dữ liệu Phím tắt iPhone gửi lên (24/12/2026). Thuần tính toán, không gọi mạng — kiểm ở tests/healthIngest.test.js.
// Mỗi loại số gửi thành các chuỗi "mỗi dòng một mẫu", dòng thứ i của các chuỗi cùng loại thuộc cùng một mẫu.
export const TOKEN_RE = /^[A-Za-z0-9_-]{32,64}$/;
const H = 3600000, VN = 7 * H;
export const vnDay = (ms) => new Date(ms + VN).toISOString().slice(0, 10);

export function lines(v) {
  if (v == null) return [];
  const a = (Array.isArray(v) ? v : String(v).split(/\r?\n/)).map((x) => String(x).trim());
  while (a.length && !a[a.length - 1]) a.pop();
  return a;
}

// "1.234,5" (tiếng Việt) và "1,234.5" (tiếng Anh) đều đọc được; số bước luôn là số nguyên nên bỏ hết dấu.
export function num(s, integer) {
  let t = String(s ?? "").replace(/[^\d.,-]/g, "");
  if (!t) return NaN;
  if (integer) t = t.replace(/[.,]/g, "");
  else if (t.includes(".") && t.includes(",")) t = t.lastIndexOf(",") > t.lastIndexOf(".") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
  else t = t.replace(",", ".");
  return Number(t);
}

const zip = (body, prefix) => {
  const v = lines(body[prefix + "_value"]), s = lines(body[prefix + "_start"]), e = lines(body[prefix + "_end"]), src = lines(body[prefix + "_source"]), unit = lines(body[prefix + "_unit"]);
  return v.map((x, i) => ({ v: x, s: Date.parse(s[i] || ""), e: Date.parse(e[i] || ""), src: src[i] || "", unit: unit[i] || "" }));
};

export function stageOf(label) {
  const t = String(label).toLowerCase();
  if (/awake|thức|tỉnh/.test(t)) return "awake";
  if (/in ?bed|giường/.test(t)) return "bed";
  if (/deep|sâu/.test(t)) return "deep";
  if (/rem|mơ/.test(t)) return "rem";
  return "light";
}

// Gộp các khoảng thời gian chồng nhau → tổng số phút (không đếm trùng)
function unionMin(list) {
  let total = 0, end = -Infinity;
  for (const x of [...list].sort((a, b) => a.s - b.s)) {
    if (x.e <= end) continue;
    total += x.e - Math.max(x.s, end);
    end = x.e;
  }
  return Math.round(total / 60000);
}

// Ngủ trưa: giấc bắt đầu 9h–19h (giờ VN) và ngắn hơn 3 tiếng → không tính là một đêm (app cũng dùng hàm này).
export const isNap = (start, min) => { const h = new Date(start + VN).getUTCHours(); return min < 180 && h >= 9 && h < 19; };
export const dropNaps = (vit) => Object.fromEntries(Object.entries(vit || {}).map(([k, v]) => {
  if (!v?.sleep?.start || !isNap(v.sleep.start, v.sleep.min)) return [k, v];
  const { sleep, ...rest } = v;
  return [k, rest];
}));

// Các đoạn cách nhau không quá 1 tiếng là cùng một giấc; bỏ giấc ngủ trưa
function withoutNaps(list) {
  const spells = [];
  for (const x of [...list].sort((a, b) => a.s - b.s)) {
    const last = spells.at(-1);
    if (last && x.s - last.end <= H) { last.list.push(x); last.end = Math.max(last.end, x.e); }
    else spells.push({ start: x.s, end: x.e, list: [x] });
  }
  return spells.filter((p) => !isNap(p.start, unionMin(p.list))).flatMap((p) => p.list);
}

const groupBy = (list, key) =>list.reduce((m, x) => { const k = key(x); (m.get(k) || m.set(k, []).get(k)).push(x); return m; }, new Map());

// Số cộng dồn: iPhone và vòng cùng đếm một quãng → cộng riêng từng nguồn rồi lấy nguồn lớn nhất, không cộng chồng.
function dailySum(rows, value) {
  const out = new Map();
  const ok = rows.map((r) => ({ ...r, n: value(r) })).filter((r) => isFinite(r.s) && isFinite(r.n) && r.n >= 0);
  for (const [day, list] of groupBy(ok, (r) => vnDay(r.s))) out.set(day, Math.max(...[...groupBy(list, (r) => r.src).values()].map((l) => l.reduce((a, r) => a + r.n, 0))));
  return out;
}

const toKm = (r) => { const n = num(r.v), u = r.unit.toLowerCase(); if (u === "m") return n / 1000; if (u === "mi") return n * 1.609344; return n; };

export function parseIngest(body, now = Date.now()) {
  const days = {};
  const at = (k) => (days[k] ||= {});
  const hr = zip(body, "hr").map((r) => ({ s: r.s, n: num(r.v) })).filter((r) => isFinite(r.s) && r.n >= 25 && r.n <= 250);
  for (const [day, list] of groupBy(hr, (r) => vnDay(r.s))) {
    const v = list.map((r) => r.n);
    at(day).hr = { n: v.length, min: Math.round(Math.min(...v)), avg: Math.round(v.reduce((a, b) => a + b, 0) / v.length), max: Math.round(Math.max(...v)) };
  }

  // Giấc ngủ: đoạn kết thúc sau 18 giờ tính cho đêm của ngày hôm sau
  const sleep = zip(body, "sleep").map((r) => ({ ...r, st: stageOf(r.v) })).filter((r) => isFinite(r.s) && isFinite(r.e) && r.e > r.s && r.e - r.s < 20 * H);
  for (const [day, list] of groupBy(sleep, (r) => vnDay(r.e + 6 * H))) {
    const asleepOf = (l) => l.filter((r) => r.st !== "awake" && r.st !== "bed");
    const best = [...groupBy(list, (r) => r.src).values()].sort((a, b) => unionMin(asleepOf(b)) - unionMin(asleepOf(a)))[0]; // chỉ lấy 1 nguồn (vòng ghi đủ hơn iPhone)
    const asleep = withoutNaps(asleepOf(best));
    const min = unionMin(asleep);
    if (!min) continue;
    const start = Math.min(...asleep.map((r) => r.s)), end = Math.max(...asleep.map((r) => r.e));
    const s = { min, deep: unionMin(asleep.filter((r) => r.st === "deep")), rem: unionMin(asleep.filter((r) => r.st === "rem")), awake: unionMin(best.filter((r) => r.st === "awake" && r.s >= start && r.e <= end)), start, end };
    const inSleep = hr.filter((h) => asleep.some((r) => h.s >= r.s && h.s <= r.e));
    if (inSleep.length) s.hr = Math.round(inSleep.reduce((a, h) => a + h.n, 0) / inSleep.length);
    at(day).sleep = s;
  }

  for (const [day, n] of dailySum(zip(body, "steps"), (r) => num(r.v, true))) if (n > 0 && n <= 100000) at(day).steps = Math.round(n);
  for (const [day, n] of dailySum(zip(body, "dist"), toKm)) if (n > 0 && n <= 300) at(day).km = Math.round(n * 100) / 100;
  for (const [day, n] of dailySum(zip(body, "kcal"), (r) => num(r.v))) if (n > 0 && n <= 20000) at(day).kcal = Math.round(n);

  // chỉ nhận vài ngày gần đây (Phím tắt gửi 2 ngày) — ngày lạ là do đọc sai ngày
  const lo = vnDay(now - 4 * 24 * H), hi = vnDay(now + 24 * H);
  for (const k of Object.keys(days)) if (k < lo || k > hi || !Object.keys(days[k]).length) delete days[k];
  return days;
}

// Ngày cũ nhất trong mỗi lần gửi thường chỉ còn một phần (cửa sổ 48 giờ) → không để số bé hơn đè số đủ đã lưu.
export function mergeVit(old, neu, now = Date.now()) {
  old = dropNaps({ d: old }).d; // giấc trưa lỡ lưu thành giấc đêm từ trước thì bỏ
  const out = { ...(old || {}), ...neu, at: now };
  for (const f of ["steps", "km", "kcal"]) if (old?.[f] != null) out[f] = Math.max(old[f], neu[f] ?? 0);
  if (old?.hr && neu.hr) out.hr = { ...(neu.hr.n >= old.hr.n ? neu.hr : old.hr), min: Math.min(old.hr.min, neu.hr.min), max: Math.max(old.hr.max, neu.hr.max) };
  if (old?.sleep && neu.sleep && old.sleep.min > neu.sleep.min) out.sleep = old.sleep;
  return out;
}

const vi = (n) => Number(n).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
// Câu trả lời hiện thành thông báo trên iPhone
export function summaryText(days) {
  const keys = Object.keys(days).sort();
  if (!keys.length) return "Đã kết nối nhưng chưa đọc được số nào. Mở app Sức khoẻ xem có dữ liệu chưa.";
  const last = (f) => { const k = [...keys].reverse().find((x) => days[x][f] != null); return k ? days[k][f] : null; };
  const s = last("sleep"), h = last("hr"), st = last("steps"), km = last("km"), kc = last("kcal");
  return "Đã nhận: " + [s && `ngủ ${Math.floor(s.min / 60)} giờ ${s.min % 60} phút`, h && `nhịp tim ${h.min}–${h.max}`, st && `${vi(st)} bước`, km && `${vi(km)} km`, kc && `${vi(kc)} kcal`].filter(Boolean).join(" · ");
}

// Giữ vài dòng đầu của lần gửi gần nhất để chỉnh bộ đọc khi iPhone gửi dạng lạ (chỉ chủ tài khoản đọc được)
export function rawSample(body, now = Date.now()) {
  const out = { at: now, count: {}, head: {} };
  for (const [k, v] of Object.entries(body || {})) {
    if (k === "key") continue;
    const l = lines(v);
    out.count[k] = l.length;
    out.head[k] = l.slice(0, 8).map((x) => x.slice(0, 80));
  }
  return out;
}
