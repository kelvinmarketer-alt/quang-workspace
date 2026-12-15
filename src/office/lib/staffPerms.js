// QUYỀN TÍNH NĂNG của nhân viên dự án (sếp yêu cầu 15/10/2026) — khớp supabase/38-office-staff-perms.sql (office_staff_can).
// [key, nhãn, mặc định, giải thích]. Máy chủ kiểm tra lại mọi thao tác; giao diện chỉ ẩn / hiện.
export const STAFF_FEATURES = [
  ["tick", "Tick checklist + dán link", true, "Tick xong từng việc trong checklist theo ngày (cần quyền Sửa dự án)"],
  ["add", "Ghi thêm việc ngoài lịch", true, "Tự thêm việc đã làm vào chỉ tiêu tháng"],
  ["targets", "Xem chỉ tiêu theo kênh", true, "Số việc cần làm / đã xong từng kênh trong tháng"],
  ["sheet", "Mở Google Sheet kế hoạch", true, "Nút mở Sheet kế hoạch + tab Checklist của dự án"],
  ["assign", "Giao việc (trưởng nhóm)", false, "Giao từng việc cho người có quyền Sửa cùng dự án, bỏ tick việc người khác"],
  ["report", "Xem báo cáo khách", false, "Mở link báo cáo gửi khách: thấy chi tiêu quảng cáo, có thể có doanh thu (nếu thương hiệu bật cho khách xem); không có phí dịch vụ"],
  ["resources", "Xem tài nguyên dự án", false, "Link Drive / Sheet / fanpage / công cụ của dự án"],
];
export const can = (s, k) => s?.perms?.[k] ?? STAFF_FEATURES.find((f) => f[0] === k)?.[2] ?? false;
export const permsAll = (s) => Object.fromEntries(STAFF_FEATURES.map(([k]) => [k, can(s, k)]));
// bộ quyền mẫu — bấm 1 lần
export const PERM_PRESETS = [
  ["Nhân viên", Object.fromEntries(STAFF_FEATURES.map(([k, , d]) => [k, d]))],
  ["Trưởng nhóm", Object.fromEntries(STAFF_FEATURES.map(([k]) => [k, k !== "report"]))], // báo cáo khách có tiền → sếp bật riêng từng người
  ["Chỉ tick việc", Object.fromEntries(STAFF_FEATURES.map(([k]) => [k, k === "tick" || k === "sheet"]))],
];
