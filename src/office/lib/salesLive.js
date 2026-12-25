import { addD } from "./dates.js";

// Phễu bán hàng còn "sống" trong kỳ đang xem: có ít nhất 1 khách / đơn / doanh thu trong kỳ, hoặc trong 28 ngày tính tới cuối kỳ
// (xem "Hôm nay" chưa có đơn thì thẻ Bán hàng vẫn còn). Chỉ có số hội thoại thì không tính là bán hàng.
const REAL = ["leads", "customers", "orders", "revenue"];
export function salesLive(sales, R) {
  const min = [R.from, addD(R.to, -27)].sort()[0];
  return (sales || []).some((r) => r.date >= min && r.date <= R.to && REAL.some((k) => +r.m?.[k] > 0));
}
// Đã từng có đơn / khách mua / doanh thu (tức là có nguồn đơn). Chưa có → ẩn các ô bán hàng, vì "0 đ" sẽ bị hiểu là không bán được.
export const ordersKnown = (sales) => (sales || []).some((r) => ["customers", "orders", "revenue"].some((k) => +r.m?.[k] > 0));
