// 02/12/2026 Thu nhập thụ động — dữ liệu giả
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: {} }));
import { coverage, dueIn, goalProgress, lastMonths, matchSource, monthStatus, monthlyPassive, monthlySpend, passiveAlerts, receipts, sourceYield } from "../src/lib/passive.js";

const sources = [
  { id: "s1", name: "Lãi gửi", type: "Lãi tiết kiệm", every: "month", expected: 500000, dueDay: 5, keywords: "lai tiet kiem, tra lai", capital: 100000000, startMonth: "2026-01" },
  { id: "s2", name: "Phòng cho thuê", type: "Cho thuê", every: "month", expected: 3000000, dueDay: 10, keywords: "Nguyễn Văn B", tail: "1111", startMonth: "2026-01" },
  { id: "s3", name: "Phí năm", type: "Tự đặt", every: "quarter", expected: 900000, dueDay: 1, keywords: "", startMonth: "2026-10" },
  { id: "s4", name: "Affiliate", every: "irregular", keywords: "hoa hong" },
];
const tx = [
  { id: 1, account_tail: "2222", amount: 500000, content: "TRA LAI TIET KIEM KY 11", sent_at: "2026-11-05T02:00:00Z" },
  { id: 2, account_tail: "1111", amount: 3000000, content: "NGUYEN VAN B chuyen tien phong", sent_at: "2026-11-09T02:00:00Z" },
  { id: 3, account_tail: "2222", amount: 3000000, content: "NGUYEN VAN B chuyen nham TK", sent_at: "2026-11-09T03:00:00Z" }, // sai TK nhận → không ghép
  { id: 4, account_tail: "2222", amount: 200000, content: "hoa hong thang 11", sent_at: "2026-11-20T02:00:00Z" },
  { id: 5, account_tail: "2222", amount: -800000, content: "chi", sent_at: "2026-11-21T02:00:00Z" },
  { id: 6, account_tail: "1111", amount: -1200000, content: "chi", sent_at: "2026-11-22T02:00:00Z" },
  { id: 7, account_tail: "2222", amount: 100000, content: "tra laii nham", sent_at: "2026-11-23T02:00:00Z" },
];
const passive = { sources, income: [{ id: "i1", sourceId: "s3", date: "2026-10-03", amount: 900000 }], txMap: {}, goal: { amount: 10000000, by: "2027-06" } };

describe("Thu nhập thụ động", () => {
  it("ghép chữ khoá nguyên từ, bỏ dấu; đúng TK nhận; tiền ra không ghép", () => {
    expect(matchSource(tx[0], sources)?.id).toBe("s1");
    expect(matchSource(tx[1], sources)?.id).toBe("s2");
    expect(matchSource(tx[2], sources)).toBe(null);
    expect(matchSource(tx[6], sources)).toBe(null); // "laii" không khớp "lai"
    expect(matchSource(tx[4], sources)).toBe(null);
  });
  it("gắn tay thắng chữ khoá; 'none' = bỏ gắn không ghép lại", () => {
    const r = receipts({ ...passive, txMap: { 3: "s2", 1: "none" } }, tx);
    expect(r.filter((x) => x.sourceId === "s2").length).toBe(2);
    expect(r.some((x) => x.txId === 1)).toBe(false);
  });
  it("kỳ quý tính từ tháng bắt đầu", () => {
    expect(dueIn(sources[2], "2026-10")).toBe(true);
    expect(dueIn(sources[2], "2026-11")).toBe(false);
    expect(dueIn(sources[2], "2027-01")).toBe(true);
    expect(dueIn(sources[2], "2026-07")).toBe(false);
    expect(dueIn(sources[3], "2026-11")).toBe(false);
  });
  it("đối chiếu tháng: đủ / chưa tới hẹn / quá hẹn / không hẹn mà có về", () => {
    const r = receipts(passive, tx);
    const nov = Object.fromEntries(monthStatus(passive, r, "2026-11", "2026-11-30").map((x) => [x.source.id, x.status]));
    expect(nov).toEqual({ s1: "ok", s2: "ok", s3: "none", s4: "extra" });
    const dec = Object.fromEntries(monthStatus(passive, r, "2026-12", "2026-12-07").map((x) => [x.source.id, x.status]));
    expect(dec.s1).toBe("upcoming"); // hẹn 05/12, ân hạn 3 ngày
    expect(Object.fromEntries(monthStatus(passive, r, "2026-12", "2026-12-09").map((x) => [x.source.id, x.status])).s1).toBe("late");
  });
  it("nhắc quá hẹn trong tháng hiện tại", () => {
    expect(passiveAlerts(passive, tx, "2026-12-15").map((x) => x.source.id)).toEqual(["s1", "s2"]);
  });
  it("chuỗi tháng, chi tiêu TK chi tiêu, tỷ lệ trang trải", () => {
    const r = receipts(passive, tx);
    const ms = lastMonths("2026-11", 2);
    expect(ms).toEqual(["2026-10", "2026-11"]);
    const s = monthlyPassive(r, ms);
    expect(s.map((x) => x.total)).toEqual([900000, 3700000]);
    expect(monthlySpend(tx, ms, "1111")["2026-11"]).toBe(1200000);
    expect(monthlySpend(tx, ms, null)["2026-11"]).toBe(2000000);
    expect(coverage(3700000, 1200000)).toBe(308);
    expect(coverage(1, 0)).toBe(null);
  });
  it("lợi suất năm + hoàn vốn; mục tiêu", () => {
    const r = receipts(passive, tx);
    const y = sourceYield(sources[0], r, "2026-11");
    expect(y.yieldPct).toBe(6); // 500k/tháng × 12 ÷ 100tr
    expect(y.paybackMonths).toBe(200);
    const g = goalProgress(passive.goal, monthlyPassive(r, lastMonths("2026-12", 3)), "2026-12");
    expect(g.current).toBe(1533333);
    expect(g.monthsLeft).toBe(6);
    expect(g.perMonth).toBe(Math.ceil((10000000 - 1533333) / 6));
  });
  it("nguồn quý mới về 1 lần: TB tháng = tiền kỳ ÷ 3 (không phóng đại)", () => {
    const y = sourceYield({ ...sources[2], capital: 36000000 }, receipts(passive, tx), "2026-11");
    expect(y.avgMonth).toBe(300000);
    expect(y.yieldPct).toBe(10);
  });
  it("bỏ tiền chuyển nội bộ giữa TK của mình (trừ khi gắn tay)", () => {
    expect(receipts(passive, tx, new Set([1])).some((r) => r.txId === 1)).toBe(false);
    expect(receipts({ ...passive, txMap: { 1: "s1" } }, tx, new Set([1])).some((r) => r.txId === 1)).toBe(true);
  });
  it("khoản bấm 'Đã nhận' bị bỏ khi ngân hàng đã có tiền về cùng tháng → không đếm 2 lần", () => {
    const p = { ...passive, income: [...passive.income, { id: "q1", sourceId: "s1", date: "2026-11-06", amount: 500000, quick: "2026-11" }, { id: "q2", sourceId: "s2", date: "2026-12-11", amount: 3000000, quick: "2026-12" }] };
    const r = receipts(p, tx);
    expect(r.some((x) => x.id === "q1")).toBe(false);
    expect(r.some((x) => x.id === "q2")).toBe(true);
  });
  it("về thiếu rồi bấm 'Đã nhận' phần còn lại → vẫn tính; ngân hàng về thêm sau đó → bỏ", () => {
    const q = { id: "q3", sourceId: "s1", date: "2026-11-06", amount: 200000, quick: "2026-11", quickBank: 500000 };
    expect(receipts({ ...passive, income: [q] }, tx).some((x) => x.id === "q3")).toBe(true);
    const more = [...tx, { id: 99, account_tail: "2222", amount: 200000, content: "tra lai tiet kiem bu", sent_at: "2026-11-20T02:00:00Z" }];
    expect(receipts({ ...passive, income: [q] }, more).some((x) => x.id === "q3")).toBe(false);
  });
});
