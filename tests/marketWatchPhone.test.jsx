// 03/12: điện thoại — hàng thẻ mã vuốt ngang + nút mở bảng giá đầy đủ (không còn khung cuộn lồng khó vuốt)
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
afterEach(cleanup);
import MarketWatch from "../src/components/market/MarketWatch.jsx";

const props = (onPick) => ({
  sel: { v: "coin", sym: "BTC" }, onPick, coinWatch: ["BTC", "ETH"], fxWatch: ["XAUUSD"], coinExtra: [], fxExtra: [], onRemove: () => {},
  coinQ: { BTC: { price: 100, chg: 1, pct: 1 }, ETH: { price: 10, chg: -1, pct: -2.5 } }, fxQ: { XAUUSD: { price: 3600, chg: -5, pct: -0.48, digits: 2 } },
  universe: [], fxList: [], canFx: true, feedOnline: true, onChoose: () => {},
});

describe("MarketWatch — điện thoại", () => {
  it("thẻ mã bấm chọn được, mã đang chọn được đánh dấu", () => {
    const onPick = vi.fn();
    const { container } = render(<MarketWatch {...props(onPick)} />);
    const strip = container.querySelector(".snap-x");
    const chips = strip.querySelectorAll("button");
    expect([...chips].map((b) => b.querySelector("b").textContent)).toEqual(["XAUUSD", "BTC", "ETH"]);
    expect(chips[1].getAttribute("aria-current")).toBe("true");
    expect(chips[2].textContent).toContain("-2,50%");
    fireEvent.click(chips[0]);
    expect(onPick).toHaveBeenCalledWith("forex", "XAUUSD");
  });
  it("bảng giá đầy đủ ẩn trên điện thoại cho tới khi bấm mở", () => {
    render(<MarketWatch {...props(() => {})} />);
    const btn = screen.getByRole("button", { name: "Xem bảng giá đầy đủ" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(btn);
    expect(screen.getByRole("button", { name: "Thu gọn bảng giá" }).getAttribute("aria-expanded")).toBe("true");
  });
});
