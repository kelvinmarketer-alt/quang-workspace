// 25/12: SỐ LẦN TRƯỚC nhớ trên máy cho Website / Fanpage. Trước đây khoá nhớ gắn NGÀY → sang ngày mới là không có gì để hiện (chờ 3–6 giây),
// bản cũ thì nằm lại đầy máy. Nay mỗi nút kỳ ("30 ngày", "7 ngày"…) giữ 1 bản: sang ngày mới vẫn hiện số lần trước kèm giờ, số mới về thì thay.
const P = "qws-swr:ls:"; // qws-swr: → tự xoá khi đăng xuất (auth.jsx)
const TTL = 7 * 86400000;
// 25/12: số lấy trong 30 phút coi là mới (Google Search 1 lần/ngày, Facebook chốt theo ngày) → mở trang không hỏi lại máy chủ; bấm Làm mới vẫn lấy thật
export const RECENT = 30 * 60000;
export const webSeenKey = (uid, s) => `web:${uid}:${s.domain}:${s.ga || ""}`;
export const pageSeenKey = (uid, kind, id) => `fp:${uid}:${kind}:${id}`;
const days = (r) => { const [a, b] = r.split("_"); return Math.round((Date.parse(b) - Date.parse(a)) / 86400000) + 1; };

// Bản nhớ của kỳ `old` có dùng tạm cho kỳ `now` được không ("từ_đến"). Hôm nay / Hôm qua / Tuỳ chọn: phải đúng ngày, số ngày khác sẽ gây hiểu nhầm.
export function usable(period, old, now) {
  if (old === now) return true;
  if (!["7d", "30d", "month"].includes(period)) return false;
  return period === "month" ? old.split("_")[0] === now.split("_")[0] : days(old) === days(now);
}
export function seenGet(key, period, r) {
  try {
    const c = JSON.parse(localStorage.getItem(`${P}${key}:${period}`) || "null");
    return c && Date.now() - c.at < TTL && usable(period, c.r, r) ? { at: c.at, v: c.v, same: c.r === r } : null;
  } catch { return null; }
}
export const seenSet = (key, period, r, v) => { try { localStorage.setItem(`${P}${key}:${period}`, JSON.stringify({ at: Date.now(), r, v })); } catch { /* đầy bộ nhớ → bỏ qua */ } };
// "số lúc 22:10 hôm qua"
export function seenLabel(at, now = Date.now()) {
  const d = new Date(at), n = new Date(now), p = (x) => String(x).padStart(2, "0"), hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === n.toDateString() ? hm : `${hm} ngày ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}
// Dọn bản nhớ kiểu cũ (khoá gắn ngày, không bao giờ được xoá)
try { for (const k of Object.keys(localStorage)) if (/^qws-swr:fp:.*:\d{4}-\d{2}-\d{2}_/.test(k)) localStorage.removeItem(k); } catch { /* bỏ qua */ }
