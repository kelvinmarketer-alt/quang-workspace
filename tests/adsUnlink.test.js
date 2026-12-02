// 02/12: bỏ gắn TK quảng cáo khỏi khách (nút X) phải giữ được — trước lưu cust=null nên app đoán lại theo tên và tự gắn về
import { describe, it, expect } from "vitest";
import { adsCustomer, linkChannels } from "../src/lib/reports.js";

const customers = [{ id: "c1", name: "Quán Mẫu" }, { id: "c2", name: "Cửa Hàng B" }];

describe("TK quảng cáo ↔ khách", () => {
  it("chưa gắn tay → đoán theo tên", () => expect(adsCustomer({ name: "Quán Mẫu · Google" }, customers)).toBe("c1"));
  it("gắn tay thắng đoán tên", () => expect(adsCustomer({ name: "Quán Mẫu", cust: "c2" }, customers)).toBe("c2"));
  it('"none" = đã bỏ gắn → không đoán lại', () => expect(adsCustomer({ name: "Quán Mẫu", cust: "none" }, customers)).toBe(null));
  it("linkChannels tôn trọng bỏ gắn", () => {
    const L = linkChannels({ ads: [{ id: "a1", name: "Quán Mẫu", cust: "none" }, { id: "a2", name: "Quán Mẫu" }] }, customers);
    expect(L.ads).toEqual({ a1: null, a2: "c1" });
  });
});

import { buildSites } from "../src/lib/webData.js";
import { saveFoundAccounts } from "../src/lib/metaAccounts.js";

describe("GA4 — không ghép", () => {
  const props = [{ prop_id: "sc-domain:mau.vn", kind: "gsc", name: "mau.vn" }, { prop_id: "properties/1", kind: "ga4", name: "mau.vn" }];
  const pick = (over) => buildSites(props, null, { gaOverride: over }).sites.find((s) => s.domain === "mau.vn");
  it("chưa chọn → tự ghép theo tên", () => expect(pick({}).ga).toBe("properties/1"));
  it('"none" giữ được, không tự ghép lại', () => expect(pick({ "mau.vn": "none" }).ga).toBe(null));
});

describe("Lưu TK Meta từ token", () => {
  it("TK đã có chỉ đổi token, TK mới mới config_save", async () => {
    const calls = [];
    await saveFoundAccounts(async (b) => calls.push(b), "TOK", [{ id: "1", name: "A", added: true }, { id: "2", name: "B", added: false }]);
    expect(calls).toEqual([{ mode: "config_save", token: "TOK", accounts: [{ id: "2", name: "B", added: false }] }, { mode: "config_update", id: "1", patch: { token: "TOK" } }]);
  });
});
