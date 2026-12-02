// 03/12: Marketing — tự làm mới chỉ khi tab hiện, gom lệnh quảng cáo (fbads_batch) có đường lui, Xếp hạng Fanpage đủ số click.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { isStale, useVisibleRefresh } from "../src/lib/visibleRefresh.js";
import { supabase } from "../src/lib/supabase.js";
import { actBatch, loadCampaignGoalsMany, _resetBatch } from "../src/lib/fbAds.js";
import { fanpageRankRows } from "../src/pages/Fanpage.jsx";

const setHidden = (v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };

describe("useVisibleRefresh — chỉ làm mới khi tab đang hiện", () => {
  beforeEach(() => { vi.useFakeTimers(); setHidden(false); });
  afterEach(() => { vi.useRealTimers(); setHidden(false); });
  it("isStale", () => { expect(isStale(0, 1000)).toBe(true); expect(isStale(Date.now(), 1000)).toBe(false); expect(isStale(1000, 500, 1600)).toBe(true); });
  it("đang xem: tải khi số cũ quá hạn, không tải khi còn mới", () => {
    let last = Date.now();
    const fn = vi.fn(() => { last = Date.now(); });
    renderHook(() => useVisibleRefresh(fn, 300000, true, () => last));
    act(() => { vi.advanceTimersByTime(240000); });
    expect(fn).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(90000); });
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("tab ẩn: dừng hẳn · quay lại mà số cũ → tải ngay 1 lần", () => {
    const last = Date.now();
    const fn = vi.fn();
    renderHook(() => useVisibleRefresh(fn, 300000, true, () => last));
    act(() => { setHidden(true); vi.advanceTimersByTime(20 * 60000); });
    expect(fn).not.toHaveBeenCalled();
    act(() => { setHidden(false); });
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it("quay lại khi số còn mới → không tải", () => {
    const fn = vi.fn();
    renderHook(() => useVisibleRefresh(fn, 300000, true, () => Date.now()));
    act(() => { setHidden(true); setHidden(false); });
    expect(fn).not.toHaveBeenCalled();
  });
  it("tắt (enabled=false) → không hẹn giờ", () => {
    const fn = vi.fn();
    renderHook(() => useVisibleRefresh(fn, 1000, false, () => 0));
    act(() => { vi.advanceTimersByTime(60000); setHidden(true); setHidden(false); });
    expect(fn).not.toHaveBeenCalled();
  });
});

describe("fbAds — gom nhiều lệnh vào 1 lần gọi máy chủ", () => {
  let spy;
  beforeEach(() => { _resetBatch(); try { localStorage.clear(); } catch { /* bỏ qua */ } });
  afterEach(() => spy?.mockRestore());
  const camp = (id) => ({ data: [{ id: "k" + id, name: "Chiến dịch " + id, objective: "OUTCOME_LEADS", adsets: { data: [{ optimization_goal: "LEAD_GENERATION" }] } }] });

  it("mục tiêu của 3 TK = 1 lần gọi fbads_batch", async () => {
    spy = vi.spyOn(supabase.functions, "invoke").mockImplementation(async (_fn, { body }) => {
      if (body.action === "fbads_batch") return { data: { results: body.calls.map((c) => ({ status: 200, data: camp(c.account_id) })) }, error: null };
      return { data: {}, error: null };
    });
    const r = await loadCampaignGoalsMany(["1", "2", "3"]);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][1].body.calls.map((c) => c.path)).toEqual(["act_1/campaigns", "act_2/campaigns", "act_3/campaigns"]);
    expect(r["2"].v.byId.k2).toBe("lead");
    // lần sau: lấy từ bộ nhớ (≤30 phút), không gọi máy chủ
    await loadCampaignGoalsMany(["1", "2", "3"]);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("máy chủ chưa có fbads_batch → gọi lẻ từng TK (kết quả giống)", async () => {
    spy = vi.spyOn(supabase.functions, "invoke").mockImplementation(async (_fn, { body }) => {
      if (body.action === "fbads_batch") return { data: { error: "Hành động không hợp lệ" }, error: null };
      return { data: camp(body.account_id), error: null };
    });
    const r = await actBatch([{ id: "7", edge: "campaigns", params: {} }, { id: "8", edge: "campaigns", params: {} }]);
    expect(r.map((x) => x.ok)).toEqual([true, true]);
    expect(r[1].data.data[0].id).toBe("k8");
    expect(spy.mock.calls.map((c) => c[1].body.action)).toEqual(["fbads_batch", "fbads", "fbads"]);
    // đã biết máy chủ cũ → lần sau gọi lẻ luôn, không thử batch nữa
    spy.mockClear();
    await actBatch([{ id: "7", edge: "campaigns", params: {} }, { id: "8", edge: "campaigns", params: {} }]);
    expect(spy.mock.calls.map((c) => c[1].body.action)).toEqual(["fbads", "fbads"]);
  });

  it("1 TK lỗi trong gói → chỉ TK đó báo lỗi, TK khác vẫn có số", async () => {
    spy = vi.spyOn(supabase.functions, "invoke").mockImplementation(async (_fn, { body }) => ({
      data: { results: body.calls.map((c) => (c.account_id === "22" ? { status: 403, data: { error: "Tài khoản này ngoài dự án được giao" } } : { status: 200, data: camp(c.account_id) })) }, error: null,
    }));
    const r = await loadCampaignGoalsMany(["21", "22"]);
    expect(r["21"].v).toBeTruthy();
    expect(r["22"].error).toMatch(/ngoài dự án/);
  });
});

describe("Fanpage Xếp hạng — đủ số để xếp", () => {
  const pages = [{ page_id: "p1", name: "Page A" }, { page_id: "p2", name: "Page B" }, { page_id: "p3", name: "Page C" }];
  const sums = {
    p1: { cur: { messages: 5, reach: 900, engagement: 40 }, prev: { messages: 4, reach: 1000 } },
    p2: { cur: { messages: 9, reach: 300, engagement: 70 }, prev: { messages: 0 } },
    p3: { errors: ["lỗi"] },
  };
  it("theo tin nhắn: xếp giảm dần, bỏ page lỗi số", () => {
    const { rows, waiting } = fanpageRankRows(pages, sums, {}, "messages");
    expect(rows.map((r) => r.p.page_id)).toEqual(["p2", "p1"]);
    expect(rows[1].delta).toBeCloseTo(25);
    expect(waiting).toEqual([]);
  });
  it("theo click: page chưa cộng xong click → chờ (không xếp số sai = 0)", () => {
    const { rows, waiting } = fanpageRankRows(pages, sums, { p1: 12 }, "clicks");
    expect(rows.map((r) => [r.p.page_id, r.value])).toEqual([["p1", 12]]);
    expect(waiting).toEqual(["p2"]);
  });
  it("theo click: không lấy được (null) → xếp cuối, đánh dấu chưa rõ", () => {
    const { rows } = fanpageRankRows(pages, sums, { p1: 12, p2: null }, "clicks");
    expect(rows.map((r) => [r.p.page_id, r.unknown])).toEqual([["p1", false], ["p2", true]]);
  });
});
