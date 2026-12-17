import { describe, it, expect, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import DepositCheck from "../src/components/coinbot/DepositCheck.jsx";

const px = (a) => ({ BTC: 50000, ETH: 2000 }[a]);
const tot = { spot: 1500, earn: 0, fut: 265, fund: 100, binance: 1865, upnl: -900, realized: 10 };
const bn = {
  deposited: { p2pItems: [{ id: "a", t: "BUY", vnd: 1e6, date: 1790000000000 }] },
  extra: {
    funding: { error: null, assets: [{ asset: "USDT", qty: 100 }] },
    deposits: { error: null, items: [{ asset: "USDT", amount: 500, time: 1, internal: false }, { asset: "BTC", amount: 0.01, time: 2, internal: false }] },
    withdrawals: { error: null, items: [{ asset: "USDT", amount: 100, fee: 1, time: 3 }] },
    cardBuys: { error: null, items: [] },
  },
};

describe("Đối chiếu tiền nạp ↔ tài sản", () => {
  afterEach(cleanup);
  it("cộng VND + nạp on-chain − rút, so với tài sản có Funding", () => {
    // vốn: 26.000.000đ / 26.000 = 1000$ + nạp 500 + 0,01 BTC×50000=500 − rút 101 = 1899$ ; tài sản 1865 → chênh −34$
    render(<DepositCheck bn={bn} tot={tot} vnd={26000} depVnd={26000000} px={px} fundVal={100} />);
    const head = screen.getByRole("button", { name: /Đối chiếu tiền nạp/ });
    expect(head.textContent).toMatch(/chênh/);
    fireEvent.click(head);
    expect(screen.getByText("Tổng vốn bỏ vào").nextSibling.textContent).toMatch(/1\.899/);
    expect(screen.getByText("Funding")).toBeTruthy();
    expect(screen.getByText("Tài sản − vốn bỏ vào").nextSibling.textContent).toMatch(/34/);
  });
  it("có 'tính từ ngày' → nạp/rút on-chain cũ hơn mốc bị loại", () => {
    // mốc = time 3 → chỉ còn lần rút 100+1 : vốn = 1000 − 101 = 899$
    render(<DepositCheck bn={bn} tot={tot} vnd={26000} depVnd={26000000} px={px} fundVal={100} fromTs={3} />);
    fireEvent.click(screen.getByRole("button", { name: /Đối chiếu tiền nạp/ }));
    expect(screen.getByText("Tổng vốn bỏ vào").nextSibling.textContent).toMatch(/899/);
  });
  it("hàm phụ lỗi → báo rõ, không văng", () => {
    render(<DepositCheck bn={{ deposited: {}, extra: null, extraError: "Invalid API-key" }} tot={tot} vnd={26000} depVnd={26000000} px={px} fundVal={0} />);
    fireEvent.click(screen.getByRole("button", { name: /Đối chiếu tiền nạp/ }));
    expect(screen.getByText(/Chưa đọc được Funding/)).toBeTruthy();
  });
});
