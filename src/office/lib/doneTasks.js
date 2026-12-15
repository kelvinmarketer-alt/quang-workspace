// Tab Đã xong (sếp yêu cầu 02/11/2026: đỡ phải mở từng dòng). Chỉ tính toán, không ghi gì xuống dữ liệu.
import { AGENT } from "./meta.js";

// Việc người giao lên trên, việc máy và nhân viên tự tạo gom xuống mục riêng
const AUTO_BY = /^(lich:|bckh:|du-an:|youtube$|agent$|nv$|tay$)/;
export const handGiven = (t) => { const by = t.created_by || ""; return !!by && !AUTO_BY.test(by) && !AGENT[by]; };
export const doneAt = (t) => t.finished_at || t.updated_at;

// "Chưa xem" tính từ ngày có tính năng và trong 30 ngày, để việc quá cũ không hiện lại làm phiền. seen = null: chưa đọc được bảng đã xem
export const SEEN_SINCE = "2026-11-02T00:00:00+07:00";
export const SEEN_DAYS = 30;
export function unseenDone(tasks, seen, now = Date.now()) {
  if (!seen) return [];
  const from = Math.max(new Date(SEEN_SINCE).getTime(), now - SEEN_DAYS * 86400_000);
  return tasks.filter((t) => t.status === "xong" && handGiven(t) && !seen.has(t.id) && new Date(doneAt(t) || 0).getTime() >= from);
}

// Câu đọc nhanh trên dòng: kết luận, không có thì dòng chữ đầu tiên của kết quả (bỏ qua lời Trưởng phòng, tiêu đề, bảng)
export function doneLine(result) {
  const text = String(result || "");
  const first = text.match(/\*\*Kết luận:\*\*\s*([^\n]+)/)?.[1] || text.split("\n").map((l) => l.trim()).find((l) => l.length >= 10 && !/^(>|#|\||```|---|!\[)/.test(l)) || "";
  return first.replace(/^[-*]\s+/, "").replace(/[*`>]/g, "").trim().slice(0, 150);
}
