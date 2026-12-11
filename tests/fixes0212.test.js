// Kiểm thử (02/12): giờ VN, so chữ bỏ dấu, lịch (tách tab, bắt buộc tháng, ngày 31), báo cáo (phiếu thu, chi QC lỗi, cache lỗi, đếm chung)
import { describe, it, expect } from "vitest";
import { vnToday, vnMonth, vnDaysAgo } from "../src/lib/vnTime.js";
import { fold, foldIncludes } from "../src/lib/text.js";
import { csvSplit, parseEventsCSV, parseEventsCSVDetailed, validateEvent, solarDate, generateCalendarEvents } from "../src/lib/events.js";
import { squash, isFresh, settingsSig, reportKey, lateTasksFor, reportStatus, adsSpendSummary, channelError } from "../src/lib/reports.js";
import { recentReceipts, collectedInRange } from "../src/lib/selectors.js";

describe("vnTime", () => {
  it("lấy ngày theo giờ VN (UTC+7), không phải ngày UTC", () => {
    expect(vnToday(Date.parse("2026-12-01T18:30:00Z"))).toBe("2026-12-02"); // 01:30 sáng 02/12 ở VN
    expect(vnToday(Date.parse("2026-12-01T16:59:00Z"))).toBe("2026-12-01");
    expect(vnMonth(Date.parse("2026-11-30T17:00:00Z"))).toBe("2026-12");
    expect(vnDaysAgo(1, Date.parse("2026-03-01T05:00:00Z"))).toBe("2026-02-28");
  });
});

describe("fold (bỏ dấu)", () => {
  it("chữ thường, bỏ dấu, đ → d", () => {
    expect(fold("Đóng Gói Việt")).toBe("dong goi viet");
    expect(fold(null)).toBe("");
    expect(foldIncludes("Công ty Mẫu Đông", "mau dong")).toBe(true);
    expect(foldIncludes("abc", "")).toBe(true);
    expect(squash("Khách Mẫu Đông-01")).toBe("khachmaudong01");
  });
});

describe("lịch: nhập CSV / kiểm sự kiện", () => {
  it("tách theo TAB khi dán từ Google Sheet, theo dấu phẩy khi CSV", () => {
    expect(csvSplit("TRUE\tGiỗ ông A\tgiỗ\tHằng năm\t9\t4\tÂm\t1990\t7,3,1,0\t")).toEqual(["TRUE", "Giỗ ông A", "giỗ", "Hằng năm", "9", "4", "Âm", "1990", "7,3,1,0", ""]);
    expect(csvSplit('TRUE,"Sinh nhật, bé B",sinh nhật')).toEqual(["TRUE", "Sinh nhật, bé B", "sinh nhật"]);
    const ev = parseEventsCSV("Bật\tTên\tPhân loại\tLặp\tNgày\tTháng\tÂm/Dương\nTRUE\tGiỗ ông A\tgiỗ\tHằng năm\t9\t4\tÂm");
    expect(ev).toEqual([expect.objectContaining({ title: "Giỗ ông A", day: 9, month: 4, calendar: "am", repeat: "year" })]);
  });
  it("hằng năm thiếu tháng → bỏ qua và báo lý do; hằng tháng không cần tháng", () => {
    const r = parseEventsCSVDetailed("TRUE,Nhắc A,khác,Hằng năm,5,,Dương\nTRUE,Nhắc B,khác,Hằng tháng,5,,Dương");
    expect(r.events.map((x) => x.title)).toEqual(["Nhắc B"]);
    expect(r.skipped).toEqual([{ title: "Nhắc A", reason: expect.stringMatching(/tháng/) }]);
  });
  it("validateEvent", () => {
    expect(validateEvent({ title: "A", day: 5, month: 0, repeat: "year", calendar: "duong" })).toMatch(/hằng năm cần có tháng/);
    expect(validateEvent({ title: "A", day: 5, month: 0, repeat: "month", calendar: "duong" })).toBe(null);
    expect(validateEvent({ title: "A", day: 31, month: 2, repeat: "once", calendar: "am" })).toMatch(/Ngày phải từ 1 đến 30/);
    expect(validateEvent({ title: " ", day: 1, month: 1 })).toMatch(/tên/);
  });
  it("ngày 31 lấy ngày cuối tháng (không trôi sang tháng sau)", () => {
    expect(solarDate(2026, 3, 31).getDate()).toBe(30); // 30/4
    expect(solarDate(2026, 1, 31).getDate()).toBe(28); // 28/2
    expect(solarDate(2028, 1, 30).getDate()).toBe(29); // năm nhuận
    const fam = [{ id: "e1", title: "Thanh toán thẻ", calendar: "duong", day: 31, month: 0, repeat: "month", category: "khác" }];
    const ev = generateCalendarEvents(new Date(2026, 3, 1), new Date(2026, 4, 31), fam).filter((e) => e.title === "Thanh toán thẻ").map((e) => e.date);
    expect(ev).toEqual(["2026-04-30", "2026-05-31"]);
  });
});

describe("báo cáo: cache, chi QC, đếm chung", () => {
  it("bản có lỗi chỉ còn mới vài phút; bản tốt lâu hơn", () => {
    const now = 1_000_000_000;
    expect(isFresh({ key: "k", at: now - 5 * 60000 }, "k", now)).toBe(true);
    expect(isFresh({ key: "k", at: now - 5 * 60000, errors: ["Quảng cáo: x"] }, "k", now)).toBe(false);
    expect(isFresh({ key: "k", at: now - 60 * 60000, errAt: now - 60000, errors: ["Website: x"] }, "k", now)).toBe(true);
    expect(isFresh({ key: "k", at: now }, "k2", now)).toBe(false);
  });
  it("đổi chỉ tiêu / kết quả QC → khoá cache đổi", () => {
    const P = { since: "2026-11-01", until: "2026-11-30" };
    const a = reportKey(P, settingsSig({ act_1: { cpa: 50000 } }, []));
    const b = reportKey(P, settingsSig({ act_1: { cpa: 60000 } }, []));
    const c = reportKey(P, settingsSig({ act_1: { cpa: 50000 } }, [{ id: "r1", n: 3 }]));
    expect(new Set([a, b, c]).size).toBe(3);
    expect(reportKey(P, settingsSig({ act_1: { cpa: 50000 } }, []))).toBe(a);
  });
  it("kênh quảng cáo lỗi → chi = ? (error), không phải 0", () => {
    expect(adsSpendSummary({ ads: [], errors: ["Quảng cáo: hết hạn"] })).toEqual({ spend: null, prev: null, error: true });
    expect(adsSpendSummary({ ads: [{ spend: 100, prevSpend: 80 }, { spend: 50 }], errors: [] })).toEqual({ spend: 150, prev: 80, error: false });
    expect(adsSpendSummary(null).error).toBe(false);
    expect(channelError({ errors: ["Website: x"] }, "ads")).toBe(false);
  });
  it("việc trễ + báo cáo chưa gửi: 1 cách đếm", () => {
    const c = { id: "c1", name: "Khách Mẫu" };
    const tasks = [
      { id: 1, title: "Gọi", customerId: "c1", date: "2026-11-30", status: "todo" },
      { id: 2, title: "Gửi file khách mẫu", date: "2026-11-29", status: "todo" },
      { id: 3, title: "Xong rồi", customerId: "c1", date: "2026-11-01", status: "done" },
      { id: 4, title: "Hôm nay", customerId: "c1", date: "2026-12-02", status: "todo" },
    ];
    expect(lateTasksFor(tasks, c, "2026-12-02").map((t) => t.id)).toEqual([1, 2]);
    const rows = [{ id: "c1", jobs: [{}] }, { id: "c2", jobs: [{}] }, { id: "c3", jobs: [] }];
    expect(reportStatus(rows, { c1: { "2026-12": "2026-12-01" }, c3: { "2026-12": "2026-12-01" } }, "2026-12")).toEqual({ due: 2, sent: 1, unsent: 1 });
  });
  it("phiếu thu gần đây: chỉ tiền đã thu, ngày ≤ hôm nay", () => {
    const inst = [
      { projectId: "p1", id: "i1", customerId: "c1", date: "2026-12-20", amount: 10, collected: 0 }, // tương lai, chưa thu
      { projectId: "p1", id: "i2", customerId: "c1", date: "2026-11-10", amount: 10, collected: 0 }, // tới hạn nhưng chưa thu
      { projectId: "p2", id: "i3", customerId: "c2", date: "2026-11-05", amount: 10, collected: 10, payments: [{ id: "a", date: "2026-11-25", amount: 6 }, { id: "b", date: "2026-12-05", amount: 4 }] },
      { projectId: "p3", id: "i4", customerId: "c1", date: "2026-11-01", amount: 7, collected: 7 }, // đợt cũ, không có payments
    ];
    const r = recentReceipts(inst, { today: "2026-12-02" });
    expect(r.map((x) => [x.key, x.date, x.amount])).toEqual([["p2:i3:a", "2026-11-25", 6], ["p3:i4:_legacy", "2026-11-01", 7]]);
    expect(recentReceipts(inst, { today: "2026-12-02", customerId: "c1" }).map((x) => x.id)).toEqual(["i4"]);
  });
});

describe("thực thu trong kỳ (theo ngày thu)", () => {
  it("cộng các lần thu có ngày thu trong kỳ, phần đã thu cũ lấy ngày đợt", () => {
    const inst = [
      { projectId: "p1", id: "i1", date: "2026-10-28", collected: 10, payments: [{ id: "a", date: "2026-10-30", amount: 4 }, { id: "b", date: "2026-11-03", amount: 6 }] },
      { projectId: "p2", id: "i2", date: "2026-11-15", collected: 5 },
      { projectId: "p3", id: "i3", date: "2026-11-20", collected: 0 },
    ];
    expect(collectedInRange(inst, "2026-11-01", "2026-11-30")).toBe(11);
    expect(collectedInRange(inst, "2026-10-01", "2026-10-31")).toBe(4);
  });
});

describe("12/12 báo cáo nhanh hơn: lỗi nhóm nào chỉ tải lại nhóm đó", () => {
  it("ghép: nhóm lỗi giữ số cũ, nhóm tải được lấy số mới, nhóm không tải giữ cũ", async () => {
    const { mergeReport } = await import("../src/lib/reports.js");
    const old = { ads: [{ id: "a-cu" }], web: [{ domain: "cu.vn" }], pages: [{ id: "p-cu" }] };
    expect(mergeReport(old, { ads: [], web: [{ domain: "moi.vn" }], pages: [{ id: "p-moi" }], errors: ["Quảng cáo: x"], failed: ["ads"] }))
      .toEqual({ ads: [{ id: "a-cu" }], web: [{ domain: "moi.vn" }], pages: [{ id: "p-moi" }] });
    expect(mergeReport(old, { web: [{ domain: "moi.vn" }], errors: [], failed: [] }))
      .toEqual({ ads: [{ id: "a-cu" }], web: [{ domain: "moi.vn" }], pages: [{ id: "p-cu" }] });
    expect(mergeReport(null, { ads: [], errors: ["Quảng cáo: x"], failed: ["ads"] })).toEqual({ ads: [], web: [], pages: [] });
  });
  it("bản tốt còn mới 60 phút; bản lỗi 5 phút", () => {
    const now = 2_000_000_000;
    expect(isFresh({ key: "k", at: now - 50 * 60000 }, "k", now)).toBe(true);
    expect(isFresh({ key: "k", at: now - 61 * 60000 }, "k", now)).toBe(false);
    expect(isFresh({ key: "k", at: now - 61 * 60000, errAt: now - 4 * 60000, errors: ["Website: x"] }, "k", now)).toBe(true);
    expect(isFresh({ key: "k", at: now, errAt: now - 6 * 60000, errors: ["Website: x"] }, "k", now)).toBe(false);
  });
  it("cảnh báo nhớ vào máy theo tài khoản, < 5 phút là còn mới", async () => {
    const R = await import("../src/lib/reports.js");
    R.rememberAlerts("u9", [{ key: "x" }]);
    expect(R.alertsFresh("u9")).toBe(true);
    expect(R.alertsFresh("u9", Date.now() + 6 * 60000)).toBe(false);
    expect(JSON.parse(localStorage.getItem("qws-alerts-v1:u9")).list).toEqual([{ key: "x" }]);
    R.dropSessionCaches();
    expect(R.peekAlerts("u9")).toBeNull();
    expect(localStorage.getItem("qws-alerts-v1:u9")).toBeNull();
  });
});
