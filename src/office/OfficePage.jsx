// 15/12/2026 sếp chốt bỏ Văn phòng AI: Thương hiệu · Tiến độ & đội ngũ · Kết nối chạy THẲNG trong QWS (code mang từ ai-office/web, thư mục src/office).
// Chỉ CHỦ QWS dùng. Đặt ACCESS = chủ trước khi vẽ trang con.
import { lazy, Suspense } from "react";
import { useAuth } from "../lib/auth.jsx";
import { useData } from "../lib/store.jsx";
import { setOwnerAccess } from "./lib/data.jsx";
import { DialogHost } from "./components/dialog.jsx";

const PAGES = {
  brands: lazy(() => import("./pages/Projects.jsx")),
  brand: lazy(() => import("./pages/BrandHub.jsx")),
  report: lazy(() => import("./pages/BrandReport.jsx")),
  progress: lazy(() => import("./pages/Checklist.jsx")),
  connect: lazy(() => import("./pages/Connections.jsx")),
};
const Wait = () => <div className="flex items-center justify-center py-24"><div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" /></div>;

export default function OfficePage({ page }) {
  const { user } = useAuth();
  const { isOwner, ownerId } = useData();
  if (!ownerId || !user) return <Wait />;
  if (!isOwner) return <div className="m-4 rounded-2xl bg-white p-6 text-sm text-slate-500">Trang này chỉ chủ tài khoản dùng.</div>;
  setOwnerAccess(user.id);
  const P = PAGES[page];
  return (
    <div className="office-page bento px-3 py-3 sm:px-5 sm:py-5">
      <Suspense fallback={<Wait />}><P /></Suspense>
      <DialogHost />
    </div>
  );
}
