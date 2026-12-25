// NHẮC VIỆC TRÊN LỊCH → thông báo đẩy (25/12/2026, sếp duyệt). Dùng đúng bộ tính ngày của trang Lịch.
// Chỉ loại "Nhắc việc" (category "khác"): gia hạn tên miền, hosting… Giỗ / sinh nhật / lễ không đẩy.
import { upcomingEvents } from "../../../src/lib/events.js";

const VN = 7 * 3600000;
export const dayKeyOf = (ms) => new Date(ms + VN).toISOString().slice(0, 10);
export const hourOf = (ms) => new Date(ms + VN).getUTCHours();
// Chỉ gửi ban ngày (8h–20h59 giờ VN): ai gọi hàm lúc nửa đêm cũng không làm máy đổ chuông
export const inSendHours = (ms) => hourOf(ms) >= 8 && hourOf(ms) < 21;

const dmy = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

// Các thông báo cần gửi cho ngày `day` ("YYYY-MM-DD"): sự kiện có số ngày còn lại nằm trong "Nhắc trước"
export function dueEventPushes(family, day) {
  const [y, m, d] = day.split("-").map(Number);
  return upcomingEvents(Array.isArray(family) ? family : [], new Date(y, m - 1, d), 400)
    .filter((r) => !r.builtin && r.category === "khác" && r.willRemind)
    .map((r) => ({
      title: `${r.daysUntil === 0 ? "Hôm nay" : `Còn ${r.daysUntil} ngày`}: ${r.title}`,
      body: [`Hạn ${dmy(r.date)}`, r.note].filter(Boolean).join(" · "),
      url: "/lich",
      tag: `nhac-${r.id}`,
    }));
}
