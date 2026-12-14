// Edge Function: qws-sepay — nhận webhook SePay của MỌI tài khoản sếp gắn vào webhook (14/12/2026: TPBank ••8888, BIDV, MB, Vietinbank…) → bảng qws_bank_tx.
// Trang Quỹ của QWS tự hiện 2 tài khoản này cạnh các tài khoản Techcombank; thống kê thu/chi đọc chung bảng.
// Cài: tắt "Verify JWT". Khoá webhook: secret SEPAY_QWS_KEY nếu có, KHÔNG thì máy chủ tự tạo + giữ ở qws_ads_kv "sepay_qws_key"
// (12/12: chủ bấm "Lấy thông tin nối SePay" ở Kế toán → Thu chi → hiện URL + khoá để dán vào SePay, khỏi tạo secret tay).
// Chủ: QWS_OWNER_ID → chủ duy nhất của qws_bank_accounts → tài khoản OWNER_EMAIL. Webhook SePay: kiểu "API Key", URL .../functions/v1/qws-sepay.
// Gửi lại cùng giao dịch không ghi trùng (msg_id = sepay:<id>, unique owner_id+msg_id).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { keyOk, toRow } from "./logic.js";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });

let ownerCache: string | null = Deno.env.get("QWS_OWNER_ID") || null;
async function owner(): Promise<string> {
  if (ownerCache) return ownerCache;
  const { data, error } = await supa.from("qws_bank_accounts").select("owner_id").limit(200);
  if (error) throw new Error(error.message);
  const ids = [...new Set((data || []).map((r: { owner_id: string }) => r.owner_id))];
  if (ids.length === 1) return (ownerCache = ids[0]);
  const email = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (ids.length === 0 && email) {
    const { data: us } = await supa.auth.admin.listUsers({ page: 1, perPage: 200 });
    const id = us?.users?.find((u: { email?: string }) => (u.email || "").toLowerCase() === email)?.id;
    if (id) return (ownerCache = id);
  }
  throw new Error("không xác định được chủ tài khoản — đặt secret QWS_OWNER_ID");
}

// Khoá webhook: secret (nếu sếp đã đặt) hoặc khoá máy chủ tự tạo trong qws_ads_kv (bảng chỉ service role đọc được)
let keyCache: { v: string; at: number } | null = null;
async function hookKey(): Promise<string> {
  const env = Deno.env.get("SEPAY_QWS_KEY");
  if (env) return env;
  if (keyCache && Date.now() - keyCache.at < 60_000) return keyCache.v;
  const { data } = await supa.from("qws_ads_kv").select("v").eq("k", "sepay_qws_key").maybeSingle();
  keyCache = { v: data?.v || "", at: Date.now() };
  return keyCache.v;
}

// Chủ (đăng nhập QWS) lấy URL + khoá để dán vào SePay; chưa có khoá thì tạo
async function ownerKey(req: Request) {
  const token = (req.headers.get("authorization") || "").replace(/^bearer\s+/i, "");
  const { data: u } = await supa.auth.getUser(token);
  if (!u?.user) return json({ error: "Chưa đăng nhập" }, 401);
  if (u.user.id !== (await owner())) return json({ error: "Chỉ chủ workspace lấy được khoá SePay" }, 403);
  const body = await req.json().catch(() => ({}));
  if (body?.mode !== "key") return json({ error: "mode lạ" }, 400);
  let key = await hookKey();
  if (!Deno.env.get("SEPAY_QWS_KEY") && (!key || body.rotate)) {
    key = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const { error } = await supa.from("qws_ads_kv").upsert({ k: "sepay_qws_key", v: key, updated_at: new Date().toISOString() });
    if (error) return json({ error: error.message }, 500);
    keyCache = { v: key, at: Date.now() };
  }
  return json({ key, url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/qws-sepay` });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "chỉ nhận POST" }, 405);
  if (/^\s*bearer\s/i.test(req.headers.get("authorization") || "")) {
    try { return await ownerKey(req); } catch (e) { console.error("qws-sepay key", (e as Error).message); return json({ error: "máy chủ lỗi" }, 500); }
  }
  if (!keyOk(req.headers.get("authorization"), await hookKey())) return json({ success: false, error: "sai khoá" }, 401);
  let p: unknown;
  try { p = await req.json(); } catch { return json({ success: false, error: "không đọc được JSON" }, 400); }
  try {
    const { row, account, error, skip } = toRow(p, await owner());
    if (error) { console.log("qws-sepay payload lỗi:", error); return json({ success: false, error }, 400); }
    if (skip) { console.log("qws-sepay bỏ qua:", skip, "gateway=", (p as { gateway?: string })?.gateway); return json({ success: true, skipped: skip }); } // trả 200 để SePay không gửi lại
    // 14/12: 2 ngân hàng khác nhau trùng 4 số cuối → tài khoản sau lấy đuôi "<NGÂN HÀNG><4 số>" để không lẫn sổ
    const { data: same } = await supa.from("qws_bank_accounts").select("bank").eq("owner_id", account.owner_id).eq("tail", account.tail).maybeSingle();
    if (same && same.bank && same.bank !== row.bank) {
      const t2 = `${String(row.bank).replace(/[^A-Za-z0-9]/g, "").slice(0, 6)}${account.tail}`;
      row.account_tail = t2; account.tail = t2; account.name = `${row.bank} ••${t2}`;
    }
    // Tạo sẵn tên tài khoản lần đầu (đã có thì giữ tên sếp đặt)
    await supa.from("qws_bank_accounts").upsert(account, { onConflict: "owner_id,tail", ignoreDuplicates: true });
    const { error: e } = await supa.from("qws_bank_tx").upsert(row, { onConflict: "owner_id,msg_id", ignoreDuplicates: true });
    if (e) throw new Error(e.message);
    console.log("qws-sepay ghi:", row.msg_id, row.amount);
    return json({ success: true });
  } catch (e) {
    console.error("qws-sepay", (e as Error).message);
    return json({ success: false, error: "máy chủ lỗi" }, 500);
  }
});
