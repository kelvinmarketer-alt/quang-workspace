// 28/11 (sếp duyệt accordion): trang Bot thật — luôn mở số dư / lệnh đang chạy / nút Dừng; các mục phụ gập sẵn,
// bấm để mở, nhớ lựa chọn trên máy (qws_live_open); bot báo đang chờ (vd lỗi khoá API) → Cài đặt bot tự mở.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { makeData } from "./fixture.js";

const NOW = Date.now();
let STATUS;
const baseStatus = () => ({ at: NOW, mode: "testnet", risk: 1, maxOpen: 3, dailyStop: 6, active: {}, events: [{ at: NOW - 60000, ev: "close", coin: "BTC", side: 1, tf: "1h", pnl: 5, R: 1 }] });
const HIST = { trades: [{ id: "a", coin: "BTC", tf: "1h", side: 1, setup: "SW3", mode: "testnet", entryAt: NOW - 7200000, exitAt: NOW - 3600000, entry: 100, exit: 102, sl: 98, tp: 102, qty: 1, riskUsd: 2, r: 1, pnl: 2, reason: "tp" }] };
vi.mock("../src/lib/supabase.js", () => ({
  WORKSPACE_TABLE: "qws_workspaces",
  supabase: {
    from: () => ({ select: async () => ({ data: [{ id: "status", data: STATUS }, { id: "command", data: {} }, { id: "history", data: HIST }], error: null }) }),
    functions: { invoke: async () => ({ data: {}, error: null }) },
  },
}));
let DATA = { ...makeData(), isOwner: true, setSettings: () => {} };
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1" } }), AuthProvider: ({ children }) => children }));

afterEach(() => { cleanup(); localStorage.clear(); });
async function mount() {
  const L = (await import("../src/pages/CoinLive.jsx")).default;
  await act(async () => { render(<L active />); await new Promise((ok) => setTimeout(ok, 50)); });
}
const head = (name) => screen.getByRole("button", { name: new RegExp(name) });

describe("Bot thật · mục gập/mở", () => {
  it("mặc định: số dư + lệnh đang chạy hiện; kết quả, lịch, lịch sử, nhật ký, Demo, cài đặt gập", async () => {
    STATUS = baseStatus();
    await mount();
    expect(screen.getByText("Lãi/lỗ hôm nay")).toBeTruthy();
    expect(screen.getByText(/Lệnh chờ & vị thế/)).toBeTruthy();
    // 09/12: Kết quả / Theo cặp / Lịch lãi/lỗ / Lịch sử gộp thành 1 mục gập có tab
    for (const n of ["Kết quả lệnh thật", "Nhật ký bot", "Cài đặt bot"]) expect(head(n).getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("tab", { name: /Lịch sử lệnh/ })).toBeNull();
    expect(screen.queryByText("Xuất CSV")).toBeNull();
    // tóm tắt trên dòng tiêu đề
    expect(head("Kết quả lệnh thật").textContent).toMatch(/1 lệnh/);
    expect(head("Nhật ký bot").textContent).toMatch(/1 mục/);
    expect(screen.queryByRole("button", { name: /Demo và Thật/ })).toBeNull(); // 09/12: bỏ hẳn Demo
  });

  it("bấm mở → hiện nội dung và nhớ cho lần sau; bấm lại → gập", async () => {
    STATUS = baseStatus();
    await mount();
    await act(async () => { fireEvent.click(head("Kết quả lệnh thật")); });
    await act(async () => { fireEvent.click(screen.getByRole("tab", { name: /Lịch sử lệnh \(1\)/ })); });
    expect(screen.getByText("Xuất CSV")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("qws_live_open"))).toMatchObject({ results: true });
    cleanup();
    await mount();
    expect(head("Kết quả lệnh thật").getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText("Xuất CSV")).toBeTruthy(); // nhớ cả tab đang xem
    await act(async () => { fireEvent.click(head("Kết quả lệnh thật")); });
    expect(screen.queryByText("Xuất CSV")).toBeNull();
    expect(JSON.parse(localStorage.getItem("qws_live_open")).results).toBe(false);
  });

  it("bot đang chờ (lỗi khoá API) → Cài đặt bot tự mở; bấm vẫn gập được", async () => {
    STATUS = { ...baseStatus(), waiting: "Khoá API không dùng được" };
    await mount();
    expect(head("Cài đặt bot").getAttribute("aria-expanded")).toBe("true");
    await act(async () => { fireEvent.click(head("Cài đặt bot")); });
    expect(head("Cài đặt bot").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("Demo · bảng tín hiệu: cặp chưa có lệnh gom 1 dòng gập", () => {
  it("không hiện từng thẻ CHƯA CÓ LỆNH; bấm dòng gom → hiện, nhớ lựa chọn", async () => {
    const B = (await import("../src/components/BotSignalBoard.jsx")).default;
    await act(async () => { render(<B cfg={{ coins: ["BTC", "ETH", "SOL"], tfs: ["4h"], cfgVer: 1 }} trades={[]} pending={[]} active={false} />); });
    // 06/12: cả bảng gập mặc định → chỉ thấy dòng tiêu đề; bấm mới hiện tín hiệu bên trong, nhớ lựa chọn
    const head = screen.getByRole("button", { name: /Bảng tín hiệu bot/ });
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /3 cặp chưa có lệnh/ })).toBeNull();
    await act(async () => { fireEvent.click(head); });
    expect(JSON.parse(localStorage.getItem("qws_bot_open"))).toMatchObject({ board: true });
    const btn = screen.getByRole("button", { name: /3 cặp chưa có lệnh/ });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("BTC/USDT")).toBeNull();
    await act(async () => { fireEvent.click(btn); });
    expect(screen.getByText("BTC/USDT")).toBeTruthy();
    expect(JSON.parse(localStorage.getItem("qws_bot_open"))).toMatchObject({ idle: true });
  });
});
