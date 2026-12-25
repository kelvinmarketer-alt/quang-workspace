import { lazy, Suspense, useEffect } from "react";
import { Routes, Route, Navigate, Link, useLocation } from "react-router-dom";
import Layout from "./components/Layout.jsx";
import { ConfirmHost } from "./components/ConfirmDialog.jsx";
import { ToastHost } from "./components/Toast.jsx";
import TaskWatch from "./components/TaskWatch.jsx";
import { ErrorBoundary } from "./components/ErrorBoundary.jsx";
import { PAGE, warmAllPages, useHoverPrefetch } from "./lib/routes.js";
export { prefetchRoute } from "./lib/routes.js";
const Dashboard = lazy(PAGE.Dashboard);
const Customers = lazy(PAGE.Customers);
const Ketoan = lazy(PAGE.Ketoan);
const Tasks = lazy(PAGE.Tasks);
const Coin = lazy(PAGE.Coin);
const Market = lazy(PAGE.Market);
const Ads = lazy(PAGE.Ads);
const Vault = lazy(PAGE.Vault);
const Resources = lazy(PAGE.Resources);
const Settings = lazy(PAGE.Settings);
const Web = lazy(PAGE.Web);
const Fanpage = lazy(PAGE.Fanpage);
const Reports = lazy(PAGE.Reports);
const Library = lazy(PAGE.Library);
const Health = lazy(PAGE.Health);
const Places = lazy(PAGE.Places);
const EditAdmin = lazy(PAGE.EditAdmin); // 23/12: quản trị 2bkin Edit ngay trong QWS
const AutomationAdmin = lazy(PAGE.AutomationAdmin); // 15/12: quản trị 2bkin Automation ngay trong QWS
const OfficePage = lazy(PAGE.OfficePage); // 15/12: Thương hiệu / Tiến độ / Kết nối (mang từ Văn phòng AI)
const PageLoading = () => (
  <div className="flex items-center justify-center py-24"><div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" /></div>
);
import { useData } from "./lib/store.jsx";
import { ROUTE_FEATURE } from "./lib/permissions.js";

export const NotFound = ({ to = "/" }) => (
  <div className="mx-auto max-w-md px-4 py-20 text-center">
    <h1 className="text-lg font-extrabold text-slate-900">Không có trang này</h1>
    <p className="mt-1 text-sm text-slate-500">Địa chỉ gõ sai hoặc link đã cũ.</p>
    <Link to={to} replace className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white">Về trang chính</Link>
  </div>
);

function firstAllowed(perms) {
  if (perms.includes("dashboard")) return "/";
  if (perms.includes("customers")) return "/khach-hang";
  if (perms.includes("ketoan")) return "/ke-toan";
  if (perms.includes("tasks")) return "/cong-viec";
  return "/cai-dat";
}

export default function App() {
  const { perms = [], isOwner, ownerId } = useData();
  const { pathname } = useLocation();
  useHoverPrefetch();
  useEffect(() => { if (ownerId) warmAllPages(); }, [ownerId]);
  // Chặn theo quyền: trang có feature mà mình không được cấp → chuyển về trang đầu tiên được phép.
  const g = (path, el) => {
    const feat = ROUTE_FEATURE[path];
    return feat && !perms.includes(feat) ? <Navigate to={firstAllowed(perms)} replace /> : el;
  };
  return (
    <Layout>
      <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageLoading />}>
      <Routes>
        <Route path="/" element={g("/", <Dashboard />)} />
        <Route path="/bao-cao" element={g("/bao-cao", <Reports />)} />
        <Route path="/bao-cao/:id" element={g("/bao-cao", <Reports />)} />
        <Route path="/khach-hang" element={g("/khach-hang", <Customers />)} />
        <Route path="/du-an" element={g("/du-an", <Customers />)} />
        <Route path="/don-hang" element={g("/don-hang", <Customers />)} />
        <Route path="/ke-toan" element={g("/ke-toan", <Ketoan />)} />
        <Route path="/chi-phi" element={g("/chi-phi", <Ketoan initialTab="expenses" />)} />
        <Route path="/cong-no" element={g("/cong-no", <Ketoan initialTab="debt" />)} />{/* 25/12: ô tìm kiếm gõ "công nợ" → mở thẳng mục Công nợ */}
        {/* 01/11: Quỹ gộp vào Kế toán (tab Dòng tiền) — link cũ vẫn mở đúng chỗ */}
        <Route path="/quy" element={g("/quy", <Ketoan initialTab="cash" />)} />
        <Route path="/quy-thong-ke" element={g("/quy-thong-ke", <Ketoan initialTab="expenses" spendFocus />)} />
        <Route path="/cong-viec" element={g("/cong-viec", <Tasks />)} />
        <Route path="/lich" element={g("/lich", <Tasks initialTab="calendar" />)} />
        <Route path="/coin" element={g("/coin", <Coin />)} />
        <Route path="/thi-truong" element={g("/thi-truong", <Market />)} />{/* 01/12: Thị trường kiểu TradingView */}
        <Route path="/quang-cao" element={g("/quang-cao", <Ads />)} />
        <Route path="/tai-nguyen" element={g("/tai-nguyen", <Resources />)} />
        <Route path="/website" element={g("/website", <Web />)} />
        <Route path="/fanpage" element={g("/fanpage", <Fanpage />)} />
        <Route path="/tai-khoan" element={<Vault />} />
        <Route path="/tai-san" element={g("/tai-san", <Ketoan initialTab="assets" />)} />{/* 17/11: Tài sản thành tab trong Kế toán */}
        {/* 09/11: Kho tài liệu — chủ toàn quyền; thành viên cấp ở Cài đặt → phân quyền (CHỈ XEM; RLS: supabase/SETUP-LIBRARY-MEMBERS.sql) */}
        <Route path="/kho-tai-lieu" element={g("/kho-tai-lieu", <Library />)} />
        {/* 20/11: Sức khoẻ — chỉ chủ (dữ liệu cá nhân, bảng qws_health) */}
        {/* 09/12: chưa biết chủ là ai (đang tải ownerId) thì CHỜ, đừng đá về "/" — trước mở thẳng /suc-khoe luôn bị chuyển về Tổng quan */}
        <Route path="/suc-khoe" element={isOwner ? <Health /> : !ownerId ? <PageLoading /> : <Navigate to={firstAllowed(perms)} replace />} />
        {/* 23/12: Ăn gì, ở đâu — sổ quán / khách sạn của riêng chủ (bản đồ OpenStreetMap) */}
        <Route path="/an-gi" element={isOwner ? <Places /> : !ownerId ? <PageLoading /> : <Navigate to={firstAllowed(perms)} replace />} />
        {/* 15/12/2026 sếp chốt bỏ Văn phòng AI: Thương hiệu, Tiến độ & đội ngũ, Kết nối chạy thẳng trong QWS (chỉ chủ) */}
        <Route path="/thuong-hieu" element={<OfficePage page="brands" />} />
        <Route path="/thuong-hieu/du-an/:projectId" element={<OfficePage page="brands" />} />
        <Route path="/thuong-hieu/:brandId" element={<OfficePage page="brand" />} />
        <Route path="/thuong-hieu/:brandId/bao-cao" element={<OfficePage page="report" />} />
        <Route path="/tien-do" element={<OfficePage page="progress" />} />
        <Route path="/ket-noi" element={<OfficePage page="connect" />} />
        <Route path="/automation" element={<AutomationAdmin />} />
        <Route path="/2bkin-edit" element={<EditAdmin />} />
        <Route path="/cai-dat" element={<Settings />} />
        {/* 24/12: địa chỉ gõ sai / link cũ → trước đây trắng trang */}
        <Route path="*" element={<NotFound to={firstAllowed(perms)} />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
      <ConfirmHost />
      <ToastHost />
      {/* 11/11: việc lặp lại (tạo lần tới khi xong) + nhắc trước giờ khi app đang mở */}
      <TaskWatch />
    </Layout>
  );
}
