import { describe, it, expect, vi } from "vitest";
import { makeFeeder } from "../src/lib/chartFeed.js";
import { barCountdown } from "../src/lib/barClock.js";

const series = () => ({ setData: vi.fn(), update: vi.fn() });
const bars = (n, close = 10) => Array.from({ length: n }, (_, i) => ({ time: 3600 * i, open: 1, high: 20, low: 1, close: i === n - 1 ? close : 5 }));

describe("đổ dữ liệu biểu đồ", () => {
  it("giá nhảy chỉ đổi nến cuối → update 1 điểm, không đổ lại cả chuỗi", () => {
    const feed = makeFeeder(), s = series();
    feed(s, bars(1000, 10)); feed(s, bars(1000, 11)); feed(s, bars(1000, 11));
    expect(s.setData).toHaveBeenCalledTimes(1);
    expect(s.update).toHaveBeenCalledTimes(1);
    expect(s.update.mock.calls[0][0].close).toBe(11);
  });
  it("sang nến mới (bỏ nến đầu), sửa nến giữa, ghép thêm lịch sử → đổ lại", () => {
    const feed = makeFeeder(), s = series(), a = bars(5);
    feed(s, a);
    feed(s, [...a.slice(1), { ...a[4], time: 3600 * 5 }]);
    feed(s, [...a.slice(0, 2), { ...a[2], close: 7 }, ...a.slice(3)]);
    feed(s, [{ ...a[0], time: -3600 }, ...a]);
    expect(s.setData).toHaveBeenCalledTimes(4);
    expect(s.update).not.toHaveBeenCalled();
  });
  it("series dựng lại (đối tượng mới) thì đổ từ đầu", () => {
    const feed = makeFeeder(), a = series(), b = series();
    feed(a, bars(3)); feed(b, bars(3));
    expect(b.setData).toHaveBeenCalledTimes(1);
  });
});

describe("đếm ngược đóng nến", () => {
  const h = (n, step) => Array.from({ length: n }, (_, i) => ({ time: i * step }));
  it("khung 4 giờ, 1 giờ, 1 ngày, 1 tuần", () => {
    expect(barCountdown(h(10, 14400), 9 * 14400 + 3600)).toBe("3:00:00");
    expect(barCountdown(h(10, 3600), 9 * 3600 + 3000)).toBe("10:00");
    expect(barCountdown(h(10, 86400), 9 * 86400 + 60)).toBe("23:59:00");
    expect(barCountdown(h(10, 604800), 9 * 604800 + 3600)).toBe("6n 23g");
  });
  it("nến tháng tính theo lịch", () => {
    const m = [8, 9, 10, 11].map((mo) => ({ time: Date.UTC(2026, mo, 1) / 1000 }));
    expect(barCountdown(m, Date.UTC(2026, 11, 30) / 1000)).toBe("2n 0g");
  });
  it("Forex nghỉ cuối tuần, lịch sử tua lại → không đếm", () => {
    const c = [0, 3600, 7200, 10800, 14400, 190000].map((time) => ({ time }));
    expect(barCountdown(c, 190000 + 600)).toBe("50:00");
    expect(barCountdown(h(10, 3600), 100 * 3600)).toBe("");
    expect(barCountdown([{ time: 0 }], 10)).toBe("");
  });
});
