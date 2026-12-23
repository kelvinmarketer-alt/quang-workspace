// 11/12: trang Quỹ mới của chủ — Quỹ công ty = TPBank, "Cần anh gán", gán job ghi xuống, dọn dữ liệu cũ, sửa/xoá mọi quỹ
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, act, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));
const now = new Date().toISOString();
const BANK = {
  accounts: [{ tail: "8888", bank: "TPB", name: "TPBank", kind: "main" }, { tail: "2666", bank: "TCB", name: "Techcombank cũ", kind: "main", opening_balance: 1000, opening_at: now }],
  txs: [
    { id: 1, msg_id: "sepay:1", bank: "TPB", account_tail: "8888", amount: 3000000, balance: 13000000, content: "KHACH LA CHUYEN TIEN", sent_at: now },
    { id: 2, msg_id: "sepay:2", bank: "TPB", account_tail: "8888", amount: -200000, balance: 10000000, content: "THANH TOAN QR", sent_at: now },
  ],
};
const setTxCat = vi.fn(async () => {});
const setTxNote = vi.fn(async () => {});
const setTxCatMany = vi.fn(async () => {});
const clearBankExcept = vi.fn(async () => {});
const deleteAccount = vi.fn(async () => {});
vi.mock("../src/lib/bank.js", async (orig) => ({ ...(await orig()), loadBankCached: vi.fn(async () => BANK), setTxCat: (...a) => setTxCat(...a), setTxNote: (...a) => setTxNote(...a), setTxCatMany: (...a) => setTxCatMany(...a), clearBankExcept: (...a) => clearBankExcept(...a), deleteAccount: (...a) => deleteAccount(...a) }));
vi.mock("../src/components/ConfirmDialog.jsx", async (orig) => ({ ...(await orig()), ask: vi.fn(async () => true) }));
afterEach(() => { cleanup(); localStorage.clear(); DATA = makeData(); vi.clearAllMocks(); });

// 22/12: mỗi giao dịch 1 dòng — bấm dòng (theo nội dung) mới mở ghi chú / loại chi
const open = async (text) => { await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: new RegExp(text) })[0]); }); };
// 23/12: khối "Tài khoản & quỹ khác" gập 1 dòng — bấm mới xổ danh sách
const openAccounts = async () => { await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Tài khoản & quỹ khác/ })); }); };
async function mount() {
  const { default: CompanyCash } = await import("../src/components/funds/CompanyCash.jsx");
  await act(async () => { render(<MemoryRouter><CompanyCash /></MemoryRouter>); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 20)); });
}

describe("Trang Quỹ mới (chủ)", () => {
  it("hiện số dư TPBank, thu/chi tháng, 2 khoản cần gán; gán job → ghi cat job:<id>", async () => {
    const clearFundsAll = vi.fn();
    DATA = makeData({ clearFundsAll, funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [], fundSchedules: [] });
    await mount();
    await openAccounts();
    expect(screen.getAllByText("Quỹ công ty").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/^1[03]\.000\.000/).length).toBeGreaterThan(0); // số dư theo ngân hàng
    expect(screen.getAllByText(/Cần anh gán · 2 khoản/).length).toBe(1);
    const p = DATA.projects[0];
    expect(screen.queryByLabelText("Gán khoản thu vào job")).toBeNull(); // chưa bấm thì chỉ 1 dòng
    await open("KHACH LA CHUYEN TIEN");
    const sel = screen.getAllByLabelText("Gán khoản thu vào job")[0];
    await act(async () => { fireEvent.change(sel, { target: { value: `job:${p.id}` } }); });
    expect(setTxCat).toHaveBeenCalledWith(1, `job:${p.id}`);
  });
  it("khoản chi có ô ghi chú ngắn ngay trên dòng: gõ rồi ra ngoài là lưu (15/12)", async () => {
    DATA = makeData({ funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [], fundSchedules: [] });
    await mount();
    await open("THANH TOAN QR");
    const box = screen.getAllByLabelText("Ghi chú khoản chi")[0]; // khoản chi 200.000 đang chờ gán
    await act(async () => { fireEvent.change(box, { target: { value: "  Ăn trưa khách  " } }); fireEvent.blur(box); });
    expect(setTxNote).toHaveBeenCalledWith(2, "Ăn trưa khách");
    await act(async () => { fireEvent.blur(box); }); // không đổi thì không ghi lại
    expect(setTxNote).toHaveBeenCalledTimes(1);
  });
  it("biểu đồ Chi theo loại có bộ lọc: 'Chạy Ads cho khách' mặc định không tính, bấm chip để tính lại (16/12)", async () => {
    localStorage.removeItem("qws.chiAn");
    BANK.txs.push({ id: 3, msg_id: "sepay:3", bank: "TPB", account_tail: "8888", amount: -5000000, balance: 5000000, content: "GIAO DICH THE GOOGLE ADS", sent_at: now, cat: "Chạy Ads cho khách" });
    try {
      DATA = makeData({ funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [], fundSchedules: [] });
      await mount();
      const grp = screen.getByRole("group", { name: /Lọc loại chi/ });
      const chip = within(grp).getByRole("button", { name: /Chạy Ads cho khách/ });
      expect(chip.getAttribute("aria-pressed")).toBe("false");
      expect(screen.getByText("Tổng chi (đã lọc)")).toBeTruthy();
      expect(screen.getByText(/Không tính: Chạy Ads cho khách/)).toBeTruthy();
      expect(screen.queryByText(/Khách còn nợ/)).toBeNull(); // chữ giải thích cất sau nút ⓘ
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Cách tính thu, chi" })); });
      expect(screen.getByText(/Chi tiêu thật .* không tính Chạy Ads cho khách/)).toBeTruthy();
      await act(async () => { fireEvent.click(chip); });
      expect(chip.getAttribute("aria-pressed")).toBe("true");
      expect(screen.queryByText("Tổng chi (đã lọc)")).toBeNull();
    } finally { BANK.txs.pop(); localStorage.removeItem("qws.chiAn"); }
  });
  it("có bản chụp lần trước thì vẽ số dư NGAY, không chờ mạng (16/12)", async () => {
    const { saveBankSnap } = await import("../src/lib/bank.js");
    saveBankSnap("u1", { ...BANK, days: 120 });
    const { loadBankCached } = await import("../src/lib/bank.js");
    let release; loadBankCached.mockImplementationOnce(() => new Promise((ok) => { release = () => ok(BANK); }));
    DATA = makeData({ funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [], fundSchedules: [] });
    const { default: CompanyCash } = await import("../src/components/funds/CompanyCash.jsx");
    await act(async () => { render(<MemoryRouter><CompanyCash /></MemoryRouter>); });
    expect(screen.queryByText(/Đang tải quỹ công ty/)).toBeNull(); // mạng chưa trả mà số đã hiện
    expect(screen.getAllByText(/Cần anh gán/).length).toBeGreaterThan(0);
    await act(async () => { release(); });
  });
  it("khoản chi chờ gán có nút gán nhanh 1 chạm theo loại hay dùng (16/12)", async () => {
    DATA = makeData({ funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [], fundSchedules: [], spendCats: [{ id: "c1", name: "Ăn uống" }, { id: "c2", name: "Tools" }] });
    await mount();
    await open("THANH TOAN QR");
    const chip = screen.getAllByRole("button", { name: "Ăn uống" })[0];
    await act(async () => { fireEvent.click(chip); });
    expect(setTxCat).toHaveBeenCalledWith(2, "Ăn uống");
  });
  it("dọn dữ liệu cũ: xoá TK ngân hàng trừ TPBank + xoá quỹ trong app", async () => {
    const clearFundsAll = vi.fn();
    DATA = makeData({ clearFundsAll, funds: [{ id: "fund-company", name: "Quỹ công ty", role: "company" }], fundTx: [{ id: "t" }], fundSchedules: [] });
    await mount();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Xoá hết dữ liệu cũ/ })); });
    expect(clearBankExcept).toHaveBeenCalledWith("8888");
    expect(clearFundsAll).toHaveBeenCalledTimes(1);
  });
  it("đã dọn rồi thì không hiện nút; mọi quỹ có nút Sửa + Xoá", async () => {
    DATA = makeData({ settings: { fundResetAt: now }, funds: [], fundTx: [], fundSchedules: [] });
    await mount();
    expect(screen.queryByRole("button", { name: /Xoá hết dữ liệu cũ/ })).toBeNull();
    expect(screen.queryByLabelText("Sửa Techcombank cũ")).toBeNull(); // đang gập
    await openAccounts();
    expect(screen.getByLabelText("Sửa Techcombank cũ")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByLabelText("Xoá Techcombank cũ")); });
    expect(deleteAccount).toHaveBeenCalledWith("2666");
    expect(screen.getByLabelText("Xoá TPBank")).toBeTruthy();
  });
});

describe("22/12 gán nhiều khoản một lượt", () => {
  it("Chọn nhiều → chọn tất cả khoản chi → chọn loại → ghi 1 lệnh cho cả loạt, khoản thu giữ nguyên", async () => {
    BANK.txs.push({ id: 3, msg_id: "sepay:3", bank: "TPB", account_tail: "8888", amount: -150000, balance: 9850000, content: "QUANG chuyen tien", sent_at: now });
    try {
      DATA = makeData({ spendCats: [{ id: "c1", name: "Ăn uống" }] });
      await mount();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Chọn nhiều" })); });
      const apply = () => screen.getByRole("button", { name: /^Xếp \d+ khoản$/ });
      expect(apply().disabled).toBe(true);
      await act(async () => { fireEvent.click(screen.getByLabelText(/Chọn tất cả 2 khoản chi/)); });
      expect(apply().disabled).toBe(true); // chưa chọn loại
      await act(async () => { fireEvent.change(screen.getByLabelText("Loại chi cho các khoản đã chọn"), { target: { value: "Ăn uống" } }); });
      await act(async () => { fireEvent.click(apply()); });
      expect(setTxCatMany).toHaveBeenCalledTimes(1);
      expect([...setTxCatMany.mock.calls[0][0]].sort()).toEqual([2, 3]);
      expect(setTxCatMany.mock.calls[0][1]).toBe("Ăn uống");
      expect(screen.getByText(/Cần anh gán · 1 khoản/)).toBeTruthy();
      expect(screen.queryByRole("button", { name: "Chọn nhiều" })).toBeNull();
    } finally { BANK.txs.pop(); }
  });
});

describe("22/12 tiền về chưa ghi đợt", () => {
  const job = { id: "pX", customerId: "cX", customerName: "Khách Thử", name: "Ads thử", status: "doing", installments: [] };
  const tx = { id: 9, msg_id: "sepay:9", bank: "TPB", account_tail: "8888", amount: 4200000, balance: 1, content: "CK KHACH THU", sent_at: now, cat: "job:pX" };
  it("job có tiền về mà tháng chưa có đợt → báo; bấm Tạo đợt → xác nhận → ghi đợt đã nhận đủ", async () => {
    BANK.txs.push(tx);
    try {
      const addInstallment = vi.fn();
      DATA = makeData({ projects: [job], addInstallment });
      await mount();
      expect(screen.getByText(/Tiền về chưa ghi đợt · 1 job/)).toBeTruthy();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tạo đợt" })); });
      expect(addInstallment).not.toHaveBeenCalled(); // mới mở hộp xác nhận
      const dlg = screen.getByRole("dialog", { name: "Tạo đợt từ tiền đã về" });
      await act(async () => { fireEvent.click(within(dlg).getByRole("button", { name: "Tạo đợt" })); });
      expect(addInstallment).toHaveBeenCalledTimes(1);
      expect(addInstallment.mock.calls[0][0]).toBe("pX");
      expect(addInstallment.mock.calls[0][1]).toMatchObject({ amount: 4200000, collected: 4200000 });
    } finally { BANK.txs.pop(); }
  });
  it("Bỏ qua → nhớ theo job + tháng", async () => {
    BANK.txs.push(tx);
    try {
      const setSettings = vi.fn();
      DATA = makeData({ projects: [job], setSettings, settings: {} });
      await mount();
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: /^Bỏ qua Khách Thử/ })); });
      expect(Object.keys(setSettings.mock.calls[0][0].noInstallment)[0]).toMatch(/^pX:\d{4}-\d{2}$/);
    } finally { BANK.txs.pop(); }
  });
});
