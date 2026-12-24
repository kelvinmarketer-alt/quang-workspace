// @ts-nocheck — chạy trên Deno (Supabase Edge Functions).
// Edge Function: qws-health-ingest — nhận giấc ngủ, nhịp tim, vận động do Phím tắt iPhone gửi lên (24/12/2026).
// Phải TẮT "Verify JWT" (Phím tắt không đăng nhập). Bảo vệ bằng mã riêng của từng người: dòng qws_health k='key' do app tạo.
// Ghi vào qws_health: v:YYYY-MM-DD (app chỉ đọc) và raw (mẫu của lần gửi gần nhất để chỉnh bộ đọc). Không cần SQL hay secret thêm.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { TOKEN_RE, parseIngest, mergeVit, summaryText, rawSample } from "./logic.js";

const MAX = 3_000_000;
const say = (text, status = 200) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return say("Chỉ nhận dữ liệu từ Phím tắt.", 405);
  if (Number(req.headers.get("content-length") || 0) > MAX) return say("Dữ liệu quá lớn.", 413);
  let body;
  try {
    const raw = await req.text();
    if (raw.length > MAX) return say("Dữ liệu quá lớn.", 413);
    body = JSON.parse(raw);
  } catch { return say("Phím tắt gửi sai dạng.", 400); }
  const key = String(body?.key || "").trim();
  const badKey = () => say("Mã chưa đúng. Vào app: Sức khoẻ → Cài đặt, sao chép mã rồi dán lại vào phím tắt.", 401);
  if (!TOKEN_RE.test(key)) return badKey();
  try {
    const admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
    const who = await admin.from("qws_health").select("user_id").eq("k", "key").eq("data->>token", key).maybeSingle();
    if (who.error) return say("Máy chủ đang lỗi, lần sau gửi lại.", 500);
    if (!who.data) return badKey();
    const user_id = who.data.user_id, now = Date.now(), at = new Date(now).toISOString();
    const days = parseIngest(body, now);
    const ks = Object.keys(days).map((d) => "v:" + d);
    let old = new Map();
    if (ks.length) {
      const r = await admin.from("qws_health").select("k, data").eq("user_id", user_id).in("k", ks);
      if (r.error) return say("Máy chủ đang lỗi, lần sau gửi lại.", 500);
      old = new Map(r.data.map((x) => [x.k, x.data]));
    }
    const rows = Object.entries(days).map(([d, v]) => ({ user_id, k: "v:" + d, data: mergeVit(old.get("v:" + d), v, now), updated_at: at }));
    rows.push({ user_id, k: "raw", data: rawSample(body, now), updated_at: at });
    const { error } = await admin.from("qws_health").upsert(rows);
    if (error) return say("Chưa lưu được, lần sau gửi lại.", 500);
    return say(summaryText(days));
  } catch {
    return say("Máy chủ đang lỗi, lần sau gửi lại.", 500);
  }
});
