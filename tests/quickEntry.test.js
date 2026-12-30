import { describe, expect, it } from "vitest";
import { parseTf } from "../src/components/market/QuickEntry.jsx";
import { RANGES, customSpan, fitTf, rangeFrom } from "../src/components/market/RangeBar.jsx";
import { CHART_TF, TF } from "../src/lib/ta.js";

describe("gõ số đổi khung", () => {
  it("số trần là phút, có chữ thì theo đơn vị", () => {
    expect(parseTf("15")).toBe("15m");
    expect(parseTf("240")).toBe("4h");
    expect(parseTf("4h")).toBe("4h");
    expect(parseTf("1d")).toBe("1d");
    expect(parseTf("1D")).toBe("1d");
    expect(parseTf("1w")).toBe("1w");
    expect(parseTf("1M")).toBe("1M");
    expect(parseTf("3th")).toBe("3M");
    expect(parseTf("1m")).toBe("1m");
  });
  it("khung không có → null; forex chỉ nhận khung nó có", () => {
    expect(parseTf("7")).toBeNull();
    expect(parseTf("abc")).toBeNull();
    expect(parseTf("")).toBeNull();
    expect(parseTf("1m", true)).toBeNull();
    expect(parseTf("4h", true)).toBe("4h");
  });
});

describe("khoảng thời gian xem nhanh", () => {
  it("mọi nút đều trỏ tới khung có thật (coin và forex)", () => {
    for (const [, tf, ftf] of RANGES) { expect(CHART_TF[tf]).toBeTruthy(); expect(TF[ftf]).toBeTruthy(); }
  });
  it("mốc bắt đầu", () => {
    const now = Date.UTC(2026, 11, 30) / 1000;
    expect(rangeFrom(1, now)).toBe(now - 86400);
    expect(rangeFrom("ytd", now)).toBe(Date.UTC(2026, 0, 1) / 1000);
    expect(rangeFrom("all", now)).toBe(0);
  });
});

describe("chọn ngày trên biểu đồ", () => {
  const now = Date.parse("2026-12-30T12:00:00+07:00") / 1000, day = (v) => Date.parse(`${v}T00:00:00+07:00`) / 1000;
  it("từ ngày đến ngày: gồm cả ngày cuối, đảo ngược vẫn đúng, khung theo độ dài", () => {
    expect(customSpan("2026-12-01", "2026-12-20", false, now)).toEqual({ from: day("2026-12-01"), to: day("2026-12-21"), tf: "30m" });
    expect(customSpan("2026-12-20", "2026-12-01", false, now)).toEqual(customSpan("2026-12-01", "2026-12-20", false, now));
    expect(customSpan("", "2026-12-01", false, now)).toBeNull();
  });
  it("mốc quá xa thì tự lên khung thô hơn để tải được", () => {
    expect(fitTf("1m", now - 3600, false, now)).toBe("1m");
    expect(fitTf("1m", day("2025-01-01"), false, now)).toBe("4h");
    expect(customSpan("2024-03-01", "2024-03-02", true, now).tf).toBe("1d");
  });
});
