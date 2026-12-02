// 03/12: sự kiện âm lịch ngày 30 — tháng âm thiếu (29 ngày) thì lấy ngày 29, không trôi sang mùng 1 tháng sau.
import { describe, it, expect } from "vitest";
import { lunarMonthLength, lunarToSolar, lunarToSolarClamped, solarToLunar } from "../src/lib/lunar.js";
import { generateCalendarEvents, upcomingEvents } from "../src/lib/events.js";

const lunarOf = (d) => solarToLunar(d.getDate(), d.getMonth() + 1, d.getFullYear());
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

// Tìm (tháng, năm) âm thiếu và đủ trong vài năm tới — không viết cứng lịch để bài kiểm không phụ thuộc bảng tra
function findMonths() {
  const short = [], full = [];
  for (let y = 2025; y <= 2030; y++) for (let m = 1; m <= 12; m++) (lunarMonthLength(m, y) === 29 ? short : full).push([m, y]);
  return { short, full };
}

describe("độ dài tháng âm", () => {
  it("mỗi tháng 29 hoặc 30 ngày; khớp với ngày cuối tháng theo solarToLunar", () => {
    const { short, full } = findMonths();
    expect(short.length).toBeGreaterThan(10);
    expect(full.length).toBeGreaterThan(10);
    for (const [m, y] of [...short.slice(0, 6), ...full.slice(0, 6)]) {
      const len = lunarMonthLength(m, y);
      const last = lunarToSolar(len, m, y);
      expect(lunarOf(last)).toMatchObject({ day: len, month: m });
      const next = new Date(last); next.setDate(next.getDate() + 1);
      expect(lunarOf(next).day).toBe(1);
    }
  });
});

describe("lunarToSolarClamped", () => {
  it("ngày 30 trong tháng THIẾU → ngày 29 của đúng tháng đó (lunarToSolar thì trôi sang mùng 1)", () => {
    const [m, y] = findMonths().short[0];
    const raw = lunarToSolar(30, m, y), safe = lunarToSolarClamped(30, m, y);
    expect(lunarOf(raw).day).toBe(1); // hành vi cũ: sang tháng sau
    expect(lunarOf(safe)).toMatchObject({ day: 29, month: m });
    expect(raw - safe).toBe(86400000);
  });
  it("ngày 30 trong tháng ĐỦ giữ nguyên ngày 30; ngày < 30 không đổi", () => {
    const [m, y] = findMonths().full[0];
    expect(lunarOf(lunarToSolarClamped(30, m, y))).toMatchObject({ day: 30, month: m });
    expect(+lunarToSolarClamped(15, m, y)).toBe(+lunarToSolar(15, m, y));
  });
});

describe("Lịch: giỗ hằng năm ngày 30 âm", () => {
  it("năm tháng thiếu → hiện ngày 29 âm (đúng tháng), không hiện mùng 1 tháng sau", () => {
    const [m, y] = findMonths().short[0];
    const want = lunarToSolarClamped(30, m, y);
    const from = new Date(want); from.setDate(from.getDate() - 5);
    const to = new Date(want); to.setDate(to.getDate() + 5);
    const ev = generateCalendarEvents(from, to, [{ id: "g1", title: "Giỗ cụ", calendar: "am", day: 30, month: m, repeat: "year", category: "giỗ" }]).filter((e) => e.title === "Giỗ cụ");
    expect(ev.map((e) => e.date)).toEqual([iso(want)]);
    expect(lunarOf(want)).toMatchObject({ day: 29, month: m });
  });
  it("sự kiện một lần + bảng Sự kiện sắp tới cũng lấy ngày 29", () => {
    const [m, y] = findMonths().short.find(([, yy]) => yy >= new Date().getFullYear() + 1) || findMonths().short[0];
    const want = lunarToSolarClamped(30, m, y);
    const start = new Date(want); start.setDate(start.getDate() - 3);
    const rows = upcomingEvents([{ id: "o1", title: "Hẹn", calendar: "am", day: 30, month: m, repeat: "once", baseYear: y, category: "khác" }], start, 10).filter((r) => r.id === "o1");
    expect(rows[0]?.date).toBe(iso(want));
    expect(rows[0]?.lunar.startsWith(`29/${m}`)).toBe(true);
  });
});
