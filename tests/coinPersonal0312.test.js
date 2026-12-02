// 03/12: Coin + Cá nhân — gọi định kỳ dừng khi ẩn tab, bỏ phản hồi cũ; Demo không chạy lại cả phiên lúc mở trang
// (dùng chung 1 lượt chạy); lời mời ghi nước từ link thông báo; lọc lịch sử lệnh Demo. Dữ liệu giả.
import { describe, it, expect, vi, afterEach } from "vitest";

const runSpy = vi.fn();
vi.mock("../src/lib/botRunner.js", () => ({ runSessionAsync: (...a) => runSpy(...a) }));
vi.mock("../src/lib/paperBot.js", async (orig) => ({ ...(await orig()), finalize: (raw) => ({ fake: true, raw }) }));

import { startPoll } from "../src/lib/usePoll.js";
import { demoAutoPlan, demoResult, shareDemoRun, demoRunning, DEMO_TTL } from "../src/lib/coinShared.js";
import { drinkMl, drinkState, drinkInvite, drinkAnswer, DRINK_TTL, DRINK_RECENT } from "../src/lib/health.js";
import { filterTrades } from "../src/components/coinbot/BotHistoryTab.jsx";

const setHidden = (v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };
afterEach(() => { vi.useRealTimers(); runSpy.mockReset(); Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); });

describe("startPoll (usePoll)", () => {
  it("chạy ngay; ẩn tab không gọi; hiện lại gọi bù ngay khi đã quá chu kỳ; dừng hẳn thì thôi", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const c = startPoll(fn, 1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000); expect(fn).toHaveBeenCalledTimes(2);
    setHidden(true);
    vi.advanceTimersByTime(5000); expect(fn).toHaveBeenCalledTimes(2); // ẩn tab: không gọi
    setHidden(false); expect(fn).toHaveBeenCalledTimes(3); // hiện lại: gọi bù ngay
    c.stop();
    vi.advanceTimersByTime(5000); setHidden(true); setHidden(false);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it("hiện lại chưa quá chu kỳ → không gọi thừa", () => {
    vi.useFakeTimers();
    const fn = vi.fn();
    const c = startPoll(fn, 10000);
    setHidden(true); setHidden(false);
    expect(fn).toHaveBeenCalledTimes(1);
    c.stop();
  });

  it("phản hồi lượt cũ về muộn bị bỏ (isCurrent = false), lượt mới vẫn nhận; fn lỗi không làm chết vòng gọi", async () => {
    vi.useFakeTimers();
    const got = [], resolvers = [];
    let n = 0;
    const c = startPoll((ok) => { n++; if (n === 3) throw new Error("hỏng"); return new Promise((r) => resolvers.push(() => { r(); if (ok()) got.push(n); })); }, 1000);
    const first = resolvers[0];
    c.refresh(); // lượt 2 bắt đầu trước khi lượt 1 trả về
    first(); resolvers[1]();
    expect(got).toEqual([2]);
    expect(() => c.refresh()).not.toThrow(); // lượt 3 ném lỗi
    vi.advanceTimersByTime(1000); expect(n).toBe(4);
    c.stop();
  });
});

describe("Demo: không chạy lại cả phiên lúc mở trang", () => {
  it("demoAutoPlan: bản lưu mới → dùng luôn; cũ/không có → máy tính chạy sau, điện thoại chờ bấm", () => {
    const now = 1_800_000_000_000;
    expect(demoAutoPlan({ cacheAt: now - 60000, now })).toBe("cache");
    expect(demoAutoPlan({ cacheAt: now - 60000, now, phone: true })).toBe("cache");
    expect(demoAutoPlan({ cacheAt: now - DEMO_TTL - 1, now })).toBe("defer");
    expect(demoAutoPlan({ cacheAt: 0, now, phone: true })).toBe("manual");
    expect(demoAutoPlan({ now, phone: false })).toBe("defer");
  });

  it("shareDemoRun: tab Demo đang chạy → Tổng quan / thanh so sánh dùng chung lượt đó, không chạy thêm; kết quả nhớ 5 phút", async () => {
    const sess = { createdAt: 111, cfg: { coins: ["BTC"] } };
    let done;
    const p = shareDemoRun(sess, new Promise((r) => { done = r; }));
    expect(demoRunning(sess)).toBe(true);
    const a = demoResult(sess), b = demoResult(sess);
    expect(runSpy).not.toHaveBeenCalled();
    done({ id: "raw-1" });
    await p;
    const [fa, fb] = await Promise.all([a, b]);
    expect(fa.raw).toEqual({ id: "raw-1" });
    expect(fb).toBe(fa); // finalize 1 lần, dùng chung
    expect(demoRunning(sess)).toBe(false);
    expect(await demoResult(sess)).toBe(fa); // còn trong 5 phút → không chạy lại
    expect(runSpy).not.toHaveBeenCalled();
  });

  it("phiên khác (đổi luật) → chạy lượt mới", async () => {
    runSpy.mockResolvedValue({ id: "raw-2" });
    const f = await demoResult({ createdAt: 222, cfg: { coins: ["ETH"] } });
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(f.raw).toEqual({ id: "raw-2" });
  });
});

describe("Sức khoẻ: lời mời ghi nước từ link thông báo", () => {
  const mem = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
  it("drinkMl: chỉ nhận 50–1500 ml", () => {
    expect(drinkMl("250")).toBe(250);
    expect(drinkMl("249.6")).toBe(250);
    expect(drinkMl("5")).toBeNull();
    expect(drinkMl("2000")).toBeNull();
    expect(drinkMl("")).toBeNull();
    expect(drinkMl(null)).toBeNull();
    expect(drinkMl("abc")).toBeNull();
  });
  it("mời → còn hạn 10 phút; ghi → xoá lời mời + nhớ 'vừa ghi' 3 phút; bỏ qua → xoá, không nhớ", () => {
    const s = mem(), t = 1_800_000_000_000;
    expect(drinkState(s, t)).toEqual({ ask: null, last: null });
    drinkInvite(s, 250, t);
    expect(drinkState(s, t + 1000).ask).toEqual({ ml: 250, at: t });
    expect(drinkState(s, t + DRINK_TTL + 1).ask).toBeNull(); // hết hạn
    drinkAnswer(s, true, t + 2000);
    expect(drinkState(s, t + 3000)).toEqual({ ask: null, last: { ml: 250, at: t + 2000 } });
    expect(drinkState(s, t + 2000 + DRINK_RECENT + 1).last).toBeNull();
    drinkInvite(s, 350, t + 4000);
    drinkAnswer(s, false, t + 5000);
    expect(drinkState(s, t + 6000)).toEqual({ ask: null, last: { ml: 250, at: t + 2000 } }); // bỏ qua: giữ lần ghi trước, không thêm
  });
  it("không có sessionStorage (chế độ riêng tư) → không lỗi", () => {
    expect(() => drinkInvite(null, 250)).not.toThrow();
    expect(drinkState(null)).toEqual({ ask: null, last: null });
    const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } };
    expect(() => drinkAnswer(broken, true)).not.toThrow();
  });
});

describe("Demo: lọc lịch sử lệnh", () => {
  const T = (id, coin, tf, status, entryAt, r = 0) => ({ id, coin, tf, status, entryAt, r, pnl: r * 10 });
  const P = { trades: [T(1, "BTC", "15m", "done", Date.UTC(2026, 10, 3), 1), T(2, "ETH", "1h", "done", Date.UTC(2026, 11, 1), -1), T(3, "BTC", "1h", "open", Date.UTC(2026, 11, 2)), T(4, "BTC", "15m", "skip", Date.UTC(2026, 11, 2))] };
  const res = { rejected: [T(5, "SOL", "15m", "done", Date.UTC(2026, 11, 2), -0.5)] };
  const ids = (f) => filterTrades(P, res, { filter: "all", hStream: "all", hMonth: "all", ...f }).map((t) => t.id);
  it("mặc định bỏ lệnh bị danh mục bỏ, mới nhất trước", () => { expect(ids({})).toEqual([3, 2, 1]); });
  it("theo cặp / cặp|khung / tháng / trạng thái", () => {
    expect(ids({ hStream: "BTC" })).toEqual([3, 1]);
    expect(ids({ hStream: "BTC|15m" })).toEqual([1]);
    expect(ids({ hMonth: "2026-12" })).toEqual([3, 2]);
    expect(ids({ filter: "open" })).toEqual([3]);
    expect(ids({ filter: "skip" })).toEqual([4]);
    expect(ids({ filter: "reject" })).toEqual([5]);
  });
  it("chưa có kết quả → rỗng", () => { expect(filterTrades(null, null, { filter: "all", hStream: "all", hMonth: "all" })).toEqual([]); });
});
