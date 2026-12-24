// 24/12: gõ sai địa chỉ không được trắng trang · số 0 không mang dấu +
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";
import { fmtUsdSigned } from "../src/lib/format.js";

const DATA = makeData({ isOwner: true, ownerId: "u1" });
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));
vi.mock("../src/components/Layout.jsx", () => ({ default: ({ children }) => <main>{children}</main> }));
vi.mock("../src/components/TaskWatch.jsx", () => ({ default: () => null }));
vi.mock("../src/lib/routes.js", async (orig) => ({ ...(await orig()), warmAllPages: () => {}, useHoverPrefetch: () => {} }));
afterEach(cleanup);

describe("24/12 trang không tồn tại", () => {
  it("địa chỉ lạ: có lời báo và nút về trang chính", async () => {
    const App = (await import("../src/App.jsx")).default;
    await act(async () => { render(<MemoryRouter initialEntries={["/thu-chi"]}><App /></MemoryRouter>); });
    expect(screen.getByText("Không có trang này")).toBeTruthy();
    expect(screen.getByText("Về trang chính").getAttribute("href")).toMatch(/^\//);
  }, 30000);
  it("số tiền bằng 0 không có dấu", () => {
    expect(fmtUsdSigned(0)).toBe("$0,00");
    expect(fmtUsdSigned(-0.001)).toBe("$0,00");
    expect(fmtUsdSigned(1.5)).toBe("+$1,50");
    expect(fmtUsdSigned(-7.55)).toBe("-$7,55");
  });
});
