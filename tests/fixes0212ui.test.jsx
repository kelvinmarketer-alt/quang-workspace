// Kiểm thử (02/12): thêm khách hàng loạt bỏ trùng (tên + SĐT)
import { describe, it, expect } from "vitest";
import { parseBulkCustomers } from "../src/pages/Customers.jsx";

describe("thêm khách hàng loạt", () => {
  it("bỏ dòng trùng tên + SĐT (không phân biệt dấu / khoảng trắng), kể cả khách đã có", () => {
    const text = "Khách Mẫu A, 0900 000 001\nkhach mau a, 0900000001\nKhách Mẫu A, 0900000002\nCửa hàng B\n  \nCửa hàng C, 0900000003";
    const r = parseBulkCustomers(text, [{ name: "Cửa hàng C", phone: "0900-000-003" }]);
    expect(r.add.map((c) => `${c.name}|${c.phone}`)).toEqual(["Khách Mẫu A|0900 000 001", "Khách Mẫu A|0900000002", "Cửa hàng B|"]);
    expect(r.dup).toBe(2);
  });
});
