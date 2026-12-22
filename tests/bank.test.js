// 01/12/2026 Quỹ ngân hàng: số dư theo tin báo, chuyển nội bộ, tổng tháng
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: {} }));
import { accountsView, internalIds, monthSummary, suggestCat, vnMonth } from "../src/lib/bank.js";

const acc = [
  { tail: "1111", name: "TK A", kind: "main", opening_balance: 1000000, opening_at: "2026-12-01T09:33:00Z", sort: 1 },
  { tail: "2222", name: "Quỹ B", kind: "group", opening_balance: 5000000, opening_at: "2026-12-01T09:45:00Z", sort: 12 },
  { tail: "3333", name: "Quỹ C", kind: "member", opening_balance: 70000000, opening_at: "2026-12-01T09:45:00Z", sort: 23 },
];
const tx = [
  { id: 1, account_tail: "1111", amount: -500000, balance: 500000, content: "CK quy B", sent_at: "2026-12-01T10:00:00Z" },
  { id: 2, account_tail: "2222", amount: 500000, balance: 5500000, content: "CK quy B", sent_at: "2026-12-01T10:00:20Z" },
  { id: 3, account_tail: "1111", amount: -120000, balance: 380000, content: "Thanh toan GRAB 123", sent_at: "2026-12-01T12:00:00Z", cat: "Đi lại" },
  { id: 4, account_tail: "1111", amount: -80000, balance: 300000, content: "Thanh toan GRAB 456", sent_at: "2026-12-02T01:00:00Z" },
  { id: 5, account_tail: "4444", amount: 2000000, balance: 2000000, content: "luong", sent_at: "2026-12-02T02:00:00Z" },
  { id: 6, account_tail: "1111", amount: 10000, balance: 1000000, content: "cu", sent_at: "2026-11-30T16:30:00Z" }, // 23:30 30/11 giờ VN
];

describe("Quỹ ngân hàng", () => {
  it("chuyển giữa 2 tài khoản của sếp trong 3 phút = nội bộ", () => {
    expect([...internalIds(tx, ["1111", "2222", "3333"])].sort()).toEqual([1, 2]);
  });
  it("số dư = tin báo mới nhất; chưa có tin thì số dư ban đầu; tài khoản lạ tự hiện", () => {
    const v = accountsView(acc, tx, "2026-12", internalIds(tx, ["1111", "2222"]));
    const by = Object.fromEntries(v.map((a) => [a.tail, a]));
    expect(by["1111"].balance).toBe(300000);
    expect(by["2222"].balance).toBe(5500000);
    expect(by["3333"].balance).toBe(70000000);
    expect(by["4444"].unknown).toBe(true);
    expect(by["1111"].monthOut).toBe(700000);
    expect(by["1111"].monthIn).toBe(0); // tin 23:30 30/11 giờ VN thuộc tháng 11
    expect(v.map((a) => a.tail)).toEqual(["1111", "2222", "3333", "4444"]);
  });
  it("tin cũ hơn mốc số dư ban đầu không đè số dư ban đầu", () => {
    const v = accountsView(acc, [tx[5]], "2026-12");
    expect(v.find((a) => a.tail === "1111").balance).toBe(1000000);
  });
  it("tổng tháng bỏ chuyển nội bộ, chi theo danh mục", () => {
    const s = monthSummary(tx, "2026-12", internalIds(tx, ["1111", "2222"]));
    expect(s.in).toBe(2000000);
    expect(s.out).toBe(200000);
    expect(s.byCat).toEqual([["Đi lại", 120000], ["Chưa phân loại", 80000]]);
  });
  it("gợi ý danh mục theo nội dung giống nhau (bỏ số)", () => {
    expect(suggestCat(tx[3], tx)).toBe("Đi lại");
    expect(suggestCat(tx[4], tx)).toBe(null); // tiền vào không gợi ý
  });
  it("tháng theo giờ Việt Nam", () => { expect(vnMonth("2026-11-30T17:30:00Z")).toBe("2026-12"); });
});

describe("22/12 tài khoản đã ẩn", () => {
  it("còn giao dịch cũ cũng không hiện lại, không cộng số dư", () => {
    const v = accountsView([{ tail: "old", name: "Quỹ cũ", hidden: true }], [{ id: 1, account_tail: "old", amount: 1000, balance: 9000, sent_at: "2026-12-01T00:00:00Z" }], "2026-12");
    expect(v).toEqual([]);
  });
});
