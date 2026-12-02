// Edge Function: qws-proxy — cho TÀI KHOẢN PHỤ (được chủ cấp quyền "Hiệu quả Website" / "Hiệu quả Fanpage") xem số liệu
// Google Search Console / GA4 / Facebook Page mà KHÔNG lộ khoá: khoá service account (office_google) + token BM (office_fb)
// chỉ đọc ở đây bằng service role. CHỈ ĐỌC: GSC searchAnalytics/query, GA4 runReport, Graph GET của page đang bật.
// 01/11: CHỦ CŨNG đi qua đây — khoá Google / token BM không còn tải về trình duyệt. Chủ = OWNER_EMAIL (secret chung).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { accessOf, asksToken, batchBody, batchItem, buildScope, fbadsPathOk, fbPathOk, featureOf, findMember, graphPath, inScopeAdAcc, inScopePage, inScopeProp, isTokenError, scrub, selectedBrands, setParams, stripParams } from "./scope.js";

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
// 03/12: phần THUẦN (khớp phạm vi, tham số Graph, quyền kiểu cũ) nằm ở ./scope.js để kiểm thử tự động — deploy nhớ gửi kèm.
type Scope = { keys: string[]; refs: Set<string>; custs: Set<string>; links: Record<string, Record<string, string>>; webGa: Record<string, string> } | null;
async function memberScopeOf(db: any, ownerId: string, mem: any): Promise<Scope> {
  const sc = mem?.scope;
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const { data: w } = await db.from("qws_workspaces").select("customers:data->customerList, links:data->settings->reportLinks, webGa:data->settings->webGa").eq("user_id", ownerId).maybeSingle();
  const customers = Array.isArray(w?.customers) ? w.customers : [];
  const names = customers.filter((c: any) => ids.has(String(c.id))).map((c: any) => String(c.name || ""));
  const { data: brands } = await db.from("office_brands").select("id,name,keywords,qws_customer_id,client_id").eq("owner_id", ownerId);
  const clientIds = selectedBrands(ids, names, brands || []).map((b: any) => b.client_id).filter(Boolean);
  let refs: string[] = [];
  if (clientIds.length) {
    const { data: src } = await db.from("office_client_sources").select("ref_id").in("client_id", clientIds);
    refs = (src || []).map((s: any) => String(s.ref_id || ""));
  }
  return buildScope(sc, { customers, brands: brands || [], refs, links: w?.links, webGa: w?.webGa }) as Scope;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
    const { data: u } = await userClient.auth.getUser();
    const email = (u?.user?.email || "").toLowerCase();
    if (!u?.user) return json({ error: "Chưa đăng nhập" }, 401);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { action, ...p } = await req.json();
    const feature = featureOf(action);

    // Chủ (email = OWNER_EMAIL) hoặc thành viên trong dòng workspace CỦA CHỦ (01/11: không còn coi "có dòng workspace" là chủ)
    let ownerId: string | null = null, scope: Scope = null;
    const oid = await ownerUid(admin);
    if (!oid) return json({ error: "Máy chủ chưa cấu hình OWNER_EMAIL" }, 500);
    if (u.user.id === oid) ownerId = oid;
    else {
      const { data: row } = await admin.from("qws_workspaces").select("members:data->members").eq("user_id", oid).maybeSingle();
      const m = findMember(row?.members, email);
      if (m && accessOf(m, feature) !== "none") { ownerId = oid; scope = await memberScopeOf(admin, oid, m); } // perms[] = kiểu phân quyền cũ · giới hạn dự án → chỉ web/page/TK của khách được giao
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
      if (!fbPathOk(pageId, graphPath(u2))) return json({ error: "Không cho phép" }, 400);
      stripParams(u2); // URL "next" cũng chỉ giữ tham số cho phép
      setParams(u2, p.params);
      if (asksToken(u2)) return json({ error: "Không cho phép" }, 400);
      u2.searchParams.set("access_token", pageTok);
      const j = await (await fetch(u2)).json();
      if (j?.paging?.next) j.paging.next = j.paging.next.replace(/access_token=[^&]+&?/, ""); // không trả token về trình duyệt
      return json(scrub(j));
    }
    // ===== Quảng cáo trong TK Meta: chỉ GET act_<id>/ads | insights | campaigns, TK phải có trong office_fb_ads của chủ =====
    // 03/12: token — dùng token BM của Văn phòng AI (office_fb); Facebook báo token hỏng (190) → thử token TK đó ở Cài đặt (qws_ads_accounts)
    // (2 nơi lưu token: đổi 1 bên mà bên kia chưa đổi vẫn xem được số).
    type AdsReq = { acc: string; path: string; params: unknown };
    const adsAuth = async (c: any): Promise<{ err?: { status: number; data: any }; req?: AdsReq; tokens?: string[] }> => {
      const acc = String(c?.account_id || "").replace(/^act_/, "");
      const path = String(c?.path || "");
      if (!fbadsPathOk(acc, path)) return { err: { status: 400, data: { error: "Không cho phép" } } };
      const { data: ad } = await admin.from("office_fb_ads").select("fb_id,name").eq("owner_id", ownerId).eq("account_id", acc).maybeSingle();
      if (!ad) return { err: { status: 403, data: { error: "Tài khoản quảng cáo chưa kết nối bên Văn phòng AI" } } };
      const { data: qa } = await admin.from("qws_ads_accounts").select("qws_customer_id,token").in("id", [acc, `act_${acc}`]).limit(1).maybeSingle();
      if (!inScopeAdAcc(scope, qa?.qws_customer_id, ad.name, acc)) return { err: { status: 403, data: { error: "Tài khoản này ngoài dự án được giao" } } }; // đã gắn "Dự án" → theo gắn đó
      const { data: o } = await admin.from("office_fb").select("token").eq("id", ad.fb_id).maybeSingle();
      const tokens = [o?.token, qa?.token].filter((t, i, a) => t && a.indexOf(t) === i) as string[];
      if (!tokens.length) return { err: { status: 400, data: { error: "Chưa kết nối Facebook" } } };
      const u2 = new URL(G + path);
      setParams(u2, c?.params);
      if (asksToken(u2)) return { err: { status: 400, data: { error: "Không cho phép" } } };
      return { req: { acc, path, params: Object.fromEntries(u2.searchParams) }, tokens }; // 03/12: CHỈ giữ tham số đã lọc (batch dựng relative_url từ đây)
    };
    const adsUrl = (r: AdsReq, tok: string) => { const u2 = new URL(G + r.path); setParams(u2, r.params); u2.searchParams.set("access_token", tok); return u2; };
    const adsOut = (j: any) => { if (j?.paging?.next) delete j.paging.next; return scrub(j); };
    // 1 lệnh, có thử token dự phòng
    const adsOne = async (r: AdsReq, tokens: string[]): Promise<{ status: number; data: any }> => {
      let j: any = null;
      for (let i = 0; i < tokens.length; i++) {
        j = await (await fetch(adsUrl(r, tokens[i]))).json().catch(() => ({ error: { message: "Facebook trả dữ liệu lỗi" } }));
        if (!(j?.error && isTokenError(j) && i < tokens.length - 1)) break;
      }
      return { status: 200, data: adsOut(j) };
    };
    if (action === "fbads") {
      const a = await adsAuth(p);
      if (a.err) return json(a.err.data, a.err.status);
      const r = await adsOne(a.req!, a.tokens!);
      return json(r.data, r.status);
    }
    // 03/12: GOM nhiều lệnh quảng cáo trong 1 lần gọi máy chủ (mục tiêu chiến dịch của mọi TK · QC đang chạy + có chi tiêu)
    // → Graph batch API (1 lượt HTTP / token / ≤50 lệnh). Batch lỗi cả gói → gọi lẻ từng lệnh như cũ. Kết quả GIỐNG gọi lẻ.
    if (action === "fbads_batch") {
      const calls = Array.isArray(p.calls) ? p.calls.slice(0, 50) : [];
      const auth = await Promise.all(calls.map((c: any) => adsAuth(c).catch((e) => ({ err: { status: 500, data: { error: String((e as Error)?.message || e) } } }))));
      const out: { status: number; data: any }[] = auth.map((a: any) => a.err || null);
      const byTok = new Map<string, number[]>();
      auth.forEach((a: any, i: number) => { if (!a.err) byTok.set(a.tokens[0], [...(byTok.get(a.tokens[0]) || []), i]); });
      await Promise.all([...byTok].map(async ([tok, idx]) => {
        let items: any[] | null = null;
        try {
          const r = await fetch(G, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ access_token: tok, include_headers: "false", batch: batchBody(idx.map((i) => (auth[i] as any).req)) }) });
          const j = await r.json();
          if (Array.isArray(j) && j.length === idx.length) items = j;
        } catch (_) { /* gọi lẻ bên dưới */ }
        await Promise.all(idx.map(async (i, k) => {
          const a = auth[i] as any;
          const b = items ? batchItem(items[k]) : null;
          // batch lỗi cả gói / lệnh quá thời gian → gọi lẻ · token BM hỏng → gọi lẻ bằng token dự phòng (Cài đặt)
          if (!b || b.status === 504) out[i] = await adsOne(a.req, a.tokens);
          else if (b.data?.error && isTokenError(b.data) && a.tokens.length > 1) out[i] = await adsOne(a.req, a.tokens.slice(1));
          else out[i] = { status: 200, data: adsOut(b.data) };
        }));
      }));
      return json({ results: out });
    }
    return json({ error: "Hành động không hợp lệ" }, 400);
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500);
  }
});
