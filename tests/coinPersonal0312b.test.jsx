// 03/12/2026 (lượt 2): Coin + Cá nhân — MT5 "Xem thêm" + giờ đọc, Tổng quan trạng thái trống có bước tiếp theo,
// Tài khoản & Thẻ (Esc đóng form, form gõ dở thì hỏi), phím mũi tên cho thanh tab, Thị trường tải lười phần dưới biểu đồ.
// Dữ liệu giả, không gọi mạng.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Suspense } from "react";
import fs from "node:fs";
import { makeData } from "./fixture.js";
import { tabKeyNext, onTabKey } from "../src/lib/tabKeys.js";

const now = Date.now();
let MT5_TRADES = [];
vi.mock("../src/lib/supabase.js", () => {
  const rows = () => [
    { id: "status", data: { ts: now, online: true, algo: true, eaAgeS: 20, account: { login: 1, server: "Demo", demo: true, balance: 1000, equity: 1000 }, ea: { stop: false, peak: 1000, brake: 1, todayPnl: 0, slots: [] }, positions: [], orders: [], log: [], bridge: {} } },
    { id: "history", data: { equity: [], trades: MT5_TRADES } },
  ];
  const chain = (data) => { const c = new Proxy(() => {}, { get: (_, k) => (k === "then" ? (ok, no) => Promise.resolve({ data, error: null }).then(ok, no) : () => c), apply: () => c }); return c; };
  return { WORKSPACE_TABLE: "qws_workspaces", supabase: { from: (t) => chain(t === "qws_mt5_bot" ? rows() : []), rpc: () => chain([]), functions: { invoke: async () => ({ data: {}, error: null }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} } };
});
vi.mock("../src/components/coinbot/LiveProChart.jsx", () => ({ default: () => null })); // biểu đồ thật cần canvas
vi.mock("../src/lib/botRunner.js", () => ({ runSessionAsync: () => new Promise(() => {}) }));
let DATA = makeData({ isOwner: true });
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));

beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ rates: { VND: 26000 } }) }))); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); DATA = makeData({ isOwner: true }); MT5_TRADES = []; });
const tick = (ms = 40) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });

describe("phím mũi tên cho thanh tab (03/12)", () => {
  const K = ["a", "b", "c"];
  it("→ / ← vòng quanh, Home / End, phím khác không làm gì", () => {
    expect(tabKeyNext("ArrowRight", K, "a")).toBe("b");
    expect(tabKeyNext("ArrowRight", K, "c")).toBe("a");
    expect(tabKeyNext("ArrowLeft", K, "a")).toBe("c");
    expect(tabKeyNext("Home", K, "c")).toBe("a");
    expect(tabKeyNext("End", K, "a")).toBe("c");
    expect(tabKeyNext("Enter", K, "a")).toBe(null);
  });
  it("onTabKey: chặn cuộn trang + gọi set với tab kế", () => {
    const set = vi.fn(), e = { key: "ArrowRight", preventDefault: vi.fn(), currentTarget: null };
    onTabKey(e, K, "a", set);
    expect(set).toHaveBeenCalledWith("b");
    expect(e.preventDefault).toHaveBeenCalled();
  });
});

describe("EA MT5 (03/12 lượt 2)", () => {
  it("lịch sử > 60 lệnh → hiện 60 + 'Xem thêm (N lệnh cũ hơn)'; có nút Làm mới + giờ đọc", async () => {
    MT5_TRADES = Array.from({ length: 75 }, (_, i) => ({ id: i + 1, slot: -1, name: "V5", sym: "XAUUSD", side: 1, vol: 0.01, open: 4000, exit: 4001, t_in: now - (80 - i) * 3600e3, t_out: now - (79 - i) * 3600e3, pnl: 1, R: 0.1, closed: true }));
    const M = (await import("../src/pages/CoinMT5.jsx")).default;
    await act(async () => { render(<MemoryRouter><M active /></MemoryRouter>); });
    await tick();
    expect(screen.getByRole("button", { name: "Làm mới trạng thái EA" })).toBeTruthy();
    expect(screen.getByText(/đọc lúc \d{2}:\d{2}/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Lịch sử lệnh \(75\)/ })); });
    const more = screen.getByRole("button", { name: /Xem thêm \(15 lệnh cũ hơn\)/ });
    await act(async () => { fireEvent.click(more); });
    expect(screen.queryByRole("button", { name: /Xem thêm/ })).toBeNull();
  });
});

describe("Coin Tổng quan (03/12 lượt 2)", () => {
  it("chưa có phiên Demo → giải thích + nút 'Tạo phiên Demo' mở tab Demo", async () => {
    const go = vi.fn();
    const O = (await import("../src/pages/CoinOverview.jsx")).default;
    await act(async () => { render(<MemoryRouter><O active go={go} noAssets /></MemoryRouter>); });
    await tick();
    expect(screen.getByText(/Chưa có phiên Demo\. Tạo phiên ở tab Demo tự động/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Tạo phiên Demo/ }));
    expect(go).toHaveBeenCalledWith("bot");
    fireEvent.click(screen.getByRole("button", { name: /Mở Bot thật/ }));
    expect(go).toHaveBeenCalledWith("live");
  });
});

describe("Tài khoản & Thẻ (03/12 lượt 2)", () => {
  it("kho trống → nút 'Thêm mục đầu tiên' mở form; Esc đóng form chưa gõ gì", async () => {
    DATA = makeData({ isOwner: true, vault: [], vaultPrivate: false });
    const V = (await import("../src/pages/Vault.jsx")).default;
    await act(async () => { render(<MemoryRouter initialEntries={["/tai-khoan"]}><Suspense fallback={null}><V /></Suspense></MemoryRouter>); });
    await tick();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Thêm mục đầu tiên" })); });
    expect(screen.getByRole("dialog", { name: "Thêm mục" })).toBeTruthy();
    await act(async () => { fireEvent.keyDown(document, { key: "Escape" }); });
    await tick(10);
    expect(screen.queryByRole("dialog", { name: "Thêm mục" })).toBeNull();
  });
});

describe("Thị trường — tải lười phần dưới biểu đồ (03/12 lượt 2)", () => {
  it("điểm kỹ thuật, kiến thức AI, lịch sử AI, cảnh báo giá là file riêng (lazy), không nhập thẳng vào CoinMarket", () => {
    const src = fs.readFileSync("src/pages/CoinMarket.jsx", "utf8");
    expect(src).not.toMatch(/^import CoinSignal/m);
    expect(src).toMatch(/lazy\(\(\) => import\("\.\.\/components\/CoinSignal\.jsx"\)\)/);
    expect(src).toMatch(/lazy\(\(\) => import\("\.\.\/components\/market\/MarketHistory\.jsx"\)/);
    expect(src).toMatch(/lazy\(\(\) => import\("\.\.\/components\/market\/PriceAlerts\.jsx"\)\)/);
    expect(src).not.toMatch(/import \{[^}]*\b(AiHistory|KnowledgePanel|PriceAlerts)\b[^}]*\} from/);
  });
  it("các phần tách ra vẫn xuất đúng thành phần", async () => {
    const H = await import("../src/components/market/MarketHistory.jsx");
    expect(typeof H.AiHistory).toBe("function");
    expect(typeof H.KnowledgePanel).toBe("function");
    expect(typeof (await import("../src/components/market/PriceAlerts.jsx")).default).toBe("function");
  });
});
