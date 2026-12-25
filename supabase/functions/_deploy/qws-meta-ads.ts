// BẢN GỘP TỰ SINH từ supabase/functions/qws-meta-ads (scripts/bundle-functions.sh) — đừng sửa tay

// supabase/functions/qws-meta-ads/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/qws-meta-ads/logic.js
var MSG = "onsite_conversion.messaging_conversation_started_7d";
var BASE_FIELDS = "spend,impressions,reach,frequency,cpm,ctr,cpc,clicks,actions,action_values,video_thruplay_watched_actions";
var PURCHASE = ["purchase", "offsite_conversion.fb_pixel_purchase", "onsite_web_purchase", "omni_purchase"];
var ZERO_DEC = /* @__PURE__ */ new Set(["VND", "JPY", "KRW", "IDR", "CLP", "COP", "CRC", "HUF", "ISK", "PYG", "TWD"]);
var num = (v) => Number(v) || 0;
function act(row, type) {
  const a = (row?.actions || []).find((x) => x.action_type === type);
  return a ? num(a.value) : 0;
}
function firstOf(list, types) {
  for (const t of types) {
    const a = (list || []).find((x) => x.action_type === t);
    const v = a ? num(a.value) : 0;
    if (v) return v;
  }
  return 0;
}
function derive(m) {
  const results = m.msgs + m.leads;
  const out = {
    ...m,
    results,
    cpr: results > 0 ? m.spend / results : null,
    replyRate: m.msgs > 0 ? m.firstReply / m.msgs * 100 : null,
    clickToResult: m.linkClicks > 0 ? results / m.linkClicks * 100 : null
  };
  if (m.purchases > 0) {
    out.cpp = m.spend / m.purchases;
    out.roas = m.spend > 0 ? m.purchaseValue / m.spend : null;
  }
  return out;
}
function metrics(row) {
  if (!row) row = {};
  const leads = act(row, "lead") || act(row, "onsite_conversion.lead_grouped");
  const m = {
    spend: num(row.spend),
    impressions: num(row.impressions),
    reach: num(row.reach),
    frequency: num(row.frequency),
    cpm: num(row.cpm),
    ctr: num(row.ctr),
    cpc: num(row.cpc),
    clicks: num(row.clicks),
    msgs: act(row, MSG),
    leads,
    linkClicks: act(row, "link_click"),
    engagement: act(row, "post_engagement"),
    video3s: act(row, "video_view"),
    pageLikes: act(row, "like"),
    thruplay: num((row.video_thruplay_watched_actions || [])[0]?.value),
    firstReply: act(row, "onsite_conversion.messaging_first_reply"),
    purchases: firstOf(row.actions, PURCHASE),
    purchaseValue: firstOf(row.action_values, PURCHASE),
    landingViews: act(row, "landing_page_view")
  };
  return derive(m);
}
function noAccent(s) {
  return (s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();
}
function mapService(name) {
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
function sumMetrics(list) {
  const keys = [
    "spend",
    "impressions",
    "clicks",
    "msgs",
    "leads",
    "linkClicks",
    "engagement",
    "video3s",
    "pageLikes",
    "thruplay",
    "firstReply",
    "purchases",
    "purchaseValue",
    "landingViews"
  ];
  const s0 = {};
  for (const k of keys) s0[k] = list.reduce((a, x) => a + (x[k] || 0), 0);
  const s = derive(s0);
  s.cpm = s.impressions > 0 ? s.spend / s.impressions * 1e3 : 0;
  s.ctr = s.impressions > 0 ? s.clicks / s.impressions * 100 : 0;
  s.cpc = s.clicks > 0 ? s.spend / s.clicks : 0;
  return s;
}
var timeArgs = (since, until) => since === "today" ? { date_preset: "today" } : { time_range: JSON.stringify({ since, until }) };
var isoOf = (t) => new Date(t).toISOString().slice(0, 10);
var addDays = (iso, n) => isoOf(Date.parse(iso + "T00:00:00Z") + n * 864e5);
function prevPeriod(since, until) {
  const days = Math.round((Date.parse(until) - Date.parse(since)) / 864e5) + 1;
  return { since: addDays(since, -days), until: addDays(since, -1) };
}
function accountSpecs(acc, since, until, prev, light = false) {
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
    conv ? L({ level: "account", fields: BASE_FIELDS, breakdowns: "publisher_platform,platform_position", limit: "200", ...t }, 2, true) : null
  ];
}
var EMPTY_OF = (i) => i === 6 ? null : [];
function shapeAccount(acc, raw, { light = false } = {}) {
  const [info, tot, daily2, camps, ads, bad, prevTot, campMeta, adsets, byAG, byPl] = raw;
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
  const div = ZERO_DEC.has(String(info?.currency || "").toUpperCase()) ? 1 : 100;
  const budget = (v) => v == null || v === "" ? null : num(v) / div;
  const metaById = {};
  for (const c of campMeta || []) metaById[c.id] = c;
  const withMeta = (row, c) => c ? {
    ...row,
    status: c.effective_status,
    objective: c.objective,
    dailyBudget: budget(c.daily_budget),
    lifetimeBudget: budget(c.lifetime_budget),
    bidStrategy: c.bid_strategy || null,
    startTime: c.start_time || null
  } : row;
  for (let i = 0; i < campaigns.length; i++) campaigns[i] = withMeta(campaigns[i], metaById[campaigns[i].id]);
  const seen = new Set(campaigns.map((c) => c.id));
  for (const c of campMeta || []) {
    if (c.effective_status !== "ACTIVE" || seen.has(c.id)) continue;
    campaigns.push(withMeta({ id: c.id, name: c.name, service: acc.services ? mapService(c.name) : null, idle: true, ...metrics(null) }, c));
  }
  return {
    ...base,
    currency: info?.currency,
    status: info?.account_status,
    disableReason: info?.disable_reason,
    amountSpent: num(info?.amount_spent),
    spendCap: num(info?.spend_cap),
    owed: info?.is_prepay_account ? 0 : num(info?.balance),
    prepay: !!info?.is_prepay_account,
    timezone: info?.timezone_name,
    totals: metrics((tot || [])[0]),
    prev: prevTot ? metrics(prevTot[0]) : null,
    daily: (daily2 || []).map((d) => ({ date: d.date_start, ...metrics(d) })),
    campaigns,
    services,
    ads: (ads || []).map((a) => ({
      id: a.ad_id,
      name: a.ad_name,
      campaign: a.campaign_name,
      adset: a.adset_name || null,
      quality: a.quality_ranking || null,
      engRank: a.engagement_rate_ranking || null,
      convRank: a.conversion_rate_ranking || null,
      ...metrics(a)
    })),
    issues: (bad || []).map((a) => ({ name: a.name, status: a.effective_status })),
    ...conv ? {
      adsets: (adsets || []).map((s) => ({ id: s.adset_id, name: s.adset_name, campaign: s.campaign_name, ...metrics(s) })).sort(bySpend),
      byAgeGender: (byAG || []).map((r) => ({ age: r.age, gender: r.gender, ...metrics(r) })).filter((r) => r.spend > 0).sort(bySpend),
      byPlacement: (byPl || []).map((r) => ({ platform: r.publisher_platform, position: r.platform_position, ...metrics(r) })).filter((r) => r.spend > 0).sort(bySpend)
    } : {}
  };
}
var batchBody = (reqs) => JSON.stringify(reqs.map((r) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(r.params || {})) q.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const qs = q.toString();
  return { method: "GET", relative_url: r.path + (qs ? "?" + qs : "") };
}));
function batchItem(it) {
  if (!it) return { ok: false, timeout: true, err: "Facebook không trả kết quả (quá thời gian)" };
  let d;
  try {
    d = typeof it.body === "string" ? JSON.parse(it.body) : it.body || {};
  } catch {
    return { ok: false, err: "Facebook trả dữ liệu lỗi" };
  }
  if (Number(it.code) !== 200 || d?.error) return { ok: false, err: d?.error && d.error.message || "HTTP " + it.code };
  return { ok: true, data: d };
}
var chunk = (list, n) => {
  const out = [];
  for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n));
  return out;
};
async function ggetWith(fetchFn, graph, path, params, token) {
  const q = new URLSearchParams({ ...params, access_token: token });
  const r = await fetchFn(graph + path + "?" + q.toString());
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error && d.error.message || "HTTP " + r.status);
  return d;
}
async function gbatchWith(fetchFn, graph, specs, token) {
  const out = [];
  for (const part of chunk(specs, 50)) {
    let items = null, all = null;
    try {
      const r = await fetchFn(graph, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: token, include_headers: "false", batch: batchBody(part) }) });
      const j = await r.json().catch(() => null);
      if (Array.isArray(j) && j.length === part.length) items = j;
      else if (j?.error) all = String(j.error.message || "HTTP " + r.status);
    } catch {
    }
    out.push(...await Promise.all(part.map(async (s, k) => {
      if (all) return { ok: false, err: all };
      const b = items ? batchItem(items[k]) : { ok: false, timeout: true, err: "" };
      if (b.ok || !b.timeout) return b;
      try {
        return { ok: true, data: await ggetWith(fetchFn, graph, s.path, s.params, token) };
      } catch (e) {
        return { ok: false, err: String(e?.message || e) };
      }
    })));
  }
  return out;
}
async function runSpecsWith(fetchFn, graph, specs, token) {
  const idx = specs.map((s, i) => s ? i : -1).filter((i) => i >= 0);
  const res = await gbatchWith(fetchFn, graph, idx.map((i) => specs[i]), token);
  const vals = specs.map((_, i) => EMPTY_OF(i));
  let fail = null;
  await Promise.all(idx.map(async (i, k) => {
    const s = specs[i], r = res[k];
    if (!r.ok) {
      if (s.optional) vals[i] = [];
      else fail = fail || r.err || "Facebook lỗi";
      return;
    }
    if (!s.max) {
      vals[i] = r.data;
      return;
    }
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
var isTokenMsg = (m) => /access token|oauth|\(#?190\)|session has expired|session is invalid|error validating|has not authorized|changed (the|their) password|invalid.*token|chưa có token/i.test(String(m || ""));
var tokenCovers = (oldInfo, newInfo) => !!newInfo?.valid && !newInfo?.unknown && !oldInfo?.unknown && (!oldInfo?.valid || (oldInfo.scopes || []).every((s) => (newInfo.scopes || []).includes(s)));
var tail = (t) => t ? "…" + String(t).slice(-6) : "";
function splitByType(today, base) {
  const seen = {};
  for (const r of [...base, ...today]) {
    const x = seen[r.id] ||= { m: 0, l: 0, o: r.objective };
    x.m += r.msgs;
    x.l += r.leads;
  }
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
    for (const r of rows) {
      const t = typeOf(r.id);
      if (!t) continue;
      s[t].spend += r.spend;
      s[t].n += t === "msg" ? r.msgs : r.leads;
    }
    return s;
  };
  return { today: sum(today), base: sum(base) };
}
var squash = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
var inScope = (scope, text, ref) => !scope || ref != null && scope.refs.has(String(ref).replace(/^act_/, "")) || scope.keys.some((k) => squash(text).includes(k));
var inScopeAcc = (scope, a) => !scope || (a.cust ? scope.custs.has(String(a.cust)) : inScope(scope, `${a.brand || ""} ${a.name || ""}`, a.platform === "google" || a.cid ? a.cid : a.id));
var adsAccessOf = (mem) => mem ? mem.access?.ads ?? ((mem.perms || []).includes("ads") ? "edit" : "none") : "none";
var READ_MODES = ["report", "alerts_list", "balance_list"];
function displayNames(accounts, customers) {
  const list = (customers || []).filter((c) => c && c.id && c.name), byId = Object.fromEntries(list.map((c) => [c.id, c.name])), owner = {}, n = {}, out = {};
  const guess = (name) => {
    const a = squash(name);
    return a.length < 3 ? null : list.find((c) => {
      const b = squash(c.name);
      return b.length >= 3 && (a.includes(b) || b.includes(a));
    })?.id || null;
  };
  for (const a of accounts || []) {
    const c = a.cust === "none" ? null : a.cust || guess(a.name);
    if (c && byId[c]) {
      owner[a.id] = c;
      n[c] = (n[c] || 0) + 1;
    }
  }
  for (const a of accounts || []) {
    const c = owner[a.id], raw = String(a.name || ""), i = raw.lastIndexOf(" · ");
    out[a.id] = !c ? a.name : n[c] > 1 ? `${byId[c]} · ${i > 0 ? raw.slice(i + 3) : raw}` : byId[c];
  }
  return out;
}

// supabase/functions/qws-meta-ads/alerts.js
var H = 36e5;
var alertParts = (key) => {
  const [day = "", acc = "", type = ""] = String(key || "").split("|");
  return { day, acc, type };
};
var FAMILY = { balance0: "money", balance: "money", budget10: "money", cap: "cap", cap_days: "cap", cpr: "cost", noresult: "cost" };
var alertId = (key) => {
  const { acc, type } = alertParts(key);
  return `${acc}|${FAMILY[type] || type}`;
};
var RANK = { balance0: 0, status: 1, balance: 2, tokexp: 3, cap: 4, cap_days: 5, issues: 6, stale: 7, budget10: 8, noresult: 9 };
var alertRank = (key) => RANK[alertParts(key).type] ?? 10;
var byRank = (a, b) => alertRank(a.key) - alertRank(b.key);
var isCost = (type) => /^(cpr|noresult)/.test(type);
function alertLevel(type, text = "") {
  const pct = Number((String(text).match(/(\d+)%/) || [])[1]) || 0;
  if (type === "balance0") return 3;
  if (type === "balance") return 2;
  if (type === "cap") return pct >= 98 ? 3 : 2;
  if (type === "issues") return Number((String(text).match(/: (\d+) quảng cáo/) || [])[1]) || 1;
  if (type === "tokexp") return /đã hỏng/.test(text) ? 3 : /còn [01] ngày/.test(text) ? 2 : 1;
  if (isCost(type)) return pct >= 300 ? 3 : pct >= 100 || !pct ? 2 : 1;
  return 1;
}
var isMoneyAlert = (key) => alertParts(key).acc.startsWith("g") && FAMILY[alertParts(key).type] === "money";
var topupPending = (syncAt, topup, now = Date.now()) => !!(topup?.at && syncAt) && Date.parse(topup.at) > Date.parse(syncAt) && now - Date.parse(topup.at) < 3 * H;
var holdTopup = (found, sync, topup, now = Date.now()) => (found || []).filter((f) => !(isMoneyAlert(f.key) && topupPending(sync?.[alertParts(f.key).acc], topup, now)));
var FEW_TODAY = 5;
var FEW_FULL = 3;
function costVerdict(cur, base, min = FEW_TODAY) {
  if (!(base?.n >= 3) || !(base.spend > 0)) return null;
  const avg = base.spend / base.n;
  if (!cur.n) return cur.spend >= Math.max(1e5, avg * 1.5) ? "zero" : null;
  return cur.spend >= 5e4 && cur.spend / cur.n > avg * 1.3 && (cur.n >= min || cur.spend >= avg * min) ? "up" : null;
}
var googleSilent = (t, base) => !t.results && t.spend >= Math.max(1e5, base?.n >= 3 && base.spend > 0 ? base.spend / base.n * 5 : 0);
var GONE = (type) => (isCost(type) ? 36 : 12) * H;
var WEEK = 7 * 24 * H;
function decideAlerts(found, state, now = Date.now()) {
  const items = {}, push = [], done = /* @__PURE__ */ new Set();
  for (const [id, it] of Object.entries(state?.items || {})) if (now - it.seen < 8 * 24 * H) items[id] = it;
  for (const f of [...found || []].sort(byRank)) {
    const { type } = alertParts(f.key), id = alertId(f.key), lv = alertLevel(type, f.text), cur = items[id];
    if (done.has(id)) continue;
    done.add(id);
    const isNew = !cur || now - cur.seen > GONE(type);
    const higher = !!cur && lv > (isCost(type) ? cur.plv : cur.lv), held = higher && !isCost(type) && cur.plv >= lv && now - cur.at < 24 * H;
    const weekly = !!cur && now - cur.at >= WEEK;
    if (isNew || weekly || higher && !held) {
      push.push(!isNew && !higher && !isCost(type) ? { ...f, text: `${f.text} · vẫn chưa xử lý` } : f);
      items[id] = { type, lv, plv: lv, at: now, seen: now };
    } else items[id] = { ...cur, type, lv: held ? cur.lv : lv, seen: now };
  }
  return { push, state: { at: now, items } };
}
var vnDay = (ms) => new Date(ms + 7 * H).toISOString().slice(0, 10);
function seedState(rows, now = Date.now()) {
  const items = {};
  for (const r of [...rows || []].sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at))) {
    const { type } = alertParts(r.key), at = Date.parse(r.sent_at), id = alertId(r.key), lv = alertLevel(type, r.text), cur = items[id];
    if (!type || !at) continue;
    items[id] = { type, lv, plv: Math.max(lv, isCost(type) ? cur?.plv || 0 : 0), at, seen: vnDay(at) === vnDay(now) ? now : at };
  }
  return { at: now, items };
}
function alertRows(found, saved) {
  const old = new Map((saved || []).map((r) => [r.key, r.text])), rows = /* @__PURE__ */ new Map();
  for (const f of found || []) if (old.get(f.key) !== f.text) rows.set(f.key, { key: f.key, text: f.text, account_id: alertParts(f.key).acc || null });
  return { rows: [...rows.values()], fresh: [...rows.keys()].filter((k) => !old.has(k)) };
}
function alertActive(key, state) {
  if (!state?.at) return null;
  const { day, type } = alertParts(key), it = state.items?.[alertId(key)];
  return !!it && it.type === type && vnDay(it.seen) === day && it.seen >= state.at - 100 * 6e4;
}
var alertSeen = (key, state) => alertActive(key, state) ? new Date(state.items[alertId(key)].seen).toISOString() : null;

// supabase/functions/qws-meta-ads/index.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
var GRAPH = "https://graph.facebook.com/v21.0/";
var TABLE = "qws_ads_accounts";
async function loadAccounts(all = false) {
  let q = admin().from(TABLE).select("*").order("sort").order("created_at");
  if (!all) q = q.eq("active", true);
  const { data, error } = await q;
  if (error) throw new Error("Đọc bảng " + TABLE + ": " + error.message);
  return (data || []).map((r) => ({ id: r.id, name: r.name, brand: r.brand, group: r.grp, services: r.services, active: r.active, sort: r.sort, token: r.token, cust: r.qws_customer_id || null }));
}
var safe = (a) => ({ id: a.id, name: a.name, brand: a.brand, group: a.group, services: a.services, active: a.active, sort: a.sort, cust: a.cust || null, tokenTail: a.token ? "…" + String(a.token).slice(-6) : "" });
var DAY = 864e5;
async function tokenInfo(token) {
  if (!token) return { valid: false, exp: 0, err: "Chưa có token" };
  try {
    const d = await gget("debug_token", { input_token: token }, token);
    const x = d?.data || {};
    const exps = [num(x.expires_at) * 1e3, num(x.data_access_expires_at) * 1e3].filter((v) => v > 0);
    return { valid: x.is_valid !== false, exp: exps.length ? Math.min(...exps) : 0, err: x.is_valid === false ? String(x.error?.message || "token không còn hiệu lực").slice(0, 160) : "", scopes: Array.isArray(x.scopes) ? x.scopes.map(String) : [] };
  } catch (e) {
    return { valid: false, unknown: true, exp: 0, err: String(e.message || e).slice(0, 160), scopes: [] };
  }
}
var OWNER_UID = null;
async function ownerUidOf() {
  if (OWNER_UID) return OWNER_UID;
  const owner = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (!owner) return null;
  const { data } = await admin().auth.admin.listUsers({ page: 1, perPage: 200 });
  OWNER_UID = data?.users?.find((x) => (x.email || "").toLowerCase() === owner)?.id || null;
  return OWNER_UID;
}
async function officeTokens(ids) {
  const uid = await ownerUidOf();
  if (!uid) return {};
  let q = admin().from("office_fb_ads").select("account_id,fb_id").eq("owner_id", uid);
  if (ids) q = q.in("account_id", ids);
  const { data: ads } = await q;
  const fbIds = [...new Set((ads || []).map((r) => r.fb_id).filter(Boolean))];
  if (!fbIds.length) return {};
  const { data: conns } = await admin().from("office_fb").select("id,token").in("id", fbIds);
  const tokOf = {};
  for (const c of conns || []) if (c.token) tokOf[String(c.id)] = c.token;
  const out = {};
  for (const r of ads || []) if (tokOf[String(r.fb_id)]) out[String(r.account_id).replace(/^act_/, "")] = tokOf[String(r.fb_id)];
  return out;
}
async function syncOfficeToken(token) {
  try {
    const uid = await ownerUidOf();
    if (!uid || !token) return 0;
    const me = await gget("me", { fields: "id" }, token).catch(() => null);
    if (!me?.id) return 0;
    const { data: rows } = await admin().from("office_fb").select("id,token").eq("owner_id", uid).eq("fb_user_id", String(me.id));
    let n = 0;
    const fresh = await tokenInfo(token);
    for (const r of rows || []) {
      if (!r.token || r.token === token) continue;
      if (!tokenCovers(await tokenInfo(r.token), fresh)) continue;
      const { error } = await admin().from("office_fb").update({ token }).eq("id", r.id);
      if (!error) n++;
    }
    return n;
  } catch (_) {
    return 0;
  }
}
async function tokenHealth(accounts) {
  const byTok = /* @__PURE__ */ new Map();
  for (const a of accounts) if (a.token) byTok.set(a.token, [...byTok.get(a.token) || [], a.name]);
  const out = {};
  await Promise.all([...byTok].map(async ([tok, names]) => {
    out[tok.slice(-6)] = { ...await tokenInfo(tok), names };
  }));
  return out;
}
function tokenAlerts(found, today, health) {
  const now = Date.now();
  for (const [tail2, h] of Object.entries(health)) {
    const who = h.names.slice(0, 3).join(", ") + (h.names.length > 3 ? ` +${h.names.length - 3}` : "");
    const key = `${today}|tok${tail2}|tokexp`;
    if (!h.valid) {
      found.push({ key, text: `🔑 Token …${tail2} (${who}) đã hỏng/hết hạn — vào Quảng cáo dán token mới` });
      continue;
    }
    if (h.exp && h.exp - now <= 7 * DAY) {
      const left = Math.max(0, Math.ceil((h.exp - now) / DAY));
      const d = new Date(h.exp + 7 * 36e5);
      found.push({ key, text: `🔑 Token …${tail2} (${who}) còn ${left} ngày (hết ${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}) — tạo token mới trước khi mất số` });
    }
  }
}
async function gget(path, params, token) {
  const q = new URLSearchParams({ ...params, access_token: token });
  const r = await fetch(GRAPH + path + "?" + q.toString());
  const d = await r.json().catch(() => ({}));
  if (!r.ok || d.error) throw new Error(d.error && d.error.message || "HTTP " + r.status);
  return d;
}
async function gall(path, params, token, max = 5) {
  let d = await gget(path, params, token);
  let out = d.data || [];
  for (let i = 1; i < max && d.paging && d.paging.next; i++) {
    const r = await fetch(d.paging.next);
    d = await r.json();
    if (d.error) break;
    out = out.concat(d.data || []);
  }
  return out;
}
var runSpecs = (specs, token) => runSpecsWith(fetch, GRAPH, specs, token);
async function fetchAccount(acc, since, until, prev, light = false) {
  const base = { id: acc.id, name: acc.name, brand: acc.brand, group: acc.group, services: !!acc.services, cust: acc.cust || null };
  if (!acc.token) return { ...base, error: "Chưa có token" };
  try {
    const raw = await runSpecs(accountSpecs(acc, since, until, prev, light), acc.token);
    return shapeAccount(acc, raw, { light });
  } catch (e) {
    return { ...base, error: String(e.message || e) };
  }
}
async function fetchHealing(acc, since, until, prev) {
  const r = await fetchAccount(acc, since, until, prev);
  if (!r.error || !isTokenMsg(r.error)) return r;
  const alt = (await officeTokens([String(acc.id)]).catch(() => ({})))[String(acc.id)];
  if (!alt || alt === acc.token) return r;
  const r2 = await fetchAccount({ ...acc, token: alt }, since, until, prev);
  if (r2.error) return r;
  await admin().from(TABLE).update({ token: alt }).eq("id", acc.id).then(() => null, () => null);
  return { ...r2, tokenHealed: "office" };
}
var vnNow = () => new Date(Date.now() + 7 * 36e5);
var isoOf2 = (d) => d.toISOString().slice(0, 10);
var fmt = (v) => Math.round(v || 0).toLocaleString("vi-VN") + "đ";
async function memberScopeOf(db, ownerId, mem) {
  const sc = mem?.scope;
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const { data: w } = await db.from("qws_workspaces").select("customers:data->customerList").eq("user_id", ownerId).maybeSingle();
  const custs = (Array.isArray(w?.customers) ? w.customers : []).filter((c) => ids.has(String(c.id)));
  const names = custs.map((c) => String(c.name || ""));
  const { data: brands } = await db.from("office_brands").select("id,name,keywords,qws_customer_id,client_id").eq("owner_id", ownerId);
  const sel = (brands || []).filter((b) => b.qws_customer_id && ids.has(String(b.qws_customer_id)) || names.some((n) => {
    const a = squash(n), c = squash(b.name);
    return a && c && (a.includes(c) || c.includes(a));
  }));
  const keys = [...names, ...sel.flatMap((b) => [b.name, ...String(b.keywords || "").split(/[,;\n]/)])].map(squash).filter((k) => k.length >= 3);
  const clientIds = sel.map((b) => b.client_id).filter(Boolean);
  let refs = /* @__PURE__ */ new Set();
  if (clientIds.length) {
    const { data: src } = await db.from("office_client_sources").select("ref_id").in("client_id", clientIds);
    refs = new Set((src || []).map((s) => String(s.ref_id || "").replace(/^act_/, "")));
  }
  return { keys: [...new Set(keys)], refs, custs: ids };
}
function admin() {
  return createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
}
async function shownNames(meta) {
  try {
    const uid = await ownerUidOf();
    if (!uid) return (a) => a;
    const [{ data: w }, { data: g }] = await Promise.all([
      admin().from("qws_workspaces").select("customers:data->customerList").eq("user_id", uid).maybeSingle(),
      admin().from("qws_gads_accounts").select("customer_id,name,qws_customer_id").eq("active", true)
    ]);
    const goo = (g || []).map((x) => ({ id: "g" + x.customer_id, name: x.name, cust: x.qws_customer_id || null }));
    const m = displayNames([...meta, ...goo], Array.isArray(w?.customers) ? w.customers : []);
    return (a) => ({ ...a, name: m[a.id] || a.name });
  } catch (_) {
    return (a) => a;
  }
}
async function notify(title, lines) {
  const body = lines.join("\n");
  const sent = [];
  const tg = Deno.env.get("TELEGRAM_TOKEN"), chat = Deno.env.get("TELEGRAM_CHAT_ID");
  if (tg && chat) {
    const r = await fetch(`https://api.telegram.org/bot${tg}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: chat, text: `${title}

${body}`, disable_web_page_preview: true })
    }).catch(() => null);
    if (r && r.ok) sent.push("telegram");
  }
  try {
    const user_id = await ownerUidOf() || void 0;
    const r = await fetch(Deno.env.get("SUPABASE_URL") + "/functions/v1/qws-send-push", {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: "Bearer " + Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") },
      body: JSON.stringify({ title, body: lines.slice(0, 4).join(" · "), url: "/quang-cao", tag: "qws-ads", user_id })
    });
    if (r.ok) sent.push("push");
  } catch (_) {
  }
  return sent;
}
async function freshKeys(found) {
  if (!found.length) return [];
  const supa = admin();
  const { data } = await supa.from("qws_ads_alerts").select("key,text").in("key", found.map((f) => f.key));
  const { rows, fresh } = alertRows(found, data || []);
  if (rows.length) await supa.from("qws_ads_alerts").upsert(rows);
  return fresh;
}
async function alertState() {
  const v = await kvGet("alert_state");
  if (v) return typeof v === "string" ? JSON.parse(v) : v;
  const { data, error } = await admin().from("qws_ads_alerts").select("key,text,sent_at").gte("sent_at", new Date(Date.now() - 8 * DAY).toISOString()).limit(1e3);
  if (error) throw new Error(error.message);
  return seedState(data || []);
}
async function alertsToPush(found) {
  const d = await alertState().then((st) => decideAlerts(found, st)).catch(() => null);
  const fresh = new Set(await freshKeys(found));
  try {
    if (!d) throw new Error("no state");
    await kvSet("alert_state", JSON.stringify(d.state));
    return d.push;
  } catch (_) {
    return found.filter((f) => fresh.has(f.key)).sort(byRank);
  }
}
async function ledgers(ids) {
  if (!ids.length) return {};
  const { data } = await admin().from("qws_ads_balance").select("*").in("account_id", ids).order("at");
  const out = {};
  for (const r of data || []) (out[r.account_id] = out[r.account_id] || []).push(r);
  return out;
}
var vnDateOf = (ts) => isoOf2(new Date(Date.parse(ts) + 7 * 36e5));
function fromLedger(rows, costSince) {
  const anchor = [...rows || []].reverse().find((r) => r.kind === "anchor");
  if (!anchor) return null;
  const topups = (rows || []).filter((r) => r.kind === "topup" && r.at > anchor.at).reduce((a, r) => a + num(r.amount), 0);
  const spent = costSince(vnDateOf(anchor.at)) - num(anchor.cost_at);
  return { balance: num(anchor.amount) + topups - spent, source: "ledger", anchorAt: anchor.at };
}
function withDays(b, avg7) {
  if (!b) return null;
  return { ...b, avgDaily: avg7, daysLeft: avg7 > 0 ? b.balance / avg7 : null };
}
async function metaBalance(acc, rows) {
  const anchor = [...rows || []].reverse().find((r) => r.kind === "anchor");
  if (!anchor || !acc.token) return null;
  const today = isoOf2(vnNow());
  const [since, week] = await runSpecs([
    { path: "act_" + acc.id + "/insights", params: { level: "account", fields: "spend", time_range: JSON.stringify({ since: vnDateOf(anchor.at), until: today }) }, max: 1 },
    { path: "act_" + acc.id + "/insights", params: { level: "account", fields: "spend", time_range: JSON.stringify({ since: addDays(today, -7), until: addDays(today, -1) }) }, max: 1 }
  ], acc.token);
  const spentSince = num(since[0]?.spend);
  return withDays(fromLedger(rows, () => spentSince), num(week[0]?.spend) / 7);
}
var hmVN = (ts) => ts ? ` lúc ${new Date(Date.parse(ts) + 7 * 36e5).toISOString().slice(11, 16)}` : "";
async function googleTopup() {
  try {
    const uid = await ownerUidOf();
    if (!uid) return null;
    const { data } = await admin().from("qws_bank_tx").select("amount,sent_at").eq("owner_id", uid).lt("amount", 0).ilike("content", "%google%adws%").gte("sent_at", new Date(Date.now() - 3 * 36e5).toISOString()).order("sent_at", { ascending: false }).limit(1);
    return data?.[0] ? { at: data[0].sent_at, amount: Math.abs(num(data[0].amount)) } : null;
  } catch (_) {
    return null;
  }
}
function lowBalance(found, today, id, name, bal, at = null) {
  if (!bal) return;
  const k = (t) => `${today}|${id}|${t}`;
  if (bal.balance < 1e3) found.push({ key: k("balance0"), text: `🛑 ${name}: HẾT tiền quảng cáo (số dư ${fmt(bal.balance)}${hmVN(at)}) — nạp ngay` });
  else if (bal.daysLeft != null && bal.daysLeft < 2)
    found.push({ key: k("balance"), text: `💰 ${name}: còn ${fmt(bal.balance)}${hmVN(at)} — sắp hết tiền, cần nạp tiền` });
}
async function campaignResults(acc, since, until) {
  const rows = await gall("act_" + acc.id + "/insights", { level: "campaign", fields: "campaign_id,objective,spend,actions", limit: "200", ...timeArgs(since, until) }, acc.token, 3);
  return rows.map((r) => ({ id: String(r.campaign_id), objective: String(r.objective || ""), spend: num(r.spend), msgs: act(r, MSG), leads: act(r, "lead") || act(r, "onsite_conversion.lead_grouped") }));
}
function costAlert(found, key, name, unit, baseLabel, cur, base, when = "hôm nay", min = FEW_TODAY) {
  const v = costVerdict(cur, base, min);
  if (!v) return;
  const avg = base.spend / base.n, c = cur.spend / cur.n;
  found.push({ key, text: v === "zero" ? `⚠️ ${name}: ${when} đã chi ${fmt(cur.spend)} nhưng chưa có ${unit} nào (${baseLabel} ${fmt(avg)} / ${unit})` : `📈 ${name}: chi phí / ${unit} ${when} ${fmt(c)} (+${Math.round((c / avg - 1) * 100)}% so với ${baseLabel} ${fmt(avg)}) · ${Math.round(cur.n * 10) / 10} ${unit}` });
}
async function phoneAlerts(found, ACCOUNTS, today) {
  const { data } = await admin().from("office_client_extra").select("ref_id,key,data").eq("kind", "pancake").in("key", ["detail_today", "detail_yesterday", "detail_7"]);
  const pages = {};
  for (const r of data || []) (pages[r.ref_id] ||= {})[r.key] = r.data;
  const ph = {};
  for (const p of Object.values(pages)) {
    if (p.detail_today?.range?.cur?.[0] !== today || !p.detail_7?.range || !p.detail_yesterday) continue;
    const from = String(p.detail_7.range.cur[0]);
    const add = (d, f) => {
      for (const a of d?.ads || []) {
        if (!a?.[1]) continue;
        const o = ph[String(a[1])] ||= { y: 0, w: 0, t: 0, from };
        o[f] += num(a[2]);
      }
    };
    add(p.detail_yesterday, "y");
    add(p.detail_7, "w");
    add(p.detail_today, "t");
  }
  const y = addDays(today, -1), d2 = addDays(today, -2);
  await Promise.all(ACCOUNTS.map(async (acc) => {
    const p = ph[String(acc.id)];
    if (!p || !acc.token || p.from > d2) return;
    const baseN = p.w - p.y - p.t;
    if (baseN < 3) return;
    const days = await gall("act_" + acc.id + "/insights", { level: "account", fields: "spend", time_increment: "1", time_range: JSON.stringify({ since: p.from, until: y }) }, acc.token, 1);
    const spendOf = (pred) => days.filter((d) => pred(d.date_start)).reduce((s, d) => s + num(d.spend), 0);
    const nDays = Math.round((Date.parse(d2) - Date.parse(p.from)) / 864e5) + 1;
    costAlert(found, `${today}|${acc.id}|cpr_sdt`, acc.name, "SĐT", `TB ${nDays} ngày trước`, { spend: spendOf((d) => d === y), n: p.y }, { spend: spendOf((d) => d <= d2), n: baseN }, "hôm qua", FEW_FULL);
  }));
}
async function watch() {
  const raw = await loadAccounts(), shown = await shownNames(raw), ACCOUNTS = raw.map(shown);
  const today = isoOf2(vnNow());
  const from = addDays(today, -7), to = addDays(today, -1);
  const [now, base] = await Promise.all([
    Promise.all(ACCOUNTS.map((a) => fetchAccount(a, "today", "today", null, true))),
    Promise.all(ACCOUNTS.map((a) => fetchAccount(a, from, to, null, true)))
  ]);
  const found = [];
  now.forEach((a, i) => {
    if (a.error) return;
    const b = base[i];
    const t = a.totals, k = (type) => `${today}|${a.id}|${type}`;
    if (a.status && a.status !== 1) found.push({ key: k("status"), text: `⛔ ${a.name}: tài khoản không hoạt động (mã ${a.status})` });
    if (a.issues?.length) found.push({ key: k("issues"), text: `🚫 ${a.name}: ${a.issues.length} quảng cáo bị từ chối/có vấn đề` });
    if (a.spendCap > 0 && a.amountSpent / a.spendCap > 0.9) found.push({ key: k("cap"), text: `💸 ${a.name}: đã tiêu ${Math.round(a.amountSpent / a.spendCap * 100)}% giới hạn chi tiêu` });
    else if (a.spendCap > 0 && b && !b.error) {
      const div = ZERO_DEC.has(String(a.currency || "").toUpperCase()) ? 1 : 100;
      const left = (a.spendCap - a.amountSpent) / div, perDay = b.totals.spend / 7;
      if (perDay > 0 && left / perDay < 3) found.push({ key: k("cap_days"), text: `⏳ ${a.name}: giới hạn chi tiêu chỉ còn ${fmt(Math.max(0, left))} — cần nâng giới hạn` });
    }
  });
  await Promise.all(ACCOUNTS.map(async (acc, i) => {
    const a = now[i], b = base[i];
    if (a.error || acc.group !== "conv") return;
    const k = (type) => `${today}|${acc.id}|${type}`;
    try {
      const [tRows, bRows] = await Promise.all([campaignResults(acc, "today", "today"), campaignResults(acc, from, to)]);
      const s = splitByType(tRows, bRows);
      costAlert(found, k("cpr_msg"), acc.name, "tin nhắn", "TB 7 ngày", s.today.msg, s.base.msg);
      costAlert(found, k("cpr_lead"), acc.name, "lead", "TB 7 ngày", s.today.lead, s.base.lead);
    } catch (_) {
      const t = a.totals, bt = b && !b.error ? b.totals : null;
      if (bt) costAlert(found, k("cpr"), acc.name, "kết quả", "TB 7 ngày", { spend: t.spend, n: t.results }, { spend: bt.spend, n: bt.results });
    }
  }));
  if (vnNow().getUTCMinutes() < 15) {
    try {
      await phoneAlerts(found, ACCOUNTS, today);
    } catch (_) {
    }
  }
  try {
    tokenAlerts(found, today, await tokenHealth(ACCOUNTS));
  } catch (_) {
  }
  const mLed = await ledgers(ACCOUNTS.map((a) => a.id));
  for (const acc of ACCOUNTS) {
    const bal = mLed[acc.id] ? await metaBalance(acc, mLed[acc.id]).catch(() => null) : null;
    lowBalance(found, today, acc.id, acc.name, bal);
  }
  const [gNow, gBase] = await Promise.all([gadsReport(today, today, null, true).then((l) => l.map(shown)), gadsReport(to, to, { since: addDays(to, -7), until: addDays(to, -1) }, true)]);
  const hourVN = vnNow().getUTCHours();
  gNow.forEach((a, i) => {
    const t = a.totals, y = gBase[i], k = (type) => `${today}|${a.id}|${type}`;
    const yest = { spend: num(y?.totals?.spend), n: num(y?.totals?.results) }, week = { spend: num(y?.prev?.spend), n: num(y?.prev?.results) };
    if (a.issues.length) found.push({ key: k("issues"), text: `🚫 ${a.name}: ${a.issues[0].name}` });
    if (a.status && a.status !== "ENABLED") found.push({ key: k("status"), text: `⛔ ${a.name}: tài khoản Google ở trạng thái ${a.status}` });
    lowBalance(found, today, a.id, a.name, a.bal, a.lastSync);
    const gb = a.bal;
    if (gb?.source === "google_budget" && num(gb.limit) > 0 && gb.balance > 0 && gb.balance / num(gb.limit) < 0.1 && gb.daysLeft != null && gb.daysLeft >= 2 && gb.daysLeft < 7)
      found.push({ key: k("budget10"), text: `💰 ${a.name}: còn ${fmt(gb.balance)} — cần nạp tiền` });
    if (hourVN >= 9 && (!a.lastSync || Date.now() - Date.parse(a.lastSync) > 3 * 36e5))
      found.push({ key: k("stale"), text: `⏸ ${a.name}: script Google Ads chưa đẩy số >3 giờ — kiểm tra lịch chạy script` });
    if (googleSilent(t, week)) found.push({ key: k("noresult"), text: `⚠️ ${a.name}: hôm nay tiêu ${fmt(t.spend)} nhưng 0 chuyển đổi (Google có thể trễ vài giờ)` });
    if (a.lastSync && vnDateOf(a.lastSync) >= today) costAlert(found, k("cpr"), a.name, "chuyển đổi", "TB 7 ngày trước", yest, week, "hôm qua", FEW_FULL);
  });
  const sync = Object.fromEntries(gNow.map((a) => [a.id, a.lastSync]));
  const lines = (await alertsToPush(holdTopup(found, sync, await googleTopup()))).map((f) => f.text);
  const sent = lines.length ? await notify("🔔 Cảnh báo Quảng cáo", lines) : [];
  return { checked: now.length + gNow.length, alerts: lines, sent, errors: now.filter((a) => a.error).map((a) => a.name + ": " + a.error) };
}
async function daily() {
  const raw = await loadAccounts(), shown = await shownNames(raw), ACCOUNTS = raw.map(shown);
  const y = addDays(isoOf2(vnNow()), -1);
  const [day, week] = await Promise.all([
    Promise.all(ACCOUNTS.map((a) => fetchAccount(a, y, y, null, true))),
    Promise.all(ACCOUNTS.map((a) => fetchAccount(a, addDays(y, -6), y, null, true)))
  ]);
  const gDay = (await gadsReport(y, y, null, true)).map(shown);
  const split = await Promise.all(ACCOUNTS.map(async (a) => {
    if (a.group !== "conv") return null;
    try {
      return splitByType(await campaignResults(a, y, y), []).today;
    } catch (_) {
      return null;
    }
  }));
  const [dd, mm] = [y.slice(8, 10), y.slice(5, 7)];
  const lines = [];
  for (const group of ["conv", "brand"]) {
    lines.push(group === "conv" ? "🎯 CHUYỂN ĐỔI" : "📣 THƯƠNG HIỆU");
    for (const g of gDay) if (g.group === group) {
      const t = g.totals;
      lines.push(`• ${g.name} (Google): ${fmt(t.spend)} · ${Math.round(t.results * 10) / 10} CĐ · ${t.cpr ? fmt(t.cpr) + " / chuyển đổi" : "—"}`);
    }
    day.forEach((a, i) => {
      if (a.group !== group) return;
      if (a.error) {
        lines.push(`• ${a.name}: lỗi — ${a.error}`);
        return;
      }
      const t = a.totals;
      if (group === "conv") {
        const per = (n, unit, b) => !n ? "" : !b ? `${n} ${unit} (${fmt(t.spend / n)} / ${unit})` : b.n ? `${n} ${unit} (${fmt(b.spend / b.n)} / ${unit})` : `${n} ${unit}`;
        lines.push(`• ${a.name}: ${fmt(t.spend)} · ${[per(t.msgs, "tin nhắn", split[i]?.msg), per(t.leads, "lead", split[i]?.lead)].filter(Boolean).join(" · ") || "0 kết quả"}`);
      } else {
        const w = week[i];
        const f = w && !w.error ? w.totals.frequency : 0;
        lines.push(`• ${a.name}: ${fmt(t.spend)} · tiếp cận ${t.reach.toLocaleString("vi-VN")} · tần suất 7N ${f.toFixed(2)}`);
      }
    });
    lines.push("");
  }
  const sent = await notify(`📊 Quảng cáo ngày ${dd}/${mm}`, lines);
  return { date: y, sent };
}
var cidOf = (v) => String(v || "").replace(/\D/g, "");
async function kvGet(k) {
  const { data } = await admin().from("qws_ads_kv").select("v").eq("k", k).maybeSingle();
  return data?.v || null;
}
async function kvSet(k, v) {
  const { error } = await admin().from("qws_ads_kv").upsert({ k, v, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
  if (error) throw new Error(error.message);
}
async function selectAll(build) {
  const out = [];
  for (let from = 0; ; from += 1e3) {
    const { data, error } = await build().range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...data || []);
    if (!data || data.length < 1e3) break;
  }
  return out;
}
async function upsertChunks(table, rows) {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin().from(table).upsert(rows.slice(i, i + 500));
    if (error) throw new Error(table + ": " + error.message);
  }
}
async function gadsIngest(body) {
  const a = body.account || {};
  const cid = cidOf(a.cid);
  if (!cid) throw new Error("Thiếu customer id");
  const supa = admin();
  const { data: ex } = await supa.from("qws_gads_accounts").select("customer_id").eq("customer_id", cid).maybeSingle();
  const info = {
    name_meta: String(a.name || cid).slice(0, 120),
    currency: a.currency || "VND",
    policy_issues: Number(a.policyIssues) || 0,
    last_sync: (/* @__PURE__ */ new Date()).toISOString(),
    status: a.status || null,
    budget_remaining: a.budget && a.budget.remaining != null ? num(a.budget.remaining) : null,
    budget_limit: a.budget && a.budget.limit != null ? num(a.budget.limit) : null,
    conv_actions: Array.isArray(body.actions) ? body.actions.slice(0, 100) : null
  };
  if (ex) {
    const { error } = await supa.from("qws_gads_accounts").update(info).eq("customer_id", cid);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supa.from("qws_gads_accounts").insert({ customer_id: cid, name: info.name_meta, grp: "conv", active: true, ...info });
    if (error) throw new Error(error.message);
  }
  const camps = (body.campaigns || []).map((c) => ({
    customer_id: cid,
    date: c.date,
    campaign_id: String(c.id),
    campaign_name: c.name,
    campaign_status: c.status,
    channel: c.channel,
    cost: num(c.cost),
    impressions: num(c.imp),
    clicks: num(c.clicks),
    conversions: num(c.conv),
    conv_value: num(c.value),
    search_is: c.sis == null ? null : num(c.sis),
    budget_lost_is: c.blis == null ? null : num(c.blis),
    updated_at: (/* @__PURE__ */ new Date()).toISOString()
  }));
  const kws = (body.keywords || []).map((k) => ({
    customer_id: cid,
    date: k.date,
    ad_group_id: String(k.ag),
    criterion_id: String(k.id),
    keyword: k.text,
    match_type: k.match,
    campaign_name: k.campaign,
    cost: num(k.cost),
    impressions: num(k.imp),
    clicks: num(k.clicks),
    conversions: num(k.conv)
  }));
  const convs = (body.convs || []).map((c) => ({
    customer_id: cid,
    date: c.date,
    campaign_id: String(c.id),
    action_name: String(c.action || "?").slice(0, 200),
    category: c.cat || null,
    conversions: num(c.conv),
    conv_value: num(c.value),
    all_conversions: num(c.all)
  }));
  await upsertChunks("qws_gads_daily", camps);
  await upsertChunks("qws_gads_kw_daily", kws);
  await upsertChunks("qws_gads_conv_daily", convs);
  return { ok: true, cid, campaigns: camps.length, keywords: kws.length, convs: convs.length };
}
function gMetrics(rows) {
  let spend = 0, impressions = 0, clicks = 0, conv = 0, value = 0, sisW = 0, sisImp = 0, blW = 0, blImp = 0;
  for (const r of rows) {
    const imp = num(r.impressions);
    spend += num(r.cost);
    impressions += imp;
    clicks += num(r.clicks);
    conv += num(r.conversions);
    value += num(r.conv_value);
    if (r.search_is != null) {
      sisW += num(r.search_is) * imp;
      sisImp += imp;
    }
    if (r.budget_lost_is != null) {
      blW += num(r.budget_lost_is) * imp;
      blImp += imp;
    }
  }
  return {
    spend,
    impressions,
    clicks,
    results: conv,
    convValue: value,
    cpr: conv > 0 ? spend / conv : null,
    roas: spend > 0 && value > 0 ? value / spend : null,
    ctr: impressions ? clicks / impressions * 100 : 0,
    cpc: clicks ? spend / clicks : 0,
    cpm: impressions ? spend / impressions * 1e3 : 0,
    searchIS: sisImp ? sisW / sisImp * 100 : null,
    budgetLostIS: blImp ? blW / blImp * 100 : null
  };
}
function groupBy(rows, key) {
  const g = {};
  for (const r of rows) (g[key(r)] = g[key(r)] || []).push(r);
  return g;
}
async function gadsReport(since, until, prev, light = false) {
  const accs = await selectAll(() => admin().from("qws_gads_accounts").select("*").eq("active", true).order("sort").order("created_at"));
  if (!accs.length) return [];
  const ids = accs.map((a) => a.customer_id);
  const from = prev ? prev.since : since;
  const rows = await selectAll(() => admin().from("qws_gads_daily").select("*").in("customer_id", ids).gte("date", from).lte("date", until));
  const kws = light ? [] : await selectAll(() => admin().from("qws_gads_kw_daily").select("*").in("customer_id", ids).gte("date", since).lte("date", until));
  const convs = light ? [] : await selectAll(() => admin().from("qws_gads_conv_daily").select("*").in("customer_id", ids).gte("date", since).lte("date", until));
  const today = isoOf2(vnNow());
  const led = await ledgers(ids.map((c) => "g" + c));
  const anchorDates = Object.values(led).flat().filter((r) => r.kind === "anchor").map((r) => vnDateOf(r.at));
  const balFrom = [addDays(today, -7), ...anchorDates].sort()[0];
  const costRows = await selectAll(() => admin().from("qws_gads_daily").select("customer_id,date,cost").in("customer_id", ids).gte("date", balFrom));
  const balOf = (a) => {
    const mine = costRows.filter((r) => r.customer_id === a.customer_id);
    const sumFrom = (d, to = "9999") => mine.filter((r) => r.date >= d && r.date <= to).reduce((x, r) => x + num(r.cost), 0);
    const avg7 = sumFrom(addDays(today, -7), addDays(today, -1)) / 7;
    if (a.budget_remaining != null) return withDays({ balance: num(a.budget_remaining), limit: a.budget_limit, source: "google_budget" }, avg7);
    return withDays(fromLedger(led["g" + a.customer_id], (d) => sumFrom(d)), avg7);
  };
  return accs.map((a) => {
    const mine = rows.filter((r) => r.customer_id === a.customer_id);
    const cur = mine.filter((r) => r.date >= since && r.date <= until);
    const pr = prev ? mine.filter((r) => r.date >= prev.since && r.date <= prev.until) : null;
    const base = {
      id: "g" + a.customer_id,
      cid: a.customer_id,
      platform: "google",
      name: a.name,
      group: a.grp,
      currency: a.currency,
      cust: a.qws_customer_id || null,
      lastSync: a.last_sync,
      status: a.status,
      issues: a.policy_issues ? [{ name: a.policy_issues + " quảng cáo bị từ chối / hạn chế chính sách", status: "POLICY" }] : [],
      totals: gMetrics(cur),
      prev: pr ? gMetrics(pr) : null,
      bal: balOf(a)
    };
    if (light) return base;
    const daily2 = Object.entries(groupBy(cur, (r) => r.date)).map(([date, l]) => ({ date, ...gMetrics(l) })).sort((x, y) => x.date.localeCompare(y.date));
    const campaigns = Object.entries(groupBy(cur, (r) => r.campaign_id)).map(([id, l]) => ({ id, name: l[0].campaign_name, status: l[l.length - 1].campaign_status, ...gMetrics(l) })).sort((x, y) => y.spend - x.spend);
    const keywords = Object.entries(groupBy(kws.filter((k) => k.customer_id === a.customer_id), (k) => k.ad_group_id + "|" + k.criterion_id)).map(([id, l]) => ({ id, name: l[0].keyword, match: l[0].match_type, campaign: l[0].campaign_name, ...gMetrics(l) })).sort((x, y) => y.spend - x.spend).slice(0, 60);
    const spend = base.totals.spend;
    const byAction = {};
    for (const c of convs.filter((x) => x.customer_id === a.customer_id)) {
      const o = byAction[c.action_name] = byAction[c.action_name] || { name: c.action_name, category: c.category, conversions: 0, allConversions: 0, value: 0 };
      o.conversions += num(c.conversions);
      o.allConversions += num(c.all_conversions);
      o.value += num(c.conv_value);
    }
    for (const ca of a.conv_actions || []) {
      const o = byAction[ca.name] = byAction[ca.name] || { name: ca.name, category: ca.category, conversions: 0, allConversions: 0, value: 0 };
      o.primary = !!ca.primary;
      o.counted = ca.counted !== false;
    }
    const convActions = Object.values(byAction).map((o) => ({ ...o, cpa: o.conversions > 0 ? spend / o.conversions : null })).sort((x, y) => y.allConversions - x.allConversions);
    return { ...base, daily: daily2, campaigns, keywords, convActions };
  });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const body = await req.json().catch(() => ({}));
  const mode = body.mode || "report";
  if (mode === "watch" || mode === "daily") {
    const { data: ok } = await admin().rpc("qws_ads_check_cron_key", { k: req.headers.get("x-cron-key") || "" });
    if (ok !== true) return json({ error: "Sai cron key" }, 401);
    try {
      return json(mode === "watch" ? await watch() : await daily());
    } catch (e) {
      return json({ error: String(e) }, 500);
    }
  }
  if (mode === "gads_ingest" || mode === "gads_status") {
    const key = await kvGet("gads_ingest_key");
    if (!key || req.headers.get("x-ingest-key") !== key) return json({ error: "Sai ingest key" }, 401);
    try {
      if (mode === "gads_ingest") return json(await gadsIngest(body));
      const { data } = await admin().rpc("qws_gads_earliest");
      const earliest = {};
      for (const r of data || []) earliest[r.customer_id] = r.earliest;
      return json({ earliest });
    } catch (e) {
      return json({ error: String(e.message || e) }, 500);
    }
  }
  const OWNER = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  const supa = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY"), {
    global: { headers: { Authorization: req.headers.get("Authorization") || "" } }
  });
  const { data: u } = await supa.auth.getUser();
  const email = (u && u.user && u.user.email || "").toLowerCase();
  if (!email) return json({ error: "Chưa đăng nhập" }, 401);
  let scope = null;
  if (!OWNER || email !== OWNER) {
    const { data: us } = OWNER ? await admin().auth.admin.listUsers({ page: 1, perPage: 200 }) : { data: null };
    const ownerUid = us?.users?.find((x) => (x.email || "").toLowerCase() === OWNER)?.id || "";
    const { data: row } = ownerUid ? await admin().from("qws_workspaces").select("members:data->members").eq("user_id", ownerUid).maybeSingle() : { data: null };
    const mem = (Array.isArray(row?.members) ? row.members : []).find((x) => String(x?.email || "").toLowerCase() === email) || null;
    const acc = adsAccessOf(mem);
    if (acc === "none" || !READ_MODES.includes(mode)) return json({ error: "Chỉ chủ workspace (hoặc thành viên được cấp quyền Quảng cáo — chỉ xem số liệu) dùng được" }, 403);
    scope = await memberScopeOf(admin(), ownerUid, mem);
  }
  const allowedAccIds = async () => {
    const meta = (await loadAccounts(true)).filter((a) => inScopeAcc(scope, a)).map((a) => String(a.id));
    const { data: g } = await admin().from("qws_gads_accounts").select("customer_id,name,qws_customer_id");
    const goo = (g || []).filter((a) => inScopeAcc(scope, { name: a.name, cid: a.customer_id, cust: a.qws_customer_id })).map((a) => "g" + a.customer_id);
    return /* @__PURE__ */ new Set([...meta, ...goo]);
  };
  try {
    if (mode === "config_list") {
      const all2 = await loadAccounts(true);
      const [health, off] = await Promise.all([body.health ? tokenHealth(all2).catch(() => ({})) : {}, officeTokens().catch(() => ({}))]);
      return json({ accounts: all2.map((a) => {
        const h = health[String(a.token || "").slice(-6)], o = off[String(a.id)];
        return { ...safe(a), ...h ? { tokenValid: h.valid, tokenExp: h.exp || 0, tokenErr: h.err || "" } : {}, office: o ? { tail: tail(o), same: o === a.token } : null };
      }) });
    }
    if (mode === "config_discover") {
      const token = String(body.token || "").trim();
      if (!token) return json({ error: "Thiếu token" }, 400);
      const list = await gall("me/adaccounts", { fields: "account_id,name,currency,account_status", limit: "100" }, token, 3);
      const mine = new Map((await loadAccounts(true)).map((a) => [a.id, a]));
      return json({
        accounts: list.map((a) => {
          const k = mine.get(a.account_id);
          return {
            id: a.account_id,
            metaName: a.name,
            currency: a.currency,
            status: a.account_status,
            name: k?.name || a.name,
            brand: k?.brand || "",
            group: k?.group || "conv",
            services: !!k?.services,
            added: !!k
          };
        })
      });
    }
    if (mode === "config_save") {
      const token = String(body.token || "").trim();
      const accs = Array.isArray(body.accounts) ? body.accounts : [];
      if (!token || !accs.length) return json({ error: "Thiếu token hoặc chưa chọn tài khoản" }, 400);
      const rows = accs.map((a, i) => ({
        id: String(a.id).replace(/^act_/, ""),
        name: String(a.name || a.id).slice(0, 80),
        brand: String(a.brand || "").slice(0, 80),
        grp: a.group === "brand" ? "brand" : "conv",
        services: !!a.services,
        token,
        active: true,
        sort: Number(a.sort) || i
      }));
      const { error } = await admin().from(TABLE).upsert(rows);
      if (error) throw new Error(error.message);
      return json({ ok: true, saved: rows.length, officeSynced: await syncOfficeToken(token) });
    }
    if (mode === "config_update") {
      const id = String(body.id || "");
      const p = body.patch || {};
      const patch = {};
      if (p.name != null) patch.name = String(p.name).slice(0, 80);
      if (p.brand != null) patch.brand = String(p.brand).slice(0, 80);
      if (p.cust !== void 0) patch.qws_customer_id = p.cust ? String(p.cust).slice(0, 80) : null;
      if (p.group != null) patch.grp = p.group === "brand" ? "brand" : "conv";
      if (p.services != null) patch.services = !!p.services;
      if (p.active != null) patch.active = !!p.active;
      if (p.sort != null) patch.sort = Number(p.sort) || 0;
      if (p.token) patch.token = String(p.token).trim();
      const { error } = await admin().from(TABLE).update(patch).eq("id", id);
      if (error) throw new Error(error.message);
      return json({ ok: true, ...patch.token ? { officeSynced: await syncOfficeToken(patch.token) } : {} });
    }
    if (mode === "config_delete") {
      const { error } = await admin().from(TABLE).delete().eq("id", String(body.id || ""));
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
    if (mode === "gads_key") {
      let key = await kvGet("gads_ingest_key");
      if (!key || body.rotate) {
        key = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
        await kvSet("gads_ingest_key", key);
      }
      return json({ key });
    }
    if (mode === "gads_list") {
      const accs = await selectAll(() => admin().from("qws_gads_accounts").select("customer_id,name,name_meta,grp,active,policy_issues,last_sync,currency,qws_customer_id").order("sort").order("created_at"));
      return json({ accounts: accs });
    }
    if (mode === "gads_update") {
      const p = body.patch || {}, patch = {};
      if (p.name != null) patch.name = String(p.name).slice(0, 80);
      if (p.group != null) patch.grp = p.group === "brand" ? "brand" : "conv";
      if (p.active != null) patch.active = !!p.active;
      if (p.cust !== void 0) patch.qws_customer_id = p.cust ? String(p.cust).slice(0, 80) : null;
      const { error } = await admin().from("qws_gads_accounts").update(patch).eq("customer_id", cidOf(body.cid));
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
    if (mode === "gads_delete") {
      const cid = cidOf(body.cid);
      for (const t of ["qws_gads_kw_daily", "qws_gads_daily", "qws_gads_accounts"]) {
        const { error } = await admin().from(t).delete().eq("customer_id", cid);
        if (error) throw new Error(error.message);
      }
      return json({ ok: true });
    }
    if (mode === "balance_list") {
      if (scope && !(await allowedAccIds()).has(String(body.accountId || ""))) return json({ error: "Tài khoản này ngoài dự án được giao" }, 403);
      const { data } = await admin().from("qws_ads_balance").select("*").eq("account_id", String(body.accountId || "")).order("at", { ascending: false }).limit(50);
      return json({ rows: data || [] });
    }
    if (mode === "balance_add") {
      const accountId = String(body.accountId || ""), kind = body.kind === "topup" ? "topup" : "anchor", amount = num(body.amount);
      if (!accountId || !(amount > 0 || kind === "anchor" && amount === 0)) return json({ error: "Thiếu tài khoản hoặc số tiền" }, 400);
      let cost_at = 0;
      if (kind === "anchor") {
        const today2 = isoOf2(vnNow());
        if (accountId.startsWith("g")) {
          const { data } = await admin().from("qws_gads_daily").select("cost").eq("customer_id", accountId.slice(1)).eq("date", today2);
          cost_at = (data || []).reduce((a, r) => a + num(r.cost), 0);
        } else {
          const acc = (await loadAccounts(true)).find((a) => a.id === accountId);
          if (acc?.token) cost_at = num((await gall("act_" + acc.id + "/insights", { level: "account", fields: "spend", date_preset: "today" }, acc.token, 1))[0]?.spend);
        }
      }
      const { error } = await admin().from("qws_ads_balance").insert({ account_id: accountId, kind, amount, cost_at, note: String(body.note || "").slice(0, 200) });
      if (error) throw new Error(error.message);
      return json({ ok: true, cost_at });
    }
    if (mode === "balance_delete") {
      const { error } = await admin().from("qws_ads_balance").delete().eq("id", Number(body.id));
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
    if (mode === "alerts_list") {
      const { data } = await admin().from("qws_ads_alerts").select("key,text,account_id,sent_at").gte("sent_at", new Date(Date.now() - 2 * 864e5).toISOString()).order("sent_at", { ascending: false }).limit(50);
      const ok = scope ? await allowedAccIds() : null;
      const st = await alertState().catch(() => null);
      const { data: gs } = await admin().from("qws_gads_accounts").select("customer_id,last_sync").eq("active", true);
      const sync = Object.fromEntries((gs || []).map((g) => ["g" + g.customer_id, g.last_sync]));
      const top = scope ? null : await googleTopup();
      const extra = (key) => {
        if (!isMoneyAlert(key)) return {};
        const at = sync[alertParts(key).acc] || null;
        return { syncAt: at, topup: topupPending(at, top) ? top : null };
      };
      return json({ alerts: (data || []).filter((r) => r.text && (!ok || ok.has(String(r.account_id || "")))).map((r) => ({ ...r, active: alertActive(r.key, st), seenAt: alertSeen(r.key, st), ...extra(r.key) })) });
    }
    const ACCOUNTS = (await loadAccounts()).filter((a) => !scope || inScopeAcc(scope, a));
    const today = isoOf2(vnNow());
    const since = /^\d{4}-\d{2}-\d{2}$/.test(body.since || "") ? body.since : today;
    const until = /^\d{4}-\d{2}-\d{2}$/.test(body.until || "") ? body.until : since;
    const isToday = since === today && until === today;
    const prev = body.compare ? prevPeriod(since, until) : null;
    const balP = ledgers(ACCOUNTS.map((a) => a.id)).then((mLed) => Promise.all(ACCOUNTS.map((a) => mLed[a.id] ? metaBalance(a, mLed[a.id]).catch(() => null) : null))).catch(() => ACCOUNTS.map(() => null));
    const [meta, google, mBal] = await Promise.all([
      Promise.all(ACCOUNTS.map((a) => fetchHealing(a, isToday ? "today" : since, isToday ? "today" : until, prev))),
      gadsReport(since, until, prev).catch((e) => [{ id: "g-error", platform: "google", name: "Google Ads", group: "conv", error: String(e.message || e) }]),
      balP
    ]);
    const all = [...meta.map((a, i) => ({ ...a, platform: "meta", bal: mBal[i] })), ...google];
    const accounts = scope ? all.filter((a) => inScopeAcc(scope, a)) : all;
    return json({ since, until, prev, accounts, scoped: !!scope, updatedAt: Date.now() });
  } catch (e) {
    return json({ error: String(e.message || e) }, 500);
  }
});
