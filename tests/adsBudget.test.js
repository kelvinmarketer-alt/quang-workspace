import { describe, it, expect } from "vitest";
import { budgetLeft, budgetText } from "../src/lib/adsBudget.js";

const t = (a) => budgetText(budgetLeft(a), (n) => String(n), (n) => String(n));

describe("ngân sách còn lại của tài khoản quảng cáo", () => {
  it("Google: số dư và số ngày còn chạy", () => {
    expect(t({ platform: "google", bal: { balance: 2107233, daysLeft: 21 } })).toBe("Còn 2107233 · ~21 ngày");
    expect(budgetLeft({ platform: "google", bal: { balance: 704248, daysLeft: 2 } }).low).toBe("soon");
  });
  it("số dư âm hoặc dưới 1.000đ là hết tiền, không hiện số âm", () => {
    expect(budgetLeft({ platform: "google", bal: { balance: -3, daysLeft: 0 } })).toMatchObject({ amount: 0, low: "out" });
    expect(t({ platform: "google", bal: { balance: 41, daysLeft: 0 } })).toBe("Hết tiền");
  });
  it("tài khoản ngoại tệ còn vài chục đơn vị chưa phải là hết", () => {
    expect(budgetLeft({ platform: "meta", currency: "USD", bal: { balance: 50, daysLeft: 10 } }).low).toBe(null);
  });
  it("Meta không có sổ: dùng giới hạn chi tiêu", () => {
    expect(t({ platform: "meta", spendCap: 1000000, amountSpent: 400000, prepay: true })).toBe("Hạn mức còn 600000");
    expect(budgetLeft({ platform: "meta", spendCap: 1000000, amountSpent: 990000 }).low).toBe("soon");
    expect(t({ platform: "meta", spendCap: 1000000, amountSpent: 1000000 })).toBe("Hết hạn mức");
  });
  it("Meta trả sau không giới hạn: báo đang nợ", () => {
    expect(t({ platform: "meta", spendCap: 0, prepay: false, owed: 250000 })).toBe("Trả thẻ · đang nợ 250000");
    expect(t({ platform: "meta", spendCap: 0, prepay: false, owed: 30 })).toBe("Trả thẻ · không nợ");
  });
  it("không có nguồn nào: nói rõ là chưa nhập", () => {
    expect(t({ platform: "meta", spendCap: 0, prepay: true })).toBe("Chưa nhập số dư");
    expect(t({ platform: "google" })).toBe("Chưa nhập số dư");
  });
});
