// Danh sách tĩnh (khớp runner/agents.json) — dùng khi runner chưa chạy lần nào.
export const AGENTS = [
  { id: "00-truong-phong", name: "Trưởng phòng", emoji: "👔", zone: "Ban điều hành", role: "Tiếp nhận, phân việc, tổng hợp" },
  { id: "01-ads", name: "NV Ads", emoji: "📊", zone: "Marketing", role: "FB/Google Ads · đề xuất chỉnh" },
  { id: "02-seo-content", name: "NV SEO/Content", emoji: "✍️", zone: "Marketing", role: "Bài SEO, content, index" },
  { id: "07-video", name: "NV Video", emoji: "🎬", zone: "Marketing", role: "Reel, video dọc 9:16" },
  { id: "03-dev", name: "NV Dev", emoji: "💻", zone: "Kỹ thuật", role: "App, bot, website" },
  { id: "04-bao-cao", name: "NV Báo cáo", emoji: "📈", zone: "Tài chính & Nhân sự", role: "Báo cáo vận hành, marketing" },
  { id: "05-ke-toan", name: "NV Kế toán", emoji: "💰", zone: "Tài chính & Nhân sự", role: "Thu chi, công nợ, quỹ" },
  { id: "06-nhan-su", name: "NV Nhân sự", emoji: "👥", zone: "Tài chính & Nhân sự", role: "Chấm công, lương, đội AI" },
  { id: "10-chien-luoc", name: "NV Chiến lược", emoji: "🧭", zone: "Chiến lược & Sáng tạo", role: "Kế hoạch kinh doanh" },
  { id: "08-sang-tao", name: "NV Thiết kế", emoji: "🎨", zone: "Chiến lược & Sáng tạo", role: "Ảnh, poster, banner, ấn phẩm, UX/UI" },
  { id: "09-phan-tich", name: "NV Phân tích TT", emoji: "📉", zone: "Chiến lược & Sáng tạo", role: "Thị trường ngành hàng & đối thủ" },
  { id: "11-chien-luoc-mkt", name: "NV Chiến lược MKT", emoji: "🎯", zone: "Chiến lược & Sáng tạo", role: "Định vị, kênh, ngân sách MKT" },
  { id: "12-dieu-hanh-fnb", name: "NV Điều hành F&B", emoji: "🍲", zone: "Ban điều hành", role: "Vận hành & nhân sự quán F&B" },
];
export const AGENT = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
export const STATUS = {
  moi: { label: "Mới", cls: "bg-slate-100 text-slate-600", dot: "bg-slate-400" },
  dang_lam: { label: "Đang làm", cls: "bg-amber-100 text-amber-700", dot: "bg-amber-500" },
  cho_nv: { label: "Chờ nhân viên", cls: "bg-sky-100 text-sky-700", dot: "bg-sky-500" },
  tp_duyet: { label: "Trưởng phòng đang soát", cls: "bg-sky-100 text-sky-700", dot: "bg-sky-500" },
  can_duyet: { label: "Cần duyệt", cls: "bg-violet-100 text-violet-700", dot: "bg-violet-500" },
  da_duyet: { label: "Đã duyệt · đang áp dụng", cls: "bg-indigo-100 text-indigo-700", dot: "bg-indigo-500" },
  xong: { label: "Xong", cls: "bg-emerald-100 text-emerald-700", dot: "bg-emerald-500" },
  loi: { label: "Lỗi", cls: "bg-rose-100 text-rose-700", dot: "bg-rose-500" },
  huy: { label: "Đã huỷ", cls: "bg-slate-100 text-slate-400", dot: "bg-slate-300" },
};
export const OPEN = ["moi", "dang_lam", "cho_nv", "tp_duyet", "can_duyet", "da_duyet"];
export const PRIORITY = {
  cao: { label: "Gấp", cls: "bg-rose-100 text-rose-700" },
  thuong: { label: "Thường", cls: "bg-slate-100 text-slate-500" },
  thap: { label: "Thấp", cls: "bg-slate-50 text-slate-400" },
};
export const KIND = { viec: "Việc", de_xuat_ads: "Đề xuất Ads", bang_luong: "Bảng lương" };

export function timeAgo(iso) {
  if (!iso) return "";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "vừa xong";
  if (s < 3600) return `${Math.floor(s / 60)} phút trước`;
  if (s < 86400) return `${Math.floor(s / 3600)} giờ trước`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} ngày trước`;
  return new Date(iso).toLocaleDateString("vi-VN");
}
export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("vi-VN") : "");
export const fmtNum = (n) => new Intl.NumberFormat("vi-VN").format(Math.round(n || 0));
export const fmtUsd = (n) => "$" + (n || 0).toFixed(2);
