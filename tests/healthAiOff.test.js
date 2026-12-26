import { describe, it, expect } from "vitest";
import { dropAiRows } from "../src/office/lib/healthText.js";

describe("nhân viên AI đã tắt → không hiện lỗi Claude cũ", () => {
  const rows = [{ key: "claude:Macbook", ok: false }, { key: "zalo", ok: false }];
  it("tắt: bỏ dòng Claude, giữ lỗi thật của nguồn khác", () => expect(dropAiRows(rows, true).map((r) => r.key)).toEqual(["zalo"]));
  it("bật lại: hiện đủ", () => expect(dropAiRows(rows, false)).toHaveLength(2));
});
