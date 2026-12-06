// 06/12: sửa SL/TP tay — đọc giá kiểu Việt + luật an toàn (cùng hàm bot dùng)
import { describe, it, expect } from "vitest";
import { parsePx } from "../src/lib/pxParse.js";
import { checkManual } from "../src/lib/botManual.js";

describe("parsePx — giá gõ kiểu Việt / Mỹ", () => {
  const btc = 43650;
  it.each([
    ["50.000", btc, 50000], ["50,000", btc, 50000], ["50000", btc, 50000], ["50.000,5", btc, 50000.5], ["50,000.5", btc, 50000.5],
    ["56.437,4", btc, 56437.4], ["1.234.567", 1e6, 1234567], [" 52 000 ", btc, 52000],
    ["0,128", 0.1228, 0.128], ["0.128", 0.1228, 0.128], ["0,1375", 0.1228, 0.1375], ["5,87", 5.4, 5.87], ["160,5", 160, 160.5],
    ["1.389", 1360, 1389], ["1,389", 1.4, 1.389], ["99,700", 100, 99.7],
  ])("%s (giá ~%s) → %s", (s, ref, want) => { expect(parsePx(s, ref)).toBeCloseTo(want, 8); });
  it("trống → null; chữ / sai → NaN", () => {
    expect(parsePx("", 1)).toBeNull(); expect(parsePx("abc", 1)).toBeNaN(); expect(parsePx("1.2.3", 1)).toBeNaN(); expect(parsePx("-5", 1)).toBeNaN();
  });
});

describe("checkManual — luật an toàn sửa tay (BTC BÁN thật 06/12)", () => {
  const btc = { side: -1, lim: 56437.4, sl: 56437.4, dist: 2356.6, filledQty: 0.003, riskUsd: 7.07, partDone: true, q1: 0, tp: 54669.9 };
  it("dời SL xuống 50.000 (khoá lời) → nhận", () => { const r = checkManual(btc, { sl: parsePx("50.000", 43650) }, 43650); expect(r.ok).toBe(true); expect(r.out.sl).toBe(50000); });
  it("SL dưới giá (sai phía) → từ chối", () => { expect(checkManual(btc, { sl: 43000 }, 43650).ok).toBe(false); });
  it("SL nới quá 2R → từ chối", () => { expect(checkManual(btc, { sl: 62000 }, 43650).ok).toBe(false); });
  it("TP toàn bộ dưới giá → nhận; trên giá → từ chối", () => { expect(checkManual(btc, { tp: 40000 }, 43650).ok).toBe(true); expect(checkManual(btc, { tp: 45000 }, 43650).ok).toBe(false); });
  it("lệnh nhỏ (q1 = 0) không có mức chốt 20% để sửa", () => { expect(checkManual(btc, { tp1: 42000 }, 43650).ok).toBe(false); });
});
