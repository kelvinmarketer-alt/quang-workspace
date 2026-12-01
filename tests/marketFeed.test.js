// 01/12/2026: gợi ý mã ở ô tìm trang Thị trường + giá Forex từ gói MT5
import { describe, it, expect } from "vitest";
import { suggest, fxQuote, nameOf } from "../src/lib/marketFeed.js";

describe("gợi ý mã (trang Thị trường)", () => {
  const coins = [{ base: "SOLV", price: 0.01, pct: 1 }, { base: "SOL", price: 150, pct: 2 }, { base: "XAU", price: 3600, pct: -1 }, { base: "BTC", price: 60000, pct: 1 }];
  const fx = ["XAUUSD", "EURUSD", "XAGUSD"];
  it("khớp đúng mã lên đầu, rồi khớp đầu mã; bỏ USDT người dùng gõ thừa", () => {
    expect(suggest("sol", { coins, fx }).map((x) => x.sym)).toEqual(["SOL", "SOLV"]);
    expect(suggest("solusdt", { coins, fx })[0].sym).toBe("SOL");
  });
  it("gõ XAU ra cả vàng Binance lẫn XAUUSD MT5; mã đang theo dõi được ưu tiên khi cùng mức", () => {
    const r = suggest("xau", { coins, fx, watched: new Set(["forex:XAUUSD"]) });
    expect(r.map((x) => `${x.v}:${x.sym}`)).toEqual(["coin:XAU", "forex:XAUUSD"]);
  });
  it("tìm theo tên tiếng Việt (Vàng → XAUUSD), ô trống không gợi ý", () => {
    expect(suggest("vang", { coins: [], fx }).map((x) => x.sym)).toEqual(["XAUUSD"]); // gõ không dấu vẫn ra
    expect(suggest("", { coins, fx })).toEqual([]);
    expect(nameOf("forex", "XAUUSD")).toMatch(/Vàng/);
  });
  it("gõ ETH không ra BTC / XAUT (chữ 'eth' nằm giữa tên 'Tether' không tính)", () => {
    const list = [...coins, { base: "XAUT", price: 3600, pct: 0 }, { base: "ETHFI", price: 0.4, pct: 0 }];
    const r = suggest("eth", { coins: list, fx: ["ETHUSD"] }).map((x) => x.sym);
    expect(r).not.toContain("BTC");
    expect(r).not.toContain("XAUT");
    expect(r).toEqual(expect.arrayContaining(["ETHFI", "ETHUSD"]));
    expect(suggest("gold", { coins: list, fx: [] }).map((x) => x.sym)).toEqual(["XAUT"]); // tìm theo đầu từ vẫn chạy
  });
  it("giá Forex: thay đổi theo giá mở nến ngày", () => {
    const q = fxQuote({ q: { XAUUSD: { bid: 2650, digits: 2, f: { "1d": [0, 2600, 2660, 2590, 2650, 1] } } } }, "XAUUSD");
    expect(q.chg).toBe(50);
    expect(q.pct).toBeCloseTo(1.923, 2);
    expect(q.high).toBe(2660);
    expect(fxQuote(null, "XAUUSD")).toBeNull();
  });
});
