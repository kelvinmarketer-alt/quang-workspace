// ĂN GÌ, Ở ĐÂU (23/12/2026) — bản đồ cá nhân: quán ăn / cà phê / khách sạn / chỗ chơi đã đi hoặc muốn đi.
// File này chỉ có hàm thuần (đọc link Google Maps, lọc, sắp xếp, chọn hộ) — không đụng mạng, kiểm thử được.
import { fold } from "./text.js";

export const KINDS = { an: { label: "Quán ăn", emoji: "🍜" }, cafe: { label: "Cà phê", emoji: "☕" }, ks: { label: "Khách sạn", emoji: "🏨" }, choi: { label: "Đi chơi", emoji: "🎡" } };
export const KIND_KEYS = Object.keys(KINDS);
export const STATUS = { roi: "Đã đi", muon: "Muốn đi" };

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : null; };
export const validPos = (lat, lng) => lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
export const hasPos = (p) => validPos(p?.lat, p?.lng);
const COORDS = /^\s*(-?\d{1,2}\.\d{2,})\s*,\s*\+?(-?\d{1,3}\.\d{2,})\s*$/;

// Link rút gọn phải hỏi máy chủ mới biết dẫn tới đâu
export const SHORT_HOSTS = ["maps.app.goo.gl", "goo.gl", "g.co", "share.google"];

// Điện thoại hay chép cả cụm "Tên quán\nĐịa chỉ\nhttps://maps.app.goo.gl/…" → tách link và phần chữ kèm theo
export function splitPasted(text) {
  const s = String(text || "").trim();
  const m = s.match(/https?:\/\/[^\s]+/i);
  const url = m ? m[0].replace(/[).,;]+$/, "") : "";
  const lines = (m ? s.slice(0, m.index) : s).split("\n").map((l) => l.trim()).filter(Boolean);
  return { url, name: url ? lines[0] || "" : "", addr: url ? lines.slice(1).join(", ") : "" };
}

export function isShortLink(url) {
  try { return SHORT_HOSTS.includes(new URL(url).hostname.toLowerCase()); } catch { return false; }
}

const decode = (s) => { try { return decodeURIComponent(String(s || "").replace(/\+/g, " ")); } catch { return String(s || "").replace(/\+/g, " "); } };

// Link chép từ điện thoại hay chỉ có mã địa điểm (ftid=0x3135…:0x…), không có toạ độ. Nửa đầu mã thường là ô S2 chứa địa điểm → suy ra vị trí.
// Có địa điểm mang mã không theo quy tắc này (ra tận nước ngoài) → chỉ nhận kết quả nằm trong khung Việt Nam, luôn coi là GẦN ĐÚNG.
const POS_IJ = [[0, 1, 3, 2], [0, 2, 3, 1], [3, 2, 0, 1], [3, 1, 0, 2]], POS_OR = [1, 0, 0, 3];
export function posFromFeatureId(hex) {
  let id; try { id = BigInt(hex); } catch { return null; }
  const face = Number(id >> 61n); if (id <= 0n || face > 5) return null;
  let o = face & 1, i = 0, j = 0;
  for (let k = 0; k < 30; k++) { const pos = Number((id >> BigInt(59 - 2 * k)) & 3n), ij = POS_IJ[o][pos]; i = i * 2 + (ij >> 1); j = j * 2 + (ij & 1); o ^= POS_OR[pos]; }
  const st = (x) => { const s = (x + 0.5) / 2 ** 30; return s >= 0.5 ? (4 * s * s - 1) / 3 : (1 - 4 * (1 - s) ** 2) / 3; };
  const u = st(i), v = st(j), p = [[1, u, v], [-u, 1, v], [-u, -v, 1], [-1, -v, -u], [v, -1, -u], [v, u, -1]][face], deg = 180 / Math.PI;
  const lat = +(Math.atan2(p[2], Math.hypot(p[0], p[1])) * deg).toFixed(7), lng = +(Math.atan2(p[1], p[0]) * deg).toFixed(7);
  return lat > 8 && lat < 23.5 && lng > 102 && lng < 110 ? { lat, lng } : null;
}

// Đọc 1 link Google Maps ĐẦY ĐỦ (hoặc cặp toạ độ) → { name, addr, lat, lng, approx }. Không có gì → các ô rỗng.
// approx = true: toạ độ là tâm khung nhìn (@…), không phải đúng ghim của quán.
export function parseMapUrl(input) {
  const out = { name: "", addr: "", lat: null, lng: null, approx: false };
  const raw = String(input || "").trim();
  const put = (la, ln, approx = false) => { const a = num(la), b = num(ln); if (validPos(a, b) && out.lat == null) { out.lat = a; out.lng = b; out.approx = approx; } };
  const c = raw.match(COORDS);
  if (c) { put(c[1], c[2]); return out; }
  let u; try { u = new URL(raw); } catch { return out; }
  if (!/(^|\.)google(\.[a-z]{2,3}){1,2}$/i.test(u.hostname)) return out;
  const full = u.pathname + u.search;
  const pins = [...full.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)];
  if (pins.length) put(pins.at(-1)[1], pins.at(-1)[2]);
  for (const k of ["q", "query", "ll", "destination"]) {
    const v = u.searchParams.get(k); if (!v) continue;
    const m = v.match(COORDS);
    if (m) put(m[1], m[2]);
    else if (k !== "ll" && !out.name) { const [first, ...rest] = v.split(","); out.name = first.trim(); out.addr = rest.join(",").trim(); }
  }
  const path = u.pathname.match(/\/maps\/(?:search|dir\/)\/?\/?(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/);
  if (path) put(path[1], path[2]);
  const place = u.pathname.match(/\/maps\/place\/([^/@]+)/);
  if (place) { const n = decode(place[1]).trim(); if (n && !/°/.test(n) && !COORDS.test(n)) out.name = n; }
  const at = u.pathname.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (at) put(at[1], at[2], true);
  const fid = decode(full).match(/(?:ftid=|!1s)(0x[0-9a-f]{12,16}):0x/i);
  if (fid && out.lat == null) { const p = posFromFeatureId(fid[1]); if (p) put(p.lat, p.lng, true); }
  return out;
}

// ── Tìm quán theo tên ──
// Khớp theo TỪ, tôn trọng dấu: "Phở Bát Đàn" không nhận nhầm "Phố Bát Đàn", nhưng gõ không dấu (hoặc nguồn ghi không dấu) thì vẫn khớp.
const words = (s) => String(s || "").normalize("NFC").toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const marks = (w) => [...w.normalize("NFD")].sort().join(""); // "hoà" = "hòa"
const sameWord = (a, b) => { const x = fold(a), y = fold(b); return x === y && (a === x || b === y || marks(a) === marks(b)); };
const share = (qs, text) => { const ws = words(text); return qs.filter((w) => ws.some((t) => sameWord(w, t))).length / qs.length; };
const COMMON = new Set(["quan", "tiem", "nha", "hang", "cua"]);
// Từ chỉ món / loại quán: trùng mỗi mấy chữ này thì chưa phải đúng quán
const GENERIC = new Set("ca phe cafe coffee tra pho bun cha mien mi banh com lau nuong oc xoi chao bia nhau bo ga vit de hai san khach hotel homestay ha noi".split(" "));
const OSM_KIND = { cafe: "cafe", hotel: "ks", guest_house: "ks", hostel: "ks", motel: "ks", resort: "ks", apartment: "ks", restaurant: "an", fast_food: "an", food_court: "an", bar: "an", pub: "an", biergarten: "an", ice_cream: "an", bakery: "an", attraction: "choi", museum: "choi", theme_park: "choi", viewpoint: "choi", park: "choi", cinema: "choi", zoo: "choi", mall: "choi" };
export const kindOfOsm = (v) => OSM_KIND[v] || "";

// hits: [{ name, addr, lat, lng, kind }] từ nhiều nguồn → bỏ kết quả lạc đề, bỏ trùng, đúng tên nhất rồi gần nhất lên đầu
export function rankHits(q, hits, near = null) {
  const all = words(q), core = all.filter((w) => !COMMON.has(fold(w))), qs = core.length ? core : all;
  if (!qs.length) return [];
  const own = qs.filter((w) => !GENERIC.has(fold(w))); // phần riêng của tên quán: không trùng chữ nào ở đây là quán khác
  let scored = (hits || []).filter((h) => h?.name && hasPos(h)).map((h) => ({ h, inName: share(qs, h.name), any: share(qs, `${h.name} ${h.addr}`), km: near ? distanceKm(near, h) : 0 }))
    .filter((x) => x.any >= 0.75 && x.inName >= (qs.length <= 2 ? 1 : 0.5) && (!own.length || share(own, `${x.h.name} ${x.h.addr}`) > 0))
    .sort((a, b) => b.any - a.any || !!b.h.kind - !!a.h.kind || (Math.abs(b.inName - a.inName) > 0.3 ? b.inName - a.inName : a.km - b.km));
  // Đã có quán đúng trọn tên → bỏ quán chỉ trùng chữ chung + tên đường ("Cà phê Mộc, 187 Giảng Võ" khi tìm "Cà phê Giảng"); "Quán Phở Thìn, 13 Lò Đúc" vẫn giữ
  if (own.length && scored.some((x) => x.inName === 1)) scored = scored.filter((x) => share(own, x.h.name) > 0);
  const out = [];
  for (const { h, km } of scored) if (!out.some((o) => fold(o.name) === fold(h.name) && distanceKm(o, h) < 0.08)) out.push({ ...h, km: near ? km : null });
  return out.slice(0, 6);
}
export const googleSearchUrl = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
export function isGoogleMapsLink(url) {
  try { const h = new URL(url).hostname.toLowerCase(); return SHORT_HOSTS.includes(h) || /(^|\.)google(\.[a-z]{2,3}){1,2}$/.test(h); } catch { return false; }
}

export function distanceKm(a, b) {
  if (!hasPos(a) || !hasPos(b)) return null;
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export const fmtKm = (km) => (km == null ? "" : km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(km < 10 ? 1 : 0).replace(".", ",")} km`);
export const fmtPrice = (v) => (v > 0 ? (v >= 1e6 ? `${String(+(v / 1e6).toFixed(1)).replace(".", ",")} tr` : `${Math.round(v / 1000)}k`) : "");

export const directionsUrl = (p) => (hasPos(p)
  ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`
  : googleSearchUrl([p.name, p.addr].filter(Boolean).join(" ")));

export const matchedDishes = (p, q) => { const n = fold(q).trim(); return n ? (p.dishes || []).filter((d) => fold(d.name).includes(n)) : []; };

// Giá ghi trên ghim: đang tìm món thì lấy giá món đó, không có thì giá mỗi người
export const pinPrice = (p, q) => matchedDishes(p, q).find((d) => d.price > 0)?.price || p.price || 0;

// f: { q, kind, status, maxPrice, minRating } — gõ tên MÓN cũng ra quán đã ăn món đó
export function filterPlaces(list, f = {}) {
  const n = fold(f.q || "").trim();
  return (list || []).filter((p) => {
    if (f.kind && f.kind !== "all" && p.kind !== f.kind) return false;
    if (f.status && f.status !== "all" && p.status !== f.status) return false;
    if (f.maxPrice && !(p.price > 0 && p.price <= f.maxPrice)) return false;
    if (f.minRating && !((p.rating || 0) >= f.minRating)) return false;
    return !n || fold([p.name, p.addr, p.note, ...(p.dishes || []).map((d) => d.name)].join(" ")).includes(n);
  });
}

// Điểm dùng để xếp: đang tìm 1 món thì lấy sao của MÓN đó, không có thì sao của quán
export const scoreOf = (p, q) => { const d = matchedDishes(p, q).map((x) => x.rating || 0); const best = d.length ? Math.max(...d) : 0; return best || p.rating || 0; };

export function sortPlaces(list, by, { here = null, q = "" } = {}) {
  const out = [...(list || [])];
  const newest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
  if (by === "gan" && here) { const d = (p) => distanceKm(here, p) ?? Infinity; out.sort((a, b) => d(a) - d(b) || newest(a, b)); }
  else if (by === "sao") out.sort((a, b) => scoreOf(b, q) - scoreOf(a, q) || newest(a, b));
  else if (by === "lau") out.sort((a, b) => String(a.lastAt || "").localeCompare(String(b.lastAt || "")) || newest(a, b)); // chưa ghi ngày đi → lên đầu
  else out.sort(newest);
  return out;
}

// "Chọn hộ": quán nhiều sao dễ trúng hơn, mới đi trong 7 ngày thì ít trúng, quán chê (1–2 sao) không gợi ý.
// Biết vị trí (here): chỉ lấy quán trong 10 km nếu có, và càng gần càng dễ trúng. Khách sạn / đi chơi chỉ chọn khi đang lọc đúng loại đó.
export function pickOne(list, { kind = "all", q = "", today = "", rnd = Math.random, not = null, here = null } = {}) {
  let pool = (list || []).filter((p) => (kind === "all" ? p.kind === "an" || p.kind === "cafe" : p.kind === kind));
  const good = pool.filter((p) => { const s = scoreOf(p, q); return !s || s >= 3; }); if (good.length) pool = good;
  const km = (p) => (here ? distanceKm(here, p) : null);
  const near = pool.filter((p) => { const d = km(p); return d != null && d <= 10; }); if (near.length) pool = near;
  if (pool.length > 1 && not) pool = pool.filter((p) => p.id !== not);
  if (!pool.length) return null;
  const weekAgo = today ? new Date(new Date(`${today}T00:00:00Z`).getTime() - 7 * 86400000).toISOString().slice(0, 10) : "";
  const w = pool.map((p) => { const s = scoreOf(p, q) || 3; return (s * s * (weekAgo && p.lastAt > weekAgo ? 0.2 : 1)) / (1 + (km(p) ?? 0) / 3); });
  let r = rnd() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r < 0) return pool[i]; }
  return pool.at(-1);
}
