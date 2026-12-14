// 11/12: webhook SePay → dòng qws_bank_tx (14/12: nhận nhiều tài khoản)
import { describe, it, expect } from "vitest";
import { keyOk, toRow, vnIso, bankCode } from "../supabase/functions/qws-sepay/logic.js";

const P = { id: 92704, gateway: "TPBank", transactionDate: "2026-12-11 15:20:05", accountNumber: "0000012345678888", content: "CK tien hang", transferType: "in", transferAmount: 2277000, accumulated: 19077000, subAccount: null, referenceCode: "FT1", description: "" };

describe("qws-sepay", () => {
  it("khoá: đúng kiểu Apikey mới qua", () => {
    expect(keyOk("Apikey abc123", "abc123")).toBe(true);
    expect(keyOk("apikey  abc123 ", "abc123")).toBe(true);
    expect(keyOk("Apikey abc124", "abc123")).toBe(false);
    expect(keyOk("Bearer abc123", "abc123")).toBe(false);
    expect(keyOk("Apikey ", "")).toBe(false);
    expect(keyOk(null, "abc123")).toBe(false);
  });
  it("tiền vào TPBank → dòng + tài khoản, không lộ số TK đầy đủ", () => {
    const { row, account } = toRow(P, "u1");
    expect(row).toMatchObject({ owner_id: "u1", msg_id: "sepay:92704", bank: "TPB", account_tail: "8888", amount: 2277000, balance: 19077000, sent_at: "2026-12-11T15:20:05+07:00" });
    expect(JSON.stringify(row.raw)).not.toContain("12345678888");
    expect(account).toEqual({ owner_id: "u1", tail: "8888", bank: "TPB", name: "TPBank ••8888", kind: "main" });
  });
  it("tiền ra TPBank → số âm; số dư 0 coi như không biết", () => {
    const { row } = toRow({ ...P, id: 5, transferType: "out", transferAmount: 50000, accumulated: 0 }, "u1");
    expect(row).toMatchObject({ bank: "TPB", account_tail: "8888", amount: -50000, balance: null, msg_id: "sepay:5" });
  });
  it("14/12 sếp: nhận nhiều tài khoản — BIDV / MB / Vietinbank / TPBank khác ghi theo đuôi số tài khoản", () => {
    const a = toRow({ ...P, id: 1, gateway: "BIDV", accountNumber: "1234564158" }, "u1");
    expect(a.skip).toBeUndefined();
    expect(a.row).toMatchObject({ bank: "BIDV", account_tail: "4158", amount: 2277000 });
    expect(a.account).toEqual({ owner_id: "u1", tail: "4158", bank: "BIDV", name: "BIDV ••4158", kind: "main" });
    expect(toRow({ ...P, id: 2, gateway: "MBBank", accountNumber: "0987651234" }, "u1").row).toMatchObject({ bank: "MB", account_tail: "1234" });
    expect(toRow({ ...P, id: 3, gateway: "VietinBank", accountNumber: "1085551111" }, "u1").row).toMatchObject({ bank: "CTG", account_tail: "1111" });
    const t2 = toRow({ ...P, id: 4, accountNumber: "1234561111" }, "u1"); // TPBank khác ••1111
    expect(t2.row).toMatchObject({ bank: "TPB", account_tail: "1111" });
  });
  it("subAccount (mã ảo theo đơn) của ngân hàng khác 8888 KHÔNG làm đổi khoá", () => {
    expect(toRow({ ...P, id: 5, gateway: "BIDV", accountNumber: "1234564158", subAccount: "VA8888" }, "u1").row.account_tail).toBe("4158");
  });
  it("payload hỏng → báo lỗi, không ghi", () => {
    expect(toRow(null, "u1").error).toBeTruthy();
    expect(toRow({ ...P, id: undefined }, "u1").error).toBeTruthy();
    expect(toRow({ ...P, transferAmount: 0 }, "u1").error).toBeTruthy();
    expect(toRow({ ...P, transferType: "x" }, "u1").error).toBeTruthy();
    expect(toRow({ ...P, accountNumber: "12" }, "u1").error).toBeTruthy();
    expect(toRow({ ...P, transactionDate: "hôm qua" }, "u1").error).toBeTruthy();
  });
  it("tiện ích", () => {
    expect(vnIso("2026-01-02 03:04")).toBe("2026-01-02T03:04:00+07:00");
    expect(bankCode("Techcombank")).toBe("TCB");
  });
  it("12/12: ••8888 nằm ở subAccount (TK phụ/số đẹp) vẫn nhận, ghi đuôi 8888", () => {
    const r = toRow({ ...P, id: 77, accountNumber: "0001234567", subAccount: "TKP8888" }, "u1");
    expect(r.skip).toBeFalsy();
    expect(r.row.account_tail).toBe("8888");
    expect(r.account.tail).toBe("8888");
    expect(toRow({ ...P, accountNumber: "0001234567", subAccount: "TKP1111" }, "u1").row.account_tail).toBe("4567"); // sub khác 8888 → khoá theo số TK
  });
});
