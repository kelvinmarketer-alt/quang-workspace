// 15/12/2026 sếp: "đồng bộ quản trị 2bkin Automation trực tiếp trên QWS thay vì phải sang 1 tên miền khác".
// Trang quản trị gốc (khách, nạp xu, duyệt nạp, SePay, giá, bản mới, tặng xu) lấy qua /qt-auto/* (Pages Function cùng tên miền)
// rồi nhúng ở đây. Vào trang là tự đăng nhập bằng phiên QWS của chủ — khỏi gõ mật khẩu quản trị nữa.
import { Bot } from "lucide-react";
import QuanTriNhung from "../components/QuanTriNhung.jsx";

export default function AutomationAdmin() {
  return <QuanTriNhung goc="/qt-auto" ten="2bkin Automation" moTa="Khách · ví xu · duyệt nạp · giá · bản mới" icon={Bot} nenKhung="#0f1115" ghiLoi="đăng nhập bằng email + mật khẩu QWS trong khung dưới." />;
}
