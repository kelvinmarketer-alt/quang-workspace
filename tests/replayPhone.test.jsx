// 30/12: điện thoại xem lại nến — phủ cả màn hình, Mua/Bán ghim ở đáy (trước đó biểu đồ chỉ 45% và nút khuất dưới thanh tab)
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";

vi.mock("../src/components/CoinCharts.jsx", () => ({ CandleChart: () => <div data-testid="bieu-do" />, precisionOf: () => 2, px: (v) => String(v) }));
const ReplayTrainer = (await import("../src/components/ReplayTrainer.jsx")).default;

const all = Array.from({ length: 80 }, (_, i) => ({ time: 1_700_000_000 + i * 14400, open: 100 + i, high: 103 + i, low: 98 + i, close: 101 + i, volume: 10 }));
const saved = { id: "p1", all, idx: 50, start: 50, sym: "BTC", tf: "4h", market: "futures", balance: 1000, balance0: 1000, riskPct: 1, feePct: 0.04, trades: [], pos: null, pending: null };

afterEach(() => { cleanup(); localStorage.clear(); });

// mỗi bài dùng 1 mã: phiên đang tua được giữ trong bộ nhớ của component theo mã + khung
const open = (props, sym = "BTC") => {
  localStorage.setItem("qws_replay_cur", JSON.stringify({ ...saved, sym }));
  render(<ReplayTrainer sym={sym} tf="4h" market="futures" onExit={() => {}} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: /Tiếp tục phiên dở/ }));
};

describe("xem lại nến trên điện thoại", () => {
  it("phủ màn hình; bấm Mua hiện phiếu lệnh, vào lệnh xong có nút Đóng lệnh ở đáy", () => {
    open({ immersive: true });
    expect(screen.getByRole("dialog", { name: "Xem lại nến" })).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.queryByText("Khớp ngay")).toBeNull(); // phiếu lệnh chưa che biểu đồ
    fireEvent.click(screen.getByRole("button", { name: "Mua" }));
    fireEvent.click(screen.getByRole("button", { name: /^Vào lệnh Mua/ }));
    expect(screen.queryByText("Khớp ngay")).toBeNull(); // đặt xong thì tấm tự đóng
    fireEvent.click(screen.getByRole("button", { name: "Đóng lệnh" }));
    expect(screen.getByRole("button", { name: "Bán" })).toBeTruthy();
  });
  it("máy tính giữ bố cục cũ, không phủ màn hình", () => {
    open({}, "ETH");
    expect(screen.queryByRole("dialog", { name: "Xem lại nến" })).toBeNull();
    expect(screen.getByRole("button", { name: /Gợi ý 1,5 ATR/ })).toBeTruthy();
  });
});
