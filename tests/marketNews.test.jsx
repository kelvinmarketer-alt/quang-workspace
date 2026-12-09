// 09/12/2026: khung Tin tức · Lịch kinh tế trang Thị trường + dải "Sắp tới" + tóm tắt tin gửi AI
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";

const NOW = Date.now();
const TIN = { at: NOW, items: [
  { t: "Bitcoin ETF inflows hit record", url: "https://a.test/1", at: NOW - 20 * 60e3, src: "Cointelegraph", tags: ["BTC"] },
  { t: "Giá vàng lập đỉnh mới", url: "https://a.test/2", at: NOW - 3 * 36e5, src: "Vietstock", tags: ["XAU"] },
  { t: "Binance Will Delist ABC (ABC)", url: "https://a.test/3", at: NOW - 5 * 36e5, src: "Binance", hot: true, tags: ["ABC"] },
] };
const LICH = { at: NOW, items: [
  { t: "CPI m/m", cur: "USD", at: NOW + 2 * 36e5, impact: "cao", forecast: "0.3%", previous: "0.2%" },
  { t: "ECB Press Conference", cur: "EUR", at: NOW + 30 * 36e5, impact: "cao", forecast: "", previous: "" },
  { t: "Retail Sales", cur: "GBP", at: NOW + 5 * 36e5, impact: "vừa", forecast: "", previous: "" },
] };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.resetModules(); localStorage.clear(); });

async function setup() {
  vi.stubGlobal("fetch", vi.fn(async (u) => ({ ok: true, status: 200, json: async () => (String(u).includes("loai=lich") ? LICH : TIN) })));
  const mod = await import("../src/components/market/MarketNews.jsx");
  const feed = await import("../src/lib/newsFeed.js");
  return { ...mod, feed };
}
const settle = () => act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });

describe("Tin tức thị trường", () => {
  it("lọc tin theo mã đang xem, bấm 'Tất cả' hiện hết; link mở bài gốc tab mới", async () => {
    const { default: MarketNews } = await setup();
    render(<MarketNews v="coin" sym="BTC" />);
    await settle();
    expect(screen.getByText("Bitcoin ETF inflows hit record").closest("a").getAttribute("target")).toBe("_blank");
    expect(screen.queryByText("Giá vàng lập đỉnh mới")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Tất cả" }));
    expect(screen.getByText("Giá vàng lập đỉnh mới")).toBeTruthy();
    expect(screen.getByText("HUỶ NIÊM YẾT")).toBeTruthy();
  });
  it("tab Lịch kinh tế: XAUUSD chỉ hiện sự kiện USD, EURUSD hiện cả EUR; có đếm ngược sự kiện kế tiếp", async () => {
    const { default: MarketNews } = await setup();
    const { rerender } = render(<MarketNews v="forex" sym="XAUUSD" />);
    fireEvent.click(screen.getByRole("tab", { name: /Lịch kinh tế/ }));
    await settle();
    expect(screen.getByText("CPI m/m")).toBeTruthy();
    expect(screen.queryByText("ECB Press Conference")).toBeNull();
    expect(screen.getByText(/Dự báo 0.3%/)).toBeTruthy();
    expect(screen.getByText(/^Còn /)).toBeTruthy();
    rerender(<MarketNews v="forex" sym="EURUSD" />);
    expect(screen.getByText("ECB Press Conference")).toBeTruthy();
    expect(screen.queryByText("Retail Sales")).toBeNull();
  });
  it("dải 'Sắp tới' trên biểu đồ chỉ hiện tin ảnh hưởng cao trong 24 giờ", async () => {
    const { NextEvent } = await setup();
    render(<NextEvent v="coin" sym="BTC" />);
    await settle();
    expect(screen.getByRole("status").textContent).toMatch(/Sắp tới:.*CPI m\/m.*còn 2 giờ/);
  });
  it("máy chủ tin lỗi → báo lỗi rõ, không sập", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 502, json: async () => ({ items: [], err: "Không nguồn nào trả dữ liệu" }) })));
    const { default: MarketNews } = await import("../src/components/market/MarketNews.jsx");
    render(<MarketNews v="coin" sym="BTC" />);
    await settle();
    expect(screen.getByText(/Chưa tải được tin \(Không nguồn nào trả dữ liệu\)/)).toBeTruthy();
  });
  it("newsBrief cho AI: tiêu đề liên quan 24 giờ + sự kiện cao 48 giờ của đúng đồng tiền", async () => {
    const { feed } = await setup();
    await feed.loadFeed("tin"); await feed.loadFeed("lich");
    const b = feed.newsBrief("forex", "EURUSD");
    expect(b.events.map((e) => e.cur).sort()).toEqual(["EUR", "USD"]);
    expect(feed.newsBrief("coin", "BTC").headlines[0].t).toMatch(/Bitcoin/);
    expect(feed.symTags("forex", "XTIUSD")).toEqual(["OIL", "USD"]);
  });
});
