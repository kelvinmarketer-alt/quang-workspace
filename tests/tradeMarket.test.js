import { describe, it, expect } from "vitest";
import { marketWhy } from "../src/lib/tradeMarket.js";

const H4 = 4 * 3600000, T0 = Date.UTC(2026, 10, 1);
// dựng nến từ dãy giá đóng: o = c trước, h/l lệch ±w, khối lượng v
const mk = (closes, { w = 0.2, vol = () => 100 } = {}) => closes.map((c, i) => { const o = i ? closes[i - 1] : c; return [T0 + i * H4, o, Math.max(o, c) + w, Math.min(o, c) - w, c, vol(i)]; });

describe("marketWhy — lý do đóng theo thị trường thật", () => {
  it("lệnh BÁN chạy xa rồi nhịp hồi vượt đỉnh 20 nến, BTC tăng cùng lúc → 'trend' + cả thị trường đảo chiều", () => {
    // 30 nến đi ngang 100, vào bán ở nến 30 giá 100, giảm về 90 (nến 40), hồi lên 95 (nến 46) với khối lượng lớn
    const closes = [...Array(30).fill(100), ...Array.from({ length: 11 }, (_, i) => 100 - i), 91.5, 92.5, 93.5, 94.5, 95, 95];
    const K = mk(closes, { vol: (i) => (i > 40 ? 250 : 100) });
    const B = mk(closes.map((c, i) => (i <= 40 ? 50000 : 50000 + (i - 40) * 400)));
    const t = { side: -1, entry: 100, sl: 104, entryAt: T0 + 30 * H4, exitAt: T0 + 46 * H4 + H4 / 2, exit: 94.8, reason: "Chốt 20% + dời SL khoá lời" };
    const m = marketWhy(t, K, B, T0 + 60 * H4);
    expect(m.kind).toBe("trend");
    expect(m.peakR).toBeGreaterThan(2.4); // đáy ~89,8 → (100-89,8)/4 ≈ 2,55R
    expect(m.back).toBeGreaterThan(4);
    expect(m.volX).toBeGreaterThan(2);
    expect(m.btcRev).toBeGreaterThan(1);
    expect(m.notes.join(" ")).toMatch(/cả thị trường đảo chiều/);
    expect(m.notes.join(" ")).toMatch(/có lực mua thật/);
    expect(m.verdict).toMatch(/khoá lời ở \+1,30R/);
  });

  it("phá giả: chỉ đi đúng hướng < 0,5R rồi chạm cắt lỗ → 'fakeout'", () => {
    const closes = [...Array(25).fill(100), 99.5, 100.5, 102, 103.5, 104.5];
    const K = mk(closes, { w: 0.1 });
    const t = { side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: T0 + 29 * H4 + 60000, exit: 104, reason: "Cắt lỗ" };
    const m = marketWhy(t, K);
    expect(m.kind).toBe("fakeout");
    expect(m.peakR).toBeLessThan(0.5);
    expect(m.verdict).toMatch(/Phá vỡ thất bại/);
  });

  it("đạt mốc chốt 20% rồi quay về giá vào → 'stall'; BTC đi ngang → do riêng mã", () => {
    const closes = [...Array(25).fill(100), 99, 98, 97, 96.6, 97.5, 98.5, 99.5, 100];
    const K = mk(closes, { w: 0.05 });
    const B = mk(closes.map(() => 60000));
    const t = { side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: T0 + 32 * H4 + 60000, exit: 100, reason: "Chốt 20% + hoà vốn" };
    const m = marketWhy(t, K, B);
    expect(m.kind).toBe("stall");
    expect(m.notes.join(" ")).toMatch(/không phải cả thị trường/);
  });

  it("nhìn lại sau khi đóng: giá chạy tiếp ≥ 1R → 'đóng hơi sớm'", () => {
    const closes = [...Array(25).fill(100), 98, 96, 95, 97, 97, 93, 90, 88, 87, 86, 85];
    const K = mk(closes, { w: 0.05 });
    const t = { side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: T0 + 29 * H4 + 60000, exit: 97, reason: "Chốt 20% + dời SL khoá lời" };
    const m = marketWhy(t, K);
    expect(m.after.hours).toBe(24);
    expect(m.hindsight).toMatch(/đóng hơi sớm/);
  });

  it("đóng tay → 'manual'; lệnh đang mở → 'open'; thiếu dữ liệu → null", () => {
    const closes = [...Array(25).fill(100), 99, 97, 98];
    const K = mk(closes);
    expect(marketWhy({ side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: T0 + 27 * H4 + 60000, exit: 98, reason: "Đóng tất cả" }, K).kind).toBe("manual");
    expect(marketWhy({ side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: null, last: 98 }, K, null, T0 + 27 * H4 + 60000).kind).toBe("open");
    expect(marketWhy({ side: -1, entry: 100, sl: 100, entryAt: T0 }, K)).toBeNull();
    expect(marketWhy({ side: 1, entry: 100, sl: 96, entryAt: T0 }, [])).toBeNull();
  });
});

describe("marketWhy — nhìn lại không tự mâu thuẫn", () => {
  it("lệnh cắt lỗ: 24 giờ đầu giá còn ngược, về sau đi đúng hướng ≥ 1,5R → nói rõ 'bị quét cắt lỗ trước khi chạy'", () => {
    const closes = [...Array(25).fill(100), 99.5, 101, 103, 104.2, 105, 106, 107, 108, 107, 106, 100, 95, 90, 88];
    const K = mk(closes, { w: 0.05 });
    const t = { side: -1, entry: 100, sl: 104, entryAt: T0 + 25 * H4, exitAt: T0 + 28 * H4 + 60000, exit: 104, r: -1, reason: "Cắt lỗ" };
    const m = marketWhy(t, K);
    expect(m.hindsight).toMatch(/bị quét cắt lỗ trước khi chạy/);
    expect(m.hindsight).not.toMatch(/tránh được nhịp ngược/);
  });
});
