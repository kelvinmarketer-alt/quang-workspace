// Tên và cách xử lý từng kết nối trong office_health, viết bằng lời thường. Dùng chung cho trang Kết nối.
export const HEALTH_NAME = (k) => (k.startsWith("runner:") ? `Máy chạy ${k.slice(7)}` : k.startsWith("git:") ? `Lưu kết quả lên GitHub (${k.slice(4)})` : k.startsWith("claude:") ? `Claude trên máy ${k.slice(7)}` : k === "versions" ? "Phiên bản máy chạy" : { zalo: "Bộ nghe Zalo", fabi: "FABI (Phi Trường)", facebook: "Facebook Page", google: "Google Search Console + GA4", youtube: "YouTube", pancake: "Pancake", drive: "Google Drive", "google-drive": "Google Drive/Sheets (máy Windows)", grab: "Grab Merchant", shopeefood: "ShopeeFood Partner", gbp: "Google Maps", systems: "App / web / bot dự án", checklist: "Checklist tiến độ tự cập nhật", sapo: "Sapo (Busansan)", gads: "Google Ads", qws_bot: "Bot giao dịch QWS" }[k] || (k.startsWith("app-") ? `App ${k.slice(4).toUpperCase()} (đọc dữ liệu)` : k));
// Khoá bật / tắt nguồn (prefs.sources_off) của 1 dòng sức khoẻ: Grab + ShopeeFood chung công tắc "partner", app riêng dùng "app:<MÃ>"
export const healthSource = (k) => (k === "grab" || k === "shopeefood" ? "partner" : k.startsWith("app-") ? `app:${k.slice(4).toUpperCase()}` : k);
// Nguồn máy tự ghi đều đặn: quá số phút này không có tín hiệu thì đèn không còn xanh, dù dòng cuối báo tốt (bộ nghe chết thì không ghi lỗi nào).
// Dùng chung web + runner/runner.mjs (báo sếp). Khoá theo phần trước dấu ":" (runner:<máy> → runner). 0 / không có = không xét quá hạn. Dòng tự ghi detail.stale_min thì theo dòng đó.
export const HEALTH_STALE = { runner: 10, zalo: 20, facebook: 780, google: 780, systems: 120, qws_bot: 20 }; // qws_bot 10 → 20 (09/11: báo nháy "mất tín hiệu 17 phút")
export const staleMin = (r) => r.detail?.stale_min ?? HEALTH_STALE[r.key.split(":")[0]] ?? 0;
export const healthStale = (r, now = Date.now()) => { const m = staleMin(r); return m > 0 && (now - new Date(r.updated_at)) / 60000 > m; };
export const healthBad = (r) => !r.ok || healthStale(r);
const agoText = (t) => { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 60 ? `${m} phút` : m < 2880 ? `${Math.round(m / 60)} giờ` : `${Math.round(m / 1440)} ngày`; };
export const healthMsg = (r) => (r.ok && healthStale(r) ? `Không có tín hiệu mới trong ${agoText(r.updated_at)}. Số của nguồn này có thể đã cũ.` : r.detail?.msg || "Đang lỗi");
// Dòng lỗi sếp đã bảo bỏ qua (bấm Bỏ qua, hoặc NV ghi "bỏ qua theo sếp"): không tính là lỗi ở mọi nơi. ignored = Set prefs.conn_ignored
export const healthIgnored = (r, ignored) => healthBad(r) && (ignored?.has(`h:${r.key}`) || /bỏ qua/i.test(r.detail?.msg || ""));
// Nhân viên AI đã tắt (prefs.ai_off) → dòng "Claude trên máy …" không còn ai cập nhật, lỗi cũ kẹt mãi (Mac báo mất đăng nhập từ 15/12) → không hiện
export const dropAiRows = (rows, aiOff) => (aiOff ? rows.filter((r) => !r.key.startsWith("claude:")) : rows);
// Kết nối cần sếp xử lý: dùng chung cho Trang chủ, Kết nối, để số trên Trang chủ khớp danh sách bấm vào. off = Set prefs.sources_off
const NOT_AN_ISSUE = new Set(["digest", "project-digest", "nudge", "checklist", "meta_watch", "ads_quick", "gbp"]); // gbp: Google Maps đã tắt mặc định 11/11/2026 (sếp báo không dùng được)
export const healthIssues = (rows, ignored, off) => {
  const alive = new Set(rows.filter((r) => r.key.startsWith("runner:") && !healthStale(r, Date.now()) && Date.now() - new Date(r.updated_at) < 10 * 60_000).map((r) => r.key.slice(7)));
  return rows.filter((r) => {
    const base = r.key.split(":")[0];
    // Không máy nào chạy thì mọi nguồn đều cũ: chỉ cần 1 dòng "Máy chạy đang tắt", không liệt kê từng nguồn. Máy đã tắt thì bỏ dòng Claude của máy đó
    const bad = !r.ok || (alive.size > 0 && healthStale(r));
    return bad && !NOT_AN_ISSUE.has(r.key) && base !== "runner" && base !== "git" && !(base === "claude" && !alive.has(r.key.slice(7))) && !off?.has(healthSource(r.key)) && r.detail?.approved !== false && !healthIgnored(r, ignored);
  });
};
// Máy chạy tự ghi lại định kỳ: xoá dòng cũng tự hiện lại, phải xử lý tận gốc. Các dòng còn lại gỡ được
const HEALTH_AUTO = new Set(["runner", "git", "claude", "versions", "zalo", "qws_bot", "facebook", "google", "youtube", "pancake", "gbp", "systems", "checklist", "ads_quick", "meta_watch"]);
export const healthRemovable = (k) => !HEALTH_AUTO.has(k.split(":")[0]);
// 24/12: app MỞ ĐƯỢC mà bot theo lịch của nó lỗi thì nói đúng là bot lỗi (trước ghi chung "Không mở được: NSTT CRM" trong khi app vẫn chạy)
export function systemFault(x) {
  const s = String(x?.last_status || ""), up = /^mở được/i.test(s), bot = s.split("· bot:")[1]?.trim();
  if (up && bot) return { state: "bot", text: `${x.name} vẫn mở được, nhưng bot ${bot.replace(/LỖI/g, "bị lỗi")}` };
  if (x?.kind === "bot") return { state: "bot", text: `${x.name}: ${s.replace(/LỖI/g, "bị lỗi") || "chạy lỗi"}` };
  return { state: "bad", text: `${x?.name}: không mở được${s && !up ? ` (${s})` : ""}` };
}
export const HEALTH_FIX = {
  claude: "Việc đang được giữ lại, không mất. Hết hạn mức thì tự chạy tiếp khi tới giờ; mất đăng nhập thì cần đăng nhập lại Claude trên máy đó.",
  versions: "Một máy không tự cập nhật được. Nhắn NV Dev kiểm tra máy đó, hoặc khởi động lại máy.",
  zalo: "Nick Zalo phụ bị out nhóm → thêm lại vào nhóm; mất đăng nhập → nhắn văn phòng để máy Windows hiện mã QR quét lại.",
  facebook: "Token bị thu hồi / System User mất quyền → tạo mã mới ở mục Facebook. (Nếu báo \"mất mạng\" thì token vẫn tốt, máy tự kiểm lại.)",
  fabi: "Mật khẩu FABI đã đổi. Nhập lại ở mục Tài khoản phần mềm.",
  grab: "Sai tên đăng nhập hoặc mật khẩu Grab Merchant, hoặc cổng đang đòi mã OTP. Nhập lại ở mục Tài khoản phần mềm.",
  shopeefood: "Sai tên đăng nhập hoặc mật khẩu ShopeeFood Partner, hoặc cổng đang đòi mã OTP. Nhập lại ở mục Tài khoản phần mềm.",
  pancake: "Token page Pancake hết hạn → tạo lại ở Pancake và dán vào mục Pancake.",
  google: "Khoá Service Account bị xoá / API chưa bật → xem mục Google.",
  youtube: "Đăng nhập kênh bị thu hồi → kết nối lại kênh đó (mục YouTube).",
  "google-drive": "Đăng nhập Google của máy Windows hết hạn → xem hướng dẫn 'kết nối bền' bên dưới.",
  qws_bot: "Bot giao dịch không báo về app. Trên máy Windows xem cửa sổ \"QWS Bot giao dich\" còn mở không và mạng còn không (nhật ký: qws-live-bot\\data\\bot.log). Lệnh đang mở vẫn có SL/TP trên sàn.",
};
