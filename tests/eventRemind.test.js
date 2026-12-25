import { describe, it, expect } from "vitest";
import { dueEventPushes, dayKeyOf, inSendHours } from "../supabase/functions/qws-event-remind/logic.js";

const ev = (o) => ({ id: "f1", title: "Gia hạn tên miền a.com", category: "khác", calendar: "duong", day: 11, month: 1, baseYear: 2027, repeat: "once", remindBefore: [30, 14, 7, 3, 1, 0], note: "398.520đ", ...o });

describe("Thông báo đẩy cho Nhắc việc", () => {
  it("đúng mốc 14 ngày → 1 thông báo có số ngày, hạn, ghi chú", () => {
    expect(dueEventPushes([ev({})], "2026-12-28")).toEqual([{ title: "Còn 14 ngày: Gia hạn tên miền a.com", body: "Hạn 11/01/2027 · 398.520đ", url: "/lich", tag: "nhac-f1" }]);
  });
  it("đúng ngày → Hôm nay", () => {
    expect(dueEventPushes([ev({ note: "" })], "2027-01-11")[0]).toMatchObject({ title: "Hôm nay: Gia hạn tên miền a.com", body: "Hạn 11/01/2027" });
  });
  it("không đúng mốc, đã xong, đã qua hạn → không gửi", () => {
    expect(dueEventPushes([ev({})], "2026-12-29")).toEqual([]);
    expect(dueEventPushes([ev({ done: true })], "2026-12-28")).toEqual([]);
    expect(dueEventPushes([ev({})], "2027-01-12")).toEqual([]);
  });
  it("lặp hằng năm vẫn nhắc năm sau", () => {
    expect(dueEventPushes([ev({ repeat: "year", baseYear: null })], "2027-12-28")).toHaveLength(1);
  });
  it("giỗ, sinh nhật, lễ hệ thống không đẩy", () => {
    expect(dueEventPushes([ev({ category: "giỗ" }), ev({ category: "sinh nhật" })], "2026-12-28")).toEqual([]);
    expect(dueEventPushes([], "2026-12-25")).toEqual([]);
    expect(dueEventPushes(undefined, "2026-12-25")).toEqual([]);
  });
  it("ngày và giờ tính theo Việt Nam", () => {
    const t = Date.UTC(2026, 11, 27, 18, 0); // 01:00 ngày 28/12 giờ VN
    expect(dayKeyOf(t)).toBe("2026-12-28");
    expect(inSendHours(t)).toBe(false);
    expect(inSendHours(Date.UTC(2026, 11, 28, 1, 0))).toBe(true);
    expect(inSendHours(Date.UTC(2026, 11, 28, 14, 0))).toBe(false);
  });
});
