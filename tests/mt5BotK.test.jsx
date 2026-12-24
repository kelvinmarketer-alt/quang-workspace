// 24/12/2026: tab "EA MT5" khi EA demo là "Bot K + BTC 1%" (6 mã, lệnh tên "K …", slot = -1; ea.ea vẫn ghi "Victor V5", tên thật ở ea.ten). Dữ liệu giả, không gọi mạng.
import { describe, it, expect, vi, afterEach, afterAll } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";

const now = Date.now();
const MA = ["DE40", "US500", "USTEC", "XAUUSD", "XTIUSD", "BTCUSD"];
const ROWS = [
  { id: "status", data: { ts: now, online: true, connected: true, algo: true, eaAgeS: 5,
    account: { login: 1, server: "ICMarketsSC-Demo", demo: true, currency: "USD", leverage: 5000, balance: 1053.96, equity: 1053.96 },
    ea: { ts: Math.floor(now / 1000), ea: "Victor V5", ten: "Bot K + BTC 1% (cân bằng)", stop: false, peak: 1053.96, brake: 1, todayPnl: 0, dailyStop: 0, riskBase: 2, magic: 5900,
      slots: MA.map((sym, k) => ({ k, sym, name: sym, en: true, risk: 2, max: 1, open: 0, offUntil: 0 })) },
    positions: [], orders: [], log: [], bridge: { version: "t", startedAt: now } } },
  { id: "history", data: { updatedAt: now, equity: [],
    trades: [
      { id: 1, slot: 0, name: "D vàng", sym: "XAUUSD", side: 1, vol: 0.02, open: 4000, exit: 4010, t_in: now - 9 * 864e5, t_out: now - 8 * 864e5, pnl: 12.5, R: 0.6, closed: true },
      { id: 2, slot: -1, name: "V5 phá đỉnh XAUUSD", sym: "XAUUSD", side: 1, vol: 0.01, open: 4090, exit: 4080, t_in: now - 3 * 864e5, t_out: now - 2 * 864e5, pnl: -2.5, R: -0.2, closed: true },
      { id: 3, slot: -1, name: "K phá biên XAUUSD", sym: "XAUUSD", side: 1, vol: 0.01, open: 3600, exit: 3630, t_in: now - 8e6, t_out: now - 4e6, pnl: 30, R: 1.5, closed: true },
      { id: 4, slot: -1, name: "K phá 24h BTCUSD", sym: "BTCUSD", side: -1, vol: 0.01, open: 60000, exit: 59500, t_in: now - 7e6, t_out: now - 3e6, pnl: 5, R: 0.5, closed: true },
    ] } },
];
vi.mock("../src/lib/supabase.js", () => ({
  WORKSPACE_TABLE: "qws_workspaces",
  supabase: { from: () => ({ select: () => ({ in: async () => ({ data: ROWS, error: null }), eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) },
}));
vi.mock("../src/components/coinbot/LiveProChart.jsx", () => ({ default: ({ coin }) => <div>biểu đồ {coin}</div> })); // biểu đồ thật cần canvas
vi.mock("../src/lib/store.jsx", () => ({ useData: () => ({ isOwner: true }), DataProvider: ({ children }) => children }));

afterEach(cleanup);
afterAll(async () => { cleanup(); await new Promise((ok) => setTimeout(ok, 500)); });

describe("EA MT5 — Bot K", () => {
  it("chỉ tính lệnh của Bot K, lệnh Victor và QWS cũ tách riêng", async () => {
    const { mt5Stats } = await import("../src/pages/CoinMT5.jsx");
    const s = mt5Stats(ROWS[1].data.trades, ROWS[0].data.ea.slots, true);
    expect(s.bySlot).toHaveLength(6);
    expect(s.n).toBe(2);
    expect(s.pnl).toBe(35);
    expect(s.bySlot.find((x) => x.sym === "BTCUSD").n).toBe(1);
    expect(s.old.n).toBe(2);
  });
  it("hiển thị tên Bot K, không còn tên Victor V5 ở tiêu đề", async () => {
    const M = (await import("../src/pages/CoinMT5.jsx")).default;
    await act(async () => { render(<M active />); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
    expect(screen.getByText("Bot K + BTC 1% (cân bằng) · MT5")).toBeTruthy();
    expect(screen.queryByText(/Victor/)).toBeNull();
    expect(screen.getByText(/Rủi ro tối đa 2%\/lệnh/)).toBeTruthy();
    expect(screen.getByText(/bot theo dõi 6 mã/)).toBeTruthy();
    expect(screen.getByText("DAX Đức")).toBeTruthy();
    expect(screen.getByText("Bitcoin")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: /Theo mã \(6\)/ }));
    expect(screen.getByText(/Lịch sử các bot trước 24\/12: 2 lệnh/)).toBeTruthy();
  });
  it("bố cục như Bot Coin: bảng tín hiệu → biểu đồ → lệnh → hoạt động → kết quả; bấm mã thì đổi biểu đồ", async () => {
    localStorage.clear();
    const M = (await import("../src/pages/CoinMT5.jsx")).default;
    let box;
    await act(async () => { box = render(<M active />).container; });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 60)); });
    const t = box.textContent, at = ["Số dư tài khoản", "Bảng tín hiệu bot", "biểu đồ DE40", "Lệnh chờ & vị thế (0)", "Hoạt động gần đây", "Kết quả lệnh bot", "Luật bot", "Nhật ký bot"].map((x) => t.indexOf(x));
    expect(at.every((x) => x >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^BTCUSD 1$/ })); });
    expect(screen.getByText("biểu đồ BTCUSD")).toBeTruthy();
  });
  it("lịch sử: mặc định chỉ lệnh bot đang chạy, bấm mới xem các bot trước", async () => {
    localStorage.clear();
    const M = (await import("../src/pages/CoinMT5.jsx")).default;
    await act(async () => { render(<M active />); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
    expect(screen.getAllByText("+$35,00").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("tab", { name: /Lịch sử lệnh \(2\)/ }));
    expect(screen.getByText("2 lệnh", { selector: "span" })).toBeTruthy();
    expect(screen.queryByText("D vàng")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Các bot trước (2)" }));
    expect(screen.getByText("D vàng")).toBeTruthy();
  });
});

describe("hệ số lãi Bot Forex (24/12)", () => {
  it("tính theo tiền: tổng tiền lãi thì > 1 dù tổng R âm", async () => {
    localStorage.clear();
    const R = (await import("../src/components/coinbot/ForexResults.jsx")).default;
    const t = (id, pnl, r) => ({ id, coin: "XAUUSD", side: 1, setup: "K", entry: 1, exit: 1, qty: 1, pnl, r, entryAt: Date.now() - 7200e3, exitAt: Date.now() - id * 1000, status: "done", how: "" });
    await act(async () => { render(<R mine={[t(1, 30, 0.5), t(2, -10, -1)]} old={[]} botName="K" balance={1020} equity={[]} srcOf={(x) => ({ k: x.coin, l: x.coin })} rate={26000} pairs={null} nPairs={1} compare={null} />); });
    expect(screen.getByText("3,00")).toBeTruthy();
  });
});

describe("giờ lệnh MT5 (24/12)", () => {
  it("giờ máy chủ sàn (New York + 7) → UTC: mùa đông trừ 2 giờ, mùa hè trừ 3 giờ", async () => {
    const { srvToUtc, howVi } = await import("../src/lib/mt5Bot.js");
    expect(srvToUtc(Date.UTC(2026, 11, 22, 16, 41))).toBe(Date.UTC(2026, 11, 22, 14, 41));
    expect(srvToUtc(Date.UTC(2026, 6, 1, 12) / 1000)).toBe(Date.UTC(2026, 6, 1, 9));
    // Mỹ đổi giờ 08/03/2026 07:00 UTC và 01/11/2026 06:00 UTC
    expect(srvToUtc(Date.UTC(2026, 2, 8, 8, 59))).toBe(Date.UTC(2026, 2, 8, 6, 59));
    expect(srvToUtc(Date.UTC(2026, 2, 8, 10, 0))).toBe(Date.UTC(2026, 2, 8, 7, 0));
    expect(srvToUtc(null)).toBe(null);
    expect(howVi("[sl 3598.84]", 29)).toMatch(/khoá lời/);
    expect(howVi("[sl 3598.84]", -29)).toBe("Chạm cắt lỗ");
  });
});
