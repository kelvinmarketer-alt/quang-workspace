// Bộ chỉ báo biểu đồ (30/12): mỗi cái chạy được trên chuỗi nến, đúng độ dài, ra số hữu hạn; vài giá trị đối chiếu tay.
import { describe, it, expect } from "vitest";
import { INDICATORS, IND, MAX_IND, addInd, cleanInd, indLabel, sma, ema, wma, rma, highest, lowest } from "../src/lib/indicators.js";

const T0 = 1_700_000_000;
const bars = Array.from({ length: 400 }, (_, i) => {
  const o = 100 + Math.sin(i / 9) * 8 + i * 0.05, c = 100 + Math.sin((i + 1) / 9) * 8 + (i + 1) * 0.05;
  return { time: T0 + i * 3600, open: o, high: Math.max(o, c) + 1 + (i % 3), low: Math.min(o, c) - 1 - (i % 4), close: c, volume: 100 + (i % 17) * 10 };
});
const flat = Array.from({ length: 80 }, (_, i) => ({ time: T0 + i * 3600, open: 5, high: 5, low: 5, close: 5, volume: 0 }));

describe("phép tính nền", () => {
  it("SMA / EMA / WMA / RMA đúng trên dãy đơn giản, bỏ qua khoảng trống đầu", () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    expect(wma([1, 2, 3], 2)).toEqual([null, 5 / 3, 8 / 3]);
    expect(ema([1, 2, 3], 2)[1]).toBe(1.5);
    expect(ema([1, 2, 3], 2)[2]).toBeCloseTo(1.5 + (2 / 3) * 1.5, 10);
    expect(rma([2, 4, 8], 2)).toEqual([null, 3, 5.5]);
    expect(sma([null, 2, 4], 2)).toEqual([null, null, 3]);
    expect(highest([3, 1, 2], 2)).toEqual([null, 3, 2]);
    expect(lowest([3, 1, 2], 2)).toEqual([null, 1, 1]);
  });
});

describe("toàn bộ danh mục", () => {
  it("đủ nhiều loại, khoá không trùng, mỗi nhóm có tên", () => {
    expect(INDICATORS.length).toBeGreaterThanOrEqual(44); // chưa kể RSI, MACD bật riêng;
    expect(new Set(INDICATORS.map((d) => d.id)).size).toBe(INDICATORS.length);
    for (const d of INDICATORS) { expect(d.name && d.note && d.group).toBeTruthy(); expect(d.lines.length).toBeGreaterThan(0); }
  });
  for (const d of INDICATORS) {
    it(`${d.id}: đủ đường, đúng độ dài, cuối chuỗi có số`, () => {
      const p = Object.fromEntries(d.params.map((q) => [q.k, q.def]));
      const out = d.calc(bars, p);
      for (const l of d.lines) {
        expect(out[l.k], l.k).toHaveLength(bars.length);
        expect(out[l.k].every((v) => v === null || Number.isFinite(v))).toBe(true);
      }
      expect(d.lines.some((l) => out[l.k][bars.length - 1] != null)).toBe(true);
    });
    it(`${d.id}: giá đứng yên, khối lượng 0, chuỗi ngắn → không ra NaN, không sập`, () => {
      const p = Object.fromEntries(d.params.map((q) => [q.k, q.def]));
      for (const c of [flat, bars.slice(0, 2), []]) {
        const out = d.calc(c, p);
        for (const l of d.lines) expect((out[l.k] || []).every((v) => v === null || Number.isFinite(v))).toBe(true);
      }
    });
  }
});

describe("đối chiếu vài giá trị", () => {
  it("Donchian = đỉnh cao nhất / đáy thấp nhất N nến", () => {
    const o = IND.dc.calc(bars, { n: 20 }), last = bars.slice(-20);
    expect(o.up.at(-1)).toBe(Math.max(...last.map((x) => x.high)));
    expect(o.low.at(-1)).toBe(Math.min(...last.map((x) => x.low)));
  });
  it("Bollinger: đường giữa là SMA, hai biên đối xứng", () => {
    const o = IND.bb.calc(bars, { n: 20, m: 2 });
    expect(o.mid.at(-1)).toBeCloseTo(bars.slice(-20).reduce((a, x) => a + x.close, 0) / 20, 8);
    expect(o.up.at(-1) - o.mid.at(-1)).toBeCloseTo(o.mid.at(-1) - o.low.at(-1), 8);
  });
  it("OBV cộng khi giá tăng, trừ khi giá giảm", () => {
    const c = [{ close: 1, volume: 5 }, { close: 2, volume: 7 }, { close: 1, volume: 3 }];
    expect(IND.obv.calc(c, {}).v).toEqual([0, 7, 4]);
  });
  it("VWAP đặt lại mỗi ngày UTC", () => {
    const c = [{ time: 86400 - 3600, high: 3, low: 1, close: 2, volume: 10 }, { time: 86400, high: 12, low: 8, close: 10, volume: 1 }];
    expect(IND.vwap.calc(c, {}).v).toEqual([2, 10]);
  });
});

describe("danh sách đang bật", () => {
  it("thêm, giữ tham số trong khoảng cho phép, bỏ mục lạ, không quá giới hạn", () => {
    let l = addInd([], "sma"); l = addInd(l, "sma");
    expect(l).toHaveLength(2);
    expect(l[0].u).not.toBe(l[1].u);
    expect(l[0].color).not.toBe(l[1].color);
    expect(cleanInd([{ id: "sma", p: { n: 9999 } }, { id: "khong-co" }, null])).toMatchObject([{ id: "sma", p: { n: 500 } }]);
    expect(cleanInd([{ id: "bb", p: { n: "" } }])[0].p).toEqual({ n: 20, m: 2 });
    expect(indLabel(cleanInd([{ id: "bb", p: { m: 2.5 } }])[0])).toBe("Bollinger Bands 20 · 2,5");
    for (let i = 0; i < 30; i++) l = addInd(l, "ema");
    expect(l).toHaveLength(MAX_IND);
    expect(addInd(l, "khong-co")).toHaveLength(MAX_IND);
  });
});
