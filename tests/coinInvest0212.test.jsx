// 02/12: tab Đầu tư — biểu đồ phân bổ SVG (không recharts) + lấy giá lỗi thì hiện "Thử lại" thay vì tải mãi. Số liệu giả.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { makeData } from "./fixture.js";

let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); DATA = makeData(); });

describe("Donut SVG", () => {
  it("vẽ 1 lát mỗi mục, chạm lát → giữa vòng hiện tên + %", async () => {
    const Donut = (await import("../src/components/Donut.jsx")).default;
    const slices = [{ name: "AAA", value: 75, color: "#2a78d6" }, { name: "BBB", value: 25, color: "#eb6834" }];
    const { container } = render(<div style={{ width: 120, height: 120 }}><Donut slices={slices} total={100} center={<span>Tổng mẫu</span>} /></div>);
    expect(container.querySelectorAll("path").length).toBe(2);
    expect(screen.getByRole("img").getAttribute("aria-label")).toMatch(/AAA 75\.0%.*BBB 25\.0%/);
    expect(screen.getByText("Tổng mẫu")).toBeTruthy();
    fireEvent.click(container.querySelectorAll("path")[1]);
    expect(screen.getByText("BBB")).toBeTruthy();
    expect(screen.getByText("25.0%")).toBeTruthy();
  });
  it("1 mục → vòng tròn đầy đủ", async () => {
    const Donut = (await import("../src/components/Donut.jsx")).default;
    const { container } = render(<Donut slices={[{ name: "AAA", value: 5, color: "#000" }]} total={5} />);
    expect(container.querySelectorAll("circle").length).toBe(1);
  });
});

describe("CoinInvest: lấy giá lỗi", () => {
  it("mất mạng khi lấy giá → báo lỗi + nút Thử lại (gọi lại được)", async () => {
    const fetch = vi.fn(async () => { throw new Error("offline"); });
    vi.stubGlobal("fetch", fetch);
    DATA = makeData({ isOwner: false, perms: ["coin"], coins: [{ id: "co1", symbol: "AAA", qty: 1, buyPrice: 10 }] });
    const C = (await import("../src/pages/CoinInvest.jsx")).default;
    await act(async () => { render(<C active />); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
    const btn = screen.getByRole("button", { name: /Thử lại/ });
    expect(screen.getByRole("alert").textContent).toMatch(/Không lấy được giá/);
    const n = fetch.mock.calls.length;
    await act(async () => { fireEvent.click(btn); await new Promise((ok) => setTimeout(ok, 20)); });
    expect(fetch.mock.calls.length).toBeGreaterThan(n);
  });
});
