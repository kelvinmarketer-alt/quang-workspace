// In báo cáo thương hiệu ra PDF qua hộp in của trình duyệt: tạm bỏ chế độ tối để chữ rõ; thanh tab / chọn kỳ / menu tự ẩn khi in (print:hidden).
export const savePdf = () => {
  const h = document.documentElement, dark = h.classList.contains("dark");
  if (dark) h.classList.remove("dark");
  document.body.classList.add("report-printing");
  addEventListener("afterprint", () => { document.body.classList.remove("report-printing"); if (dark) h.classList.add("dark"); window.dispatchEvent(new Event("report-print-done")); }, { once: true });
  setTimeout(() => window.print(), 80);
};
// In cả báo cáo: BrandDashboard dựng đủ mọi tab rồi tự mở hộp in
export const printWhole = () => window.dispatchEvent(new Event("report-print-all"));
