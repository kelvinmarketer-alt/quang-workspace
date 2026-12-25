// 25/12 (đợt 2): trang chủ và trang Quảng cáo dùng chung danh sách cảnh báo · số web/page lấy ở Tổng quan dùng lại được · số lượng coin gọn
import { afterEach, describe, expect, it, vi } from "vitest";
import { alertsAt, alertsFresh, peekAlerts, rememberAlerts } from "../src/lib/reports.js";
import { RECENT, pageSeenKey, seenGet, seenSet, webSeenKey } from "../src/lib/lastSeen.js";
import { clearPageCache, pageCached, pageSumKey } from "../src/lib/pageCache.js";
import { fmtQty, fmtQtyShort } from "../src/lib/format.js";

afterEach(() => { vi.useRealTimers(); localStorage.clear(); clearPageCache(); });

describe("cảnh báo ở trang chủ", () => {
  it("máy chủ vừa soát lượt mới → danh sách cũ hết hạn ngay, không đợi đủ hạn", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-25T09:45:40+07:00"));
    rememberAlerts("u1", [{ key: "a" }]);
    expect(alertsAt("u1")).toBe(Date.now());
    expect(alertsFresh("u1", Date.parse("2026-12-25T09:45:55+07:00"))).toBe(true); // lượt 9:45 còn đang chạy
    expect(alertsFresh("u1", Date.parse("2026-12-25T09:46:10+07:00"))).toBe(false);
    rememberAlerts("u1", [{ key: "b" }]); // 9:45:40
    expect(alertsFresh("u1", Date.now() + 61000)).toBe(false); // quá 1 phút → lấy lại, khớp trang Quảng cáo
    expect(peekAlerts("u1")).toHaveLength(1); // vẫn hiện bản cũ trong lúc lấy
  });
});

describe("số lần trước của Website / Fanpage", () => {
  it("cùng khoá giữa Tổng quan và trang → mở ra là có số, coi là mới trong 30 phút", () => {
    const s = { domain: "a.vn", ga: "1" }, r = "2026-11-25_2026-12-24";
    seenSet(webSeenKey("u", s), "30d", r, { x: 1 }); seenSet(pageSeenKey("u", "sum", "9"), "30d", r, { cur: {} });
    expect(seenGet("web:u:a.vn:1", "30d", r)).toMatchObject({ v: { x: 1 }, same: true });
    expect(seenGet("fp:u:sum:9", "30d", r)?.same).toBe(true);
    expect(RECENT).toBe(1800000);
  });
  it("2 nơi cùng hỏi 1 page → gọi Facebook 1 lần; lỗi thì lần sau gọi lại", async () => {
    const R = { key: "k" }, fn = vi.fn(async () => 1), bad = vi.fn(async () => { throw new Error("x"); });
    await Promise.all([pageCached(pageSumKey("1", R), fn), pageCached(pageSumKey("1", R), fn)]);
    expect(fn).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 2; i++) await pageCached("b", bad).catch(() => {});
    expect(bad).toHaveBeenCalledTimes(2);
  });
});

it("số lượng coin trên điện thoại gọn, không mất nghĩa", () => {
  expect([2844.63991728, 1.30806604, 0.01193805, 46.80129481, null].map(fmtQtyShort)).toEqual(["2.844,64", "1,30807", "0,0119381", "46,8013", "—"]);
  expect(fmtQty(2844.63991728)).toBe("2.844,63991728");
});
