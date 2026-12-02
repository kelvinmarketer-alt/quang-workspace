// Edge Function: qws-proxy — cho TÀI KHOẢN PHỤ (được chủ cấp quyền "Hiệu quả Website" / "Hiệu quả Fanpage") xem số liệu
// Google Search Console / GA4 / Facebook Page mà KHÔNG lộ khoá: khoá service account (office_google) + token BM (office_fb)
// chỉ đọc ở đây bằng service role. CHỈ ĐỌC: GSC searchAnalytics/query, GA4 runReport, Graph GET của page đang bật.
// 01/11: CHỦ CŨNG đi qua đây — khoá Google / token BM không còn tải về trình duyệt. Chủ = OWNER_EMAIL (secret chung).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
const G = "https://graph.facebook.com/v23.0/";

const b64url = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
// 01/11: chủ cũng đi qua đây (khoá Google / token BM không còn về trình duyệt) → nhớ token trong phiên máy chủ
const TOK = new Map<string, { t: string; exp: number }>();
async function cachedToken(key: string, mk: () => Promise<string>, ttl: number) {
  const c = TOK.get(key);
  if (c && c.exp > Date.now()) return c.t;
  const t = await mk();
  TOK.set(key, { t, exp: Date.now() + ttl });
  return t;
}
// Không bao giờ trả token về trình duyệt (kể cả khi Graph trả lồng trong dữ liệu)
const scrub = (x: any): any => (Array.isArray(x) ? x.map(scrub) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== "access_token").map(([k, v]) => [k, scrub(v)])) : x);
let OWNER_UID: string | null = null;
async function ownerUid(admin: any) {
  if (OWNER_UID) return OWNER_UID;
  const owner = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (!owner) return null;
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  OWNER_UID = data?.users?.find((x: any) => (x.email || "").toLowerCase() === owner)?.id || null;
  return OWNER_UID;
}
async function googleToken(keyJson: string) {
  const key = JSON.parse(keyJson);
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const pk = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const now = Math.floor(Date.now() / 1000);
  const enc = (o: unknown) => b64url(new TextEncoder().encode(JSON.stringify(o)));
  const unsigned = `${enc({ alg: "RS256", typ: "JWT" })}.${enc({ iss: key.client_email, scope: "https://www.googleapis.com/auth/webmasters.readonly https://www.googleapis.com/auth/analytics.readonly", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", pk, new TextEncoder().encode(unsigned));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${b64url(sig)}` }) });
  const j = await r.json();
  if (!j.access_token) throw new Error("Google từ chối khoá");
  return j.access_token as string;
}

// ===== PHẠM VI DỰ ÁN của thành viên (21/10) — chủ giới hạn mỗi người chỉ thấy khách/thương hiệu được giao =====
// members[].scope = { all:false, customers:[id khách QWS] }. Khớp: nguồn đã gắn trong Văn phòng AI (office_client_sources.ref_id)
// HOẶC tên / từ khoá thương hiệu nằm trong tên TK quảng cáo · domain web · tên page (bỏ dấu, bỏ khoảng trắng).
const squash = (x: unknown) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");
type Links = { web?: Record<string, string>; page?: Record<string, string> };
type Scope = { keys: string[]; refs: Set<string>; custs: Set<string>; links: Links; webGa: Record<string, string> } | null;
async function memberScopeOf(db: any, ownerId: string, mem: any): Promise<Scope> {
  const sc = mem?.scope;
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const { data: w } = await db.from("qws_workspaces").select("customers:data->customerList, links:data->settings->reportLinks, webGa:data->settings->webGa").eq("user_id", ownerId).maybeSingle();
  const custs = (Array.isArray(w?.customers) ? w.customers : []).filter((c: any) => ids.has(String(c.id)));
  const names = custs.map((c: any) => String(c.name || ""));
  const { data: brands } = await db.from("office_brands").select("id,name,keywords,qws_customer_id,client_id").eq("owner_id", ownerId);
  const sel = (brands || []).filter((b: any) => (b.qws_customer_id && ids.has(String(b.qws_customer_id))) || names.some((n: string) => { const a = squash(n), c = squash(b.name); return a && c && (a.includes(c) || c.includes(a)); }));
  const keys = [...names, ...sel.flatMap((b: any) => [b.name, ...String(b.keywords || "").split(/[,;\n]/)])].map(squash).filter((k) => k.length >= 3);
  const clientIds = sel.map((b: any) => b.client_id).filter(Boolean);
  let refs = new Set<string>();
  if (clientIds.length) {
    const { data: src } = await db.from("office_client_sources").select("ref_id").in("client_id", clientIds);
    refs = new Set((src || []).map((s: any) => String(s.ref_id || "").replace(/^act_/, "")));
  }
  return { keys: [...new Set(keys)], refs, custs: ids, links: (w?.links && typeof w.links === "object" ? w.links : {}) as Links, webGa: (w?.webGa && typeof w.webGa === "object" ? w.webGa : {}) as Record<string, string> };
}
const inScope = (scope: Scope, text: unknown, ref?: unknown) =>
  !scope || (ref != null && scope.refs.has(String(ref).replace(/^act_/, ""))) || scope.keys.some((k) => squash(text).includes(k));
// 02/12: ƯU TIÊN gắn tay của chủ (Cài đặt → gắn kênh ↔ khách: settings.reportLinks, "none" = không thuộc khách nào; TK quảng cáo: "Dự án").
// Chỉ khi CHƯA gắn mới đoán theo tên/từ khoá như cũ (trước chỉ đoán tên → khách tên ngắn/giống nhau có thể lọt kênh của khách khác).
const linked = (scope: Scope, kind: "web" | "page", key: string): boolean | null => {
  const v = scope?.links?.[kind]?.[key];
  if (v === "none") return false;
  return v ? scope!.custs.has(String(v)) : null;
};
const domainOf = (x: unknown) => { const t = String(x || "").toLowerCase().replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").trim(); const m = t.match(/(?:[a-z0-9-]+\.)+[a-z]{2,}/); return m ? m[0] : t.replace(/\/.*$/, ""); };
const propDomain = (scope: Scope, pr: any) => (pr.kind === "ga4" ? Object.keys(scope?.webGa || {}).find((d) => scope!.webGa[d] === pr.prop_id) || domainOf(pr.name) : domainOf(pr.prop_id));
const inScopeProp = (scope: Scope, pr: any) => { if (!scope) return true; const l = linked(scope, "web", propDomain(scope, pr)); return l ?? inScope(scope, `${pr.name || ""} ${pr.prop_id || ""}`, pr.prop_id); };
const inScopePage = (scope: Scope, pg: any) => { if (!scope) return true; const l = linked(scope, "page", String(pg.page_id)); return l ?? inScope(scope, pg.name, pg.page_id); };
// Tham số Graph được phép (chỉ đọc số liệu) — 02/12: trước nhận MỌI tham số (trừ token)
const GRAPH_PARAMS = new Set(["fields", "date_preset", "time_range", "time_increment", "level", "limit", "metric", "period", "since", "until", "breakdowns", "filtering", "effective_status", "after", "before", "action_attribution_windows", "action_breakdowns", "sort", "summary", "use_account_attribution_setting", "__paging_token", "__previous"]);
const setParams = (u2: URL, params: unknown) => { for (const [k, v] of Object.entries((params as Record<string, unknown>) || {})) if (GRAPH_PARAMS.has(k)) u2.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v)); };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: u } = await userClient.auth.getUser();
    const email = (u?.user?.email || "").toLowerCase();
    if (!u?.user) return json({ error: "Chưa đăng nhập" }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { action, ...p } = await req.json();
    const feature = String(action || "").startsWith("google") ? "web" : action === "fbads" ? "ads" : "fanpage";

    // Chủ (email = OWNER_EMAIL) hoặc thành viên trong dòng workspace CỦA CHỦ (01/11: không còn coi "có dòng workspace" là chủ)
    let ownerId: string | null = null, scope: Scope = null;
    const oid = await ownerUid(admin);
    if (!oid) return json({ error: "Máy chủ chưa cấu hình OWNER_EMAIL" }, 500);
    if (u.user.id === oid) ownerId = oid;
    else {
      const { data: row } = await admin.from("qws_workspaces").select("members:data->members").eq("user_id", oid).maybeSingle();
      const m = (Array.isArray(row?.members) ? row.members : []).find((x: { email?: string }) => (x.email || "").toLowerCase() === email);
      const acc = m?.access?.[feature] ?? ((Array.isArray(m?.perms) && m.perms.includes(feature)) ? "view" : "none"); // perms[] = kiểu phân quyền cũ
      if (m && acc !== "none") { ownerId = oid; scope = await memberScopeOf(admin, oid, m); } // giới hạn dự án → chỉ web/page/TK của khách được giao
    }
    if (!ownerId) return json({ error: "Bạn chưa được cấp quyền xem mục này" }, 403);

    if (action === "google_props") {
      const [{ data: props }, { data: conn }] = await Promise.all([
        admin.from("office_google_props").select("kind,prop_id,name,extra,enabled,updated_at").eq("owner_id", ownerId).eq("enabled", true).order("name"),
        admin.from("office_google").select("sa_email,last_sync_at,last_error").eq("owner_id", ownerId).maybeSingle(),
      ]);
      return json({ props: (props || []).filter((x: any) => inScopeProp(scope, x)), conn });
    }
    // 1 lệnh Google (GSC searchAnalytics / GA4 runReport) — kiểm web đang bật + trong phạm vi, rồi gọi bằng token đã nhớ
    let props: any[] | null = null;
    const googleCall = async (url: string, body: unknown): Promise<{ status: number; data: any }> => {
      const m1 = url.match(/^https:\/\/searchconsole\.googleapis\.com\/webmasters\/v3\/sites\/([^/]+)\/searchAnalytics\/query$/);
      const m2 = url.match(/^https:\/\/analyticsdata\.googleapis\.com\/v1beta\/properties\/(\d+):runReport$/);
      if (!m1 && !m2) return { status: 400, data: { error: "Không cho phép" } };
      const kind = m1 ? "gsc" : "ga4", id = m1 ? decodeURIComponent(m1[1]) : m2![1];
      if (!props) props = (await admin.from("office_google_props").select("kind,prop_id,name").eq("owner_id", ownerId).eq("enabled", true)).data || [];
      const pr = props.find((x: any) => x.kind === kind && x.prop_id === id);
      if (!pr) return { status: 403, data: { error: "Web/property này đang tắt bên Văn phòng AI" } };
      if (scope && !inScopeProp(scope, pr)) return { status: 403, data: { error: "Web này ngoài dự án được giao" } };
      const tok = await cachedToken("g:" + ownerId, async () => {
        const { data: g } = await admin.from("office_google").select("key_json").eq("owner_id", ownerId).maybeSingle();
        if (!g?.key_json) throw new Error("Chưa kết nối Google — vào Văn phòng AI → Kết nối → Google để dán khoá.");
        return googleToken(g.key_json);
      }, 50 * 60000);
      const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify(body || {}) });
      return { status: r.ok ? 200 : r.status, data: await r.json().catch(() => ({})) };
    };
    if (action === "google") {
      const r = await googleCall(String(p.url || ""), p.body);
      return json(r.data, r.status);
    }
    // 01/11: GOM nhiều lệnh Google trong 1 lần gọi (Trung tâm báo cáo trước ~40 lần gọi máy chủ / lần mở)
    if (action === "google_batch") {
      const calls = Array.isArray(p.calls) ? p.calls.slice(0, 60) : [];
      const out = await Promise.all(calls.map((c: any) => googleCall(String(c?.url || ""), c?.body).catch((e) => ({ status: 500, data: { error: String((e as Error)?.message || e) } }))));
      return json({ results: out });
    }
    if (action === "fb_pages") {
      const [{ data }, { data: conns }] = await Promise.all([
        admin.from("office_fb_pages").select("page_id,name,category,fans,fb_id,enabled,updated_at").eq("owner_id", ownerId).order("fans", { ascending: false, nullsFirst: false }),
        admin.from("office_fb").select("updated_at").eq("owner_id", ownerId),
      ]);
      const on = (data || []).filter((x: any) => x.enabled);
      return json({
        pages: on.filter((x: any) => inScopePage(scope, x)),
        lastSync: (conns || []).map((c: any) => c.updated_at).sort().pop() || null,
        conns: (conns || []).length, offCount: scope ? 0 : (data || []).length - on.length,
      });
    }
    if (action === "fb") {
      const pageId = String(p.page_id || "");
      const { data: pg } = await admin.from("office_fb_pages").select("page_id,fb_id,name").eq("owner_id", ownerId).eq("page_id", pageId).eq("enabled", true).maybeSingle();
      if (!pg) return json({ error: "Page này đang tắt bên Văn phòng AI" }, 403);
      if (!inScopePage(scope, pg)) return json({ error: "Page này ngoài dự án được giao" }, 403);
      let pageTok: string;
      try {
        pageTok = await cachedToken("p:" + pageId, async () => {
          const { data: c } = await admin.from("office_fb").select("token").eq("id", pg.fb_id).maybeSingle();
          if (!c?.token) throw new Error("Chưa kết nối Facebook");
          const pt = await (await fetch(`${G}${pageId}?fields=access_token&access_token=${encodeURIComponent(c.token)}`)).json();
          if (!pt.access_token) throw new Error(pt.error?.message || "Token BM không có quyền với page");
          return pt.access_token;
        }, 30 * 60000);
      } catch (e) { return json({ error: String((e as Error).message || e) }, 400); }
      // CHỈ GET 2 nhánh số liệu: "<page_id>/insights" | "<page_id>/published_posts" (+ next = URL phân trang của chính nhánh đó)
      let u2: URL;
      if (p.next) { u2 = new URL(String(p.next)); if (u2.host !== "graph.facebook.com") return json({ error: "Không cho phép" }, 400); }
      else u2 = new URL(G + String(p.path || ""));
      const path = u2.pathname.replace(/^\/v\d+\.\d+\//, "").replace(/\/$/, "");
      if (![`${pageId}/insights`, `${pageId}/published_posts`].includes(path)) return json({ error: "Không cho phép" }, 400);
      for (const k of [...u2.searchParams.keys()]) if (!GRAPH_PARAMS.has(k)) u2.searchParams.delete(k); // URL "next" cũng chỉ giữ tham số cho phép
      setParams(u2, p.params);
      if (/access_token/i.test(u2.searchParams.get("fields") || "")) return json({ error: "Không cho phép" }, 400);
      u2.searchParams.set("access_token", pageTok);
      const j = await (await fetch(u2)).json();
      if (j?.paging?.next) j.paging.next = j.paging.next.replace(/access_token=[^&]+&?/, ""); // không trả token về trình duyệt
      return json(scrub(j));
    }
    if (action === "fbads") {
      // Quảng cáo trong 1 TK Meta: chỉ GET act_<id>/ads | act_<id>/insights, TK phải có trong office_fb_ads của chủ
      const acc = String(p.account_id || "").replace(/^act_/, "");
      const { data: ad } = await admin.from("office_fb_ads").select("fb_id,name").eq("owner_id", ownerId).eq("account_id", acc).maybeSingle();
      if (!ad) return json({ error: "Tài khoản quảng cáo chưa kết nối bên Văn phòng AI" }, 403);
      if (scope) {
        const { data: qa } = await admin.from("qws_ads_accounts").select("qws_customer_id").in("id", [acc, `act_${acc}`]).limit(1).maybeSingle();
        const ok = qa?.qws_customer_id ? scope.custs.has(String(qa.qws_customer_id)) : inScope(scope, ad.name, acc); // đã gắn "Dự án" → theo gắn đó
        if (!ok) return json({ error: "Tài khoản này ngoài dự án được giao" }, 403);
      }
      const path = String(p.path || "");
      if (![`act_${acc}/ads`, `act_${acc}/insights`, `act_${acc}/campaigns`].includes(path)) return json({ error: "Không cho phép" }, 400);
      const { data: c } = await admin.from("office_fb").select("token").eq("id", ad.fb_id).maybeSingle();
      if (!c?.token) return json({ error: "Chưa kết nối Facebook" }, 400);
      const u2 = new URL(G + path);
      setParams(u2, p.params);
      if (/access_token/i.test(u2.searchParams.get("fields") || "")) return json({ error: "Không cho phép" }, 400);
      u2.searchParams.set("access_token", c.token);
      const j = await (await fetch(u2)).json();
      if (j?.paging?.next) delete j.paging.next;
      return json(scrub(j));
    }
    return json({ error: "Hành động không hợp lệ" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
