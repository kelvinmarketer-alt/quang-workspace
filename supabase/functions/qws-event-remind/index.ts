// Edge Function: qws-event-remind — đẩy thông báo cho "Nhắc việc" trên Lịch (gia hạn tên miền, hosting…).
// pg_cron gọi 8h và 12h giờ VN (supabase/SETUP-EVENT-REMIND.sql), kèm x-cron-key như qws-meta-ads (khoá trong Vault,
// kiểm bằng RPC qws_ads_check_cron_key) → tắt "Verify JWT". Gọi lặp KHÔNG gửi trùng: ghi dấu
// qws_health k = 'nhac:YYYY-MM-DD' trước khi gửi (app Sức khoẻ không đọc khoá này).
// ?thu=YYYY-MM-DD → chỉ ĐẾM số nhắc của ngày đó, không gửi, không trả tên.
// Secrets dùng lại của qws-send-push: VAPID_PUBLIC, VAPID_PRIVATE.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { dueEventPushes, dayKeyOf, inSendHours } from "./logic.js";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

Deno.serve(async (req) => {
  const now = Date.now();
  const thu = new URL(req.url).searchParams.get("thu") || "";
  const dry = /^\d{4}-\d{2}-\d{2}$/.test(thu);
  const day = dry ? thu : dayKeyOf(now);
  if (!dry) {
    const { data: ok } = await supa.rpc("qws_ads_check_cron_key", { k: req.headers.get("x-cron-key") || "" });
    if (!ok) return json({ error: "Không có quyền" }, 401);
  }
  if (!dry && !inSendHours(now)) return json({ day, skipped: "ngoài giờ gửi" });

  const { data: rows, error } = await supa.from("qws_workspaces").select("user_id, family:data->family");
  if (error) return json({ error: error.message }, 500);

  let due = 0, sent = 0, failed = 0, removed = 0, already = 0;
  for (const w of rows || []) {
    const list = dueEventPushes(w.family, day);
    due += list.length;
    if (dry || !list.length) continue;
    const { data: subs } = await supa.from("qws_push_subs").select("endpoint, sub").eq("user_id", w.user_id);
    const mine = (subs || []).filter((r) => r.sub?.app !== "office"); // máy của Văn phòng AI có nhãn riêng
    if (!mine.length) continue;
    // Ghi dấu TRƯỚC khi gửi (insert: trùng khoá = hôm nay đã nhắc rồi)
    const mark = await supa.from("qws_health").insert({ user_id: w.user_id, k: "nhac:" + day, data: { n: list.length }, updated_at: new Date(now).toISOString() });
    if (mark.error) { if (mark.error.code === "23505") already++; else failed++; continue; }
    webpush.setVapidDetails("mailto:maiconglong1020@gmail.com", Deno.env.get("VAPID_PUBLIC")!, Deno.env.get("VAPID_PRIVATE")!);
    const before = sent;
    for (const msg of list) {
      await Promise.all(mine.map(async (r) => {
        try { await webpush.sendNotification(r.sub, JSON.stringify(msg), { TTL: 86400, urgency: "high" }); sent++; }
        catch (e) {
          const code = (e as { statusCode?: number })?.statusCode;
          if (code === 404 || code === 410) { await supa.from("qws_push_subs").delete().eq("endpoint", r.endpoint); removed++; }
          else failed++;
        }
      }));
    }
    // Không máy nào nhận được → gỡ dấu để lượt 12h gửi lại
    if (sent === before) await supa.from("qws_health").delete().eq("user_id", w.user_id).eq("k", "nhac:" + day);
  }
  return json({ day, dry, due, sent, failed, removed, already });
});
