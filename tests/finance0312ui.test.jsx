// 03/12 (sửa 07/12): giao diện Tài chính — Tài sản tự đồng bộ số dư quỹ cá nhân, sửa chỉ gửi trường đổi,
// thẻ đối chiếu TK chi tiêu, phiếu thu thiếu id không trùng key, Thụ động đang tải không cho bấm "Đã nhận". Dữ liệu GIẢ.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Suspense } from "react";
import { makeData } from "./fixture.js";

const H = vi.hoisted(() => ({ data: { accounts: [], txs: [], days: 120 }, pending: false }));
let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));
vi.mock("../src/lib/bank.js", async (orig) => {
  const m = await orig();
  return { ...m, loadBankCached: vi.fn(() => (H.pending ? new Promise(() => {}) : Promise.resolve(H.data))) };
});
afterEach(() => { cleanup(); DATA = makeData(); H.pending = false; H.data = { accounts: [], txs: [], days: 120 }; vi.restoreAllMocks(); });

async function mount(el) {
  await act(async () => { render(<MemoryRouter><Suspense fallback={<div>đang tải</div>}>{el}</Suspense></MemoryRouter>); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
}
const ACC = [
  { tail: "9001", name: "TK A", kind: "main", opening_balance: 12_345_678, opening_at: "2026-12-01T03:00:00.000Z" },
  { tail: "9002", name: "TK B", kind: "main", opening_balance: 2_000_000, opening_at: "2026-12-01T03:00:00.000Z" },
  { tail: "9003", name: "Quỹ nhóm", kind: "member", opening_balance: 9_000_000, opening_at: "2026-12-01T03:00:00.000Z" },
];

describe("Tài sản · tự đồng bộ số dư các quỹ cá nhân", () => {
  it("cộng mọi quỹ (Techcombank + MoMo + quỹ thành viên), gỡ khoản ngân hàng nhập tay cũ sau khi đã đọc quỹ", async () => {
    H.data = { accounts: [...ACC, { tail: "mm1", bank: "MOMO", name: "Tiết kiệm 2", kind: "group", opening_balance: 85_000_000, opening_at: "2026-12-01T03:00:00.000Z" }], txs: [], days: 120 };
    const snapAssets = vi.fn(), deleteAsset = vi.fn(), setToast = vi.fn();
    DATA = makeData({ isOwner: true, assets: [{ id: "a1", name: "Tiết kiệm cũ nhập tay", type: "bank", amount: 999_000_000 }, { id: "a2", name: "Tiền két", type: "cash", amount: 5_000_000 }], snapAssets, snapAssetDay: vi.fn(), deleteAsset, setToast });
    const A = (await import("../src/pages/Assets.jsx")).default;
    await mount(<A />);
    expect(screen.getByText("Quỹ cá nhân · tự đồng bộ")).toBeTruthy();
    expect(screen.getAllByText("Tiết kiệm 2").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/85\.000\.000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Quỹ nhóm").length).toBeGreaterThan(0); // quỹ thành viên cũng cộng
    expect(screen.queryByText("Tiết kiệm cũ nhập tay")).toBeNull(); // khoản ngân hàng nhập tay cũ không còn hiện / không cộng
    expect(deleteAsset).toHaveBeenCalledTimes(1);
    expect(deleteAsset).toHaveBeenCalledWith("a1"); // chỉ gỡ khoản loại ngân hàng, giữ Tiền két
    expect(setToast).toHaveBeenCalledWith(expect.objectContaining({ text: expect.stringContaining("Tiết kiệm cũ nhập tay") }));
    expect(screen.getAllByText(/113\.345\.678/).length).toBeGreaterThan(0); // 12.345.678 + 2.000.000 + 9.000.000 + 85.000.000 + 5.000.000 tiền két
  });
  it("chưa đọc được số dư quỹ → không ghi mốc tháng (tránh vết tụt giả)", async () => {
    H.pending = true;
    const snapAssets = vi.fn(), deleteAsset = vi.fn();
    DATA = makeData({ isOwner: true, assets: [{ id: "a1", name: "TK cũ", type: "bank", amount: 9_000_000 }, { id: "a2", name: "Tiền két", type: "cash", amount: 5_000_000 }], snapAssets, snapAssetDay: vi.fn(), deleteAsset });
    const A = (await import("../src/pages/Assets.jsx")).default;
    await mount(<A />);
    expect(screen.getByText(/Đang đọc số dư các quỹ/)).toBeTruthy();
    expect(snapAssets).not.toHaveBeenCalled();
    expect(deleteAsset).not.toHaveBeenCalled(); // chưa đọc được quỹ thì chưa gỡ khoản nhập tay cũ
  });
  it("sửa chỉ ghi chú → chỉ gửi trường ghi chú (không đè số tiền máy khác vừa sửa)", async () => {
    const updateAsset = vi.fn();
    DATA = makeData({ isOwner: true, assets: [{ id: "a1", name: "Vàng", type: "gold", amount: 50_000_000, note: "" }], updateAsset, snapAssets: vi.fn(), snapAssetDay: vi.fn() });
    const A = (await import("../src/pages/Assets.jsx")).default;
    await mount(<A />);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Sửa" })); });
    fireEvent.change(document.getElementById("asset-note"), { target: { value: "2 cây" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Lưu" })); });
    expect(updateAsset).toHaveBeenCalledWith("a1", { note: "2 cây" });
  });
  it("bấm Thêm khi thiếu tên → báo lỗi tại ô, không lưu", async () => {
    const addAsset = vi.fn();
    DATA = makeData({ isOwner: true, assets: [], addAsset, snapAssets: vi.fn() });
    const A = (await import("../src/pages/Assets.jsx")).default;
    await mount(<A />);
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Thêm khoản/ })[0]); });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: "Thêm" }).pop()); });
    expect(screen.getByText("Nhập tên khoản")).toBeTruthy();
    expect(addAsset).not.toHaveBeenCalled();
  });
});

describe("Đối soát · thẻ TK chi tiêu ↔ ngân hàng", () => {
  it("hiện app tính / số dư thật / lệch kèm ngày", async () => {
    H.data = { accounts: [{ tail: "9001", name: "TK A", kind: "main" }], days: 120, txs: [
      { id: 1, msg_id: "snap:9001:a", account_tail: "9001", amount: null, balance: 5_000_000, content: "Chốt số dư (ảnh)", sent_at: "2026-11-10T03:00:00.000Z" },
      { id: 2, msg_id: "tay:b", account_tail: "9001", amount: -200_000, balance: null, sent_at: "2026-11-11T03:00:00.000Z" },
      { id: 3, msg_id: "snap:9001:c", account_tail: "9001", amount: null, balance: 4_500_000, content: "Chốt số dư (ảnh)", sent_at: "2026-11-12T03:00:00.000Z" },
    ] };
    const { SpendBankCheck } = await import("../src/pages/FundRecon.jsx");
    await mount(<SpendBankCheck tail="9001" />);
    expect(screen.getByText("App tính")).toBeTruthy();
    expect(screen.getByText(/có tiền RA chưa ghi/)).toBeTruthy();
    expect(screen.getAllByText(/300\.000/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/4\.800\.000/).length).toBeGreaterThan(0);
  });
  it("chưa đặt TK chi tiêu → hướng dẫn, không đọc ngân hàng", async () => {
    const { SpendBankCheck } = await import("../src/pages/FundRecon.jsx");
    await mount(<SpendBankCheck tail={null} />);
    expect(screen.getByText(/Chưa chọn tài khoản chi tiêu/)).toBeTruthy();
  });
});

describe("Kế toán · phiếu thu thiếu id", () => {
  it("xổ tháng + Công nợ: không có cảnh báo trùng key", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
    DATA = makeData({ projects: [{ id: "p9", name: "Lương X", customerId: "c1", customerName: "Khách A", category: "Lương", installments: [
      { date: d, amount: 1_000_000, collected: 0 }, { date: d, amount: 2_000_000, collected: 500_000, payments: [{ date: d, amount: 250_000 }, { date: d, amount: 250_000 }] },
    ] }] });
    const K = (await import("../src/pages/Ketoan.jsx")).default;
    await mount(<K initialTab="report" />);
    for (const b of screen.getAllByText(/^(Tháng|Th) \d+\/\d{4}$/)) await act(async () => { fireEvent.click(b); });
    // 11/12: Công nợ là mục trong tab Thu nhập, khách còn nợ → mở sẵn
    expect(screen.getByRole("button", { name: /^Công nợ/ }).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getAllByText("Lương X").length).toBeGreaterThan(0);
    expect(err.mock.calls.some((c) => /same key|"key" prop/i.test(String(c[0])))).toBe(false);
  });
});

describe("Thụ động · đang đọc ngân hàng", () => {
  it("chưa có số ngân hàng → báo đang đọc, ẩn nút Đã nhận (tránh ghi trùng)", async () => {
    H.pending = true;
    DATA = makeData({ isOwner: true, passive: { sources: [{ id: "ps1", name: "Lãi gửi", every: "month", expected: 1_000_000, dueDay: 1, startMonth: "2026-01", active: true }], income: [], txMap: {}, goal: {} } });
    const P = (await import("../src/pages/Passive.jsx")).default;
    await mount(<P />);
    expect(screen.getByText(/Đang đọc tiền về từ ngân hàng/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Đã nhận" })).toBeNull();
  });
});
