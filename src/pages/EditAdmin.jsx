// 23/12/2026 sếp: theo dõi 2bkin Edit (app dựng video) ngay trong QWS, giống 2bkin Automation.
// Trang quản trị gốc (nhận tiền SePay, đơn, khách, gói, kho mẫu) lấy qua /qt-edit/* (functions/qt-edit).
import { Clapperboard } from "lucide-react";
import QuanTriNhung from "../components/QuanTriNhung.jsx";

export default function EditAdmin() {
  return <QuanTriNhung goc="/qt-edit" ten="2bkin Edit" moTa="Tiền vào · đơn · khách · gói · kho mẫu" icon={Clapperboard} nenKhung="#0b0c10" ghiLoi="bấm Tải lại, hoặc mở trang gốc." duPhong="https://edit.2bkin.io.vn/quan-tri" />;
}
