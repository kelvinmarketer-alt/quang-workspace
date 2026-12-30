import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SHORT_LAND } from "../src/lib/shortLand.js";

describe("điện thoại xoay ngang", () => {
  it("biến thể land: trong index.css cùng điều kiện với SHORT_LAND (lệch là bố cục nửa nọ nửa kia)", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toContain(`@custom-variant land (@media ${SHORT_LAND});`);
  });
});
