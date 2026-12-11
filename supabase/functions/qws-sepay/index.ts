// Edge Function: qws-sepay — nhận webhook SePay (CHỈ TPBank ••8888 = tài khoản tổng duy nhất, sếp chốt 11/12/2026; tài khoản khác bỏ qua) → bảng qws_bank_tx.
// Trang Quỹ của QWS tự hiện 2 tài khoản này cạnh các tài khoản Techcombank; thống kê thu/chi đọc chung bảng.
// Cài: tắt "Verify JWT"; secret SEPAY_QWS_KEY (khoá RIÊNG, khác khoá webhook nạp xu 2bkin). QWS_OWNER_ID không bắt buộc
// (không đặt thì lấy chủ duy nhất của qws_bank_accounts). Webhook SePay: kiểu "API Key", URL .../functions/v1/qws-sepay.
// Gửi lại cùng giao dịch không ghi trùng (msg_id = sepay:<id>, unique owner_id+msg_id).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { keyOk, toRow } from "./logic.js";

const supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });

let ownerCache: string | null = Deno.env.get("QWS_OWNER_ID") || null;
async function owner(): Promise<string> {
  if (ownerCache) return ownerCache;
  const { data, error } = await supa.from("qws_bank_accounts").select("owner_id").limit(200);
  if (error) throw new Error(error.message);
  const ids = [...new Set((data || []).map((r: { owner_id: string }) => r.owner_id))];
  if (ids.length !== 1) throw new Error("không xác định được chủ tài khoản — đặt secret QWS_OWNER_ID");
  return (ownerCache = ids[0]);
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ success: false, error: "chỉ nhận POST" }, 405);
  if (!keyOk(req.headers.get("authorization"), Deno.env.get("SEPAY_QWS_KEY"))) return json({ success: false, error: "sai khoá" }, 401);
  let p: unknown;
  try { p = await req.json(); } catch { return json({ success: false, error: "không đọc được JSON" }, 400); }
  try {
    const { row, account, error, skip } = toRow(p, await owner());
    if (error) return json({ success: false, error }, 400);
    if (skip) return json({ success: true, skipped: skip }); // trả 200 để SePay không gửi lại
    // Tạo sẵn tên tài khoản lần đầu (đã có thì giữ tên sếp đặt)
    await supa.from("qws_bank_accounts").upsert(account, { onConflict: "owner_id,tail", ignoreDuplicates: true });
    const { error: e } = await supa.from("qws_bank_tx").upsert(row, { onConflict: "owner_id,msg_id", ignoreDuplicates: true });
    if (e) throw new Error(e.message);
    return json({ success: true });
  } catch (e) {
    console.error("qws-sepay", (e as Error).message);
    return json({ success: false, error: "máy chủ lỗi" }, 500);
  }
});
