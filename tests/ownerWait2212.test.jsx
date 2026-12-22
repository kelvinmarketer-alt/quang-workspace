// 22/12: đang tải "ai là chủ" thì trang riêng của chủ phải chờ, không chớp "chưa có quyền" / "chưa có quỹ"
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

let DATA;
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));
afterEach(() => { cleanup(); localStorage.clear(); });

const pages = {
  "Thu chi": () => import("../src/pages/Funds.jsx"),
  "Quảng cáo": () => import("../src/pages/Ads.jsx"),
  "Báo cáo": () => import("../src/pages/Reports.jsx"),
  "Demo coin": () => import("../src/pages/CoinBot.jsx"),
};

describe("22/12 chờ biết ai là chủ", () => {
  for (const [name, load] of Object.entries(pages)) {
    it(`${name}: hiện vòng chờ, không hiện màn sai`, async () => {
      DATA = makeData({ isOwner: false, ownerId: null, ownerPending: true, perms: [] });
      const Page = (await load()).default;
      await act(async () => { render(<MemoryRouter><Page /></MemoryRouter>); });
      expect(screen.getByRole("status").textContent).toContain("Đang tải dữ liệu");
      expect(document.body.textContent).not.toMatch(/chưa được cấp quyền|chỉ dành cho chủ|Chưa có quỹ cá nhân|chưa tạo phiên/);
    }, 30000);
  }
  it("Tài sản: không nhảy sang tab Thu nhập trong lúc chờ", async () => {
    DATA = makeData({ isOwner: false, ownerId: null, ownerPending: true });
    const Ketoan = (await import("../src/pages/Ketoan.jsx")).default;
    await act(async () => { render(<MemoryRouter><Ketoan initialTab="assets" /></MemoryRouter>); });
    expect(screen.getByRole("status").textContent).toContain("Đang tải dữ liệu");
    expect(document.getElementById("cong-no")).toBeNull();
  }, 30000);
});

describe("22/12 phiếu thu gần đây", () => {
  it("khoản ĐÃ THU ghi 'đã thu ngày …', không ghi 'quá hạn'", async () => {
    const projects = [{ id: "p1", customerId: "c1", customerName: "Khách A", name: "Job A", status: "doing", installments: [{ id: "i1", date: "2026-01-05", amount: 1000000, collected: 1000000, payments: [{ id: "x", amount: 1000000, date: "2026-01-05" }] }] }];
    DATA = makeData({ projects, isOwner: false, ownerId: "o1", ownerPending: false, myEmail: "p@example.com" });
    localStorage.setItem("qws_dash_layout_p@example.com", JSON.stringify({ hidden: [], v: 2 })); // ô này mặc định ẩn → bật lên
    const Dashboard = (await import("../src/pages/Dashboard.jsx")).default;
    await act(async () => { render(<MemoryRouter><Dashboard /></MemoryRouter>); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
    const card = screen.getByText("Phiếu thu gần đây").closest(".card");
    expect(card.textContent).toContain("đã thu");
    expect(card.textContent).not.toContain("quá hạn");
  }, 30000);
});

describe("22/12 Tổng quan lúc chờ biết ai là chủ", () => {
  it("máy từng là của chủ → vẽ ngay giao diện chủ, số chưa có thì để chờ", async () => {
    DATA = makeData({ isOwner: false, ownerId: null, ownerPending: true, perms: [], myEmail: "chu@example.com" });
    localStorage.setItem("qws_dash_owner_chu@example.com", "1");
    const Dashboard = (await import("../src/pages/Dashboard.jsx")).default;
    await act(async () => { render(<MemoryRouter><Dashboard /></MemoryRouter>); });
    const text = document.body.textContent;
    expect(text).toContain("Cần chú ý");
    expect(text).toContain("Quảng cáo 30 ngày");
    expect(text).toContain("Đang lấy số các kênh…");
    expect(text).not.toContain("Top khách hàng");
    expect(text).not.toContain("Chưa có thương hiệu đang chạy");
  }, 30000);
});
