// 07/12: quỹ MoMo là quỹ cá nhân (sếp là chủ quỹ) — hiện thành nhóm riêng, thêm bằng popup, cộng vào tổng; quỹ thành viên không cộng. Dữ liệu GIẢ.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

const H = vi.hoisted(() => ({ data: null, save: null }));
let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/bank.js", async (orig) => {
  const m = await orig();
  return { ...m, loadBankCached: vi.fn(() => Promise.resolve(H.data)), saveBalanceSnapshot: (...a) => H.save(...a) };
});
afterEach(() => { cleanup(); DATA = makeData(); vi.restoreAllMocks(); });

const base = () => ({
  accounts: [
    { tail: "9001", bank: "TCB", name: "TK A", kind: "main", opening_balance: 1_000_000, opening_at: "2026-12-01T03:00:00.000Z", sort: 1 },
    { tail: "mm1", bank: "MOMO", name: "Tiết kiệm 2", kind: "group", opening_balance: 85_329_739, opening_at: "2026-12-07T03:00:00.000Z", sort: 30 },
    { tail: "9003", bank: "TCB", name: "Quỹ chung", kind: "member", opening_balance: 9_000_000, opening_at: "2026-12-01T03:00:00.000Z", sort: 20 },
  ],
  txs: [], days: 120, listener: null,
});

async function mount() {
  const BankAccounts = (await import("../src/components/funds/BankAccounts.jsx")).default;
  await act(async () => { render(<MemoryRouter><BankAccounts cats={[]} setToast={vi.fn()} settings={{}} /></MemoryRouter>); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
}

describe("Quỹ MoMo trong Quỹ cá nhân", () => {
  it("hiện nhóm 'Quỹ MoMo' riêng, nhãn MoMo (không có ••), tổng gồm cả MoMo và quỹ thành viên", async () => {
    H.data = base();
    await mount();
    expect(screen.getByText("Quỹ MoMo (sếp là chủ quỹ)")).toBeTruthy();
    expect(screen.getByText("Tiết kiệm 2")).toBeTruthy();
    expect(screen.getByText("MoMo")).toBeTruthy();
    expect(screen.queryByText(/••mm1/)).toBeNull();
    expect(screen.getAllByText(/95\.329\.739/).length).toBeGreaterThan(0); // 1.000.000 + 85.329.739 + 9.000.000
    expect(screen.getByText(/trong đó MoMo/)).toBeTruthy();
  });
  it("Thêm quỹ MoMo: bắt buộc tên + số dư; lưu với bank = MOMO, tail mm2, kind group", async () => {
    H.data = base();
    H.save = vi.fn(() => Promise.resolve());
    await mount();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Thêm quỹ MoMo/ })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Thêm quỹ" })); });
    expect(screen.getByText("Nhập tên quỹ")).toBeTruthy();
    expect(H.save).not.toHaveBeenCalled();
    fireEvent.change(document.getElementById("momo-name"), { target: { value: "Tiết kiệm 3" } });
    await act(async () => { fireEvent.change(document.querySelector('input[placeholder="85.329.739"]'), { target: { value: "0" } }); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Thêm quỹ" })); });
    expect(H.save).toHaveBeenCalledTimes(1);
    const [tail, bal, , how, extra, cur] = H.save.mock.calls[0];
    expect(tail).toBe("mm2"); expect(bal).toBe(0); expect(how).toBe("nhập tay"); expect(cur).toBeNull();
    expect(extra).toMatchObject({ bank: "MOMO", name: "Tiết kiệm 3", kind: "group" });
  });
});
