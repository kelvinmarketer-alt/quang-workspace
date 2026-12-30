import { describe, expect, it } from "vitest";
import { prependOlder } from "../src/lib/ta.js";

const bars = (...t) => t.map((time) => ({ time }));

describe("ghép nến cũ vào đầu biểu đồ", () => {
  it("nối đợt cũ hơn", () => expect(prependOlder(bars(1, 2), bars(3, 4))).toEqual(bars(1, 2, 3, 4)));
  it("nhận cùng một đợt 2 lần thì không nhân đôi", () => {
    const once = prependOlder(bars(1, 2), bars(3, 4));
    expect(prependOlder(bars(1, 2), once)).toBe(once);
  });
  it("chỉ lấy phần thật sự cũ hơn", () => expect(prependOlder(bars(1, 2, 3), bars(3, 4))).toEqual(bars(1, 2, 3, 4)));
});
