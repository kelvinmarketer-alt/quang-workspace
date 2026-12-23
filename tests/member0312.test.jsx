// 03/12: thành viên (không phải chủ) — menu / trang / ô tìm kiếm / chuông chỉ hiện đúng phần được cấp; trang chỉ chủ (tiền, coin, sức khoẻ,
// kho tài khoản) không vào được; dữ liệu tải dở (mảng undefined) không làm trang văng lỗi. Dữ liệu là MẪU, không phải số thật.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { Suspense } from "react";
import { makeData } from "./fixture.js";

let OVER = {};
vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData(OVER), DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "m1", email: "nhanvien@example.com" }, signOut: async () => {}, changePassword: async () => ({}) }), AuthProvider: ({ children }) => children }));
afterEach(() => { cleanup(); OVER = {}; localStorage.clear(); });

const member = (perms, extra = {}) => ({ isOwner: false, ownerId: "u1", myEmail: "nhanvien@example.com", perms, canEdit: () => false, ...extra });
// Dữ liệu tải dở: các mảng chưa có (undefined) — trước đây vài trang/khung gọi .filter / .length thẳng
const PARTIAL = { tasks: undefined, family: undefined, customerList: undefined, projects: undefined, resources: undefined, expenses: undefined, members: undefined, vault: undefined, settings: undefined };

let where = "";
function Probe() { where = useLocation().pathname; return null; }
const wait = (ms = 40) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });

async function mountApp(path) {
  const App = (await import("../src/App.jsx")).default;
  const errs = vi.spyOn(console, "error").mockImplementation(() => {});
  await act(async () => { render(<MemoryRouter initialEntries={[path]}><Suspense fallback={null}><App /></Suspense><Probe /></MemoryRouter>); });
  await wait(80);
  return errs;
}
const crashed = () => !!screen.queryByText(/Trang này gặp lỗi/);
const sideLinks = () => [...document.querySelectorAll("aside a, nav a")].map((a) => a.getAttribute("href"));

describe("menu + chuông của thành viên", () => {
  it("chỉ có quyền Khách & Dự án: menu không có Tổng quan / Báo cáo / Kế toán / Coin / Công việc / Tài khoản / Sức khoẻ", async () => {
    OVER = member(["customers"]);
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter initialEntries={["/khach-hang"]}><Suspense fallback={null}><Layout><div>nội dung</div></Layout></Suspense></MemoryRouter>); });
    await wait();
    const links = sideLinks();
    expect(links).toContain("/khach-hang");
    expect(links).toContain("/cai-dat");
    for (const h of ["/", "/bao-cao", "/ke-toan", "/coin", "/thi-truong", "/cong-viec", "/tai-khoan", "/suc-khoe", "/an-gi", "/tai-nguyen"]) expect(links, h).not.toContain(h);
  });

  it("không có quyền Công việc: chuông không hiện việc quá hạn / hôm nay (bấm vào sẽ bị chặn), không có số đỏ", async () => {
    OVER = member(["customers"]); // dữ liệu mẫu có 1 việc hôm nay + 1 việc trễ
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter><Layout><div /></Layout></MemoryRouter>); });
    const bell = screen.getByRole("button", { name: /^Thông báo/ });
    expect(bell.getAttribute("aria-label")).toBe("Thông báo");
    fireEvent.click(bell);
    expect(screen.queryByText(/Nhắc nhở · 7 ngày tới/)).toBeNull();
    expect(screen.queryByText(/việc quá hạn|Gửi báo cáo/)).toBeNull();
    expect(screen.getByText("Không có thông báo mới.")).toBeTruthy();
    // Esc đóng chuông, focus về nút chuông
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("Không có thông báo mới.")).toBeNull();
    expect(document.activeElement).toBe(bell);
  });

  it("có quyền Công việc: chuông có số + nhãn đọc được số việc", async () => {
    OVER = member(["tasks"]);
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter><Layout><div /></Layout></MemoryRouter>); });
    const bell = screen.getByRole("button", { name: /^Thông báo/ });
    expect(bell.getAttribute("aria-label")).toMatch(/Thông báo · 2 việc cần xem/);
  });

  it("dữ liệu tải dở (tasks/family undefined): khung app vẫn hiện, không văng lỗi", async () => {
    OVER = member(["tasks", "customers"], PARTIAL);
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter><Layout><div>nội dung</div></Layout></MemoryRouter>); });
    fireEvent.click(screen.getByRole("button", { name: /^Thông báo/ }));
    // 18/12: lễ trong 7 ngày tới (Giáng sinh) cũng hiện trong danh sách → không cố định "Không có nhắc nhở."; chỉ cần bảng nhắc mở được, không văng lỗi
    expect(screen.getByText("Nhắc nhở · 7 ngày tới")).toBeTruthy();
  });

  it("thanh dưới (điện thoại) lấp chỗ trống bằng mục được phép, không có Cài đặt", async () => {
    OVER = member(["customers", "resources", "tasks"]);
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter><Layout><div /></Layout></MemoryRouter>); });
    const bar = document.querySelector('nav[aria-label="Menu nhanh"]');
    const hrefs = [...bar.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(hrefs).toContain("/khach-hang");
    expect(hrefs.length).toBeGreaterThanOrEqual(2); // trước: chỉ còn 1 nút "Khách"
    expect(hrefs).not.toContain("/cai-dat");
    expect(hrefs).not.toContain("/ke-toan");
  });

  it("avatar hiện chữ đầu email người đang đăng nhập (không phải chữ Q của chủ)", async () => {
    OVER = member(["customers"]);
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter><Layout><div /></Layout></MemoryRouter>); });
    expect(screen.getByLabelText("Đang đăng nhập: nhanvien@example.com").textContent).toBe("n");
  });
});

describe("chặn trang theo quyền (App)", () => {
  it("không có quyền Tổng quan: /bao-cao chuyển về trang được phép đầu tiên", async () => {
    OVER = member(["customers"]);
    const errs = await mountApp("/bao-cao");
    await waitFor(() => expect(where).toBe("/khach-hang"));
    expect(crashed()).toBe(false);
    errs.mockRestore();
  });
  it("có Tổng quan nhưng không phải chủ: Trung tâm báo cáo báo chỉ dành cho chủ", async () => {
    OVER = member(["dashboard"]);
    const errs = await mountApp("/bao-cao");
    expect(await screen.findByText(/chỉ dành cho chủ workspace/, {}, { timeout: 4000 })).toBeTruthy();
    errs.mockRestore();
  });
  for (const path of ["/suc-khoe", "/an-gi", "/ke-toan", "/chi-phi", "/tai-san", "/quy", "/coin", "/thi-truong"]) {
    it(`trang tiền / coin / sức khoẻ ${path} không vào được`, async () => {
      OVER = member(["customers", "tasks"]);
      const errs = await mountApp(path);
      await waitFor(() => expect(where).toBe("/khach-hang"));
      errs.mockRestore();
    });
  }
  it("/tai-khoan (kho tài khoản & thẻ): thành viên chỉ thấy thông báo chặn", async () => {
    OVER = member(["customers"], { vault: [{ id: "v1", title: "Ngân hàng mẫu", type: "bank" }] });
    const errs = await mountApp("/tai-khoan");
    expect(await screen.findByText(/Chỉ chủ workspace mới xem được/, {}, { timeout: 4000 })).toBeTruthy();
    expect(screen.queryByText("Ngân hàng mẫu")).toBeNull();
    errs.mockRestore();
  });
  it("không quyền gì: về Cài đặt; Cài đặt không hiện số Khách / Công việc", async () => {
    OVER = member([]);
    const errs = await mountApp("/");
    await waitFor(() => expect(where).toBe("/cai-dat"));
    await screen.findByText("Đổi mật khẩu", {}, { timeout: 4000 });
    expect(screen.queryByText("Khách hàng")).toBeNull();
    expect(screen.queryByText("Công việc")).toBeNull();
    expect(screen.queryByRole("tab", { name: /Phân quyền/ })).toBeNull(); // mục chỉ chủ
    errs.mockRestore();
  });
});

describe("dữ liệu tải dở không làm văng trang (thành viên đủ quyền kinh doanh)", () => {
  const PERMS = ["dashboard", "customers", "resources", "tasks"];
  for (const [path, text] of [["/", null], ["/khach-hang", null], ["/cong-viec", null], ["/lich", null], ["/tai-nguyen", null], ["/cai-dat", "Đổi mật khẩu"]]) {
    it(`${path} hiện được khi mảng dữ liệu chưa có`, async () => {
      OVER = member(PERMS, PARTIAL);
      const errs = await mountApp(path);
      await wait(200);
      if (text) await screen.findByText(text, {}, { timeout: 4000 });
      expect(crashed()).toBe(false);
      expect(where).toBe(path);
      expect((document.querySelector("main")?.textContent || "").length).toBeGreaterThan(40); // trang đã hiện nội dung thật (không kẹt vòng tải)
      errs.mockRestore();
    });
  }
});

describe("ô tìm kiếm ⌘K theo quyền + bàn phím", () => {
  async function openPalette() {
    const CP = (await import("../src/components/CommandPalette.jsx")).default;
    await act(async () => { render(<MemoryRouter><CP open setOpen={() => {}} navItems={[]} /></MemoryRouter>); });
    await wait(20);
    return screen.getByRole("combobox");
  }
  it("thành viên chỉ Khách: không tìm thấy chi phí, việc, tài khoản & thẻ", async () => {
    OVER = member(["customers"], { vault: [{ id: "v1", title: "Phần mềm kế toán", type: "app" }] });
    const input = await openPalette();
    fireEvent.change(input, { target: { value: "phan mem" } }); // trùng tên chi phí mẫu "Phần mềm" + mục kho
    expect(screen.queryByText("Chi phí")).toBeNull();
    expect(screen.queryByText("Tài khoản")).toBeNull();
    fireEvent.change(input, { target: { value: "gui bao" } });
    expect(screen.queryByText("Gửi báo cáo")).toBeNull();
    fireEvent.change(input, { target: { value: "thuong hieu a" } });
    expect(screen.getByText("Khách hàng")).toBeTruthy();
  });
  it("chủ: thấy tên mục kho (không bao giờ thấy trường bí mật)", async () => {
    OVER = { vault: [{ id: "v1", title: "Phần mềm kế toán", type: "app", password: "khong-hien" }] };
    const input = await openPalette();
    fireEvent.change(input, { target: { value: "phan mem" } });
    expect(screen.getByText("Tài khoản")).toBeTruthy();
    expect(screen.queryByText(/khong-hien/)).toBeNull();
  });
  it("ARIA combobox/listbox + mũi tên đổi mục đang chọn (aria-activedescendant), Tab không thoát hộp", async () => {
    OVER = {};
    const input = await openPalette();
    fireEvent.change(input, { target: { value: "b" } });
    const opts = screen.getAllByRole("option");
    expect(opts.length).toBeGreaterThan(1);
    expect(screen.getByRole("listbox")).toBeTruthy();
    expect(input.getAttribute("aria-activedescendant")).toBe(opts[0].id);
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(input.getAttribute("aria-activedescendant")).toBe(opts[1].id);
    expect(opts[1].getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(input, { key: "PageDown" });
    const last = screen.getAllByRole("option").length - 1;
    expect(input.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[Math.min(last, 6)].id);
    const tab = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    input.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
  });
});
