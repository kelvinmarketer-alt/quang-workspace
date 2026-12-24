// CHỈ TIÊU THEO KÊNH của thương hiệu (sếp chốt 07/10/2026): kênh → chỉ tiêu số lượng (việc / tháng) + chỉ tiêu hiệu quả (đo tự động từ nguồn số).
// Dùng chung cho trang thương hiệu (sửa được) và link khách (chỉ xem). Thêm chỉ số mới: thêm 1 dòng vào KPIS.
export const CHANNELS = [
  { k: "web", l: "Website & SEO", kinds: ["gsc", "ga4"] },
  { k: "ads", l: "Quảng cáo", kinds: ["fb_ads", "gads"] },
  { k: "page", l: "Fanpage & mạng xã hội", kinds: ["fb_page", "ig"] },
  { k: "video", l: "YouTube / video", kinds: ["yt"] },
  { k: "msg", l: "Tin nhắn & chăm sóc khách", kinds: ["pancake"] },
  { k: "sale", l: "Bán hàng", kinds: [] },
  { k: "other", l: "Việc khác", kinds: [] },
];
// Nhãn 2 loại click Google: khác nguồn, không cộng, không dùng thay nhau (02/11/2026 báo cáo VTY ghi nhầm). Dùng chung web + runner/reportmetrics.mjs (kiểm báo cáo)
export const LABEL_SEO = "Click Google tìm kiếm (SEO)", LABEL_ADS = "Click Google Ads";
export const chOf = (k) => CHANNELS.find((c) => c.k === k) || CHANNELS.at(-1);

const S = (rows, k) => rows.reduce((s, r) => s + (+r[k] || 0), 0);
const D = (a, b) => (b ? a / b : null);
import { res, fmtN as nf } from "./format.js";
const spend = (R) => S(R.fb_ads, "spend") + S(R.gads, "cost");

// f: định dạng · dir: gte = càng cao càng tốt, lte = càng thấp càng tốt · add: cộng dồn theo ngày (tính được tiến độ trong tháng) · pct: nhập chỉ tiêu theo %
export const KPIS = {
  "gsc.clicks": { ch: "web", l: LABEL_SEO, f: "num", dir: "gte", add: 1, v: (R) => S(R.gsc, "clicks"), need: "gsc" },
  "gsc.impressions": { ch: "web", l: "Hiển thị trên Google", f: "num", dir: "gte", add: 1, v: (R) => S(R.gsc, "impressions"), need: "gsc" },
  "gsc.position": { ch: "web", l: "Vị trí TB trên Google", f: "pos", dir: "lte", v: (R) => D(R.gsc.reduce((s, x) => s + (+x.position || 0) * (+x.impressions || 0), 0), S(R.gsc, "impressions")), need: "gsc" },
  "ga4.sessions": { ch: "web", l: "Lượt truy cập web", f: "num", dir: "gte", add: 1, v: (R) => S(R.ga4, "sessions"), need: "ga4" },
  "ga4.newUsers": { ch: "web", l: "Người dùng mới vào web", f: "num", dir: "gte", add: 1, v: (R) => S(R.ga4, "newUsers"), need: "ga4" },
  "ga4.keyEvents": { ch: "web", l: "Chuyển đổi trên web (gọi, Zalo, form…)", f: "num", dir: "gte", add: 1, v: (R) => S(R.ga4, "keyEvents"), need: "ga4" },
  "ga4.engagementRate": { ch: "web", l: "Tỉ lệ tương tác web", f: "pct", pct: 1, dir: "gte", v: (R) => D(R.ga4.reduce((s, x) => s + (+x.engagementRate || 0) * (+x.sessions || 0), 0), S(R.ga4, "sessions")), need: "ga4" },
  "ads.spend": { ch: "ads", l: "Ngân sách quảng cáo (tối đa)", f: "money", dir: "lte", add: 1, v: spend, need: ["fb_ads", "gads"] },
  "ads.results": { ch: "ads", l: "Kết quả quảng cáo (tin nhắn, khách để lại thông tin, đơn, chuyển đổi)", f: "num", dir: "gte", add: 1, v: (R) => R.fb_ads.reduce((s, m) => s + res(m), 0) + S(R.gads, "conversions"), need: ["fb_ads", "gads"] },
  "ads.cpr": { ch: "ads", l: "Chi phí / kết quả quảng cáo", f: "money", dir: "lte", v: (R) => D(spend(R), R.fb_ads.reduce((s, m) => s + res(m), 0) + S(R.gads, "conversions")), need: ["fb_ads", "gads"] },
  "fb.messages": { ch: "ads", l: "Tin nhắn mới từ quảng cáo Facebook", f: "num", dir: "gte", add: 1, v: (R) => S(R.fb_ads, "messages"), need: "fb_ads" },
  "fb.ctr": { ch: "ads", l: "CTR quảng cáo Facebook", f: "pct", pct: 1, dir: "gte", v: (R) => D(S(R.fb_ads, "link_clicks"), S(R.fb_ads, "impressions")), need: "fb_ads" },
  "fb.cpm": { ch: "ads", l: "Giá 1.000 hiển thị Facebook", f: "money", dir: "lte", v: (R) => D(S(R.fb_ads, "spend") * 1000, S(R.fb_ads, "impressions")), need: "fb_ads" },
  "fb.reach": { ch: "ads", l: "Lượt hiển thị quảng cáo (nhận diện)", f: "num", dir: "gte", add: 1, v: (R) => S(R.fb_ads, "impressions") + S(R.gads, "impressions"), need: ["fb_ads", "gads"] },
  "gads.conversions": { ch: "ads", l: "Chuyển đổi Google Ads", f: "num", dir: "gte", add: 1, v: (R) => S(R.gads, "conversions"), need: "gads" },
  "gads.cpa": { ch: "ads", l: "Chi phí / chuyển đổi Google Ads", f: "money", dir: "lte", v: (R) => D(S(R.gads, "cost"), S(R.gads, "conversions")), need: "gads" },
  "page.media_views": { ch: "page", l: "Lượt xem nội dung fanpage", f: "num", dir: "gte", add: 1, v: (R) => S(R.fb_page, "media_views"), need: "fb_page" },
  "page.engagements": { ch: "page", l: "Tương tác bài viết", f: "num", dir: "gte", add: 1, v: (R) => S(R.fb_page, "engagements"), need: "fb_page" },
  "page.new_follows": { ch: "page", l: "Người theo dõi mới", f: "num", dir: "gte", add: 1, v: (R) => S(R.fb_page, "new_follows"), need: "fb_page" },
  "page.er": { ch: "page", l: "Tỉ lệ tương tác / tiếp cận", f: "pct", pct: 1, dir: "gte", v: (R) => D(S(R.fb_page, "engagements"), S(R.fb_page, "media_reach")), need: "fb_page" },
  "ig.reach": { ch: "page", l: "Tiếp cận Instagram", f: "num", dir: "gte", add: 1, v: (R) => S(R.ig, "reach"), need: "ig" },
  "ig.new_followers": { ch: "page", l: "Người theo dõi mới Instagram", f: "num", dir: "gte", add: 1, v: (R) => S(R.ig, "new_followers"), need: "ig" },
  "yt.views": { ch: "video", l: "Lượt xem YouTube", f: "num", dir: "gte", add: 1, v: (R) => S(R.yt, "views"), need: "yt" },
  "yt.subs": { ch: "video", l: "Người đăng ký mới (ròng)", f: "num", dir: "gte", add: 1, v: (R) => S(R.yt, "subscribersGained") - S(R.yt, "subscribersLost"), need: "yt" },
  "yt.hours": { ch: "video", l: "Giờ xem YouTube", f: "num", dir: "gte", add: 1, v: (R) => S(R.yt, "estimatedMinutesWatched") / 60, need: "yt" },
  "pc.new_customers": { ch: "msg", l: "Khách nhắn tin mới", f: "num", dir: "gte", add: 1, v: (R) => S(R.pancake, "new_customers"), need: "pancake" },
  "pc.phones": { ch: "msg", l: "Khách để lại SĐT", f: "num", dir: "gte", add: 1, v: (R) => S(R.pancake, "phones"), need: "pancake" },
  "pc.phone_rate": { ch: "msg", l: "Tỉ lệ khách để lại SĐT", f: "pct", pct: 1, dir: "gte", v: (R) => D(S(R.pancake, "phones"), S(R.pancake, "new_customers")), need: "pancake" },
  "sale.leads": { ch: "sale", l: "Khách tiềm năng (SĐT)", f: "num", dir: "gte", add: 1, v: (R) => S(R.sales, "leads"), need: "sales" },
  "sale.customers": { ch: "sale", l: "Khách mua", f: "num", dir: "gte", add: 1, v: (R) => S(R.sales, "customers"), need: "sales" },
  "sale.revenue": { ch: "sale", l: "Doanh thu", f: "money", dir: "gte", add: 1, v: (R) => S(R.sales, "revenue"), need: "sales" },
  "sale.rate": { ch: "sale", l: "Tỉ lệ chốt (khách mua / tiềm năng)", f: "pct", pct: 1, dir: "gte", v: (R) => D(S(R.sales, "customers"), S(R.sales, "leads")), need: "sales" },
  "sale.cpl": { ch: "sale", l: "Chi phí quảng cáo / khách tiềm năng", f: "money", dir: "lte", v: (R) => D(spend(R), S(R.sales, "leads")), need: "sales" },
};

// Gom số theo ngày của kỳ [from, to]: { gsc:[m], ga4:[m], …, sales:[m] }
export function rowsIn(client, sales, from, to) {
  const R = { gsc: [], ga4: [], fb_ads: [], gads: [], fb_page: [], ig: [], yt: [], pancake: [], sales: [] };
  for (const x of client?.metrics || []) if (x.date >= from && x.date <= to && R[x.kind]) R[x.kind].push(x.m);
  for (const x of sales || []) if (x.date >= from && x.date <= to) R.sales.push(x.m);
  return R;
}
export function hasSource(client, sales, need) {
  const kinds = new Set((client?.sources || []).map((s) => s.kind));
  if ((sales || []).length) kinds.add("sales");
  return [].concat(need || []).some((k) => kinds.has(k));
}

export function fmtKpi(key, v) {
  const k = KPIS[key]; if (v == null || !isFinite(v)) return "—";
  return k?.f === "money" ? `${nf(v)} đ` : k?.f === "pct" ? `${nf(v * 100, 2)}%` : k?.f === "pos" ? nf(v, 1) : nf(v, v < 10 ? 1 : 0);
}
export const fmtTarget = (key, t) => (KPIS[key]?.pct ? `${nf(t, 2)}%` : fmtKpi(key, +t));

// Tháng: { from, to, days, elapsed (số ngày đã qua, tháng hiện tại), cur }
// CHU KỲ THÁNG của thương hiệu (sếp chốt 14/10/2026 — Divi chạy 15 → 14 tháng sau): cd = ngày bắt đầu (1 = tháng lịch, tối đa 28).
// ym = tháng chứa ngày bắt đầu chu kỳ; vd cd 15, ym 2026-10 → 15/10 – 14/11/2026. Lưu ở office_brands.report_opts.cycle_day.
const ymShift = (ym, n) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
export const cycleDayOf = (brand) => Math.min(28, Math.max(1, +brand?.report_opts?.cycle_day || 1));
// Chu kỳ đang chạy thật: chưa tới ngày bắt đầu thì vẫn là chu kỳ trước. Trước đây 2 ngày cuối đã nhảy sang chu kỳ sau: khách thấy chỉ tiêu về 0, "Hôm nay" trống, việc trễ biến mất
export const cycleYm = (today, cd = 1) => (cd > 1 && +today.slice(8, 10) < cd ? ymShift(today.slice(0, 7), -1) : today.slice(0, 7));
// Chu kỳ xa nhất được xem trước: máy đã điền sẵn chu kỳ mới khi còn ≤ 2 ngày (runner/checklist.mjs), vd 14/10 đã xem được 15/10 – 14/11
export const planYm = (today, cd = 1) => (cd > 1 && +today.slice(8, 10) < cd - 2 ? ymShift(today.slice(0, 7), -1) : today.slice(0, 7));
// Mức chỉ tiêu của 1 chu kỳ đã qua: máy chủ giữ mức cũ ở target_history (K = chu kỳ cuối còn dùng mức đó), đổi mức không làm đổi kết quả các tháng trước (SQL 45)
export function targetFor(cat, ym) {
  const h = cat?.target_history;
  const k = h && Object.keys(h).filter((x) => x >= ym).sort()[0];
  return k ? +h[k] : cat?.target;
}
// Chỉ tiêu của đúng chu kỳ đang xem: bỏ chỉ tiêu tạo sau chu kỳ đó (tránh báo "Không đạt" cho thứ chưa từng đặt), mức lấy theo chu kỳ đó
export const catsOfCycle = (cats, M) => (cats || []).filter((c) => !c.created_at || new Date(new Date(c.created_at).getTime() + 7 * 3600_000).toISOString().slice(0, 10) <= M.end).map((c) => ({ ...c, target: targetFor(c, M.ym) }));
export function monthInfo(ym, today, cd = 1) {
  const [y, m] = ym.split("-").map(Number);
  cd = Math.min(28, Math.max(1, +cd || 1));
  if (cd === 1) {
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const from = `${ym}-01`, to = `${ym}-${String(days).padStart(2, "0")}`;
    const cur = today >= from && today <= to;
    return { ym, from, to: cur ? today : to, end: to, days, elapsed: cur ? +today.slice(8, 10) : days, cur, label: `Tháng ${m}/${y}` };
  }
  const from = `${ym}-${String(cd).padStart(2, "0")}`, end = new Date(Date.UTC(y, m, cd - 1)).toISOString().slice(0, 10);
  const dn = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000) + 1, days = dn(from, end), cur = today >= from && today <= end;
  const dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
  return { ym, from, to: cur ? today : end, end, days, elapsed: cur ? dn(from, today) : days, cur, label: `${dm(from)} – ${dm(end)}/${end.slice(0, 4)}` };
}

// Điểm 1 mảng của thương hiệu = 50 + mức tăng trung bình; mỗi chỉ số chỉ được tính tối đa ±50% để 1 số nhỏ tăng đột biến không kéo cả mảng (trước đây theo dõi mới từ 2 lên 10 là +400%, cả mảng thành 100)
export const pillarScore = (xs) => { const v = xs.filter((x) => x != null && isFinite(x)).map((x) => Math.max(-0.5, Math.min(0.5, x))); return v.length ? Math.round(50 + (v.reduce((s, x) => s + x, 0) / v.length) * 100) : null; };

// VIỆC TRONG 1 CHU KỲ (dùng chung mọi màn: Dự án, Checklist, Kế hoạch, Báo cáo): chỉ việc từ ngày đầu tới ngày cuối chu kỳ, bỏ việc huỷ.
// Trễ hạn = chưa xong và hạn từ hôm qua trở về trước (việc của hôm nay chưa tính trễ).
export const isLate = (i, today) => !!i.date && i.date < today && i.status !== "hoan_thanh" && i.status !== "huy";
export function cycleWork(items, M, today) {
  const l = (items || []).filter((i) => i.date && i.date >= M.from && i.date <= M.end && i.status !== "huy");
  return { items: l, done: l.filter((i) => i.status === "hoan_thanh"), late: l.filter((i) => isLate(i, today)) };
}
// Khách chỉ thấy chỉ tiêu đã duyệt và việc thuộc các chỉ tiêu đó (link khách trả cats không có cờ approved = đã lọc sẵn ở máy chủ)
export function approvedOnly(cats, items) {
  const c = (cats || []).filter((x) => x.approved !== false), ids = new Set(c.map((x) => x.id));
  return { cats: c, items: (items || []).filter((i) => ids.has(i.cat_id)) };
}

// Chấm 1 chỉ tiêu hiệu quả trong tháng → { actual, pace, ratio (0..1 cho thanh), st:[nhãn, màu], ok }
export function evalMetric(cat, R, M) {
  const k = KPIS[cat.metric]; if (!k) return { st: ["Chỉ số không còn", "bg-slate-100 text-slate-500"] };
  const actual = k.v(R), t = k.pct ? (+cat.target || 0) / 100 : +cat.target || 0;
  if (actual == null || !isFinite(actual)) return { actual: null, st: ["Chưa có số", "bg-slate-100 text-slate-500"] };
  const pace = k.add && M.cur && M.elapsed < M.days ? (actual / Math.max(1, M.elapsed)) * M.days : null;
  if (!t) return { actual, pace, ratio: 0, st: ["Chưa đặt chỉ tiêu", "bg-slate-100 text-slate-500"] };
  const dir = cat.dir || k.dir;
  if (dir === "gte") {
    const ratio = Math.min(1, actual / t);
    if (actual >= t) return { actual, pace, ratio, ok: true, st: ["Đạt", "bg-emerald-100 text-emerald-700"] };
    if (pace != null) return pace >= t ? { actual, pace, ratio, ok: true, st: ["Đúng tiến độ", "bg-sky-100 text-sky-700"] } : { actual, pace, ratio, st: ["Chậm tiến độ", "bg-amber-100 text-amber-800"] };
    return { actual, pace, ratio, st: [M.cur ? "Chưa đạt" : "Không đạt", "bg-rose-100 text-rose-700"] };
  }
  // lte: chi phí / ngân sách — thấp hơn là tốt
  if (k.add) { // ngân sách tối đa
    const ratio = Math.min(1, actual / t);
    if (actual > t) return { actual, pace, ratio: 1, st: ["Vượt mức", "bg-rose-100 text-rose-700"] };
    if (pace != null && pace > t * 1.02) return { actual, pace, ratio, st: ["Có thể vượt", "bg-amber-100 text-amber-800"] };
    return { actual, pace, ratio, ok: true, st: ["Trong mức", "bg-emerald-100 text-emerald-700"] };
  }
  const ratio = Math.min(1, t / actual);
  // 24/12: chi phí/KQ chấm CÙNG BẬC với trang Quảng cáo (lib/adsDiagnose: ≤110% mốc còn đạt, ≤150% hơi cao)
  if (k.f === "money" && actual > t) return actual <= t * 1.1 ? { actual, pace, ratio, ok: true, st: ["Sát mức", "bg-emerald-100 text-emerald-700"] } : actual <= t * 1.5 ? { actual, pace, ratio, st: ["Hơi cao", "bg-amber-100 text-amber-800"] } : { actual, pace, ratio, st: ["Cao hơn mức", "bg-rose-100 text-rose-700"] };
  return actual <= t ? { actual, pace, ratio: 1, ok: true, st: ["Đạt", "bg-emerald-100 text-emerald-700"] } : actual <= t * 1.2 ? { actual, pace, ratio, st: ["Hơi cao", "bg-amber-100 text-amber-800"] } : { actual, pace, ratio, st: ["Cao hơn mức", "bg-rose-100 text-rose-700"] };
}

// Bộ chỉ tiêu AI đề xuất (sếp chốt 10/10/2026): chỉ kênh đã có nguồn số; chỉ tiêu hiệu quả = trung bình 3 tháng gần nhất +12% (chi phí −5%).
// Trả về approved: false → hiện "Chờ sếp duyệt", chưa lên link khách cho tới khi sếp bấm Duyệt.
const QTY = { web: [["Bài viết chuẩn SEO", 8], ["Tối ưu / cập nhật bài cũ", 4]], ads: [["Mẫu quảng cáo mới (ảnh / video)", 6], ["Báo cáo & tối ưu quảng cáo", 4]], page: [["Bài đăng fanpage", 20], ["Video ngắn / Reels", 8]], video: [["Video YouTube", 4]], msg: [["Kịch bản / mẫu trả lời khách", 2]], sale: [] };
const MET = { web: ["gsc.clicks", "ga4.sessions", "ga4.keyEvents"], ads: ["ads.results", "ads.cpr", "ads.spend"], page: ["page.media_views", "page.new_follows"], video: ["yt.views", "yt.subs"], msg: ["pc.new_customers", "pc.phone_rate"], sale: ["sale.leads", "sale.customers", "sale.revenue", "sale.rate"] };
export const UPLIFT = 0.12;
// Giá trị trung bình / tháng của 1 chỉ số trong 3 tháng đủ gần nhất (bỏ tháng không có số)
export function avg3(key, client, sales, today) {
  const k = KPIS[key], vals = [];
  let ym = today.slice(0, 7);
  for (let i = 0; i < 3; i++) {
    const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - 1); ym = d.toISOString().slice(0, 7);
    const M = monthInfo(ym, today), v = k.v(rowsIn(client, sales, M.from, M.end));
    if (v != null && isFinite(v) && v > 0) vals.push(v);
  }
  return vals.length ? { v: vals.reduce((a, b) => a + b, 0) / vals.length, n: vals.length } : null;
}
export function proposeTarget(key, client, sales, today) {
  const k = KPIS[key], a = avg3(key, client, sales, today);
  if (!a) return { target: 0, note: "Chưa đủ số 3 tháng — sếp tự đặt" };
  let t = k.dir === "gte" ? a.v * (1 + UPLIFT) : a.v * 0.95;
  const r = (x, u) => Math.round(x / u) * u; // làm tròn vừa đủ: tiền theo nghìn đồng, số đếm giữ 2–3 chữ số có nghĩa
  t = k.pct ? Math.round(t * 1000) / 10 : k.f === "pos" ? Math.round(t * 10) / 10 : k.f === "money" ? (t >= 100000 ? r(t, 1000) : r(t, 100)) : t >= 10000 ? r(t, 100) : t >= 1000 ? r(t, 10) : Math.round(t);
  return { target: t, note: `AI đề xuất: TB ${a.n} tháng ${fmtKpi(key, a.v)} ${k.dir === "gte" ? `+${UPLIFT * 100}%` : "−5%"}` };
}
export function templateCats(client, sales, today) {
  const out = [];
  let sort = 0;
  for (const ch of CHANNELS) {
    const mets = (MET[ch.k] || []).filter((key) => hasSource(client, sales, KPIS[key].need));
    const has = mets.length > 0 || (ch.k === "web" || ch.k === "page") && !(client?.sources || []).length;
    if (!has) continue;
    for (const [name, target] of QTY[ch.k] || []) out.push({ channel: ch.k, kind: "qty", metric: null, dir: "gte", name, target, sort: sort++, approved: false, note: "AI đề xuất (số việc chuẩn / tháng)" }); // đủ cột như dòng chỉ số: chèn hàng loạt thiếu cột → gửi null, vỡ ràng buộc not null
    for (const key of mets) {
      const k = KPIS[key], p = proposeTarget(key, client, sales, today);
      if (!p.target) continue; // chưa có số 3 tháng → không đề xuất mức 0 (sếp tự thêm khi cần)
      out.push({ channel: ch.k, kind: "metric", metric: key, dir: k.dir, name: k.l, target: p.target, note: p.note, sort: sort++, approved: false });
    }
  }
  return out;
}
