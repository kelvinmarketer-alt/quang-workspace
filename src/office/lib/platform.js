// NHÓM NỀN TẢNG của việc trong checklist (sếp chốt 14/10/2026: tách riêng từng nhóm). Dùng chung web + runner/checktab.mjs (tab Sheet chia nhóm theo đây).
import { foldViSpace as norm } from "./text.js";
// Phiên bản Facebook Graph API dùng chung web + runner: Meta ngừng bản cũ thì đổi 1 chỗ này
export const FB_GRAPH = "https://graph.facebook.com/v23.0";
export const PLATFORMS = [["Facebook", "📘", /facebook|fanpage|\bfb\b/], ["Instagram", "📸", /instagram|\big\b/], ["TikTok", "🎵", /tiktok/], ["YouTube", "▶️", /youtube|\bshorts?\b/],
  ["Zalo", "💬", /zalo/], ["Tin nhắn", "✉️", /tin nhan|inbox|tra loi khach|kich ban/], ["Website", "🌐", /website|\bweb\b|\bseo\b|blog|bai viet/], ["Google Maps", "📍", /google maps|\bgbp\b/],
  ["Quảng cáo", "📣", /quang cao|\bads\b|mau qc/], ["Sản xuất nội dung", "🎬", /video master|bo anh|carousel goc|gioi thieu|chuyen quay|\bquay\b|dung video|san xuat/], ["Báo cáo", "📊", /bao cao/], ["Khác", "📌", /$^/]];
export const platEmoji = (p) => PLATFORMS.find((x) => x[0] === p)?.[1] || "📌";
// tiêu đề bắt đầu bằng tên mạng xã hội ("Facebook · CT08…") → chắc chắn; rồi tên hạng mục; rồi chữ đầu tiêu đề; cuối cùng theo kênh
export function platformOf(item, cat) {
  const head = norm(String(item.title || "").split(" · ")[0]), name = norm(cat?.name || "");
  const hit = (list, t) => list.find(([, , rx]) => rx.test(t))?.[0];
  return hit(PLATFORMS.slice(0, 5), head) || hit(PLATFORMS, name) || hit(PLATFORMS, head)
    || { web: "Website", ads: "Quảng cáo", video: "YouTube", msg: "Tin nhắn" }[cat?.channel] || "Khác";
}
// KÊNH CỦA PAGE PANCAKE theo tiền tố page ID (Pancake đặt: pzl_ = Zalo cá nhân, zl_ = Zalo OA, igo_ = Instagram, tt_ = TikTok; dãy số = Facebook)
const PC_PLAT = [[/^pzl_/i, "Zalo", "💬"], [/^zl_/i, "Zalo OA", "💬"], [/^igo?_/i, "Instagram", "📸"], [/^tt_/i, "TikTok", "🎵"], [/^shp_|^shopee/i, "Shopee", "🛒"], [/^lzd_/i, "Lazada", "🛒"], [/^wa_/i, "WhatsApp", "📞"], [/^\d+$/, "Facebook", "📘"]];
export const PANCAKE_ID_RX = /^(\d{5,}|[a-z]{2,4}_[\w-]{3,})$/i;
export function pancakePlat(id) { const x = PC_PLAT.find(([rx]) => rx.test(String(id || ""))); return x ? { name: x[1], emoji: x[2] } : { name: "Khác", emoji: "✉️" }; }
// page access token của Pancake là JWT có sẵn page_id (Zalo: pzl_…) → đọc ra, không gửi token đi đâu
export function pancakeTokenPage(tok) { try { const p = JSON.parse(atob(String(tok).split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))); return typeof p.page_id === "string" || typeof p.page_id === "number" ? String(p.page_id) : null; } catch { return null; } }
// số điện thoại VN bị nhập nhầm làm page ID (Zalo phải lấy ID dạng pzl_… trên thanh địa chỉ Pancake)
export const pancakeIdLooksPhone = (id) => /^(0|84)\d{9}$/.test(String(id || ""));
// bỏ chữ nền tảng đầu tiêu đề cho gọn ("Facebook · CT08 · Pù Luông…" → "CT08 · Pù Luông…")
export const cleanTitle = (t, p) => String(t || "").replace(new RegExp(`^${p}\\s*·\\s*`, "i"), "");
