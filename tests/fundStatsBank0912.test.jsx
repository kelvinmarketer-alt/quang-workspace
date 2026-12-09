// 09/12: thống kê chi tiêu theo danh mục gộp cả tiền ra ngân hàng (trước chỉ phiếu chi quỹ → biểu đồ trống). Dữ liệu GIẢ.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { makeData } from "./fixture.js";
import { vnToday } from "../src/lib/vnTime.js";

const H = vi.hoisted(() => ({ data: null, setCat: null }));
let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/bank.js", async (orig) => ({ ...(await orig()), loadBankCached: vi.fn(() => Promise.resolve(H.data)), setTxCat: (...a) => H.setCat(...a) }));
afterEach(() => { cleanup(); DATA = makeData(); localStorage.clear(); });

const day = vnToday();
const at = (h) => `${day}T0${h}:00:00+07:00`;
function bankData() {
  return {
    accounts: [{ tail: "2666", name: "TK thanh toán", kind: "main" }, { tail: "3333", name: "TK phụ", kind: "main" }, { tail: "9003", name: "Quỹ chung", kind: "member" }],
    txs: [
      { id: 1, account_tail: "2666", amount: -50_000, sent_at: at(1), content: "Cắt tóc", cat: "Chi Tiêu" },
      { id: 2, account_tail: "2666", amount: -450_000, sent_at: at(2), content: "Thanh toán đơn hàng INET", cat: "Hoá Đơn" },
      { id: 3, account_tail: "2666", amount: -70_000, sent_at: at(3), content: "Chuyển tiền", cat: null },
      { id: 4, account_tail: "2666", amount: -1_000_000, sent_at: at(4), content: "Chuyển sang TK phụ", cat: null }, // nội bộ
      { id: 5, account_tail: "3333", amount: 1_000_000, sent_at: at(4), content: "Nhận từ TK chính", cat: null },
      { id: 6, account_tail: "9003", amount: -200_000, sent_at: at(5), content: "Quỹ thành viên chi", cat: "Chi Tiêu" }, // không phải TK của sếp
      { id: 7, account_tail: "2666", amount: 300_000, sent_at: at(6), content: "Tiền vào", cat: null },
    ],
    days: 400, listener: null,
  };
}

async function mount() {
  const FundStats = (await import("../src/pages/FundStats.jsx")).default;
  await act(async () => { render(<FundStats />); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
}

describe("Chi tiêu theo danh mục · quỹ + ngân hàng", () => {
  it("không có phiếu chi quỹ nhưng có chi ngân hàng → vẫn có tổng, danh mục, nguồn; bỏ chuyển nội bộ + quỹ thành viên", async () => {
    H.data = bankData();
    DATA = makeData({ spendCats: [{ name: "Chi Tiêu", color: "rose" }, { name: "Hoá Đơn", color: "sky" }], settings: {} });
    await mount();
    expect(screen.queryByText(/chưa có khoản chi nào/i)).toBeNull();
    const txt = document.body.textContent;
    expect(txt).toMatch(/Chi theo danh mục/);
    expect(txt).toMatch(/Hoá Đơn/);
    expect(txt).toMatch(/Chưa phân loại/);
    expect(txt).toMatch(/570\.000/); // 50k + 450k + 70k (không tính 1 tr chuyển nội bộ, 200k quỹ thành viên, tiền vào)
    expect(txt).toMatch(/Chi theo nguồn tiền/);
  });
  it("bấm danh mục 'Chưa phân loại' → chọn danh mục cho giao dịch ngân hàng ngay tại đó", async () => {
    H.data = bankData();
    H.setCat = vi.fn(async () => {});
    DATA = makeData({ spendCats: [{ name: "Chi Tiêu", color: "rose" }, { name: "Hoá Đơn", color: "sky" }], settings: {} });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: /Chưa phân loại/ }));
    const sel = screen.getByRole("combobox", { name: "Danh mục chi" });
    await act(async () => { fireEvent.change(sel, { target: { value: "Chi Tiêu" } }); });
    expect(H.setCat).toHaveBeenCalledWith(3, "Chi Tiêu");
    expect(screen.queryByRole("button", { name: /Chưa phân loại/ })).toBeNull();
  });
});
