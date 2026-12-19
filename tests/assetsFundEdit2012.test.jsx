// 20/12: trang Tài sản — sửa tên/số dư, ẩn quỹ ngay trong thẻ "Quỹ cá nhân" (trước chỉ sửa được ở tab Quỹ)
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
const saveAccount = vi.fn(async () => {}), saveBalanceSnapshot = vi.fn(async () => {});
vi.mock("../src/lib/bank.js", async (orig) => {
  const m = await orig();
  return {
    ...m,
    saveAccount: (...a) => saveAccount(...a),
    saveBalanceSnapshot: (...a) => saveBalanceSnapshot(...a),
    loadBankCached: async () => ({ accounts: [{ tail: "nh1", bank: "VIETTIN BANK", name: "Tiết kiệm Viettin", kind: "group", opening_balance: 100000000, opening_at: "2026-12-01T00:00:00Z", sort: 30 }], txs: [], listener: null }),
  };
});
vi.mock("../src/components/ConfirmDialog.jsx", async (orig) => ({ ...(await orig()), ask: vi.fn(async () => true) }));
afterEach(() => { cleanup(); DATA = makeData(); saveAccount.mockClear(); saveBalanceSnapshot.mockClear(); });

describe("Tài sản · sửa quỹ tiết kiệm tại chỗ", () => {
  it("bấm bút chì → đổi số dư → lưu mốc số dư mới; thùng rác → ẩn quỹ", async () => {
    DATA = makeData({ isOwner: true, assets: [], snapAssets: vi.fn() });
    const A = (await import("../src/pages/Assets.jsx")).default;
    await act(async () => { render(<MemoryRouter><A /></MemoryRouter>); });
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Sửa quỹ Tiết kiệm Viettin/ })); });
    const money = document.querySelector('input[placeholder="Số dư hiện tại"]');
    await act(async () => { fireEvent.change(money, { target: { value: "120000000" } }); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Lưu" })); });
    expect(saveBalanceSnapshot).toHaveBeenCalledWith("nh1", 120000000, expect.any(String), "sửa tay", {}, expect.objectContaining({ tail: "nh1" }));
    await act(async () => { fireEvent.click(await screen.findByRole("button", { name: /Ẩn quỹ Tiết kiệm Viettin/ })); });
    expect(saveAccount).toHaveBeenCalledWith("nh1", { hidden: true });
  });
});
