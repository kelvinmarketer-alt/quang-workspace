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
