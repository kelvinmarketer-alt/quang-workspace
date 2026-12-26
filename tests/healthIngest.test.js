// 24/12/2026: đọc dữ liệu Phím tắt iPhone gửi lên (giấc ngủ, nhịp tim, vận động)
import { describe, it, expect } from "vitest";
import { parseIngest, mergeVit, dropNaps, num, stageOf, summaryText, rawSample, TOKEN_RE } from "../supabase/functions/qws-health-ingest/logic.js";
import { withVitSteps } from "../src/lib/healthStore.js";

const NOW = Date.parse("2026-12-24T08:00:00+07:00");
const L = (...a) => a.join("\n");
const night = {
  sleep_value: L("Core", "Deep", "REM", "Awake", "In Bed", "Core"),
  sleep_start: L("2026-12-23T23:00:00+07:00", "2026-12-24T01:00:00+07:00", "2026-12-24T02:00:00+07:00", "2026-12-24T03:00:00+07:00", "2026-12-23T22:30:00+07:00", "2026-12-24T03:10:00+07:00"),
  sleep_end: L("2026-12-24T01:00:00+07:00", "2026-12-24T02:00:00+07:00", "2026-12-24T03:00:00+07:00", "2026-12-24T03:10:00+07:00", "2026-12-24T06:30:00+07:00", "2026-12-24T06:00:00+07:00"),
  sleep_source: L("Mi Fitness", "Mi Fitness", "Mi Fitness", "Mi Fitness", "iPhone", "Mi Fitness"),
};

describe("đọc số", () => {
  it("dấu phẩy tiếng Việt, dấu chấm tiếng Anh, số bước có dấu ngăn nghìn", () => {
    expect(num("0,52")).toBe(0.52);
    expect(num("1.234,5")).toBe(1234.5);
    expect(num("1,234.5")).toBe(1234.5);
    expect(num("1.234", true)).toBe(1234);
    expect(num("72 count/min")).toBe(72);
    expect(Number.isNaN(num(""))).toBe(true);
  });
  it("nhận giai đoạn ngủ tiếng Anh và tiếng Việt", () => {
    expect(["Deep", "Ngủ sâu", "REM", "Awake", "Thức", "In Bed", "Trên giường", "Core", "Asleep"].map(stageOf)).toEqual(["deep", "deep", "rem", "awake", "awake", "bed", "bed", "light", "light"]);
  });
});

describe("gộp theo ngày", () => {
  it("đêm qua tính cho ngày thức dậy, không tính giờ thức / nằm trên giường", () => {
    const d = parseIngest(night, NOW);
    expect(d["2026-12-24"].sleep).toMatchObject({ min: 410, deep: 60, rem: 60, awake: 10 });
    expect(d["2026-12-23"]).toBeUndefined();
  });
  it("nhịp tim: thấp, cao, trung bình và nhịp lúc ngủ", () => {
    const d = parseIngest({ ...night, hr_value: L("52", "56", "110", "999"), hr_start: L("2026-12-24T01:30:00+07:00", "2026-12-24T02:30:00+07:00", "2026-12-24T07:30:00+07:00", "2026-12-24T07:40:00+07:00") }, NOW);
    expect(d["2026-12-24"].hr).toEqual({ n: 3, min: 52, avg: 73, max: 110 });
    expect(d["2026-12-24"].sleep.hr).toBe(54);
  });
  it("iPhone và vòng cùng đếm → lấy nguồn lớn nhất, không cộng chồng; mét đổi ra km", () => {
    const at = L("2026-12-24T07:00:00+07:00", "2026-12-24T07:05:00+07:00", "2026-12-24T07:00:00+07:00");
    const src = L("Mi Fitness", "Mi Fitness", "iPhone");
    const d = parseIngest({ steps_value: L("600", "400", "700"), steps_start: at, steps_source: src, dist_value: L("400", "300", "500"), dist_unit: L("m", "m", "m"), dist_start: at, dist_source: src, kcal_value: L("20,5", "10", "5"), kcal_start: at, kcal_source: src }, NOW);
    expect(d["2026-12-24"]).toMatchObject({ steps: 1000, km: 0.7, kcal: 31 });
  });
  it("bỏ dữ liệu ngày lạ, ngày đọc không được", () => {
    expect(parseIngest({ hr_value: "60", hr_start: "24 thg 12" }, NOW)).toEqual({});
    expect(parseIngest({ hr_value: "60", hr_start: "2025-01-01T00:00:00Z" }, NOW)).toEqual({});
    expect(parseIngest({}, NOW)).toEqual({});
  });
  it("gửi lại: ngày chỉ còn một phần không đè số đủ đã lưu", () => {
    const old = { steps: 9000, km: 6, hr: { n: 100, min: 50, avg: 70, max: 130 }, sleep: { min: 420 } };
    const m = mergeVit(old, { steps: 3000, hr: { n: 20, min: 48, avg: 90, max: 120 }, sleep: { min: 100 } }, 5);
    expect(m).toMatchObject({ steps: 9000, km: 6, hr: { n: 100, min: 48, avg: 70, max: 130 }, sleep: { min: 420 }, at: 5 });
    expect(mergeVit(old, { steps: 9500, sleep: { min: 430 } }, 6)).toMatchObject({ steps: 9500, sleep: { min: 430 } });
  });
  it("câu trả lời và bản mẫu không chứa mã", () => {
    expect(summaryText(parseIngest(night, NOW))).toBe("Đã nhận: ngủ 6 giờ 50 phút");
    expect(summaryText({})).toMatch(/chưa đọc được/);
    const raw = rawSample({ key: "bimat", hr_value: "60\n61" }, 1);
    expect(JSON.stringify(raw)).not.toContain("bimat");
    expect(raw.count.hr_value).toBe(2);
    expect(TOKEN_RE.test("a".repeat(43))).toBe(true);
    expect(TOKEN_RE.test("ngan")).toBe(false);
  });
});

// 26/12: giấc ngủ trưa 41 phút từng bị tính là một đêm
describe("ngủ trưa không tính là một đêm", () => {
  const sleep = (...ca) => ({ sleep_value: L(...ca.map(() => "Core")), sleep_start: L(...ca.map(([a]) => `2026-12-${a}:00+07:00`)), sleep_end: L(...ca.map(([, b]) => `2026-12-${b}:00+07:00`)) });
  const NGAY = "2026-12-24";

  it("đêm + trưa cùng ngày: chỉ tính đêm, giờ dậy không bị kéo tới trưa", () => {
    const d = parseIngest(sleep(["24T02:45", "24T06:53"], ["24T12:50", "24T13:31"]), Date.parse("2026-12-24T15:00:00+07:00"));
    expect(d[NGAY].sleep).toMatchObject({ min: 248, end: Date.parse("2026-12-24T06:53:00+07:00") });
  });
  it("chỉ có giấc trưa → không có đêm nào", () => {
    expect(parseIngest(sleep(["24T12:50", "24T13:31"]), Date.parse("2026-12-24T15:00:00+07:00"))[NGAY]).toBeUndefined();
  });
  it("ngủ bù ban ngày từ 3 tiếng, hoặc ngủ tiếp sau khi dậy chốc lát, vẫn tính", () => {
    const now = Date.parse("2026-12-24T18:00:00+07:00");
    expect(parseIngest(sleep(["24T09:30", "24T15:00"]), now)[NGAY].sleep.min).toBe(330);
    expect(parseIngest(sleep(["24T03:00", "24T08:50"], ["24T09:20", "24T10:00"]), now)[NGAY].sleep.min).toBe(390);
  });
  it("giấc trưa đã lỡ lưu từ trước: app bỏ qua, lần gửi sau xoá luôn", () => {
    const trua = { min: 41, start: Date.parse("2026-12-25T12:50:00+07:00") }, dem = { min: 248, start: Date.parse("2026-12-26T02:45:00+07:00") };
    expect(dropNaps({ a: { steps: 5, sleep: trua }, b: { sleep: dem } })).toEqual({ a: { steps: 5 }, b: { sleep: dem } });
    expect(mergeVit({ steps: 5, sleep: trua }, { steps: 9 }, 1)).toEqual({ steps: 9, at: 1 });
  });
});

describe("số bước hiển thị", () => {
  it("số iPhone gửi thay số cũ; sửa tay SAU đó thì giữ số tay", () => {
    const days = { a: { steps: 100, _at: { steps: 10 } }, b: { steps: 200, _at: { steps: 30 } } };
    const out = withVitSteps(days, { a: { steps: 5000, at: 20 }, b: { steps: 6000, at: 20 }, c: { steps: 7, at: 1 } });
    expect([out.a.steps, out.b.steps, out.c.steps]).toEqual([5000, 200, 7]);
    expect(days.a.steps).toBe(100);
    expect(withVitSteps(days, {})).toBe(days);
  });
});
