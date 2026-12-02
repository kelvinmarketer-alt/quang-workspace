// 02/12/2026 Quỹ ngân hàng — cập nhật từ ảnh: ghép số dư vào quỹ, giờ giao dịch, chống ghi trùng, số dư cộng giao dịch thêm tay
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: {} }));
import { accountsView, isManualTx, matchBalanceRows, toBankTxRow, txTimeISO } from "../src/lib/bank.js";

const acc = [
  { tail: "1111", name: "TK thanh toán ••1111", kind: "main" },
  { tail: "2222", name: "Tiền điện nước", kind: "group" },
  { tail: "3333", name: "Quỹ Du Lịch", kind: "member" },
];

describe("Cập nhật số dư từ ảnh", () => {
  it("ghép theo 4 số cuối trước, rồi theo tên (bỏ dấu, hoa thường), số đuôi lạ → thêm quỹ mới, không ghép được → trống", () => {
    const m = matchBalanceRows([
      { name: "Tài khoản thanh toán", tail: "1111", balance: 100 },
      { name: "TIEN DIEN NUOC", tail: "", balance: 200 },
      { name: "Quỹ du lịch", tail: "", balance: 300 },
      { name: "Tiết kiệm", tail: "9999", balance: 400 },
      { name: "Không rõ", tail: "", balance: 500 },
    ], acc);
    expect(m.map((r) => r.target)).toEqual(["1111", "2222", "3333", "new:9999", ""]);
  });
  it("1 quỹ chỉ ghép 1 dòng", () => {
    const m = matchBalanceRows([{ name: "Tiền điện nước", tail: "2222" }, { name: "Tiền điện nước", tail: "" }], acc);
    expect(m.map((r) => r.target)).toEqual(["2222", ""]);
  });
});

describe("Thêm giao dịch từ ảnh", () => {
  const now = new Date("2026-12-02T03:00:00Z"); // 10:00 02/12 giờ VN
  it("giờ VN: có giờ dùng giờ đó; không giờ + hôm nay = lúc này; ngày khác = 12:00", () => {
    expect(txTimeISO("2026-12-01", "14:05", now)).toBe("2026-12-01T07:05:00.000Z");
    expect(txTimeISO("2026-12-02", "", now)).toBe(now.toISOString());
    expect(txTimeISO("2026-11-30", "", now)).toBe("2026-11-30T05:00:00.000Z");
  });
  it("tiền ra âm + danh mục; tiền vào không danh mục; cùng ảnh ghi lại ra cùng mã (chống trùng), nhập tay mã riêng", () => {
    const a = toBankTxRow({ fromImage: true, tail: "1111", type: "out", amount: 250000, date: "2026-12-01", time: "14:05", note: "Tien dien T12", cat: "Hoá Đơn" }, now);
    expect(a).toMatchObject({ account_tail: "1111", amount: -250000, cat: "Hoá Đơn", status: "done", balance: null });
    expect(a.msg_id).toBe(toBankTxRow({ fromImage: true, tail: "1111", type: "out", amount: 250000, date: "2026-12-01", time: "14:05", note: "Tien dien T12" }, now).msg_id);
    const b = toBankTxRow({ fromImage: false, tail: "1111", type: "in", amount: 5000, date: "2026-12-02", note: "", cat: "Khác" }, now);
    expect(b).toMatchObject({ amount: 5000, cat: null, status: "new" });
    expect(isManualTx(a) && isManualTx(b)).toBe(true);
    expect(isManualTx({ msg_id: "7712345" })).toBe(false);
  });
  it("số dư quỹ = mốc số dư + giao dịch thêm tay SAU mốc (trước mốc không trừ lần 2)", () => {
    const accounts = [{ tail: "1111", name: "TK", kind: "main", opening_balance: 1000000, opening_at: "2026-12-02T02:00:00Z" }];
    const txs = [
      { id: 1, account_tail: "1111", amount: -200000, balance: null, sent_at: "2026-12-02T02:30:00Z" },
      { id: 2, account_tail: "1111", amount: -50000, balance: null, sent_at: "2026-12-01T05:00:00Z" },
    ];
    const v = accountsView(accounts, txs, "2026-12")[0];
    expect(v.balance).toBe(800000);
    expect(v.balanceAt).toBe("2026-12-02T02:30:00Z");
    // tin ngân hàng có số dư mới hơn → lấy đúng số dư tin báo
    const v2 = accountsView(accounts, [...txs, { id: 3, account_tail: "1111", amount: -1, balance: 799999, sent_at: "2026-12-02T03:00:00Z" }], "2026-12")[0];
    expect(v2.balance).toBe(799999);
  });
});

describe("02/12 chốt số dư + chống trùng", () => {
  it("dòng snap: làm mốc số dư, không tính là giao dịch", async () => {
    const { accountsView, toSnapRow, monthSummary } = await import("../src/lib/bank.js");
    const snap = { id: 9, ...toSnapRow("1234", 5000000, "2026-11-10T03:00:00.000Z") };
    const tx = [snap, { id: 10, msg_id: "tay:x", account_tail: "1234", amount: -200000, balance: null, sent_at: "2026-11-11T03:00:00.000Z" }, { id: 8, msg_id: "77", account_tail: "1234", amount: 100000, balance: 4000000, sent_at: "2026-11-09T03:00:00.000Z" }];
    const [a] = accountsView([{ tail: "1234", name: "TK", kind: "main" }], tx, "2026-11");
    expect(a.balance).toBe(4800000);
    expect(a.count).toBe(2);
    expect(a.snaps.length).toBe(1);
    expect(monthSummary(tx, "2026-11").out).toBe(200000);
  });
  it("findDup: cùng TK + ngày + số tiền", async () => {
    const { findDup } = await import("../src/lib/bank.js");
    const txs = [{ id: 1, account_tail: "1234", amount: -50000, sent_at: "2026-11-11T03:00:00.000Z" }];
    expect(findDup({ tail: "1234", type: "out", amount: 50000, date: "2026-11-11" }, txs)?.id).toBe(1);
    expect(findDup({ tail: "1234", type: "in", amount: 50000, date: "2026-11-11" }, txs)).toBe(null);
    expect(findDup({ tail: "1234", type: "out", amount: 50000, date: "2026-11-12" }, txs)).toBe(null);
  });
  it("daysToCover đủ tới đầu tháng đang xem", async () => {
    const { daysToCover } = await import("../src/lib/bank.js");
    expect(daysToCover("2026-12", 120, new Date("2026-12-02T05:00:00Z"))).toBe(120);
    expect(daysToCover("2026-01", 120, new Date("2026-12-02T05:00:00Z"))).toBeGreaterThan(330);
  });
});

describe("02/12 tổng chi tiêu quỹ + ngân hàng", () => {
  it("cộng 2 nguồn, bỏ nội bộ + giao dịch đã gắn phiếu quỹ, gộp theo danh mục", async () => {
    const { combinedSpend } = await import("../src/lib/bank.js");
    const fund = [{ date: "2026-11-05", amount: 300, cat: "Ăn uống" }, { date: "2026-10-30", amount: 999, cat: "Ăn uống" }];
    const tx = [
      { id: 1, account_tail: "1234", amount: -200, cat: "Ăn uống", sent_at: "2026-11-06T03:00:00Z" },
      { id: 2, account_tail: "1234", amount: -500, cat: null, sent_at: "2026-11-07T03:00:00Z" },
      { id: 3, account_tail: "1234", amount: -700, sent_at: "2026-11-08T03:00:00Z", fund_tx_id: "f1" },
      { id: 4, account_tail: "1234", amount: -900, sent_at: "2026-11-09T03:00:00Z" },
      { id: 5, account_tail: "9999", amount: -50, sent_at: "2026-11-09T03:00:00Z" },
    ];
    const r = combinedSpend(fund, tx, { from: "2026-11-01", to: "2026-11-30", spendTail: "1234", internal: new Set([4]) });
    expect(r.fund).toBe(300);
    expect(r.bank).toBe(700);
    expect(r.byCat.find((c) => c.cat === "Chưa phân loại")).toEqual({ cat: "Chưa phân loại", fund: 0, bank: 500 });
    expect(r.byCat.find((c) => c.cat === "Ăn uống")).toEqual({ cat: "Ăn uống", fund: 300, bank: 200 });
  });
});
