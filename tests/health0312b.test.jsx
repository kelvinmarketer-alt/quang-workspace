// 03/12/2026 (lượt 2): Sức khoẻ — kiểm tra ô nhập, tải lỗi không hiện form "Bắt đầu", Esc đóng popup, biểu đồ không vẽ lại vô cớ
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Suspense } from "react";
import { makeData } from "./fixture.js";

// Supabase giả: mọi truy vấn LỖI MẠNG (để thử trạng thái tải lỗi)
let FAIL = false;
const result = () => (FAIL ? { data: null, error: { message: "Failed to fetch" } } : { data: [], error: null });
const chain = () => { const c = new Proxy(() => {}, { get: (_, k) => (k === "then" ? (a, b) => Promise.resolve(result()).then(a, b) : () => c), apply: () => c }); return c; };
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => chain(), functions: { invoke: async () => ({ data: {}, error: null }) } } }));
vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData({}), DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));

import { __resetHealth } from "../src/lib/healthStore.js";
import { checkWeight, checkWaist, checkSteps, checkWaterGoal, checkWindow, checkProfile, isHm } from "../src/lib/health.js";
import { sameChartProps, useEscape } from "../src/components/health/bits.jsx";

const profile = { sex: "m", birthYear: 1990, heightCm: 170, weightKg: 75, activity: 1.375, goal: "recomp" };
beforeEach(() => { localStorage.clear(); __resetHealth(); FAIL = false; });
afterEach(() => cleanup());

async function mount(path, seed) {
  if (seed) localStorage.setItem("qws-cache:health:u1", JSON.stringify({ cfg: null, days: {}, sync: "", dirty: [], ...seed }));
  const Health = (await import("../src/pages/Health.jsx")).default;
  await act(async () => { render(<MemoryRouter initialEntries={[path]}><Suspense fallback={null}><Health /></Suspense></MemoryRouter>); });
  for (let i = 0; i < 40; i++) { await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); }); if (i > 0 && !document.querySelector(".animate-spin")) break; }
}

describe("03/12 Sức khoẻ — hàm kiểm tra ô nhập", () => {
  it("cân / eo / bước / nước: trống = hợp lệ, ngoài khoảng = báo lỗi", () => {
    expect(checkWeight("")).toBe("");
    expect(checkWeight("70,5")).toBe("");
    expect(checkWeight("700")).toMatch(/25 đến 300/);
    expect(checkWaist("30")).toMatch(/40 đến 200/);
    expect(checkSteps("6500")).toBe("");
    expect(checkSteps("12,5")).toMatch(/số nguyên/);
    expect(checkSteps("200000")).toMatch(/100\.000/);
    expect(checkWaterGoal("")).toBe("");
    expect(checkWaterGoal("0")).toBe("");
    expect(checkWaterGoal("5")).toMatch(/500 đến 8\.000/);
    expect(checkWaterGoal("2500")).toBe("");
  });
  it("giờ: chỉ nhận HH:MM hợp lệ; khung nhắc phải kết thúc sau khi bắt đầu", () => {
    expect(isHm("08:00")).toBe(true);
    expect(isHm("")).toBe(false);
    expect(isHm("25:00")).toBe(false);
    expect(checkWindow("08:00", "21:00")).toBe("");
    expect(checkWindow("21:00", "08:00")).toMatch(/sau giờ bắt đầu/);
    expect(checkWindow("08:00", "")).toMatch(/Chọn đủ/);
  });
  it("chỉ số cơ thể: báo đúng ô sai, ô trống không báo", () => {
    expect(checkProfile({ birthYear: "", heightCm: "", weightKg: "" }, 2026)).toEqual({});
    const e = checkProfile({ birthYear: "1800", heightCm: "900", weightKg: "70" }, 2026);
    expect(Object.keys(e).sort()).toEqual(["birthYear", "heightCm"]);
  });
});

describe("03/12 Sức khoẻ — giao diện", () => {
  it("form chỉ số: chiều cao 900 → báo đỏ ngay dưới ô, nút Lưu bị khoá", async () => {
    await mount("/suc-khoe");
    fireEvent.change(document.getElementById("sk-year"), { target: { value: "1990" } });
    fireEvent.change(document.getElementById("sk-weight"), { target: { value: "75" } });
    fireEvent.change(document.getElementById("sk-height"), { target: { value: "900" } });
    expect(screen.getByText(/Chiều cao từ 100 đến 250 cm/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Lưu và bắt đầu/ }).disabled).toBe(true);
    fireEvent.change(document.getElementById("sk-height"), { target: { value: "170" } });
    expect(screen.queryByText(/Chiều cao từ 100 đến 250 cm/)).toBeNull();
    expect(screen.getByRole("button", { name: /Lưu và bắt đầu/ }).disabled).toBe(false);
  });

  it("số bước 12,5 → báo lỗi, không lưu", async () => {
    await mount("/suc-khoe", { cfg: { profile, introDone: true } });
    fireEvent.change(document.getElementById("sk-buoc"), { target: { value: "12,5" } });
    expect(screen.getByText(/Số bước là số nguyên/)).toBeTruthy();
  });

  it("lần đầu trên máy này + tải lỗi → hiện 'Chưa tải được' + Thử lại, KHÔNG hiện form Bắt đầu", async () => {
    FAIL = true;
    await mount("/suc-khoe");
    expect(screen.getByText(/Chưa tải được dữ liệu Sức khoẻ/)).toBeTruthy();
    expect(screen.queryByText(/Bắt đầu: nhập chỉ số cơ thể/)).toBeNull();
    FAIL = false;
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Thử lại/ })[0]); await new Promise((ok) => setTimeout(ok, 30)); });
    expect(screen.queryByText(/Chưa tải được dữ liệu Sức khoẻ/)).toBeNull();
    expect(screen.getByText(/Bắt đầu: nhập chỉ số cơ thể/)).toBeTruthy();
  });

  it("có bản trong máy + tải lỗi → vẫn hiện số trong máy, chip báo 'Chưa tải được bản mới'", async () => {
    FAIL = true;
    await mount("/suc-khoe", { cfg: { profile, introDone: true } });
    expect(screen.queryByText(/Chưa tải được dữ liệu Sức khoẻ/)).toBeNull();
    expect(screen.getByRole("button", { name: /Chưa tải được bản mới/ })).toBeTruthy();
  });

  it("Cài đặt: mục tiêu nước gõ '5' → báo lỗi, KHÔNG lưu; gõ 2500 + rời ô → lưu", async () => {
    await mount("/suc-khoe?tab=caidat", { cfg: { profile } });
    const inp = document.getElementById("sk-water-goal");
    fireEvent.change(inp, { target: { value: "5" } });
    fireEvent.blur(inp);
    expect(screen.getByText(/Mục tiêu nước từ 500/)).toBeTruthy();
    const cfg0 = JSON.parse(localStorage.getItem("qws-cache:health:u1")).cfg;
    expect(cfg0.water?.goalMl || 0).toBe(0);
    fireEvent.change(inp, { target: { value: "2500" } });
    await act(async () => { fireEvent.blur(inp); });
    expect(JSON.parse(localStorage.getItem("qws-cache:health:u1")).cfg.water.goalMl).toBe(2500);
  });
});

describe("03/12 Sức khoẻ — bàn phím", () => {
  it("thanh tab: chỉ tab đang chọn trong vòng Tab; phím → sang 'Giấc ngủ' (25/12: tab mới đứng thứ 2)", async () => {
    await mount("/suc-khoe", { cfg: { profile, introDone: true } });
    const today = screen.getByRole("tab", { name: /Hôm nay/ });
    expect(today.tabIndex).toBe(0);
    expect(screen.getByRole("tab", { name: /Tập gym/ }).tabIndex).toBe(-1);
    await act(async () => { fireEvent.keyDown(today, { key: "ArrowRight" }); });
    // react-router đổi tab trong startTransition → chờ file tab Giấc ngủ (tải lười) xong mới đổi giao diện
    for (let i = 0; i < 60 && screen.getByRole("tab", { name: /Giấc ngủ/ }).getAttribute("aria-selected") !== "true"; i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
    expect(screen.getByRole("tab", { name: /Giấc ngủ/ }).getAttribute("aria-selected")).toBe("true");
  });
});

describe("03/12 Sức khoẻ — tiện ích", () => {
  it("useEscape: bấm Esc gọi đóng", () => {
    const onClose = vi.fn();
    const P = () => { useEscape(onClose); return <div>popup</div>; };
    render(<P />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("biểu đồ: cùng số liệu (mảng mới) → coi là giống, không vẽ lại; đổi 1 điểm → vẽ lại", () => {
    const mk = (y) => ({ count: 3, height: 150, unit: "kg", labels: ["a", "b"], series: [{ color: "#000", points: [{ x: 0, y: 70 }, { x: 1, y }, { x: 2, y: 71 }] }] });
    expect(sameChartProps(mk(70.5), mk(70.5))).toBe(true);
    expect(sameChartProps(mk(70.5), mk(70.6))).toBe(false);
  });
});

// 03/12 (soát vòng 2): số đơn có dấu giờ sửa → bản sửa SAU thắng khi gộp 2 máy
import { mergeDay as mergeDay2 } from "../src/lib/healthStore.js";
describe("mergeDay — số đơn theo dấu giờ sửa", () => {
  it("máy cầm bản cũ không đè bước / buổi tập máy kia vừa ghi", () => {
    const stale = { steps: 1000, water: [{ t: 1, ml: 250 }, { t: 9, ml: 250 }], _at: { steps: 100 } };
    const fresh = { steps: 8000, gym: { ex: [{ id: "a" }] }, water: [{ t: 1, ml: 250 }], _at: { steps: 500, gym: 500 } };
    const m = mergeDay2(stale, fresh);
    expect(m.steps).toBe(8000);
    expect(m.gym).toEqual({ ex: [{ id: "a" }] });
    expect(m.water).toHaveLength(2);
    expect(m._at).toEqual({ steps: 500, gym: 500 });
  });
  it("bản trong máy sửa sau → giữ bản trong máy; dữ liệu cũ không dấu giờ → như trước (giữ bản trong máy)", () => {
    expect(mergeDay2({ weight: 70, _at: { weight: 900 } }, { weight: 72, _at: { weight: 100 } }).weight).toBe(70);
    expect(mergeDay2({ weight: 70 }, { weight: 72 }).weight).toBe(70);
  });
});
