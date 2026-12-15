import { useEffect } from "react";
// Trang khác tải KHI MỞ (chunk riêng) → mở app nhanh hơn; Tổng quan tải sẵn vì là trang đầu.
export const PAGE = {
  Dashboard: () => import("../pages/Dashboard.jsx"),
  Customers: () => import("../pages/Customers.jsx"),
  Ketoan: () => import("../pages/Ketoan.jsx"),
  Tasks: () => import("../pages/Tasks.jsx"),
  // 04/12: tải SONG SONG trang con mặc định (trước: tải Coin xong mới biết cần CoinOverview → thêm 1 lượt mạng + 1 lượt xử lý)
  Coin: () => { import("../pages/CoinOverview.jsx").catch(() => {}); return import("../pages/Coin.jsx"); },
  Market: () => { import("../pages/CoinMarket.jsx").catch(() => {}); return import("../pages/Market.jsx"); },
  Ads: () => import("../pages/Ads.jsx"),
  Vault: () => import("../pages/Vault.jsx"),
  Resources: () => import("../pages/Resources.jsx"),
  Settings: () => import("../pages/Settings.jsx"),
  Web: () => import("../pages/Web.jsx"),
  Fanpage: () => import("../pages/Fanpage.jsx"),
  Reports: () => import("../pages/Reports.jsx"),
  Library: () => import("../pages/Library.jsx"),
  Health: () => import("../pages/Health.jsx"),
  OfficePage: () => import("../office/OfficePage.jsx"),
  AutomationAdmin: () => import("../pages/AutomationAdmin.jsx"),
};
// 28/11 (đo LCP 4G): tải SẴN mã trang đang mở ngay lúc app khởi động — song song với bước kiểm đăng nhập, không phải chờ xong mới tải
const PATH_PAGE = { "": "Dashboard", "bao-cao": "Reports", "khach-hang": "Customers", "du-an": "Customers", "don-hang": "Customers", "ke-toan": "Ketoan", "chi-phi": "Ketoan", "quy": "Ketoan", "quy-thong-ke": "Ketoan", "tai-san": "Ketoan", "cong-viec": "Tasks", "lich": "Tasks", "coin": "Coin", "thi-truong": "Market", "quang-cao": "Ads", "tai-nguyen": "Resources", "website": "Web", "fanpage": "Fanpage", "tai-khoan": "Vault", "kho-tai-lieu": "Library", "suc-khoe": "Health", "cai-dat": "Settings", "thuong-hieu": "OfficePage", "tien-do": "OfficePage", "ket-noi": "OfficePage", "automation": "AutomationAdmin" };
export function prefetchRoute(pathname = window.location.pathname) { const k = PATH_PAGE[pathname.split("/")[1] || ""]; if (k) PAGE[k]().catch(() => {}); }


// 13/12 sếp: "chậm lúc chuyển module" — app chia ~170 file, mỗi trang chỉ tải khi bấm, nhiều trang tải nối tiếp
// (Coin → CoinLive → CoinBot → biểu đồ; Kế toán → Quỹ 160KB) → mỗi lần chuyển chờ 2–4 lượt mạng.
// Sửa: (1) máy rảnh sau khi vào app thì tải SẴN mọi trang + trang con nặng, tuần tự từng file (không tranh mạng với dữ liệu);
// (2) rê chuột / chạm vào link menu là tải trước trang đó. Bật tiết kiệm dữ liệu / mạng 2G thì không tải sẵn.
const NESTED = [
  () => import("../pages/Funds.jsx"), () => import("../pages/Assets.jsx"),
  () => import("../pages/CoinLive.jsx"), () => import("../pages/CoinBot.jsx"), () => import("../pages/CoinMT5.jsx"),
  () => import("../components/coinbot/LiveBoard.jsx"), () => import("../components/RevenueChart.jsx"),
];
const slowNet = () => { const c = typeof navigator !== "undefined" ? navigator.connection : null; return !!c && (c.saveData || /2g/.test(c.effectiveType || "")); };
let warmed = false;
export function warmAllPages({ delay = 2500 } = {}) {
  if (warmed || typeof window === "undefined" || slowNet()) return;
  warmed = true;
  const jobs = [...Object.values(PAGE), ...NESTED];
  const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200));
  const next = () => { const j = jobs.shift(); if (!j) return; idle(() => { Promise.resolve().then(j).catch(() => {}).finally(next); }); };
  setTimeout(next, delay);
}

// Rê chuột / chạm / tab tới link nội bộ → tải trước mã trang đó (thường xong trước khi kịp bấm)
export function useHoverPrefetch() {
  useEffect(() => {
    const seen = new Set();
    const on = (e) => {
      const a = e.target?.closest?.("a[href^='/']");
      if (!a) return;
      const href = a.getAttribute("href");
      if (seen.has(href)) return;
      seen.add(href);
      prefetchRoute(href);
    };
    document.addEventListener("pointerover", on, { passive: true });
    document.addEventListener("touchstart", on, { passive: true });
    document.addEventListener("focusin", on);
    return () => { document.removeEventListener("pointerover", on); document.removeEventListener("touchstart", on); document.removeEventListener("focusin", on); };
  }, []);
}
