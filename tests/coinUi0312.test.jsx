// 03/12: Coin Tổng quan / Bot Forex — lỗi mạng hiện "Thử lại" (trước quay "Đang tải…" mãi); điện thoại không tự chạy lại phiên Demo.
// Dữ liệu giả, không gọi mạng.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

const NET = { fail: true, calls: 0 };
vi.mock("../src/lib/supabase.js", () => {
  const res = () => { NET.calls++; return NET.fail ? { data: null, error: { message: "Failed to fetch" } } : { data: [], error: null }; };
  const chain = () => { const c = new Proxy(() => {}, { get: (_, k) => (k === "then" ? (ok, no) => Promise.resolve(res()).then(ok, no) : () => c), apply: () => c }); return c; };
  return { WORKSPACE_TABLE: "qws_workspaces", supabase: { from: () => chain(), rpc: () => chain(), functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} } };
});
const runSpy = vi.fn();
vi.mock("../src/lib/botRunner.js", () => ({ runSessionAsync: (...a) => runSpy(...a) }));
vi.mock("../src/lib/paperBot.js", async (orig) => ({ ...(await orig()), finalize: () => ({ portfolio: { trades: [], equity: 1234.5, unrealized: 0 } }) }));
let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));

const PHONE = (q) => ({ matches: /max-width:\s*767px/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
let mm;
beforeEach(() => { NET.fail = true; NET.calls = 0; mm = window.matchMedia; vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ rates: { VND: 26000 } }) }))); });
afterEach(() => { cleanup(); window.matchMedia = mm; runSpy.mockReset(); vi.unstubAllGlobals(); DATA = makeData(); });
const tick = (ms = 40) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });

describe("Coin Tổng quan (03/12)", () => {
  it("đọc bot lỗi mạng → hiện lỗi + Thử lại; bấm Thử lại khi có mạng → hết lỗi", async () => {
    const O = (await import("../src/pages/CoinOverview.jsx")).default;
    await act(async () => { render(<MemoryRouter><O active go={() => {}} noAssets /></MemoryRouter>); });
    await tick();
    expect(screen.getByText(/Chưa đọc được bot: Failed to fetch/)).toBeTruthy();
    NET.fail = false;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Thử lại/ })); });
    await tick();
    expect(screen.queryByText(/Chưa đọc được bot/)).toBeNull();
    expect(screen.getByText(/Máy chạy bot chưa gửi trạng thái lần nào/)).toBeTruthy(); // 03/12 lượt 2: trạng thái trống nói rõ bước tiếp theo
  });

  it("điện thoại: mở Tổng quan KHÔNG chạy lại phiên Demo — hiện nút 'Tính kết quả Demo', bấm mới chạy", async () => {
    window.matchMedia = PHONE;
    NET.fail = false;
    DATA = makeData({ settings: { paperBot: { createdAt: 999, startAt: Date.now() - 86400000, cfg: { coins: ["BTC"], capital: 1000 } } } });
    runSpy.mockResolvedValue({ fake: "raw" });
    const O = (await import("../src/pages/CoinOverview.jsx")).default;
    await act(async () => { render(<MemoryRouter><O active go={() => {}} noAssets /></MemoryRouter>); });
    await tick(80);
    expect(runSpy).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Tính kết quả Demo/ })); });
    await tick();
    expect(runSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText(/1\.234,50/)).toBeTruthy(); // vốn Demo theo kiểu số vi-VN
    expect(screen.getByText(/Kết quả lúc/)).toBeTruthy();
  });
});

describe("Bot Forex MT5 (03/12)", () => {
  it("lỗi mạng lần đầu → hiện lỗi + Thử lại (không quay 'Đang tải…' mãi)", async () => {
    const M = (await import("../src/pages/CoinMT5.jsx")).default;
    await act(async () => { render(<MemoryRouter><M active /></MemoryRouter>); });
    await tick();
    expect(screen.getByText(/Không đọc được trạng thái EA: Failed to fetch/)).toBeTruthy();
    const n = NET.calls;
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Thử lại/ })); });
    await tick();
    expect(NET.calls).toBeGreaterThan(n);
  });
});
