// 24/12/2026: tab "EA MT5" khi EA demo là "Bot K + BTC 1%" (6 mã, lệnh tên "K …", slot = -1; ea.ea vẫn ghi "Victor V5", tên thật ở ea.ten). Dữ liệu giả, không gọi mạng.
import { describe, it, expect, vi, afterEach, afterAll } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";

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
  supabase: { from: () => ({ select: async () => ({ data: ROWS, error: null }) }) },
}));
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
    expect(screen.getByText(/6 mã · tối đa 2(,00)?%\/lệnh/)).toBeTruthy();
    expect(screen.getByText("DAX Đức")).toBeTruthy();
    expect(screen.getByText("Bitcoin")).toBeTruthy();
    expect(screen.getByText("Lệnh K + BTC đã đóng")).toBeTruthy();
    expect(screen.getByText(/Lịch sử các bot trước 24\/12: 2 lệnh/)).toBeTruthy();
  });
});
