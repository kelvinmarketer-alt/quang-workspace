// 03/12: lượt rà Tài chính — đối chiếu TK chi tiêu, bộ nhớ đệm ngân hàng, gợi ý Tài sản từ số dư thật, kỳ theo giờ VN,
// khoá ổn định cho phiếu thu thiếu id, chia % quỹ, phiếu quỹ trùng. Dữ liệu GIẢ (số TK, số dư bịa).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { spendRecon, toSnapRow, loadBankCached, invalidateBankCache, ownFunds, ownFundsTotal, isMomo, kindOf, nextMomoTail, tailLabel } from "../src/lib/bank.js";
import { supabase } from "../src/lib/supabase.js";
import { diffPatch, pctParts, splitByPct, toAmount } from "../src/lib/financeUtil.js";
import { assetSummary, assetParts, assetFormErrors, withAssetLog, shouldSnap, ASSET_LOG_MAX } from "../src/pages/Assets.jsx";
import { vnPeriod, vnPrevPeriod, monthRecon, duplicateFundTx, addDaysISO } from "../src/lib/ketoanMonthly.js";
import { allInstallments, receiptsOf, recentReceipts, monthlyOperatingCost } from "../src/lib/selectors.js";
import { expenseFormErrors } from "../src/pages/Expenses.jsx";

const T = "9001"; // số đuôi TK giả
const snap = (id, bal, at) => ({ id, ...toSnapRow(T, bal, at) });
const tay = (id, amount, at) => ({ id, msg_id: `tay:${id}`, account_tail: T, amount, balance: null, sent_at: at });
const zalo = (id, amount, balance, at) => ({ id, msg_id: String(1000 + id), account_tail: T, amount, balance, sent_at: at });

describe("spendRecon — đối chiếu TK chi tiêu ↔ số dư thật (chỉ đọc)", () => {
  it("chưa chọn TK / chưa có số dư thật", () => {
    expect(spendRecon(null, [], null).status).toBe("noTail");
    expect(spendRecon(null, [tay(1, -5000, "2026-11-01T03:00:00Z")], T).status).toBe("noReal");
  });
  it("ghi đủ → lệch 0; giao dịch ghi sau mốc cuối cộng vào số app ước tính hiện tại", () => {
    const txs = [
      snap(1, 5_000_000, "2026-11-10T03:00:00.000Z"),
      tay(2, -200_000, "2026-11-11T03:00:00Z"),
      zalo(3, -100_000, 4_700_000, "2026-11-12T03:00:00Z"),
      tay(4, -50_000, "2026-11-13T03:00:00Z"),
      { id: 5, msg_id: "tay:khac", account_tail: "9002", amount: -999, balance: null, sent_at: "2026-11-11T05:00:00Z" }, // TK khác: bỏ
    ];
    const r = spendRecon(null, txs, T);
    expect(r.status).toBe("ok");
    expect(r.real).toMatchObject({ balance: 4_700_000, source: "Tin ngân hàng (Zalo)" });
    expect(r.app.balance).toBe(4_700_000);
    expect(r.gap).toBe(0);
    expect(r.gaps).toEqual([]);
    expect(r.now).toMatchObject({ balance: 4_650_000, extra: 1 });
  });
  it("thiếu 1 khoản chi → lệch âm đúng số tiền, ghi rõ khoảng thời gian", () => {
    const txs = [snap(1, 5_000_000, "2026-11-10T03:00:00.000Z"), tay(2, -200_000, "2026-11-11T03:00:00Z"), snap(3, 4_500_000, "2026-11-12T03:00:00.000Z")];
    const r = spendRecon(null, txs, T);
    expect(r.app.balance).toBe(4_800_000);
    expect(r.gap).toBe(-300_000);
    expect(r.gaps[0]).toMatchObject({ gap: -300_000, fromAt: "2026-11-10T03:00:00.000Z", at: "2026-11-12T03:00:00.000Z" });
  });
  it("ghi trùng 1 khoản thu → lệch âm; tiền vào chưa ghi → lệch dương", () => {
    const dup = [snap(1, 1_000_000, "2026-11-01T03:00:00.000Z"), tay(2, 300_000, "2026-11-02T03:00:00Z"), tay(3, 300_000, "2026-11-02T03:01:00Z"), zalo(4, -100_000, 1_200_000, "2026-11-03T03:00:00Z")];
    expect(spendRecon(null, dup, T).gap).toBe(-300_000);
    const miss = [snap(1, 1_000_000, "2026-11-01T03:00:00.000Z"), zalo(2, -100_000, 1_400_000, "2026-11-03T03:00:00Z")];
    expect(spendRecon(null, miss, T).gap).toBe(500_000);
  });
  it("số dư ban đầu làm mốc (không đếm 2 lần khi đã có dòng chốt cùng lúc)", () => {
    const acc = { tail: T, opening_balance: 2_000_000, opening_at: "2026-11-01T03:00:00.000Z" };
    const r = spendRecon(acc, [tay(1, -500_000, "2026-11-02T03:00:00Z"), zalo(2, -100_000, 1_400_000, "2026-11-03T03:00:00Z")], T);
    expect(r.points).toBe(2);
    expect(r.gap).toBe(0);
    const r2 = spendRecon(acc, [snap(9, 2_000_000, "2026-11-01T03:00:00.000Z")], T);
    expect(r2.points).toBe(1);
    expect(r2.app).toBe(null); // 1 mốc → chưa đối chiếu được
  });
  it("03/12: số dư ban đầu cũ hơn mốc đã tải → bỏ (thiếu giao dịch ở giữa, không báo lệch sai)", () => {
    const acc = { tail: T, opening_balance: 9_000_000, opening_at: "2026-01-01T03:00:00.000Z" };
    const txs = [zalo(2, -100_000, 1_400_000, "2026-11-03T03:00:00Z"), zalo(3, -100_000, 1_300_000, "2026-11-04T03:00:00Z")];
    const r = spendRecon(acc, txs, T, "2026-08-01T00:00:00Z");
    expect(r.points).toBe(2);
    expect(r.gap).toBe(0);
  });
});

describe("loadBankCached — đọc ngân hàng dùng chung, không gọi lại thừa", () => {
  beforeEach(() => { invalidateBankCache(); vi.restoreAllMocks(); });
  it("cùng số ngày → 1 lần đọc; cần nhiều ngày hơn / bấm tải lại / sau khi ghi → đọc mới", async () => {
    const spy = vi.spyOn(supabase, "from");
    const now = Date.now();
    const a = loadBankCached(120, { now }), b = loadBankCached(120, { now });
    expect(a).toBe(b); // đang đọc dở → chờ chung
    await a;
    const perLoad = spy.mock.calls.length;
    expect(perLoad).toBeGreaterThan(0);
    await loadBankCached(90, { now: now + 1000 }); // ít ngày hơn, còn mới → dùng lại
    expect(spy.mock.calls.length).toBe(perLoad);
    await loadBankCached(400, { now: now + 2000 }); // cần lùi xa hơn → đọc lại
    expect(spy.mock.calls.length).toBe(perLoad * 2);
    await loadBankCached(120, { now: now + 3000, force: true });
    expect(spy.mock.calls.length).toBe(perLoad * 3);
    const d = await loadBankCached(120, { now: now + 4000 });
    expect(d.days).toBe(400); // tải lại tay vẫn giữ đủ 400 ngày trang khác đang cần
    await loadBankCached(120, { now: now + 120_000 }); // quá 60 giây → đọc mới
    expect(spy.mock.calls.length).toBe(perLoad * 4);
    invalidateBankCache();
    await loadBankCached(120, { now: now + 121_000 });
    expect(spy.mock.calls.length).toBe(perLoad * 5);
  });
});

describe("financeUtil", () => {
  it("diffPatch chỉ giữ trường đổi (rỗng = undefined, số = chuỗi số)", () => {
    expect(diffPatch({ name: "A", amount: 100, note: undefined, endDate: "" }, { name: "A", amount: 100, note: "", endDate: "2026-12-01" })).toEqual({ endDate: "2026-12-01" });
    expect(diffPatch({ log: [{ id: 1 }] }, { log: [{ id: 1 }] })).toEqual({});
  });
  it("pctParts cộng đúng 100", () => {
    expect(pctParts([1, 1, 1])).toEqual([34, 33, 33]);
    expect(pctParts([2, 1]).reduce((a, b) => a + b)).toBe(100);
    expect(pctParts([0, 0])).toEqual([0, 0]);
    expect(pctParts([5, -3, 5])).toEqual([50, 0, 50]);
  });
  it("splitByPct: tổng khớp, quỹ 0% không nhận phần dư, % ≠ 100 chia theo tỷ lệ, không có % chia đều", () => {
    const f = (...p) => p.map((x, i) => ({ id: "f" + i, percent: x }));
    expect(splitByPct(10_000_000, f(30, 30, 0))).toEqual({ f0: 5_000_000, f1: 5_000_000, f2: 0 });
    const r = splitByPct(100, f(33.3, 33.3, 33.4));
    expect(Object.values(r).reduce((a, b) => a + b)).toBe(100);
    expect(splitByPct(10, f(0, 0, 0))).toEqual({ f0: 4, f1: 3, f2: 3 });
    expect(splitByPct(1_000_001, f(50, 50))).toEqual({ f0: 500_001, f1: 500_000 });
    expect(splitByPct(-5, f(50, 50))).toEqual({ f0: 0, f1: 0 });
  });
  it("toAmount đọc số dữ liệu cũ", () => {
    expect(toAmount("100.000.000")).toBe(100_000_000);
    expect(toAmount("1,500,000 đ")).toBe(1_500_000);
    expect(toAmount("-2.000")).toBe(-2000);
    expect(toAmount(NaN)).toBe(0);
    expect(toAmount("")).toBe(0);
  });
});

describe("Tài sản — tổng, cơ cấu, kiểm tra, lịch sử, gợi ý ngân hàng", () => {
  it("chuỗi '100.000.000' trước bị tính 0 → nay cộng đúng", () => {
    const S = assetSummary([{ type: "cash", amount: "100.000.000" }, { type: "debt", amount: 30e6 }], 0);
    expect(S.gross).toBe(100e6);
    expect(S.net).toBe(70e6);
  });
  it("cơ cấu: % cộng 100, Coin âm (lỗ) không làm thanh tràn", () => {
    const S = assetSummary([{ type: "cash", amount: 1 }, { type: "gold", amount: 1 }, { type: "vehicle", amount: 1 }], -5);
    const { parts } = assetParts(S, -5);
    expect(parts.map((p) => p.pct).reduce((a, b) => a + b)).toBe(100);
    expect(parts.reduce((a, p) => a + p.w, 0)).toBeCloseTo(100);
    expect(parts.some((p) => p.k === "coin")).toBe(false);
  });
  it("kiểm tra form: tên, số > 0, số quá lớn, trùng tên cùng loại (chỉ cảnh báo)", () => {
    expect(assetFormErrors({ name: "", amount: "0" })).toMatchObject({ name: true, amount: true });
    expect(assetFormErrors({ name: "A", amount: "9".repeat(17) })).toMatchObject({ amount: true, big: true });
    const list = [{ id: "a1", name: "Tiết kiệm", type: "bank" }];
    expect(assetFormErrors({ name: " tiết kiệm ", type: "bank", amount: "1" }, list).dup).toBe(true);
    expect(assetFormErrors({ id: "a1", name: "Tiết kiệm", type: "bank", amount: "1" }, list).dup).toBe(false);
  });
  it("lịch sử: đổi số tiền mới ghi, giữ tối đa 20 dòng, dòng có id", () => {
    const a = { id: "a1", amount: 100, log: Array.from({ length: ASSET_LOG_MAX }, (_, i) => ({ id: "x" + i })) };
    expect(withAssetLog(a, { note: "x" })).toEqual({ note: "x" });
    expect(withAssetLog(a, { amount: 100 })).toEqual({ amount: 100 });
    const p = withAssetLog(a, { amount: 250 }, "ngân hàng ••9001", 1_700_000_000_000);
    expect(p.log.length).toBe(ASSET_LOG_MAX);
    expect(p.log.at(-1)).toMatchObject({ from: 100, to: 250, src: "ngân hàng ••9001", at: 1_700_000_000_000 });
    expect(p.log.at(-1).id).toBeTruthy();
    expect(withAssetLog(null, { amount: 5 }).log[0]).toMatchObject({ from: null, to: 5 });
  });
  it("07/12: cơ cấu có phần Quỹ cá nhân, % vẫn cộng 100", () => {
    const S = assetSummary([{ type: "cash", amount: 20e6 }], 30e6, 50e6);
    const { parts } = assetParts(S, 30e6);
    expect(parts.find((p) => p.k === "funds").v).toBe(50e6);
    expect(parts.map((p) => p.pct).reduce((a, b) => a + b)).toBe(100);
  });
  it("07/12: Tài sản cộng mọi quỹ cá nhân (gồm quỹ thành viên), bỏ quỹ chưa có số dư; MoMo nhận biết qua bank", () => {
    const v = [
      { tail: "9001", kind: "main", balance: 1_000_000 },
      { tail: "9005", kind: "group", balance: 7_000_000 },
      { tail: "mm1", kind: "group", bank: "MOMO", balance: 85_329_739 },
      { tail: "9003", kind: "member", balance: 9_000_000 },
      { tail: "9006", kind: "main", balance: null },
    ];
    expect(ownFundsTotal(v)).toBe(102_329_739);
    expect(ownFunds(v).map((x) => x.tail)).toEqual(["9001", "9005", "mm1", "9003"]);
    expect(isMomo(v[2])).toBe(true); expect(isMomo(v[1])).toBe(false);
    expect(kindOf(v[2])).toBe("momo"); expect(kindOf(v[1])).toBe("group"); expect(kindOf({ bank: "MOMO", kind: "member" })).toBe("member");
    expect(nextMomoTail(v)).toBe("mm2"); expect(nextMomoTail([])).toBe("mm1");
    expect(tailLabel(v[2])).toBe("MoMo"); expect(tailLabel(v[0])).toBe("••9001");
  });
  it("mốc ngày: không ghi lại mỗi phút khi chỉ giá coin nhích", () => {
    const now = 1_700_000_000_000;
    expect(shouldSnap(null, { total: 1, invest: 0 }, now)).toBe(true);
    const cur = { total: 100_000_000, invest: 40_000_000, at: now - 60_000 };
    expect(shouldSnap(cur, { total: 100_000_500, invest: 40_000_500 }, now)).toBe(false);
    expect(shouldSnap(cur, { total: 100_500_000, invest: 40_500_000 }, now)).toBe(false); // coin đổi, mới 1 phút
    expect(shouldSnap(cur, { total: 100_500_000, invest: 40_500_000 }, now + 30 * 60_000)).toBe(true);
    expect(shouldSnap(cur, { total: 102_000_000, invest: 40_000_000 }, now)).toBe(true); // nhập tay đổi → ghi ngay
  });
});

describe("Kỳ báo cáo theo giờ VN (chuỗi ngày, không phụ thuộc múi giờ máy)", () => {
  it("tháng / tháng trước qua năm / quý / năm / tuỳ chọn gõ ngược", () => {
    expect(vnPeriod("thisMonth", "", "", "2026-12-03")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(vnPeriod("lastMonth", "", "", "2027-01-15")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    expect(vnPeriod("thisQuarter", "", "", "2026-11-30")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
    expect(vnPeriod("thisYear", "", "", "2026-02-28")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(vnPeriod("lastYear", "", "", "2026-02-28")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(vnPeriod("custom", "2026-11-30", "2026-11-01")).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(vnPeriod("lastMonth", "", "", "2024-03-10").to).toBe("2024-02-29"); // năm nhuận
  });
  it("kỳ trước để so sánh", () => {
    expect(vnPrevPeriod("thisMonth", "2026-03-01", "2026-03-31")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(vnPrevPeriod("thisQuarter", "2026-01-01", "2026-03-31")).toEqual({ from: "2025-10-01", to: "2025-12-31" });
    expect(vnPrevPeriod("thisYear", "2026-01-01", "2026-12-31")).toEqual({ from: "2025-01-01", to: "2025-12-31" });
    expect(vnPrevPeriod("custom", "2026-03-01", "2026-03-10")).toEqual({ from: "2026-02-19", to: "2026-02-28" });
    expect(addDaysISO("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("Phiếu thu thiếu id — khoá ổn định, không trùng", () => {
  const projects = [{ id: "p1", category: "Lương", customerId: "c1", installments: [
    { date: "2026-11-01", amount: 1000, collected: 1000 },
    { date: "2026-11-01", amount: 2000, collected: 2000, payments: [{ date: "2026-11-02", amount: 500 }, { date: "2026-11-02", amount: 1500 }] },
    { id: "i9", date: "2026-11-03", amount: 300, collected: 0 },
  ] }];
  it("allInstallments: key duy nhất, cố định giữa các lần tính", () => {
    const a = allInstallments(projects), b = allInstallments(projects);
    const keys = a.map((x) => x.key);
    expect(new Set(keys).size).toBe(3);
    expect(keys).toContain("p1:i9");
    expect(b.map((x) => x.key).sort()).toEqual([...keys].sort());
  });
  it("receiptsOf / recentReceipts: lần thu thiếu id cùng ngày vẫn khác khoá; tổng tiền giữ nguyên", () => {
    const list = allInstallments(projects);
    const recs = list.flatMap(receiptsOf);
    expect(new Set(recs.map((r) => r.key)).size).toBe(recs.length);
    expect(recs.reduce((s, r) => s + r.amount, 0)).toBe(3000);
    const recent = recentReceipts(list, { today: "2026-12-01", limit: 10 });
    expect(new Set(recent.map((r) => r.key)).size).toBe(recent.length);
  });
});

describe("Đối soát — phiếu quỹ trùng (2 máy cùng bấm Chuyển ngay)", () => {
  it("nhóm phiếu giống hệt; cặp chuyển đếm 1 lần; khác ngày / số tiền không tính", () => {
    const tx = [
      { id: "1", fundId: "f1", type: "out", date: "2026-11-05", amount: 200, note: "Ăn", cat: "Chi Tiêu" },
      { id: "2", fundId: "f1", type: "out", date: "2026-11-05", amount: 200, note: "ăn ", cat: "Chi Tiêu" },
      { id: "3", fundId: "f1", type: "out", date: "2026-11-06", amount: 200, note: "Ăn", cat: "Chi Tiêu" },
      { id: "4", fundId: "fc", type: "out", date: "2026-11-07", amount: 900, note: "Chuyển định kỳ", xferId: "x1" },
      { id: "5", fundId: "f2", type: "in", date: "2026-11-07", amount: 900, note: "Nhận định kỳ", xferId: "x1" },
      { id: "6", fundId: "fc", type: "out", date: "2026-11-07", amount: 900, note: "Chuyển định kỳ", xferId: "x2" },
      { id: "7", fundId: "f2", type: "in", date: "2026-11-07", amount: 900, note: "Nhận định kỳ", xferId: "x2" },
    ];
    const d = duplicateFundTx(tx);
    expect(d).toHaveLength(2);
    expect(d.find((g) => g.fundId === "fc").ids).toEqual(["4", "6"]);
    const r = monthRecon({ funds: [{ id: "fc", role: "company" }, { id: "f1" }, { id: "f2" }], fundTx: tx, month: "2026-11", today: "2026-12-03" });
    expect(r.issues.find((x) => x.key === "dup")?.text).toMatch(/^2 nhóm phiếu quỹ giống hệt/);
  });
});

describe("Chi phí — kiểm tra form, chi cố định theo hôm nay truyền vào", () => {
  it("thiếu ngày / gia hạn trước ngày bắt đầu / số quá lớn", () => {
    expect(expenseFormErrors({ name: "A", amount: "1000", date: "" }).date).toBe(true);
    expect(expenseFormErrors({ name: "A", amount: "1000", date: "2026-05-01", endDate: "2026-04-01", recurring: "monthly" }).endDate).toBe(true);
    expect(expenseFormErrors({ name: "A", amount: "1000", date: "2026-05-01", endDate: "2026-04-01", recurring: "once" }).endDate).toBe(false);
    expect(expenseFormErrors({ name: "A", amount: "9".repeat(14), date: "2026-05-01" }).amount).toBe(true);
    expect(expenseFormErrors({ name: "A", amount: "1000", date: "2026-05-01" })).toEqual({ name: false, amount: false, date: false, endDate: false });
  });
  it("monthlyOperatingCost: hết hạn trước hôm nay không tính, năm chia 12", () => {
    const ex = [{ amount: 1200, recurring: "yearly" }, { amount: 500, recurring: "monthly", endDate: "2026-12-02" }, { amount: 300, recurring: "monthly", endDate: "2026-12-03" }, { amount: 999, recurring: "once" }];
    expect(monthlyOperatingCost(ex, "2026-12-03")).toBe(100 + 300);
  });
});
