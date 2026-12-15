// ĐỊNH DẠNG SỐ DÙNG CHUNG (web + runner import file này) — gộp 14/11/2026 từ các bản chép y hệt ở ClientDetail, BrandDashboard,
// BrandHealth, ProjectView, AdsPhones, ClientPortal, kpi.js. Bản khác hành vi (Delta: không chặn null; Health: pct làm tròn) giữ riêng.
export const fmtN = (n, d = 0) => (n == null || !isFinite(n) ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: d }).format(n));
export const vnd = (n) => (n == null || !isFinite(n) ? "—" : `${fmtN(n)} đ`);
export const pct = (v, d = 1) => (v == null || !isFinite(v) ? "—" : `${fmtN(v * 100, d)}%`);
export const money = (n, cur) => (n == null || !isFinite(n) ? "—" : cur && cur !== "VND" ? new Intl.NumberFormat("en-US", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(n) : `${fmtN(n)} đ`);
export const div = (a, b) => (b ? a / b : null);
export const sum = (rows, k) => rows.reduce((s, r) => s + (+r[k] || 0), 0);
// Kết quả quảng cáo = tin nhắn + khách tiềm năng + mua hàng
export const res = (m) => (+m.messages || 0) + (+m.leads || 0) + (+m.purchases || 0);
