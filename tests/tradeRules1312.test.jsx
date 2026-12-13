// 13/12/2026 (sếp duyệt): popup lệnh hiện đủ luật vào · dời SL · chốt lời + trạng thái từng bước
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent } from "@testing-library/react";
import TradeRules, { entryChecks } from "../src/components/coinbot/TradeRules.jsx";

afterEach(cleanup);
const LV = { barAt: 1, lo: 89520, hi: 95000 };
const btc = { id: "b", coin: "BTC", tf: "4h", setup: "SW3", side: 1, entry: 91480, sl: 89667, curSl: 89667, tp: 92840, part: 0, partFrac: 0.2, fill: "mkt", why3: "phá vượt 0.61 ATR · volume 1.42× · trên EMA200 H4 · BTC trên EMA50 D1", entryAt: Date.now() - 5 * 14400000, exitAt: null, last: 92040 };

describe("13/12 Luật lệnh", () => {
  it("đọc tiêu chí vào từ why3 — B+ cần ≥ 0,5 ATR", () => {
    const c = entryChecks(btc);
    expect(c.filter((x) => x.ok).length).toBe(6);
    expect(entryChecks({ ...btc, why3: "phá vượt 0.42 ATR · volume 1.42× · trên EMA200 H4 · BTC trên EMA50 D1" })[1].ok).toBe(false);
    expect(entryChecks({ ...btc, why3: "theo lệnh Demo đang mở" })).toBe(null);
  });
  it("lệnh chưa chốt: SL gốc −1R, chờ +0,75R, mốc 20 nến chưa vượt SL → giữ", () => {
    render(<TradeRules t={btc} lv={LV} />);
    expect(screen.getByText("Chạm SL thì còn")).toBeTruthy();
    expect(screen.getByText("-1,00R")).toBeTruthy();
    expect(screen.getByText(/6\/6 đạt/)).toBeTruthy();
    expect(screen.getByText(/Chờ giá chạm 92.840/)).toBeTruthy();
    expect(screen.getByText(/chưa cao hơn cắt lỗ 89.667 nên giữ nguyên/)).toBeTruthy();
    expect(screen.queryByText(/Phá vượt ≥ 0,5/)).toBeNull(); // mục 1 thu gọn mặc định
    fireEvent.click(screen.getByText("xem số đo"));
    expect(screen.getByText(/Phá vượt ≥ 0,5/)).toBeTruthy();
  });
  it("đã chốt 20% + SL khoá lời: chạm SL vẫn lãi, chốt lời kế tiếp = theo SL", () => {
    render(<TradeRules t={{ ...btc, part: 0.75, be: true, curSl: 92000 }} lv={{ ...LV, lo: 92500 }} />);
    expect(screen.getByText("Theo SL")).toBeTruthy();
    expect(screen.getByText(/80% chạy theo cắt lỗ/)).toBeTruthy();
    expect(screen.getByText(/bot dời cắt lỗ tới mốc này/)).toBeTruthy();
    // 20% × 0,75R + 80% × (92000−91480)/1813 ≈ +0,38R
    expect(screen.getByText("+0,38R")).toBeTruthy();
  });
  it("lệnh đã đóng: hiện cắt lỗ cuối, giá đóng, kết quả", () => {
    render(<TradeRules t={{ ...btc, part: 0.75, be: true, curSl: 91480, exitAt: Date.now(), exit: 91480, reason: "Chốt 20% + hoà vốn", r: 0.13 }} />);
    expect(screen.getByText("Cắt lỗ cuối")).toBeTruthy();
    expect(screen.getByText("+0,13R")).toBeTruthy();
  });
});
