import { describe, it, expect } from "vitest";
import { alertsFor, applySync, linesOf, lineValueAt, syncLineAlerts, tradingSec, weekendGap } from "../src/lib/lineAlerts.js";

const H = 3600, t0 = Date.UTC(2026, 11, 7) / 1000; // thứ Hai 07/12/2026
const trend = { id: "d1", type: "trend", p1: { t: t0, price: 100 }, p2: { t: t0 + 10 * H, price: 110 } };

describe("giá của đường vẽ", () => {
  it("đường xu hướng tính đúng, kể cả phần kéo dài", () => {
    const { line } = linesOf(trend)[0];
    expect(lineValueAt(line, t0 + 5 * H)).toBeCloseTo(105);
    expect(lineValueAt(line, t0 + 30 * H)).toBeCloseTo(130);
  });
  it("thang log: thẳng theo log giá", () => {
    const { line } = linesOf({ ...trend, p2: { t: t0 + 10 * H, price: 200 } }, { log: true })[0];
    expect(lineValueAt(line, t0 + 5 * H)).toBeCloseTo(Math.sqrt(100 * 200));
    expect(lineValueAt(line, t0 + 20 * H)).toBeCloseTo(400);
  });
  it("Forex: bỏ 48 giờ cuối tuần khi nội suy", () => {
    const fri = Date.UTC(2026, 11, 11, 21) / 1000, mon = Date.UTC(2026, 11, 13, 23) / 1000; // thứ Sáu 21h → Chủ nhật 23h
    expect(tradingSec(mon) - tradingSec(fri)).toBe(2 * H);
    const { line } = linesOf({ ...trend, p1: { t: fri - H, price: 100 }, p2: { t: fri, price: 101 } }, { wk: true })[0];
    expect(lineValueAt(line, mon)).toBeCloseTo(103);
  });
  it("kênh ra 2 cạnh, vùng giá ra mép trên và dưới", () => {
    const ch = linesOf({ id: "c", type: "channel", p1: trend.p1, p2: trend.p2, p3: { t: t0 + 5 * H, price: 115 } });
    expect(ch.map((x) => x.edge)).toEqual(["a", "b"]);
    expect(lineValueAt(ch[1].line, t0 + 5 * H)).toBeCloseTo(115);
    const box = linesOf({ id: "r", type: "rect", p1: { t: t0, price: 90 }, p2: { t: t0 + H, price: 95 } });
    expect(box.map((x) => [x.edge, x.line.p1])).toEqual([["top", 95], ["bottom", 90]]);
  });
  it("hình không canh được thì bỏ", () => {
    expect(linesOf({ id: "v", type: "vline", p1: trend.p1 })).toEqual([]);
    expect(linesOf({ ...trend, p2: { t: t0, price: 120 } })).toEqual([]); // đường dựng đứng
    expect(linesOf({ ...trend, type: "ray", p2: { t: t0 - H, price: 90 } })).toEqual([]); // tia chỉ về quá khứ
  });
});

describe("đặt và giữ cảnh báo theo hình", () => {
  const ctx = { symbol: "BTCUSDT", market: "futures", now: (t0 + 5 * H) * 1000 };
  it("giá dưới đường → báo khi lên; trên đường → báo khi xuống", () => {
    expect(alertsFor(trend, { ...ctx, price: 90 })[0]).toMatchObject({ op: ">=", price: 105, drawId: "d1", kind: "trend", firedAt: null });
    expect(alertsFor(trend, { ...ctx, price: 120 })[0].op).toBe("<=");
  });
  it("kéo đường → cảnh báo đi theo; đổi màu → giữ nguyên; xoá → gỡ", () => {
    const list = alertsFor(trend, { ...ctx, price: 90 });
    const moved = { ...trend, p1: { t: t0, price: 200 }, p2: { t: t0 + 10 * H, price: 210 } };
    const s = syncLineAlerts(list, [trend], [moved], { symbol: "BTCUSDT", price: 90, now: ctx.now + 1000 });
    expect(s.drop).toEqual(["d1"]); expect(s.add[0].price).toBeGreaterThan(200); expect(s.add[0].id).not.toBe(list[0].id);
    expect(syncLineAlerts(list, [trend], [{ ...trend, color: "#fff" }], { symbol: "BTCUSDT", price: 90 })).toBeNull();
    const gone = syncLineAlerts(list, [trend], [], { symbol: "BTCUSDT", price: 90 });
    expect(applySync(list, gone, "BTCUSDT")).toEqual([]);
  });
  it("cảnh báo đã báo và hình không có trên máy này không bị đụng", () => {
    const fired = { ...alertsFor(trend, { ...ctx, price: 90 })[0], firedAt: 1 };
    expect(syncLineAlerts([fired], [trend], [], { symbol: "BTCUSDT", price: 90 })).toBeNull();
    expect(syncLineAlerts(alertsFor(trend, { ...ctx, price: 90 }), [], [], { symbol: "BTCUSDT", price: 90 })).toBeNull();
  });
  it("chỉ Forex mới bị coi là có nghỉ cuối tuần", () => {
    const bars = (skip) => Array.from({ length: 600 }, (_, i) => t0 + i * H).filter((t) => !skip || ![6, 0].includes(new Date(t * 1000).getUTCDay())).map((time) => ({ time }));
    expect(weekendGap(bars(false))).toBe(false);
    expect(weekendGap(bars(true))).toBe(true);
  });
});
