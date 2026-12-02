// Edge Function: qws-ai — gọi OpenAI THAY trình duyệt. Key nằm trong kho riêng của chủ (qws_private.data.openaiKey),
// trình duyệt (kể cả tài khoản phụ) không bao giờ thấy key. Mỗi lần gọi ghi chi phí vào qws_ai_usage.
// Không cần secret thêm: dùng SUPABASE_URL / SUPABASE_ANON_KEY / SUPABASE_SERVICE_ROLE_KEY có sẵn.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });

// Giá USD / 1 triệu token (input, output)
const PRICE: Record<string, [number, number]> = {
  "gpt-4o": [2.5, 10], "gpt-4o-mini": [0.15, 0.6], "gpt-4.1": [2, 8], "gpt-4.1-mini": [0.4, 1.6], "gpt-4.1-nano": [0.1, 0.4],
};
const ALLOWED = Object.keys(PRICE);
// 02/12: thành viên chỉ dùng AI của tính năng mình được cấp quyền (trước: ai trong members cũng gọi được mọi loại, kể cả đọc thẻ/ngân hàng)
// feature (app gửi) → quyền trang cần có (một trong các quyền). Không có trong bảng = CHỈ CHỦ.
const NEED: Record<string, string[]> = {
  import: ["customers"], message: ["customers"], resources: ["resources", "customers"], expense: ["ketoan"],
  ads: ["ads"], web: ["web"], fanpage: ["fanpage"], market: ["coinMarket", "coin"], report: ["dashboard", "customers"],
  "suc-khoe-mon-an": ["*"], // nhật ký ăn uống của chính người dùng
};
const MEMBER_DAILY = 60; // lượt AI / ngày / thành viên (chặn tốn tiền key của chủ)
let OWNER_UID: string | null = null;
async function ownerUid(admin: any) {
  if (OWNER_UID) return OWNER_UID;
  const owner = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (!owner) return null;
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  OWNER_UID = data?.users?.find((x: any) => (x.email || "").toLowerCase() === owner)?.id || null;
  return OWNER_UID;
}
const accessOf = (m: any, key: string) => {
  if (m?.access && m.access[key] != null) return m.access[key];
  if (key === "coinMarket" && m?.access?.coin && m.access.coin !== "none") return "view";
  return Array.isArray(m?.perms) && m.perms.includes(key) ? "view" : "none"; // perms[] = kiểu phân quyền cũ
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const auth = req.headers.get("Authorization") || "";
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await userClient.auth.getUser();
    const user = u?.user;
    if (!user) return json({ error: "Chưa đăng nhập" }, 401);
    const email = (user.email || "").toLowerCase();
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    // Chủ = OWNER_EMAIL (như qws-proxy); thành viên = email nằm trong members của chủ. Chưa cấu hình OWNER_EMAIL → cách cũ.
    let ownerId: string | null = null, member: any = null;
    const oid = await ownerUid(admin);
    if (oid) {
      if (user.id === oid) ownerId = oid;
      else {
        const { data: row } = await admin.from("qws_workspaces").select("members:data->members").eq("user_id", oid).maybeSingle();
        member = (Array.isArray(row?.members) ? row.members : []).find((m: { email?: string }) => (m.email || "").toLowerCase() === email) || null;
        if (member) ownerId = oid;
      }
    } else {
      const own = await admin.from("qws_workspaces").select("user_id").eq("user_id", user.id).maybeSingle();
      if (own.data) ownerId = user.id;
      else {
        const { data: rows } = await admin.from("qws_workspaces").select("user_id, members:data->members");
        for (const r of rows || []) {
          const ms = Array.isArray(r.members) ? r.members : [];
          const m = ms.find((x: { email?: string }) => (x.email || "").toLowerCase() === email);
          if (m) { ownerId = r.user_id; member = m; break; }
        }
      }
    }
    if (!ownerId) return json({ error: "Không thuộc workspace nào" }, 403);

    const priv = await admin.from("qws_private").select("data").eq("user_id", ownerId).maybeSingle();
    const key = (priv.data?.data?.openaiKey || "").trim();
    if (!key) return json({ error: "Chủ workspace chưa nhập API key OpenAI (Cài đặt → AI)." }, 400);

    const { feature = "khac", body } = await req.json();
    if (!body || !Array.isArray(body.messages)) return json({ error: "Thiếu nội dung gửi AI" }, 400);
    if (member) {
      const need = NEED[String(feature)];
      if (!need || (need[0] !== "*" && !need.some((k) => accessOf(member, k) !== "none"))) return json({ error: "Bạn chưa được cấp quyền dùng AI cho mục này" }, 403);
      const dayStart = new Date(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }) + "T00:00:00+07:00").toISOString();
      const { count } = await admin.from("qws_ai_usage").select("id", { count: "exact", head: true }).eq("actor_email", email).gte("created_at", dayStart);
      if ((count || 0) >= MEMBER_DAILY) return json({ error: `Đã dùng hết ${MEMBER_DAILY} lượt AI hôm nay — mai dùng tiếp hoặc nhờ chủ workspace` }, 429);
    }
    const model = ALLOWED.includes(body.model) ? body.model : "gpt-4o-mini";
    // 01/11: chỉ cho qua các tham số app dùng (không cho n / tham số tốn tiền khác)
    const payload: Record<string, unknown> = { messages: body.messages, model, max_tokens: Math.min(Number(body.max_tokens) || 4000, 8000) };
    for (const k of ["temperature", "response_format"]) if (body[k] !== undefined) payload[k] = body[k];

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(90000), // 03/12: OpenAI treo thì trả lỗi rõ thay vì chờ tới khi hàm bị cắt
      body: JSON.stringify(payload),
    });
    const data = await r.json().catch((e) => { if (e?.name === "TimeoutError") throw e; return {}; });
    if (!r.ok) return json({ error: "OpenAI lỗi: " + (data?.error?.message || r.status) }, 502);
    if (!Array.isArray(data?.choices)) return json({ error: "OpenAI trả dữ liệu rỗng — thử lại." }, 502); // 03/12

    const pt = data.usage?.prompt_tokens || 0, ct = data.usage?.completion_tokens || 0;
    const [pi, po] = PRICE[model];
    const cost = (pt * pi + ct * po) / 1e6;
    await admin.from("qws_ai_usage").insert({ owner_id: ownerId, actor_email: email, feature: String(feature).slice(0, 40), model, prompt_tokens: pt, completion_tokens: ct, cost_usd: cost });
    return json(data);
  } catch (e) {
    const err = e as Error;
    if (err?.name === "TimeoutError") return json({ error: "OpenAI phản hồi quá lâu (90 giây) — thử lại sau ít phút." }, 504);
    return json({ error: String(err?.message || e) }, 500);
  }
});
