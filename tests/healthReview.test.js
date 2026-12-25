import { describe, it, expect } from "vitest";
import { nights, sleepStats, nightState, healthReview, hm } from "../src/lib/healthReview.js";
import { withDefaults, lastKeys } from "../src/lib/health.js";

const NOW = Date.parse("2026-12-25T03:00:00Z"); // 10:00 sáng VN
const K = lastKeys(20, NOW);
const cfg = withDefaults({ profile: { sex: "m", birthYear: 1990, heightCm: 170, weightKg: 75, activity: 1.375, goal: "recomp" } });
const night = (from, to, min, feel) => ({ sleep: { from, to, min, ...(feel ? { feel } : {}) } });

describe("nhật ký giấc ngủ", () => {
  it("đủ dòng cho mọi đêm, đêm trống vẫn có; số iPhone thắng giờ ghi tay", () => {
    const vit = { [K[0]]: { sleep: { min: 400, start: Date.parse("2026-12-24T16:30:00Z"), end: Date.parse("2026-12-24T23:40:00Z"), deep: 80 } } };
    const l = nights({ [K[0]]: night("22:00", "06:00", 480), [K[1]]: night("23:00", "06:00", 420) }, vit, 7, NOW);
    expect(l.length).toBe(7);
    expect(l[0]).toMatchObject({ key: "2026-12-25", min: 400, from: "23:30", to: "06:40", src: "may" });
    expect(l[1]).toMatchObject({ min: 420, src: "tay" });
    expect(l[2]).toMatchObject({ min: 0, src: "" });
  });
  it("giờ lên giường trung bình qua nửa đêm không bị lệch", () => {
    const l = [["23:50", 420], ["00:10", 420], ["00:00", 300]].map(([from, min], i) => ({ key: K[i], min, from, to: "07:00" }));
    const s = sleepStats(l);
    expect(s.bed).toBe("00:00"); expect(s.spread).toBe(7); expect(s.ok).toBe(2); expect(s.avg).toBe(380);
  });
  it("mốc đủ, thiếu", () => {
    expect([0, 300, 419, 420, 540, 541].map((m) => nightState(m)?.[0])).toEqual([undefined, "Thiếu nhiều", "Hơi thiếu", "Đủ", "Đủ", "Ngủ nhiều"]);
    expect(hm(419.6)).toBe("7g00");
  });
});

describe("đánh giá tổng thể", () => {
  it("gần như chưa ghi gì → không ra điểm, việc đầu tiên là ghi giấc ngủ", () => {
    const r = healthReview(cfg, {}, {}, NOW);
    expect(r.score).toBeNull(); expect(r.have).toBe(1); // chỉ có cân nặng từ chỉ số cơ thể
    expect(r.tips[0].id).toBe("ngu"); expect(r.tips[0].go).toEqual(["ngu"]);
    expect(r.tips.length).toBe(3);
    expect(JSON.stringify(r)).not.toMatch(/NaN|undefined|Infinity/);
  });
  it("hôm nay chưa hết ngày không kéo điểm nước; đủ số thì ra điểm và nêu số thiếu", () => {
    const days = {};
    for (let i = 0; i < 8; i++) days[K[i]] = { ...night("00:30", "06:00", 330), water: [{ t: 1, ml: i ? 1325 : 100 }], steps: 4000 };
    const r = healthReview(cfg, days, {}, NOW), a = Object.fromEntries(r.areas.map((x) => [x.id, x]));
    expect(a.nuoc.score).toBe(50); expect(a.buoc.score).toBe(50);
    expect(a.ngu.score).toBe(65); // 70% × (330−240)/180 + 30% đều giờ
    expect(a.an.score).toBeNull(); expect(a.tap.score).toBeNull();
    expect(r.have).toBe(4); expect(r.score).toBeGreaterThan(50); expect(r.score).toBeLessThan(70);
    const t = r.tips.find((x) => x.id === "ngu");
    expect(t.text).toMatch(/thiếu 1g30 mỗi đêm/); expect(t.text).toMatch(/lúc 00:00, sớm hơn khoảng 30 phút/);
    expect(r.delta).toBeNull(); // tuần trước chưa có số
  });
  it("so tuần trước chỉ trên mục cả hai tuần có số", () => {
    const days = {};
    for (let i = 0; i < 15; i++) days[K[i]] = { water: [{ t: 1, ml: i < 8 ? 2650 : 1325 }], steps: i < 8 ? 8000 : 4000 };
    const r = healthReview(cfg, days, {}, NOW);
    expect(r.score).not.toBeNull(); expect(r.delta).toBeGreaterThan(40);
  });
  it("ghi mỗi ngày 1 bữa thì không chấm ăn uống", () => {
    const days = {}; for (let i = 1; i < 8; i++) days[K[i]] = { meals: [{ id: "m" + i, kcal: 700, p: 30, c: 80, f: 20 }] };
    expect(healthReview(cfg, days, {}, NOW).areas.find((x) => x.id === "an").score).toBeNull();
  });
  it("nhịp tim lúc ngủ cao → khuyên đi khám, đứng đầu", () => {
    const vit = {}; for (let i = 0; i < 4; i++) vit[K[i]] = { sleep: { min: 450, hr: 95 } };
    expect(healthReview(cfg, {}, vit, NOW).tips[0].id).toBe("tim");
  });
  it("ngủ đủ mà vẫn mệt nhiều đêm → có lời khuyên riêng", () => {
    const days = {}; for (let i = 0; i < 4; i++) days[K[i]] = night("22:30", "06:00", 450, "met");
    expect(healthReview(cfg, days, {}, NOW).tips[0].id).toBe("met");
  });
});
