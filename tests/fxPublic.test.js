// 09/12/2026: Forex không cần MT5 — vàng/dầu lấy Binance Futures (có mua/bán thật), EURUSD… lấy Kraken; lỗi mạng → quay về MT5
import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.doUnmock("../src/lib/mt5Source.js"); localStorage.clear(); });

describe("nguồn Forex công khai", () => {
  it("XAUUSD → Binance XAUUSDT, có khối lượng mua chủ động; EURUSD → Kraken, khối lượng không tách (nf)", async () => {
    const f = vi.fn(async (u) => {
      u = String(u);
      if (u.includes("fapi.binance.com")) return { ok: true, json: async () => [[1_700_000_000_000, "2650", "2660", "2640", "2655", "100", 0, "0", 0, "60"]] };
      return { ok: true, json: async () => ({ error: [], result: { EURUSD: [[1_700_000_000, "1.08", "1.09", "1.07", "1.085", "0", "12"]], last: 1 } }) };
    });
    vi.stubGlobal("fetch", f);
    const m = await import("../src/lib/fxPublic.js");
    const [g] = await m.pubKlines("XAUUSD", "4h", 10);
    expect(String(f.mock.calls[0][0])).toMatch(/symbol=XAUUSDT&interval=4h/);
    expect(g).toMatchObject({ time: 1_700_000_000, close: 2655, volume: 100, buy: 60, sell: 40 });
    const [e] = await m.pubKlines("EURUSD", "4h", 10);
    expect(String(f.mock.calls[1][0])).toMatch(/OHLC\?pair=EURUSD&interval=240/);
    expect(e).toMatchObject({ close: 1.085, volume: 12, nf: true });
    expect(m.srcName("EURUSD")).toBe("Kraken · EUR/USD");
    expect(m.needsMt5("US500")).toBe(true);
  });
  it("chọn nguồn MT5 → mọi mã quay về MT5", async () => {
    const m = await import("../src/lib/fxPublic.js");
    expect(m.needsMt5("XAUUSD")).toBe(false);
    m.setFxSourcePref("mt5");
    expect(m.needsMt5("XAUUSD")).toBe(true);
    expect(m.srcName("XAUUSD")).toBe("MT5 · IC Markets");
  });
  it("fxKlines: nguồn công khai lỗi mạng → thử MT5; mã không có nguồn công khai (US500) → không gọi Binance/Kraken", async () => {
    const f = vi.fn(async (u) => { if (/binance|kraken/.test(String(u))) throw new Error("offline"); return { ok: false, status: 503, json: async () => ({}) }; });
    vi.stubGlobal("fetch", f);
    const m = await import("../src/lib/mt5Source.js");
    await m.fxKlines("XAUUSD", "4h", 10).catch(() => null);
    const urls = f.mock.calls.map((c) => String(c[0]));
    expect(urls[0]).toMatch(/fapi\.binance\.com/);
    f.mockClear();
    await m.fxKlines("US500", "4h", 10).catch(() => null);
    expect(f.mock.calls.map((c) => String(c[0])).some((u) => /binance|kraken/.test(u))).toBe(false);
    expect(await m.fxExists("XAUUSD")).toBe(true);
  });
});
