// 15/12/2026: phần Thương hiệu / Tiến độ / Kết nối (mang từ Văn phòng AI) chạy thẳng trong QWS.
// Đường dẫn cũ của văn phòng → trang QWS tương ứng.
export const BASE = "";
const MAP = [[/^\/du-an\/thuong-hieu\//, "/thuong-hieu/"], [/^\/du-an(?=$|[/?#])/, "/thuong-hieu/du-an"], [/^\/checklist/, "/tien-do"], [/^\/nhan-su/, "/tien-do?tab=quyen"]];
export const qwsPath = (p) => { for (const [re, to] of MAP) if (re.test(p)) return p.replace(re, to); return p; };
export const appPath = () => location.pathname || "/";
export const at = (p) => qwsPath(p);
// Link gửi khách (báo cáo /t/, file /s/): vẫn ở office.2bkin.io.vn (bản văn phòng trên Cloudflare vẫn chạy để phục vụ link khách)
export const shareUrl = (p) => `${typeof location !== "undefined" && location.hostname.endsWith("2bkin.io.vn") ? "https://office.2bkin.io.vn" : location.origin}${p}`;
export const routerPath = (u) => {
  try { const x = new URL(u, location.origin); return x.origin === location.origin ? qwsPath(`${x.pathname}${x.search}${x.hash}`) : null; } catch { return null; }
};
