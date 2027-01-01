// 01/01/2027 (sếp: "thêm định kì 2 tuần / lần"): sự kiện lịch lặp mỗi 14 ngày từ ngày bắt đầu
import { describe, it, expect } from "vitest";
import { generateCalendarEvents, upcomingEvents, validateEvent, parseEventsCSVDetailed } from "../src/lib/events.js";
import { dueEventPushes } from "../supabase/functions/qws-event-remind/logic.js";

const ev = { id: "f1", title: "Họp định kỳ", category: "khác", calendar: "duong", day: 1, month: 1, repeat: "2week", start: "2027-01-01", remindBefore: [1, 0] };
const mine = (from, to, e = ev) => generateCalendarEvents(from, to, [e]).filter((x) => x.title === e.title).map((x) => x.date);

describe("Sự kiện 2 tuần / lần", () => {
  it("cứ 14 ngày một lần, qua tháng và qua năm vẫn đúng nhịp", () => {
    expect(mine(new Date(2027, 0, 1), new Date(2027, 1, 28))).toEqual(["2027-01-01", "2027-01-15", "2027-01-29", "2027-02-12", "2027-02-26"]);
    expect(mine(new Date(2028, 0, 1), new Date(2028, 0, 31))).toEqual(["2028-01-14", "2028-01-28"]); // 2028-01-14 = 01/01/2027 + 27×14
  });
  it("không hiện trước ngày bắt đầu", () => {
    expect(mine(new Date(2026, 11, 1), new Date(2026, 11, 31))).toEqual([]);
  });
  it("danh sách sắp tới lấy lần gần nhất; nhắc đúng hôm trước và hôm đó", () => {
    const r = upcomingEvents([ev], new Date(2027, 0, 2), 90).find((x) => x.id === "f1");
    expect([r.date, r.daysUntil, r.years]).toEqual(["2027-01-15", 13, null]);
    expect(dueEventPushes([ev], "2027-01-14").map((p) => p.title)).toEqual(["Còn 1 ngày: Họp định kỳ"]);
    expect(dueEventPushes([ev], "2027-01-29").map((p) => p.title)).toEqual(["Hôm nay: Họp định kỳ"]);
    expect(dueEventPushes([ev], "2027-01-22")).toEqual([]);
  });
  it("thiếu ngày bắt đầu thì báo lỗi; nhập từ Sheet cột Lặp '2 tuần' được", () => {
    expect(validateEvent({ ...ev, start: "" })).toMatch(/ngày bắt đầu/);
    expect(validateEvent({ ...ev, start: "2027-02-31" })).toMatch(/ngày bắt đầu/);
    const { events } = parseEventsCSVDetailed("TRUE\tĐổ rác lớn\tkhác\t2 tuần\t5\t1\tDương\t2027\t1,0\t");
    expect(events[0]).toMatchObject({ repeat: "2week", start: "2027-01-05", baseYear: null });
  });
});
