// 25/12: cảnh báo quảng cáo trong app — xếp theo mức gấp, gom "hết tiền" thành 1 dòng cho Tổng quan.
import { alertId, alertParts, byRank } from "../../supabase/functions/qws-meta-ads/alerts.js";
import { formatShort } from "./format.js";
export { alertRank } from "../../supabase/functions/qws-meta-ads/alerts.js";

const vnDay = (now) => new Date(now + 7 * 3600000).toISOString().slice(0, 10);
// Còn đúng không: máy chủ báo (active); máy chủ bản cũ không báo → chỉ tin dòng của hôm nay
export const isLive = (x, now = Date.now()) => x.active ?? alertParts(x.key).day === vnDay(now);
// Nhãn cho dòng không còn đúng: "Đã qua" (25/12: trước ghi "Đã hết", đứng cạnh "còn 358.421đ" đọc thành hết tiền) khi lỗi đó không còn dòng nào đang sống, "Lần trước" khi cùng lỗi vẫn đang còn ở dòng mới hơn, null = đang còn
export function endedNote(x, list, now = Date.now()) {
  if (isLive(x, now)) return null;
  if (x.active == null) return "Tin cũ"; // chưa có sổ theo dõi → không đoán là đã hết
  const id = alertId(x.key);
  return (list || []).some((y) => alertId(y.key) === id && isLive(y, now)) ? "Lần trước" : "Đã qua";
}
// Chữ hiện trong app: bỏ biểu tượng đầu dòng (đã có chấm màu); dòng không còn đúng thì bỏ luôn lời nhắc việc sau gạch ("— cần nạp tiền")
export const alertText = (text, ended) => { const t = String(text || "").replace(/^[^\p{L}\p{N}]+/u, ""); return ended ? t.replace(/ — [^—:]*$/, "") : t; };
// Giờ ghi cạnh cảnh báo = giờ của SỐ đang hiện: còn đang bị → số dư Google theo lần đẩy, loại khác theo lần soát gần nhất; đã hết → lúc báo
export const alertAt = (x, now = Date.now()) => (isLive(x, now) && (x.syncAt || x.seenAt)) || x.sent_at;
// Quảng cáo đang NGỪNG chạy (hết tiền, tài khoản bị khoá) → đỏ, đứng trên mọi tin khác
export const isStopped = (x, now = Date.now()) => isLive(x, now) && ["balance0", "status"].includes(alertParts(x.key).type);
// Đang còn trước, rồi gấp trước, rồi mới trước
export const sortAlerts = (list, now = Date.now()) => [...(list || [])].sort((a, b) => isLive(b, now) - isLive(a, now) || byRank(a, b) || String(b.sent_at).localeCompare(String(a.sent_at)));
// Mỗi tài khoản 1 dòng nặng nhất
export function topPerAccount(list, now = Date.now()) {
  const seen = new Set();
  return sortAlerts(list, now).filter((x) => { const id = alertParts(x.key).acc || x.key; if (seen.has(id)) return false; seen.add(id); return true; });
}
export const alertName = (text) => { const i = String(text || "").indexOf(":"); return (i > 0 ? text.slice(0, i) : "").replace(/^[^\p{L}\p{N}]+/u, "").trim(); };

const hm = (ts) => new Date(Date.parse(ts) + 7 * 3600000).toISOString().slice(11, 16);
// 25/12: số dư Google về mỗi giờ → ghi giờ của số; thẻ vừa trả Google sau lần đó → nói rõ là đang chờ số mới
export const moneyNote = (x) => (x?.topup ? `Thẻ vừa trả Google ${formatShort(x.topup.amount).replace(" ", "\u00a0")} lúc\u00a0${hm(x.topup.at)}, chờ số mới` : (x?.syncAt || x?.at) ? `Số lúc ${hm(x.syncAt || x.at)}` : "");
// Dòng "hết tiền quảng cáo" đầu trang chủ: { out: [tên], soon: [tên], at: giờ số cũ nhất, topup } — null khi không có
export function moneyAlerts(list, rename = (t) => t, now = Date.now()) {
  const out = [], soon = [], accs = new Set(); let at = null, topup = null;
  for (const x of sortAlerts(list, now)) {
    const { acc, type } = alertParts(x.key);
    if ((type !== "balance0" && type !== "balance") || accs.has(acc) || !isLive(x, now)) continue;
    accs.add(acc);
    const name = alertName(rename(x.text)); if (!name) continue;
    (type === "balance0" ? out : soon).push(name);
    if (x.syncAt && (!at || x.syncAt < at)) at = x.syncAt;
    topup = topup || x.topup || null;
  }
  return out.length || soon.length ? { out: [...new Set(out)], soon: [...new Set(soon)], at, topup } : null;
}
