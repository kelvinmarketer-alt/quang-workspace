// Báo trạng thái + lịch sử lệnh về app qua Supabase (bảng qws_live_bot), đọc lệnh từ app, gửi thông báo đẩy.
// Không cấu hình SUPABASE_SERVICE_KEY → bỏ qua (bot vẫn chạy, chỉ ghi log trong máy).
const URL_ = (process.env.SUPABASE_URL || "").trim(), KEY = (process.env.SUPABASE_SERVICE_KEY || "").trim();
const H = () => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, "Content-Type": "application/json" });
let lastPush = 0, missing = false, lastData = null;
export async function pushStatus(status, force = false) {
  if (!URL_ || !KEY || missing || (!force && Date.now() - lastPush < 30000) || (force === true && Date.now() - lastPush < 10000)) return; // force "now" = báo ngay (vừa xử lý nút bấm trong app)
  lastPush = Date.now();
  if (!status?.alive) lastData = status; // nhớ bản đầy đủ gần nhất → lúc vòng quét lỗi vẫn báo "còn sống" mà không làm trống thẻ trong app
  const r = await fetch(`${URL_}/rest/v1/qws_live_bot`, { method: "POST", headers: { ...H(), Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ id: "status", data: status, updated_at: new Date().toISOString() }), signal: AbortSignal.timeout(20000) });
  if (r.status === 404) { missing = true; console.log("(Chưa có bảng qws_live_bot trên Supabase — chạy file supabase.sql để bot báo về app)"); }
}
// 26/11: vòng quét lỗi (mạng / Binance chặn IP) → vẫn báo app "bot còn chạy" + lý do, giữ nguyên các số của lần báo đầy đủ trước
export async function pushAlive(extra = {}) {
  return pushStatus({ ...(lastData || {}), ...extra, at: Date.now(), alive: true });
}
// Trạng thái lần trước (đọc lúc khởi động → biết bot đã im lặng bao lâu)
export async function readStatus() {
  if (!URL_ || !KEY) return null;
  try { const r = await fetch(`${URL_}/rest/v1/qws_live_bot?id=eq.status&select=data`, { headers: H(), signal: AbortSignal.timeout(15000) }); if (!r.ok) return null; return (await r.json())[0]?.data || null; } catch { return null; }
}
// Lịch sử lệnh ĐÃ ĐÓNG → dòng 'history' (app hiện bảng lịch sử). Trả true nếu đã ghi được.
export async function pushHistory(trades) {
  if (!URL_ || !KEY || missing) return false;
  try {
    const r = await fetch(`${URL_}/rest/v1/qws_live_bot`, { method: "POST", headers: { ...H(), Prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ id: "history", data: { trades, updatedAt: Date.now() }, updated_at: new Date().toISOString() }), signal: AbortSignal.timeout(20000) });
    return r.ok;
  } catch { return false; }
}
// Thông báo đẩy về điện thoại qua Edge Function qws-send-push (không bao giờ ném lỗi)
let pushWarned = false;
export let lastPush_ = null; // kết quả lần gửi gần nhất { ok, status, at } — lệnh thử báo về app
export async function notify(title, body, tag, url = "/coin?tab=live") {
  if (!URL_ || !KEY) { lastPush_ = { ok: false, status: "thiếu SUPABASE_SERVICE_KEY", at: Date.now() }; return false; }
  try {
    const r = await fetch(`${URL_}/functions/v1/qws-send-push`, { method: "POST", headers: H(), body: JSON.stringify({ title, body, url, tag }), signal: AbortSignal.timeout(15000) });
    if ((r.status === 401 || r.status === 403) && !pushWarned) { pushWarned = true; console.log(`(Không gửi được thông báo: qws-send-push trả ${r.status} — kiểm tra SUPABASE_SERVICE_KEY / cài đặt xác thực của hàm)`); }
    const j = r.ok ? await r.json().catch(() => null) : null; // 23/10: hàm trả từng thiết bị nhận / lỗi → app hiện "điện thoại đã nhận chưa"
    lastPush_ = { ok: r.ok, status: r.status, at: Date.now(), title: String(title || "").slice(0, 80), sent: j?.sent ?? null, total: j?.total ?? null, results: Array.isArray(j?.results) ? j.results.map((x) => ({ host: x.host, ok: !!x.ok, code: x.code ?? null })) : null };
    return r.ok;
  } catch (e) { lastPush_ = { ok: false, status: e.message, at: Date.now() }; return false; }
}
// 14/11: chỉ đọc mốc sửa của lệnh từ app (vài chục byte) — bot dò lúc nghỉ giữa 2 vòng để bấm nút trong app có hiệu lực ngay
export async function commandStamp() {
  if (!URL_ || !KEY || missing) return null;
  const r = await fetch(`${URL_}/rest/v1/qws_live_bot?id=eq.command&select=updated_at`, { headers: H(), signal: AbortSignal.timeout(10000) });
  if (!r.ok) return null;
  return (await r.json())[0]?.updated_at || null;
}
export async function readCommand() {
  if (!URL_ || !KEY || missing) return null;
  const r = await fetch(`${URL_}/rest/v1/qws_live_bot?id=eq.command&select=data`, { headers: H(), signal: AbortSignal.timeout(20000) });
  if (!r.ok) return null;
  const j = await r.json(); return j[0]?.data || null;
}

// Cấu hình phiên DEMO trong app (settings.paperBot) → bot thật dùng CÙNG luật (cặp, khung, setup, bộ lọc, tối ưu, bài học)
// Nhật ký thay đổi luật (settings.paperBotLog — app ghi khi tắt/bật cặp, khung, đổi cài đặt bot…) cho báo cáo tuần
export async function readRulesLog() {
  if (!URL_ || !KEY) return [];
  const r = await fetch(`${URL_}/rest/v1/qws_workspaces?select=pb:data->settings->paperBot,log:data->settings->paperBotLog`, { headers: H(), signal: AbortSignal.timeout(30000) });
  if (!r.ok) return [];
  // cùng workspace với phiên Demo; 09/12: phiên Demo đã cất (bỏ tab Demo) → lấy workspace có nhật ký
  const rows = (await r.json()).filter((x) => (x.pb && x.pb.cfg) || Array.isArray(x.log)).sort((a, b) => (b.pb?.createdAt || 0) - (a.pb?.createdAt || 0) || (Array.isArray(b.log) ? b.log.length : 0) - (Array.isArray(a.log) ? a.log.length : 0));
  return Array.isArray(rows[0]?.log) ? rows[0].log : [];
}
export async function readDemoSession() {
  if (!URL_ || !KEY) return null;
  const r = await fetch(`${URL_}/rest/v1/qws_workspaces?select=pb:data->settings->paperBot`, { headers: H(), signal: AbortSignal.timeout(30000) });
  if (!r.ok) return null;
  const rows = await r.json();
  return rows.map((x) => x.pb).filter((x) => x && x.cfg).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))[0] || null;
}
