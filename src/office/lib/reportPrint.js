import { printLight } from "../../lib/printLight.js";
// In báo cáo thương hiệu ra PDF qua hộp in của trình duyệt: thanh tab / chọn kỳ / menu tự ẩn khi in (print:hidden).
export const savePdf = () => printLight("report-printing", () => window.dispatchEvent(new Event("report-print-done")));
// In cả báo cáo: BrandDashboard dựng đủ mọi tab rồi tự mở hộp in
export const printWhole = () => window.dispatchEvent(new Event("report-print-all"));
