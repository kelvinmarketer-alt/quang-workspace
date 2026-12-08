import { describe, it, expect } from "vitest";
import { generateCalendarEvents, upcomingEvents, validateEvent, parseEventsCSV } from "../src/lib/events.js";

const ev = (o) => ({ title: "Gia hạn hosting", category: "khác", calendar: "duong", day: 15, month: 2, repeat: "quarter", remindBefore: [3, 0], ...o });

describe("Sự kiện lặp 3 tháng / lần (quarter)", () => {
  it("tháng đầu 2 → rơi vào 2, 5, 8, 11 của năm", () => {
    const out = generateCalendarEvents(new Date(2027, 0, 1), new Date(2027, 11, 31), [ev({})]).filter((e) => e.title === "Gia hạn hosting");
    expect(out.map((e) => e.date)).toEqual(["2027-02-15", "2027-05-15", "2027-08-15", "2027-11-15"]);
  });
  it("tháng đầu 11 → vẫn 2, 5, 8, 11 (mỗi 3 tháng liên tục qua năm)", () => {
    const out = generateCalendarEvents(new Date(2027, 0, 1), new Date(2027, 11, 31), [ev({ month: 11 })]).filter((e) => e.title === "Gia hạn hosting");
    expect(out.map((e) => e.date.slice(5, 7))).toEqual(["02", "05", "08", "11"]);
  });
  it("ngày 31 ở tháng ngắn lấy ngày cuối tháng", () => {
    const out = generateCalendarEvents(new Date(2027, 0, 1), new Date(2027, 11, 31), [ev({ day: 31, month: 3 })]).filter((e) => e.title === "Gia hạn hosting");
    expect(out.map((e) => e.date)).toEqual(["2027-03-31", "2027-06-30", "2027-09-30", "2027-12-31"]);
  });
  it("lịch âm cũng lặp 4 lần/năm", () => {
    const out = generateCalendarEvents(new Date(2027, 0, 1), new Date(2027, 11, 31), [ev({ calendar: "am", day: 10, month: 1 })]).filter((e) => e.title === "Gia hạn hosting");
    expect(out.length).toBeGreaterThanOrEqual(4);
  });
  it("sự kiện sắp tới lấy lần kế tiếp", () => {
    const rows = upcomingEvents([ev({})], new Date(2027, 2, 1), 120).filter((r) => r.title === "Gia hạn hosting");
    expect(rows[0].date).toBe("2027-05-15");
    expect(rows[0].repeat).toBe("quarter");
    expect(rows[0].years).toBeNull();
  });
  it("bắt buộc có tháng đầu", () => {
    expect(validateEvent(ev({ month: 0 }))).toMatch(/tháng bắt đầu/);
    expect(validateEvent(ev({}))).toBeNull();
  });
  it("nhập CSV: Hằng quý", () => {
    const [e] = parseEventsCSV("TRUE\tGia hạn\tkhác\tHằng quý\t5\t1\tDương\t\t3,0\t");
    expect(e.repeat).toBe("quarter");
  });
});
