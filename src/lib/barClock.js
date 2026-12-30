// Đếm ngược tới lúc nến đang chạy đóng (kiểu TradingView). Thời gian nến: giây UTC, giờ MỞ nến.
const DAY = 86400, p2 = (v) => String(v).padStart(2, "0");

// Trả "" khi không còn nến đang chạy (xem lịch sử, tua lại, thị trường nghỉ cuối tuần)
export function barCountdown(candles, nowSec) {
  const n = candles?.length || 0;
  if (n < 2) return "";
  // Độ dài 1 nến = khoảng cách nhỏ nhất của vài nến cuối (Forex nghỉ cuối tuần tạo khoảng cách dài hơn)
  let step = Infinity;
  for (let i = Math.max(1, n - 6); i < n; i++) step = Math.min(step, candles[i].time - candles[i - 1].time);
  if (!(step > 0)) return "";
  const open = candles[n - 1].time;
  let close = open + step;
  if (step >= 27 * DAY) { // nến tháng dài ngắn khác nhau → tính theo lịch
    const d = new Date(open * 1000);
    close = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + Math.round(step / (30.44 * DAY)), 1) / 1000;
  }
  const left = Math.round(close - nowSec);
  if (left <= 0 || left > close - open) return "";
  const d = Math.floor(left / DAY), h = Math.floor((left % DAY) / 3600), m = Math.floor((left % 3600) / 60), s = left % 60;
  if (d > 0) return `${d}n ${h}g`;
  return h > 0 ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`;
}

// Nhãn nằm ngay dưới giá hiện tại trên trục giá (primitive của lightweight-charts)
export class CountdownLabel {
  constructor() {
    this.text = ""; this.price = null; this.series = null; this.req = null;
    this.views = [{
      coordinate: () => { const y = this.series?.priceToCoordinate(this.price); return y == null ? -100 : y + 18; },
      text: () => this.text,
      textColor: () => "#ffffff",
      backColor: () => "#64748b",
      visible: () => !!this.text && this.price != null,
      tickVisible: () => false,
    }];
  }
  attached({ series, requestUpdate }) { this.series = series; this.req = requestUpdate; }
  detached() { this.series = null; this.req = null; }
  priceAxisViews() { return this.views; }
  set(text, price) {
    if (text === this.text && price === this.price) return;
    this.text = text; this.price = price; this.req?.();
  }
}
