// BẢN GỘP TỰ SINH từ supabase/functions/qws-proxy (scripts/bundle-functions.sh) — đừng sửa tay

// supabase/functions/qws-proxy/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/qws-proxy/scope.js
var squash = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
var featureOf = (action) => {
  const a = String(action || "");
  return a.startsWith("google") ? "web" : a === "fbads" || a === "fbads_batch" ? "ads" : "fanpage";
};
var accessOf = (mem, feature) => {
  if (!mem) return "none";
  const a = mem.access?.[feature];
  if (a != null) return String(a);
  return Array.isArray(mem.perms) && mem.perms.includes(feature) ? "view" : "none";
};
var findMember = (members, email) => {
  const e = String(email || "").toLowerCase();
  return (Array.isArray(members) ? members : []).find((x) => String(x?.email || "").toLowerCase() === e) || null;
};
var inScope = (scope, text, ref) => !scope || ref != null && scope.refs.has(String(ref).replace(/^act_/, "")) || scope.keys.some((k) => squash(text).includes(k));
var linked = (scope, kind, key) => {
  const v = scope?.links?.[kind]?.[key];
  if (v === "none") return false;
  return v ? scope.custs.has(String(v)) : null;
};
var domainOf = (x) => {
  const t = String(x || "").toLowerCase().replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").trim();
  const m = t.match(/(?:[a-z0-9-]+\.)+[a-z]{2,}/);
  return m ? m[0] : t.replace(/\/.*$/, "");
};
var propDomain = (scope, pr) => pr.kind === "ga4" ? Object.keys(scope?.webGa || {}).find((d) => scope.webGa[d] === pr.prop_id) || domainOf(pr.name) : domainOf(pr.prop_id);
var inScopeProp = (scope, pr) => {
  if (!scope) return true;
  const l = linked(scope, "web", propDomain(scope, pr));
  return l ?? inScope(scope, `${pr.name || ""} ${pr.prop_id || ""}`, pr.prop_id);
};
var inScopePage = (scope, pg) => {
  if (!scope) return true;
  const l = linked(scope, "page", String(pg.page_id));
  return l ?? inScope(scope, pg.name, pg.page_id);
};
var inScopeAdAcc = (scope, cust, name, acc) => !scope ? true : cust ? scope.custs.has(String(cust)) : inScope(scope, name, acc);
function buildScope(sc, { customers = [], brands = [], refs = [], links = {}, webGa = {} } = {}) {
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const names = (Array.isArray(customers) ? customers : []).filter((c) => ids.has(String(c.id))).map((c) => String(c.name || ""));
  const sel = selectedBrands(ids, names, brands);
  const keys = [...names, ...sel.flatMap((b) => [b.name, ...String(b.keywords || "").split(/[,;\n]/)])].map(squash).filter((k) => k.length >= 3);
  return {
    keys: [...new Set(keys)],
    refs: new Set((refs || []).map((r) => String(r || "").replace(/^act_/, ""))),
    custs: ids,
    links: links && typeof links === "object" ? links : {},
    webGa: webGa && typeof webGa === "object" ? webGa : {}
  };
}
function selectedBrands(ids, names, brands) {
  return (brands || []).filter((b) => b.qws_customer_id && ids.has(String(b.qws_customer_id)) || names.some((n) => {
    const a = squash(n), c = squash(b.name);
    return a && c && (a.includes(c) || c.includes(a));
  }));
}
var GRAPH_PARAMS = /* @__PURE__ */ new Set(["fields", "date_preset", "time_range", "time_increment", "level", "limit", "metric", "period", "since", "until", "breakdowns", "filtering", "effective_status", "after", "before", "action_attribution_windows", "action_breakdowns", "sort", "summary", "use_account_attribution_setting", "__paging_token", "__previous"]);
var setParams = (u2, params) => {
  for (const [k, v] of Object.entries(params || {})) if (GRAPH_PARAMS.has(k)) u2.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
};
var stripParams = (u2) => {
  for (const k of [...u2.searchParams.keys()]) if (!GRAPH_PARAMS.has(k)) u2.searchParams.delete(k);
};
var asksToken = (u2) => /access_token/i.test(u2.searchParams.get("fields") || "");
var fbPathOk = (pageId, path) => [`${pageId}/insights`, `${pageId}/published_posts`].includes(path);
var fbadsPathOk = (acc, path) => [`act_${acc}/ads`, `act_${acc}/insights`, `act_${acc}/campaigns`].includes(path);
var graphPath = (u2) => u2.pathname.replace(/^\/v\d+\.\d+\//, "").replace(/\/$/, "");
var scrub = (x) => Array.isArray(x) ? x.map(scrub) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== "access_token").map(([k, v]) => [k, scrub(v)])) : x;
var isTokenError = (err) => {
  const e = err?.error || err;
  if (!e) return false;
  return Number(e.code) === 190 || Number(e.code) === 102 || /access token|session has expired|session is invalid|error validating/i.test(String(e.message || e));
};
var batchBody = (reqs) => JSON.stringify(reqs.map((r) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(r.params || {})) q.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const qs = q.toString();
  return { method: "GET", relative_url: r.path + (qs ? "?" + qs : "") };
}));
var batchItem = (it) => {
  if (!it) return { status: 504, data: { error: { message: "Facebook kh\xF4ng tr\u1EA3 k\u1EBFt qu\u1EA3 (qu\xE1 th\u1EDDi gian)" } } };
  let data;
  try {
    data = typeof it.body === "string" ? JSON.parse(it.body) : it.body || {};
  } catch {
    data = { error: { message: "Facebook tr\u1EA3 d\u1EEF li\u1EC7u l\u1ED7i" } };
  }
  const status = Number(it.code) || 500;
  return { status: status === 200 && !data?.error ? 200 : status === 200 ? 400 : status, data };
};

// supabase/functions/qws-proxy/index.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
var G = "https://graph.facebook.com/v23.0/";
var b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
var TOK = /* @__PURE__ */ new Map();
async function cachedToken(key, mk, ttl) {
  const c = TOK.get(key);
  if (c && c.exp > Date.now()) return c.t;
  const t = await mk();
  TOK.set(key, { t, exp: Date.now() + ttl });
  return t;
}
var OWNER_UID = null;
async function ownerUid(admin) {
  if (OWNER_UID) return OWNER_UID;
  const owner = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (!owner) return null;
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  OWNER_UID = data?.users?.find((x) => (x.email || "").toLowerCase() === owner)?.id || null;
  return OWNER_UID;
}
async function googleToken(keyJson) {
  const key = JSON.parse(keyJson);
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const pk = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1e3);
  const enc = (o) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iss: key.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pk, new TextEncoder().encode(unsigned));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }) });
  const j = await r.json();
  if (!j.access_token) throw new Error("Google t\u1EEB ch\u1ED1i kho\xE1");
  return j.access_token;
}
async function memberScopeOf(db, ownerId, mem) {
  const sc = mem?.scope;
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const { data: w } = await db.from("qws_workspaces").select("customers:data->customerList, links:data->settings->reportLinks, webGa:data->settings->webGa").eq("user_id", ownerId).maybeSingle();
  const customers = Array.isArray(w?.customers) ? w.customers : [];
  const names = customers.filter((c) => ids.has(String(c.id))).map((c) => String(c.name || ""));
  const { data: brands } = await db.from("office_brands").select("id,name,keywords,qws_customer_id,client_id").eq("owner_id", ownerId);
  const clientIds = selectedBrands(ids, names, brands || []).map((b) => b.client_id).filter(Boolean);
  let refs = [];
  if (clientIds.length) {
    const { data: src } = await db.from("office_client_sources").select("ref_id").in("client_id", clientIds);
    refs = (src || []).map((s) => String(s.ref_id || ""));
  }
  return buildScope(sc, { customers, brands: brands || [], refs, links: w?.links, webGa: w?.webGa });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const userClient = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: u } = await userClient.auth.getUser();
    const email = (u?.user?.email || "").toLowerCase();
    if (!u?.user) return json({ error: "Ch\u01B0a \u0111\u0103ng nh\u1EADp" }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const { action, ...p } = await req.json();
    const feature = featureOf(action);
    let ownerId = null, scope = null;
    const oid = await ownerUid(admin);
    if (!oid) return json({ error: "M\xE1y ch\u1EE7 ch\u01B0a c\u1EA5u h\xECnh OWNER_EMAIL" }, 500);
    if (u.user.id === oid) ownerId = oid;
    else {
      const { data: row } = await admin.from("qws_workspaces").select("members:data->members").eq("user_id", oid).maybeSingle();
      const m = findMember(row?.members, email);
      if (m && accessOf(m, feature) !== "none") {
        ownerId = oid;
        scope = await memberScopeOf(admin, oid, m);
      }
    }
    if (!ownerId) return json({ error: "B\u1EA1n ch\u01B0a \u0111\u01B0\u1EE3c c\u1EA5p quy\u1EC1n xem m\u1EE5c n\xE0y" }, 403);
    if (action === "google_props") {
      const [{ data: props2 }, { data: conn }] = await Promise.all([
        admin.from("office_google_props").select("kind,prop_id,name,extra,enabled,updated_at").eq("owner_id", ownerId).eq("enabled", true).order("name"),
        admin.from("office_google").select("sa_email,last_sync_at,last_error").eq("owner_id", ownerId).maybeSingle()
      ]);
      return json({ props: (props2 || []).filter((x) => inScopeProp(scope, x)), conn });
    }
    let props = null;
    const googleCall = async (url, body) => {
      const m1 = url.match(/^https:\/\/searchconsole\.googleapis\.com\/webmasters\/v3\/sites\/([^/]+)\/searchAnalytics\/query$/);
      const m2 = url.match(/^https:\/\/analyticsdata\.googleapis\.com\/v1beta\/properties\/(\d+):runReport$/);
      if (!m1 && !m2) return { status: 400, data: { error: "Kh\xF4ng cho ph\xE9p" } };
      const kind = m1 ? "gsc" : "ga4", id = m1 ? decodeURIComponent(m1[1]) : m2[1];
      if (!props) props = (await admin.from("office_google_props").select("kind,prop_id,name").eq("owner_id", ownerId).eq("enabled", true)).data || [];
      const pr = props.find((x) => x.kind === kind && x.prop_id === id);
      if (!pr) return { status: 403, data: { error: "Web/property n\xE0y \u0111ang t\u1EAFt b\xEAn V\u0103n ph\xF2ng AI" } };
      if (scope && !inScopeProp(scope, pr)) return { status: 403, data: { error: "Web n\xE0y ngo\xE0i d\u1EF1 \xE1n \u0111\u01B0\u1EE3c giao" } };
      const tok = await cachedToken("g:" + ownerId, async () => {
        const { data: g } = await admin.from("office_google").select("key_json").eq("owner_id", ownerId).maybeSingle();
        if (!g?.key_json) throw new Error("Ch\u01B0a k\u1EBFt n\u1ED1i Google \u2014 v\xE0o V\u0103n ph\xF2ng AI \u2192 K\u1EBFt n\u1ED1i \u2192 Google \u0111\u1EC3 d\xE1n kho\xE1.");
        return googleToken(g.key_json);
      }, 50 * 6e4);
      const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(body || {}) });
      return { status: r.ok ? 200 : r.status, data: await r.json().catch(() => ({})) };
    };
    if (action === "google") {
      const r = await googleCall(String(p.url || ""), p.body);
      return json(r.data, r.status);
    }
    if (action === "google_batch") {
      const calls = Array.isArray(p.calls) ? p.calls.slice(0, 60) : [];
      const out = await Promise.all(calls.map((c) => googleCall(String(c?.url || ""), c?.body).catch((e) => ({ status: 500, data: { error: String(e?.message || e) } }))));
      return json({ results: out });
    }
    if (action === "fb_pages") {
      const [{ data }, { data: conns }] = await Promise.all([
        admin.from("office_fb_pages").select("page_id,name,category,fans,fb_id,enabled,updated_at").eq("owner_id", ownerId).order("fans", { ascending: false, nullsFirst: false }),
        admin.from("office_fb").select("updated_at").eq("owner_id", ownerId)
      ]);
      const on = (data || []).filter((x) => x.enabled);
      return json({
        pages: on.filter((x) => inScopePage(scope, x)),
        lastSync: (conns || []).map((c) => c.updated_at).sort().pop() || null,
        conns: (conns || []).length,
        offCount: scope ? 0 : (data || []).length - on.length
      });
    }
    if (action === "fb") {
      const pageId = String(p.page_id || "");
      const { data: pg } = await admin.from("office_fb_pages").select("page_id,fb_id,name").eq("owner_id", ownerId).eq("page_id", pageId).eq("enabled", true).maybeSingle();
      if (!pg) return json({ error: "Page n\xE0y \u0111ang t\u1EAFt b\xEAn V\u0103n ph\xF2ng AI" }, 403);
      if (!inScopePage(scope, pg)) return json({ error: "Page n\xE0y ngo\xE0i d\u1EF1 \xE1n \u0111\u01B0\u1EE3c giao" }, 403);
      let pageTok;
      try {
        pageTok = await cachedToken("p:" + pageId, async () => {
          const { data: c } = await admin.from("office_fb").select("token").eq("id", pg.fb_id).maybeSingle();
          if (!c?.token) throw new Error("Ch\u01B0a k\u1EBFt n\u1ED1i Facebook");
          const pt = await (await fetch(`${G}${pageId}?fields=access_token&access_token=${encodeURIComponent(c.token)}`)).json();
          if (!pt.access_token) throw new Error(pt.error?.message || "Token BM kh\xF4ng c\xF3 quy\u1EC1n v\u1EDBi page");
          return pt.access_token;
        }, 30 * 6e4);
      } catch (e) {
        return json({ error: String(e.message || e) }, 400);
      }
      let u2;
      if (p.next) {
        u2 = new URL(String(p.next));
        if (u2.host !== "graph.facebook.com") return json({ error: "Kh\xF4ng cho ph\xE9p" }, 400);
      } else u2 = new URL(G + String(p.path || ""));
      if (!fbPathOk(pageId, graphPath(u2))) return json({ error: "Kh\xF4ng cho ph\xE9p" }, 400);
      stripParams(u2);
      setParams(u2, p.params);
      if (asksToken(u2)) return json({ error: "Kh\xF4ng cho ph\xE9p" }, 400);
      u2.searchParams.set("access_token", pageTok);
      const j = await (await fetch(u2)).json();
      if (j?.paging?.next) j.paging.next = j.paging.next.replace(/access_token=[^&]+&?/, "");
      return json(scrub(j));
    }
    const adsAuth = async (c) => {
      const acc = String(c?.account_id || "").replace(/^act_/, "");
      const path = String(c?.path || "");
      if (!fbadsPathOk(acc, path)) return { err: { status: 400, data: { error: "Kh\xF4ng cho ph\xE9p" } } };
      const { data: ad } = await admin.from("office_fb_ads").select("fb_id,name").eq("owner_id", ownerId).eq("account_id", acc).maybeSingle();
      if (!ad) return { err: { status: 403, data: { error: "T\xE0i kho\u1EA3n qu\u1EA3ng c\xE1o ch\u01B0a k\u1EBFt n\u1ED1i b\xEAn V\u0103n ph\xF2ng AI" } } };
      const { data: qa } = await admin.from("qws_ads_accounts").select("qws_customer_id,token").in("id", [acc, `act_${acc}`]).limit(1).maybeSingle();
      if (!inScopeAdAcc(scope, qa?.qws_customer_id, ad.name, acc)) return { err: { status: 403, data: { error: "T\xE0i kho\u1EA3n n\xE0y ngo\xE0i d\u1EF1 \xE1n \u0111\u01B0\u1EE3c giao" } } };
      const { data: o } = await admin.from("office_fb").select("token").eq("id", ad.fb_id).maybeSingle();
      const tokens = [o?.token, qa?.token].filter((t, i, a) => t && a.indexOf(t) === i);
      if (!tokens.length) return { err: { status: 400, data: { error: "Ch\u01B0a k\u1EBFt n\u1ED1i Facebook" } } };
      const u2 = new URL(G + path);
      setParams(u2, c?.params);
      if (asksToken(u2)) return { err: { status: 400, data: { error: "Kh\xF4ng cho ph\xE9p" } } };
      return { req: { acc, path, params: Object.fromEntries(u2.searchParams) }, tokens };
    };
    const adsUrl = (r, tok) => {
      const u2 = new URL(G + r.path);
      setParams(u2, r.params);
      u2.searchParams.set("access_token", tok);
      return u2;
    };
    const adsOut = (j) => {
      if (j?.paging?.next) delete j.paging.next;
      return scrub(j);
    };
    const adsOne = async (r, tokens) => {
      let j = null;
      for (let i = 0; i < tokens.length; i++) {
        j = await (await fetch(adsUrl(r, tokens[i]))).json().catch(() => ({ error: { message: "Facebook tr\u1EA3 d\u1EEF li\u1EC7u l\u1ED7i" } }));
        if (!(j?.error && isTokenError(j) && i < tokens.length - 1)) break;
      }
      return { status: 200, data: adsOut(j) };
    };
    if (action === "fbads") {
      const a = await adsAuth(p);
      if (a.err) return json(a.err.data, a.err.status);
      const r = await adsOne(a.req, a.tokens);
      return json(r.data, r.status);
    }
    if (action === "fbads_batch") {
      const calls = Array.isArray(p.calls) ? p.calls.slice(0, 50) : [];
      const auth = await Promise.all(calls.map((c) => adsAuth(c).catch((e) => ({ err: { status: 500, data: { error: String(e?.message || e) } } }))));
      const out = auth.map((a) => a.err || null);
      const byTok = /* @__PURE__ */ new Map();
      auth.forEach((a, i) => {
        if (!a.err) byTok.set(a.tokens[0], [...byTok.get(a.tokens[0]) || [], i]);
      });
      await Promise.all([...byTok].map(async ([tok, idx]) => {
        let items = null;
        try {
          const r = await fetch(G, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: tok, include_headers: "false", batch: batchBody(idx.map((i) => auth[i].req)) }) });
          const j = await r.json();
          if (Array.isArray(j) && j.length === idx.length) items = j;
        } catch (_) {
        }
        await Promise.all(idx.map(async (i, k) => {
          const a = auth[i];
          const b = items ? batchItem(items[k]) : null;
          if (!b || b.status === 504) out[i] = await adsOne(a.req, a.tokens);
          else if (b.data?.error && isTokenError(b.data) && a.tokens.length > 1) out[i] = await adsOne(a.req, a.tokens.slice(1));
          else out[i] = { status: 200, data: adsOut(b.data) };
        }));
      }));
      return json({ results: out });
    }
    return json({ error: "H\xE0nh \u0111\u1ED9ng kh\xF4ng h\u1EE3p l\u1EC7" }, 400);
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500);
  }
});
