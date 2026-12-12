import { describe, it, expect } from "vitest";
import { usesOf, usesText, USE_TYPES } from "../src/pages/Vault.jsx";

describe("12/12 kho thẻ — thẻ đang dùng ở đâu", () => {
  it("bỏ dòng trống, ghép chữ để copy/tìm", () => {
    const item = { type: "card", uses: [{ place: "Facebook Ads", detail: "TKQC VĐG 1" }, { place: "  ", detail: "x" }, { place: "ChatGPT" }] };
    expect(usesOf(item)).toHaveLength(2);
    expect(usesText(item)).toBe("Facebook Ads (TKQC VĐG 1), ChatGPT");
  });
  it("mục cũ chưa có trường uses không lỗi", () => {
    expect(usesOf({ type: "card" })).toEqual([]);
    expect(usesText({})).toBe("");
  });
  it("áp cho thẻ và TK thanh toán, không áp cho ứng dụng", () => {
    expect(USE_TYPES).toContain("card");
    expect(USE_TYPES).toContain("bank");
    expect(USE_TYPES).not.toContain("app");
  });
});
