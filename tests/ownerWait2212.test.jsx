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
