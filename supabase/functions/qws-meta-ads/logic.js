// 03/12: LOGIC THUẦN của qws-meta-ads (chỉ số, gom chiến dịch, dựng bộ số 1 tài khoản, Graph batch, phạm vi dự án)
// tách khỏi index.ts để kiểm thử tự động (vitest — tests/metaAdsLogic.test.js). JS thuần, không gọi mạng / DB.
// index.ts import file này (Deno đọc được .js) → khi deploy tay nhớ gửi KÈM file này.

export const MSG = "onsite_conversion.messaging_conversation_started_7d";
export const BASE_FIELDS = "spend,impressions,reach,frequency,cpm,ctr,cpc,clicks,actions,action_values,video_thruplay_watched_actions";
export const PURCHASE = ["purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase", "omni_purchase"];
// Tiền tệ "offset 1" của Meta (ngân sách trả về số nguyên, không phải xu) — còn lại chia 100
export const ZERO_DEC = new Set(["VND", "JPY", "KRW", "IDR", "CLP", "COP", "CRC", "HUF", "ISK", "PYG", "TWD"]);

export const num = (v) => Number(v) || 0;
export function act(row, type) {
  const a = (row?.actions || []).find((x) => x.action_type === type);
  return a ? num(a.value) : 0;
}
// giá trị khác 0 đầu tiên theo thứ tự loại hành động (tránh cộng trùng purchase/omni_purchase)
export function firstOf(list, types) {
  for (const t of types) {
    const a = (list || []).find((x) => x.action_type === t);
    const v = a ? num(a.value) : 0;
    if (v) return v;
  }
  return 0;
}
// Chỉ số dẫn xuất (dùng chung metrics + sumMetrics). results = tin nhắn + lead (KHÔNG đổi).
export function derive(m) {
  const results = m.msgs + m.leads;
  const out = {
    ...m, results, cpr: results > 0 ? m.spend / results : null,
    replyRate: m.msgs > 0 ? (m.firstReply / m.msgs) * 100 : null,
    clickToResult: m.linkClicks > 0 ? (results / m.linkClicks) * 100 : null,
  };
  if (m.purchases > 0) {
    out.cpp = m.spend / m.purchases;
    out.roas = m.spend > 0 ? m.purchaseValue / m.spend : null;
  }
  return out;
}
export function metrics(row) {
  if (!row) row = {};
  const leads = act(row, "lead") || act(row, "onsite_conversion.lead_grouped");
  const m = {
    spend: num(row.spend), impressions: num(row.impressions), reach: num(row.reach),
    frequency: num(row.frequency), cpm: num(row.cpm), ctr: num(row.ctr), cpc: num(row.cpc), clicks: num(row.clicks),
    msgs: act(row, MSG), leads,
    linkClicks: act(row, "link_click"), engagement: act(row, "post_engagement"),
    video3s: act(row, "video_view"), pageLikes: act(row, "like"),
    thruplay: num((row.video_thruplay_watched_actions || [])[0]?.value),
    firstReply: act(row, "onsite_conversion.messaging_first_reply"),
    purchases: firstOf(row.actions, PURCHASE), purchaseValue: firstOf(row.action_values, PURCHASE),
    landingViews: act(row, "landing_page_view"),
  };
  return derive(m);
}

// Tên chiến dịch → dịch vụ TMV (port từ bot báo cáo cũ map_service)
export function noAccent(s) {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
export function mapService(name) {
  const t = noAccent(name).replace(/[^a-z0-9]+/g, " ").trim();
  const has = (...w) => w.every((x) => new RegExp("(?<![a-z0-9])" + x + "(?![a-z0-9])").test(t));
  const squashed = t.replace(/ /g, "");
  if (has("dao", "tao") || squashed.includes("daotao") || has("hoc", "vien") || t.includes("training")) return "Đào tạo";
  const isMay = has("may") || squashed.includes("phunmay");
  const isMoi = has("moi") || squashed.includes("phunmoi");
  if (isMay && has("nam")) return "Xăm mày nam";
  if (isMay && has("nu")) return "Xăm mày nữ";
  if (isMoi && has("nam")) return "Xăm môi nam";
  if (isMoi && has("nu")) return "Xăm môi nữ";
  if (isMay) return "Xăm mày";
  if (isMoi) return "Xăm môi";
  return (name || "").replace(/\s*[-–|]?\s*(b[aả]n sao|copy)\s*\d*\s*$/i, "").trim() || name;
}
export function sumMetrics(list) {
  const keys = ["spend", "impressions", "clicks", "msgs", "leads", "linkClicks", "engagement", "video3s", "pageLikes", "thruplay",
    "firstReply", "purchases", "purchaseValue", "landingViews"];
  const s0 = {};
  for (const k of keys) s0[k] = list.reduce((a, x) => a + (x[k] || 0), 0);
  const s = derive(s0);
  s.cpm = s.impressions > 0 ? (s.spend / s.impressions) * 1000 : 0;
  s.ctr = s.impressions > 0 ? (s.clicks / s.impressions) * 100 : 0;
  s.cpc = s.clicks > 0 ? s.spend / s.clicks : 0;
  return s;
}

export const timeArgs = (since, until) =>
  since === "today" ? { date_preset: "today" } : { time_range: JSON.stringify({ since, until }) };
const isoOf = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso, n) => isoOf(Date.parse(iso + "T00:00:00Z") + n * 86400000);
// Kỳ trước = cùng độ dài, ngay trước kỳ đang xem
export function prevPeriod(since, until) {
  const days = Math.round((Date.parse(until) - Date.parse(since)) / 86400000) + 1;
  return { since: addDays(since, -days), until: addDays(since, -1) };
}

// ---------- 1 tài khoản: danh sách lệnh Graph (theo thứ tự cố định) ----------
// Mỗi lệnh: { path, params, max (số trang tối đa; 0 = 1 đối tượng, không phải danh sách), optional (lỗi → [] thay vì hỏng cả TK) } | null (không gọi)
// THỨ TỰ: info, tot, daily, camps, ads, bad, prevTot, campMeta, adsets, byAG, byPl — giữ y hệt bản gọi lẻ cũ.
export function accountSpecs(acc, since, until, prev, light = false) {
  const a = "act_" + acc.id, t = timeArgs(since, until), conv = !light && acc.group === "conv";
  const L = (params, max, optional = false) => ({ path: a + "/insights", params, max, optional });
  return [
    { path: a, params: { fields: "name,currency,account_status,disable_reason,amount_spent,spend_cap,balance,timezone_name,is_prepay_account" }, max: 0 },
    L({ level: "account", fields: BASE_FIELDS, ...t }, 1),
    light ? null : L({ level: "account", fields: BASE_FIELDS, time_increment: "1", limit: "100", ...t }, 4),
    light ? null : L({ level: "campaign", fields: "campaign_id,campaign_name," + BASE_FIELDS, limit: "200", ...t }, 3),
    light ? null : L({ level: "ad", fields: "ad_id,ad_name,adset_name,campaign_name,quality_ranking,engagement_rate_ranking,conversion_rate_ranking," + BASE_FIELDS, limit: "200", sort: "spend_descending", ...t }, 2),
    { path: a + "/ads", params: { fields: "name,effective_status", effective_status: JSON.stringify(["DISAPPROVED", "WITH_ISSUES"]), limit: "50" }, max: 1, optional: true },
    prev ? L({ level: "account", fields: BASE_FIELDS, ...timeArgs(prev.since, prev.until) }, 1) : null,
    light ? null : { path: a + "/campaigns", params: { fields: "id,name,effective_status,objective,daily_budget,lifetime_budget,bid_strategy,start_time", limit: "200" }, max: 2, optional: true },
    conv ? L({ level: "adset", fields: "adset_id,adset_name,campaign_name," + BASE_FIELDS, limit: "200", ...t }, 2, true) : null,
    conv ? L({ level: "account", fields: BASE_FIELDS, breakdowns: "age,gender", limit: "200", ...t }, 2, true) : null,
    conv ? L({ level: "account", fields: BASE_FIELDS, breakdowns: "publisher_platform,platform_position", limit: "200", ...t }, 2, true) : null,
  ];
}
// Giá trị "không gọi" của từng ô (như bản cũ: light → [], không có kỳ trước → null)
export const EMPTY_OF = (i) => (i === 6 ? null : []);

// Kết quả Graph thô (đúng thứ tự accountSpecs) → bộ số tài khoản cho app. Thuần, kiểm thử được.
export function shapeAccount(acc, raw, { light = false } = {}) {
  const [info, tot, daily, camps, ads, bad, prevTot, campMeta, adsets, byAG, byPl] = raw;
  const conv = !light && acc.group === "conv";
  const base = { id: acc.id, name: acc.name, brand: acc.brand, group: acc.group, services: !!acc.services, cust: acc.cust || null };
  const bySpend = (a, b) => b.spend - a.spend;
  const campaigns = (camps || []).map((c) => ({ id: c.campaign_id, name: c.campaign_name, service: acc.services ? mapService(c.campaign_name) : null, ...metrics(c) })).sort(bySpend);
  let services = null;
  if (acc.services) {
    const g = {};
    for (const c of campaigns) (g[c.service] = g[c.service] || []).push(c);
    services = Object.entries(g).map(([name, list]) => ({ name, ...sumMetrics(list) })).sort(bySpend);
  }
  // Gắn trạng thái/mục tiêu/ngân sách chiến dịch; thêm chiến dịch ĐANG BẬT mà không tiêu trong kỳ (số 0)
  const div = ZERO_DEC.has(String(info?.currency || "").toUpperCase()) ? 1 : 100;
  const budget = (v) => (v == null || v === "" ? null : num(v) / div);
  const metaById = {};
  for (const c of campMeta || []) metaById[c.id] = c;
  const withMeta = (row, c) => (c ? {
    ...row, status: c.effective_status, objective: c.objective, dailyBudget: budget(c.daily_budget), lifetimeBudget: budget(c.lifetime_budget),
    bidStrategy: c.bid_strategy || null, startTime: c.start_time || null,
  } : row);
  for (let i = 0; i < campaigns.length; i++) campaigns[i] = withMeta(campaigns[i], metaById[campaigns[i].id]);
  const seen = new Set(campaigns.map((c) => c.id));
  for (const c of campMeta || []) {
    if (c.effective_status !== "ACTIVE" || seen.has(c.id)) continue;
    campaigns.push(withMeta({ id: c.id, name: c.name, service: acc.services ? mapService(c.name) : null, idle: true, ...metrics(null) }, c));
  }
  return {
    ...base,
    currency: info?.currency, status: info?.account_status, disableReason: info?.disable_reason,
    amountSpent: num(info?.amount_spent), spendCap: num(info?.spend_cap), owed: info?.is_prepay_account ? 0 : num(info?.balance), prepay: !!info?.is_prepay_account, timezone: info?.timezone_name,
    totals: metrics((tot || [])[0]),
    prev: prevTot ? metrics(prevTot[0]) : null,
    daily: (daily || []).map((d) => ({ date: d.date_start, ...metrics(d) })),
    campaigns, services,
    ads: (ads || []).map((a) => ({
      id: a.ad_id, name: a.ad_name, campaign: a.campaign_name, adset: a.adset_name || null,
      quality: a.quality_ranking || null, engRank: a.engagement_rate_ranking || null, convRank: a.conversion_rate_ranking || null,
      ...metrics(a),
    })),
    issues: (bad || []).map((a) => ({ name: a.name, status: a.effective_status })),
    ...(conv ? {
      adsets: (adsets || []).map((s) => ({ id: s.adset_id, name: s.adset_name, campaign: s.campaign_name, ...metrics(s) })).sort(bySpend),
      byAgeGender: (byAG || []).map((r) => ({ age: r.age, gender: r.gender, ...metrics(r) })).filter((r) => r.spend > 0).sort(bySpend),
      byPlacement: (byPl || []).map((r) => ({ platform: r.publisher_platform, position: r.platform_position, ...metrics(r) })).filter((r) => r.spend > 0).sort(bySpend),
    } : {}),
  };
}

// ---------- Graph batch ----------
// [{ path, params }] → giá trị form "batch" (JSON) cho POST https://graph.facebook.com/vXX/  (≤ 50 lệnh / lần)
export const batchBody = (reqs) => JSON.stringify(reqs.map((r) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(r.params || {})) q.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const qs = q.toString();
  return { method: "GET", relative_url: r.path + (qs ? "?" + qs : "") };
}));
// 1 phần tử kết quả batch → { ok, data } | { ok:false, err, timeout } (null = Facebook quá thời gian cho lệnh đó → gọi lẻ lại)
export function batchItem(it) {
  if (!it) return { ok: false, timeout: true, err: "Facebook không trả kết quả (quá thời gian)" };
  let d;
  try { d = typeof it.body === "string" ? JSON.parse(it.body) : it.body || {}; } catch { return { ok: false, err: "Facebook trả dữ liệu lỗi" }; }
  if (Number(it.code) !== 200 || d?.error) return { ok: false, err: (d?.error && d.error.message) || "HTTP " + it.code };
  return { ok: true, data: d };
}
export const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

// GET 1 lệnh Graph (lỗi → ném) — fetchFn truyền vào để kiểm thử bằng fetch giả
export async function ggetWith(fetchFn, graph, path, params, token) {
  const q = new URLSearchParams({ ...params, access_token: token });
  const r = await fetchFn(graph + path + "?" + q.toString());
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error((d.error && d.error.message) || "HTTP " + r.status);
  return d;
}
// Gửi nhiều lệnh trong 1 lượt POST batch (≤50/lượt) → [{ ok, data } | { ok:false, err }] đúng thứ tự.
// Cả gói lỗi token (Graph trả { error }) → mọi lệnh cùng lỗi đó (khỏi gọi lẻ 11 lần). Mạng lỗi / lệnh quá thời gian → gọi lẻ lệnh đó.
export async function gbatchWith(fetchFn, graph, specs, token) {
  const out = [];
  for (const part of chunk(specs, 50)) {
    let items = null, all = null;
    try {
      const r = await fetchFn(graph, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: token, include_headers: "false", batch: batchBody(part) }) });
      const j = await r.json().catch(() => null);
      if (Array.isArray(j) && j.length === part.length) items = j;
      else if (j?.error) all = String(j.error.message || "HTTP " + r.status);
    } catch { /* mạng lỗi → gọi lẻ bên dưới */ }
    out.push(...await Promise.all(part.map(async (s, k) => {
      if (all) return { ok: false, err: all };
      const b = items ? batchItem(items[k]) : { ok: false, timeout: true, err: "" };
      if (b.ok || !b.timeout) return b;
      try { return { ok: true, data: await ggetWith(fetchFn, graph, s.path, s.params, token) }; } catch (e) { return { ok: false, err: String(e?.message || e) }; }
    })));
  }
  return out;
}
// Chạy danh sách lệnh (null = không gọi) → giá trị từng ô. Lệnh bắt buộc lỗi → ném lỗi (cả TK báo lỗi như bản cũ);
// lệnh optional lỗi → []. Danh sách: trang sau theo paging.next tối đa `max` trang, trang sau lỗi thì dừng (giống gall cũ).
export async function runSpecsWith(fetchFn, graph, specs, token) {
  const idx = specs.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
  const res = await gbatchWith(fetchFn, graph, idx.map((i) => specs[i]), token);
  const vals = specs.map((_, i) => EMPTY_OF(i));
  let fail = null;
  await Promise.all(idx.map(async (i, k) => {
    const s = specs[i], r = res[k];
    if (!r.ok) { if (s.optional) vals[i] = []; else fail = fail || r.err || "Facebook lỗi"; return; }
    if (!s.max) { vals[i] = r.data; return; }
    let d = r.data, list = d.data || [];
    for (let p = 1; p < s.max && d.paging && d.paging.next; p++) {
      d = await (await fetchFn(d.paging.next)).json().catch(() => ({ error: true }));
      if (d.error) break;
      list = list.concat(d.data || []);
    }
    vals[i] = list;
  }));
  if (fail) throw new Error(fail);
  return vals;
}

// Lỗi do token (hết hạn / bị thu hồi / sai) — giống lib/adsTokenHealth.js classifyAdsError "token"
export const isTokenMsg = (m) => /access token|oauth|\(#?190\)|session has expired|session is invalid|error validating|has not authorized|changed (the|their) password|invalid.*token|chưa có token/i.test(String(m || ""));
// Token mới thay được token cũ không: token mới hợp lệ VÀ (token cũ đã hỏng HOẶC token mới có đủ mọi quyền của token cũ)
// 03/12: token cũ KHÔNG kiểm được (lỗi mạng / Facebook giới hạn lượt) → không thay, kẻo đè token đang chạy tốt bằng token thiếu quyền
export const tokenCovers = (oldInfo, newInfo) => !!newInfo?.valid && !newInfo?.unknown && !oldInfo?.unknown && (!oldInfo?.valid || (oldInfo.scopes || []).every((s) => (newInfo.scopes || []).includes(s)));
export const tail = (t) => (t ? "…" + String(t).slice(-6) : "");

// ---------- Cảnh báo chi phí / kết quả (sếp chốt 21/11) ----------
// Chiến dịch ra tin nhắn → nhóm tin nhắn, ra lead → nhóm lead (có cả hai thì theo cái nhiều hơn); chưa có kết quả nào thì theo mục tiêu chiến dịch.
export function splitByType(today, base) {
  const seen = {};
  for (const r of [...base, ...today]) { const x = (seen[r.id] ||= { m: 0, l: 0, o: r.objective }); x.m += r.msgs; x.l += r.leads; }
  const typeOf = (id) => {
    const x = seen[id];
    if (!x) return null;
    if (x.m || x.l) return x.m >= x.l ? "msg" : "lead";
    if (/LEAD/i.test(x.o)) return "lead";
    if (/ENGAGEMENT|MESSAGES/i.test(x.o)) return "msg";
    return null;
  };
  const sum = (rows) => {
    const s = { msg: { spend: 0, n: 0 }, lead: { spend: 0, n: 0 } };
    for (const r of rows) { const t = typeOf(r.id); if (!t) continue; s[t].spend += r.spend; s[t].n += t === "msg" ? r.msgs : r.leads; }
    return s;
  };
  return { today: sum(today), base: sum(base) };
}

// ===== PHẠM VI DỰ ÁN của thành viên (21/10) =====
export const squash = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
export const inScope = (scope, text, ref) =>
  !scope || (ref != null && scope.refs.has(String(ref).replace(/^act_/, ""))) || scope.keys.some((k) => squash(text).includes(k));
// TK quảng cáo: đã gắn "Dự án" (qws_customer_id) ở Cài đặt → chỉ theo gắn đó (chính xác); chưa gắn → đoán theo tên/nguồn như cũ
export const inScopeAcc = (scope, a) =>
  !scope || (a.cust ? scope.custs.has(String(a.cust)) : inScope(scope, `${a.brand || ""} ${a.name || ""}`, a.platform === "google" || a.cid ? a.cid : a.id));
// Mức quyền Quảng cáo của thành viên: access.ads (mới) hoặc perms[] có "ads" (cũ, = "edit" như bản trước)
export const adsAccessOf = (mem) => (mem ? (mem.access?.ads ?? ((mem.perms || []).includes("ads") ? "edit" : "none")) : "none");
export const READ_MODES = ["report", "alerts_list", "balance_list"];

// ===== 25/12: TÊN HIỆN trong thông báo đẩy + tin Telegram — cùng luật với app (src/lib/adsNames.js): lấy tên khách thay cho tên đặt trên
// Facebook / Google; khách có nhiều tài khoản thì thêm phần riêng phía sau. tests/adsNamesServer.test.js so 2 bên phải ra y hệt.
export function displayNames(accounts, customers) { // → { mã tài khoản: tên hiện }
  const list = (customers || []).filter((c) => c && c.id && c.name), byId = Object.fromEntries(list.map((c) => [c.id, c.name])), owner = {}, n = {}, out = {};
  const guess = (name) => { const a = squash(name); return a.length < 3 ? null : list.find((c) => { const b = squash(c.name); return b.length >= 3 && (a.includes(b) || b.includes(a)); })?.id || null; };
  for (const a of accounts || []) { const c = a.cust === "none" ? null : a.cust || guess(a.name); if (c && byId[c]) { owner[a.id] = c; n[c] = (n[c] || 0) + 1; } }
  for (const a of accounts || []) {
    const c = owner[a.id], raw = String(a.name || ""), i = raw.lastIndexOf(" · ");
    out[a.id] = !c ? a.name : n[c] > 1 ? `${byId[c]} · ${i > 0 ? raw.slice(i + 3) : raw}` : byId[c];
  }
  return out;
}
