import { describe, expect, it } from "vitest";
import { publicShare } from "../src/office/lib/base.js";

describe("link báo cáo gửi khách nằm ở tên miền chính", () => {
  it("báo cáo /t/<mã> → 2bkin.io.vn/bao-cao/<mã>", () => expect(publicShare("/t/abc_12-X")).toBe("https://2bkin.io.vn/bao-cao/abc_12-X"));
  it("file /s/<mã> giữ /s/", () => expect(publicShare("/s/abc12345")).toBe("https://2bkin.io.vn/bao-cao/s/abc12345"));
});
