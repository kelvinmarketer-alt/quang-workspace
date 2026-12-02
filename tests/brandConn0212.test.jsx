// 02/12: Kết nối đo lường — tải danh sách kênh lỗi phải báo lỗi + Thử lại, không hiện nhầm "Chưa gắn kênh nào". Số liệu giả.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData(), DataProvider: ({ children }) => children }));
vi.mock("../src/lib/fnError.js", () => ({ invokeFn: vi.fn(async () => { throw new Error("Token hết hạn (mẫu)"); }), fnErrorMessage: async (e) => e?.message || "" }));
vi.mock("../src/lib/google.js", () => ({ listGoogleProps: vi.fn(async () => { throw new Error("mất mạng"); }) }));
vi.mock("../src/lib/fbPages.js", async (orig) => ({ ...(await orig()), listPages: vi.fn(async () => { throw new Error("mất mạng"); }) }));
afterEach(cleanup);

describe("BrandConnections: tải kênh lỗi", () => {
  it("báo lỗi + nút Thử lại thay vì 'Chưa gắn kênh nào'", async () => {
    const C = (await import("../src/components/BrandConnections.jsx")).default;
    await act(async () => { render(<MemoryRouter><C customer={{ id: "c1", name: "Thương hiệu A" }} /></MemoryRouter>); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
    expect(screen.queryByText("Chưa gắn kênh nào")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/Không tải được danh sách kênh.*Token hết hạn \(mẫu\)/);
    expect(screen.getByRole("button", { name: /Thử lại/ })).toBeTruthy();
  });
});
