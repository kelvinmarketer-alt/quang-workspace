// 15/12/2026: phần Thương hiệu / Tiến độ / Kết nối (mang từ Văn phòng AI) chạy thẳng trong QWS.
// Đường dẫn cũ của văn phòng → trang QWS tương ứng.
export const BASE = "";
const MAP = [[/^\/du-an\/thuong-hieu\//, "/thuong-hieu/"], [/^\/du-an(?=$|[/?#])/, "/thuong-hieu/du-an"], [/^\/checklist/, "/tien-do"], [/^\/nhan-su/, "/tien-do?tab=quyen"]];
export const qwsPath = (p) => { for (const [re, to] of MAP) if (re.test(p)) return p.replace(re, to); return p; };
export const appPath = () => location.pathname || "/";
export const at = (p) => qwsPath(p);
// Link gửi khách: 25/12/2026 dùng tên miền chính 2bkin.io.vn/bao-cao/<mã> (trang vỏ trên host 2bkin, lấy app từ office.2bkin.io.vn). Link office…/t/ cũ vẫn mở được
export const publicShare = (p) => `https://2bkin.io.vn/bao-cao${p.replace(/^\/t\//, "/")}`;
export const shareUrl = (p) => (typeof location !== "undefined" && location.hostname.endsWith("2bkin.io.vn") ? publicShare(p) : `${location.origin}${p}`);
export const routerPath = (u) => {
  try { const x = new URL(u, location.origin); return x.origin === location.origin ? qwsPath(`${x.pathname}${x.search}${x.hash}`) : null; } catch { return null; }
};
