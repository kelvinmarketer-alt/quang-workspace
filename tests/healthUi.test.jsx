import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup, act, fireEvent, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Suspense } from "react";
import { makeData } from "./fixture.js";
import { __resetHealth } from "../src/lib/healthStore.js";
import { dayKeyOf, waterTotal, planFromTemplate, PLAN_TEMPLATES } from "../src/lib/health.js";

let OVER = {};
vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData(OVER), DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));

const profile = { sex: "m", birthYear: 1990, heightCm: 170, weightKg: 75, activity: 1.375, goal: "recomp" };
const today = () => dayKeyOf(Date.now());
const cached = () => JSON.parse(localStorage.getItem("qws-cache:health:u1"));
beforeEach(() => { localStorage.clear(); __resetHealth(); });
afterEach(() => { cleanup(); OVER = {}; });

async function mount(path, seed) {
  if (seed) localStorage.setItem("qws-cache:health:u1", JSON.stringify({ cfg: null, days: {}, sync: "", dirty: [], ...seed }));
  const Health = (await import("../src/pages/Health.jsx")).default;
  let r;
  await act(async () => { r = render(<MemoryRouter initialEntries={[path]}><Suspense fallback={null}><Health /></Suspense></MemoryRouter>); });
  // chờ các tab tải riêng (lazy) hiện xong — máy chạy kiểm thử chậm có thể cần hơn 60 ms
  for (let i = 0; i < 40; i++) { await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); }); if (i > 0 && !document.querySelector(".animate-spin")) break; }
  return r;
}

describe("Sức khoẻ — trang", () => {
  it("lần đầu: hiện form chỉ số; nhập xong thấy mục tiêu nước và calo", async () => {
    await mount("/suc-khoe");
    expect(screen.getByText(/Bắt đầu: nhập chỉ số cơ thể/)).toBeTruthy();
    for (const [id, v] of [["sk-year", "1990"], ["sk-height", "170"], ["sk-weight", "75"]]) fireEvent.change(document.getElementById(id), { target: { value: v } });
    expect(screen.getByText("1910")).toBeTruthy(); // nên ăn 1910 kcal
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Lưu và bắt đầu/ })); });
    expect(screen.queryByText(/Bắt đầu: nhập chỉ số cơ thể/)).toBeNull();
    expect(screen.getByText(/2,65 lít/)).toBeTruthy();
    expect(cached().cfg.profile.weightKg).toBe(75);
  });

  it("bấm 'Uống 1 ly' cộng 250 ml; 'Bỏ ly vừa ghi' trừ lại", async () => {
    await mount("/suc-khoe", { cfg: { profile } });
    const btn = screen.getByRole("button", { name: /^Uống 1 ly$/ }); // nút to bên cạnh bể nước
    await act(async () => { fireEvent.click(btn); fireEvent.click(btn); });
    expect(waterTotal(cached().days[today()])).toBe(500);
    expect(screen.getByText("2150 ml")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Bể nước: 500 trên 2\.650 ml/ })).toBeTruthy(); // bể nước dâng theo
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Bỏ ly vừa ghi/ })); });
    expect(waterTotal(cached().days[today()])).toBe(250);
  });

  // 03/12: link thông báo KHÔNG tự ghi nữa — hỏi trước bằng thanh 1 chạm, không ghi trùng khi tải lại / quay lại
  it("03/12: mở từ thông báo ?uong=250 → KHÔNG tự ghi; hiện thanh hỏi, bấm 'Ghi 1 ly' mới ghi đúng 1 ly (bấm 2 lần vẫn 1 ly)", async () => {
    sessionStorage.clear();
    await mount("/suc-khoe?uong=250", { cfg: { profile } });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
    expect(waterTotal(cached().days[today()] || {})).toBe(0);
    const bar = screen.getByRole("region", { name: "Xác nhận uống nước" });
    expect(within(bar).getByText(/1 ly 250 ml/)).toBeTruthy();
    const yes = within(bar).getByRole("button", { name: /Ghi 1 ly/ });
    await act(async () => { fireEvent.click(yes); fireEvent.click(yes); });
    expect(waterTotal(cached().days[today()])).toBe(250);
    expect(screen.queryByRole("region", { name: "Xác nhận uống nước" })).toBeNull();
    // "tải lại trang" (link đã bị xoá tham số) → không hỏi lại, không ghi thêm
    cleanup(); __resetHealth();
    await mount("/suc-khoe");
    expect(screen.queryByRole("region", { name: "Xác nhận uống nước" })).toBeNull();
    expect(waterTotal(cached().days[today()])).toBe(250);
  });

  it("03/12: quay lại link cũ ?uong=250 ngay sau khi đã ghi → chỉ hỏi kèm nhắc 'vừa ghi', không tự ghi", async () => {
    sessionStorage.clear();
    await mount("/suc-khoe?uong=250", { cfg: { profile } });
    await act(async () => { fireEvent.click(within(screen.getByRole("region", { name: "Xác nhận uống nước" })).getByRole("button", { name: /Ghi 1 ly/ })); });
    cleanup(); __resetHealth();
    await mount("/suc-khoe?uong=250");
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
    const bar = screen.getByRole("region", { name: "Xác nhận uống nước" });
    expect(within(bar).getByText(/Vừa ghi 1 ly từ thông báo/)).toBeTruthy();
    expect(waterTotal(cached().days[today()])).toBe(250);
    await act(async () => { fireEvent.click(within(bar).getByRole("button", { name: "Bỏ qua" })); });
    expect(waterTotal(cached().days[today()])).toBe(250);
    expect(screen.queryByRole("region", { name: "Xác nhận uống nước" })).toBeNull();
  });

  it("03/12: tải lại khi CHƯA trả lời → vẫn còn thanh hỏi, vẫn chưa ghi; ?uong không hợp lệ → không hỏi", async () => {
    sessionStorage.clear();
    await mount("/suc-khoe?uong=350", { cfg: { profile } });
    cleanup(); __resetHealth();
    await mount("/suc-khoe");
    expect(within(screen.getByRole("region", { name: "Xác nhận uống nước" })).getByText(/1 ly 350 ml/)).toBeTruthy();
    expect(waterTotal(cached().days[today()] || {})).toBe(0);
    sessionStorage.clear(); cleanup(); __resetHealth();
    await mount("/suc-khoe?uong=5");
    expect(screen.queryByRole("region", { name: "Xác nhận uống nước" })).toBeNull();
  });

  it("Phím tắt iPhone mở ?buoc=8500 → ghi số bước; lần đầu có 4 bước hướng dẫn, bấm Đã hiểu thì ẩn", async () => {
    await mount("/suc-khoe?buoc=8500", { cfg: { profile } });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
    expect(cached().days[today()].steps).toBe(8500);
    expect(screen.getByText(/4 việc mỗi ngày/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Đã hiểu" })); });
    expect(screen.queryByText(/4 việc mỗi ngày/)).toBeNull();
    expect(cached().cfg.introDone).toBe(true);
    expect(screen.getByRole("list", { name: "Huy hiệu" }).children.length).toBe(8);
  });

  it("tab Tập gym: chọn mẫu → bắt đầu buổi → ghi hiệp → kết thúc", async () => {
    const plan = planFromTemplate(PLAN_TEMPLATES[0]);
    const dow = new Date(Date.now() + 7 * 3600000).getUTCDay();
    plan.week = { [dow]: plan.routines[0].id }; // hôm nay có buổi Đẩy
    await mount("/suc-khoe?tab=gym", { cfg: { profile, plan } });
    expect(screen.getByText(/Hôm nay: Đẩy/)).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Bắt đầu buổi tập/ })); });
    for (let i = 0; i < 40 && !document.querySelector('[role="dialog"][aria-label="Chế độ đang tập"]'); i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); }); // chế độ đang tập tải riêng
    fireEvent.change(screen.getByLabelText("Mức tạ Đẩy ngực tạ đòn"), { target: { value: "50" } });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Xong hiệp 1/ })[0]); });
    expect(cached().days[today()].gym.ex[0].sets).toEqual([{ kg: 50, reps: 8 }]);
    expect(screen.getByRole("timer")).toBeTruthy(); // đồng hồ nghỉ giữa hiệp
    expect(screen.getByRole("dialog", { name: "Chế độ đang tập" })).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Bỏ qua nghỉ" })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Tăng Mức tạ (kg)" })); }); // nút + cộng đúng một bậc 2,5 kg
    expect(screen.getByLabelText("Mức tạ Đẩy ngực tạ đòn").value).toBe("52,5");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Kết thúc buổi tập/ })); });
    expect(cached().days[today()].gym.end).toBeGreaterThan(0);
    expect(screen.getByText(/Hoàn thành/)).toBeTruthy();
    // sau buổi: hỏi cảm nhận + giãn cơ; báo "Nặng" → lưu để buổi sau không tăng tạ
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Nặng" })); });
    expect(cached().days[today()].gym.feel).toBe("nang");
    expect(screen.getByText(/Giãn cơ 5 phút/)).toBeTruthy();
  });

  it("tab Tập gym: buổi trước đủ 4×8 ở 50 kg → gợi ý 52,5 kg", async () => {
    const plan = planFromTemplate(PLAN_TEMPLATES[0]);
    const dow = new Date(Date.now() + 7 * 3600000).getUTCDay();
    plan.week = { [dow]: plan.routines[0].id };
    const prev = dayKeyOf(Date.now() - 7 * 86400000);
    await mount("/suc-khoe?tab=gym", { cfg: { profile, plan }, days: { [prev]: { gym: { ex: [{ name: "Đẩy ngực tạ đòn", sets: [8, 8, 8, 8].map((reps) => ({ kg: 50, reps })) }] } } } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Bắt đầu buổi tập/ })); });
    for (let i = 0; i < 40 && !document.querySelector('[role="dialog"][aria-label="Chế độ đang tập"]'); i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); }); // chế độ đang tập tải riêng
    expect(screen.getByText(/tăng lên 52,5 kg/)).toBeTruthy();
    expect(screen.getByLabelText("Mức tạ Đẩy ngực tạ đòn").value).toBe("52,5");
  });

  it("tab Tập gym lần đầu: thấy lộ trình 4 cấp → bắt đầu Cấp 1 → bài nhẹ, có hình mẫu", async () => {
    await mount("/suc-khoe?tab=gym", { cfg: { profile } });
    expect(screen.getByText(/Lộ trình cho người mới/)).toBeTruthy();
    expect(screen.getByText("Làm quen")).toBeTruthy(); expect(screen.getByText("Tạ đòn")).toBeTruthy();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Bắt đầu từ đây \(khuyên dùng\)/ })); });
    expect(cached().cfg.plan.level).toBe(1);
    expect(cached().cfg.plan.routines[0].ex.map((e) => e.name)).toContain("Chống đẩy tay cao (tay đặt lên ghế)");
    expect(screen.getByText(/đã tập 0\/9 buổi/)).toBeTruthy();
  });

  it("xem động tác: 2 ảnh bắt đầu / kết thúc + 3 ý + link video", async () => {
    const { planFromLevel } = await import("../src/lib/health.js");
    const plan = planFromLevel(1);
    const dow = new Date(Date.now() + 7 * 3600000).getUTCDay();
    plan.week = { [dow]: plan.routines[0].id };
    await mount("/suc-khoe?tab=gym", { cfg: { profile, plan } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Xem cách tập Cầu mông" })); });
    const dlg = screen.getByRole("dialog", { name: "Cách tập Cầu mông" });
    const imgs = within(dlg).getAllByRole("img");
    expect(imgs.length).toBe(2);
    expect(imgs[0].getAttribute("src")).toContain("Butt_Lift_Bridge/0.jpg");
    expect(within(dlg).getAllByRole("listitem").length).toBe(3);
    expect(within(dlg).getByRole("link", { name: /video hướng dẫn/ }).getAttribute("href")).toContain("youtube.com/results");
  });

  it("tab Ăn uống: tìm 'pho' → thêm Phở bò → còn 1460 kcal", async () => {
    await mount("/suc-khoe?tab=an", { cfg: { profile } });
    await act(async () => { fireEvent.click(screen.getAllByRole("button", { name: /Thêm món/ })[0]); });
    const dlg = screen.getByRole("dialog");
    fireEvent.change(within(dlg).getByLabelText("Tìm món ăn"), { target: { value: "pho bo" } });
    await act(async () => { fireEvent.click(within(dlg).getByText("Phở bò")); });
    await act(async () => { fireEvent.click(within(dlg).getByRole("button", { name: /Thêm vào bữa/ })); });
    expect(cached().days[today()].meals[0]).toMatchObject({ name: "Phở bò", kcal: 450, slot: "sang", q: 1 });
    expect(screen.getByText("1460")).toBeTruthy();
  });

  it("tab Cài đặt: tắt nhắc nước → lưu vào cấu hình", async () => {
    await mount("/suc-khoe?tab=caidat", { cfg: { profile } });
    const sw = screen.getByRole("switch", { name: /Nhắc uống nước/ });
    expect(sw.checked).toBe(true);
    await act(async () => { fireEvent.click(sw); });
    expect(cached().cfg.water.remind.on).toBe(false);
  });
});

describe("Sức khoẻ — menu và quyền", () => {
  async function mountLayout(path) {
    const Layout = (await import("../src/components/Layout.jsx")).default;
    await act(async () => { render(<MemoryRouter initialEntries={[path]}><Suspense fallback={null}><Layout><div>nội dung</div></Layout></Suspense></MemoryRouter>); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 30)); });
  }
  it("chủ thấy mục Sức khoẻ; tài khoản phụ không thấy", async () => {
    await mountLayout("/");
    expect([...document.querySelectorAll('a[href="/suc-khoe"]')].length).toBeGreaterThan(0);
    cleanup();
    OVER = { isOwner: false, ownerId: "o1", perms: ["dashboard", "tasks"] };
    await mountLayout("/");
    expect(document.querySelector('a[href="/suc-khoe"]')).toBeNull();
  });
});

describe("Sức khoẻ — số từ iPhone & vòng tay (24/12)", () => {
  it("có số thì hiện thẻ Giấc ngủ & nhịp tim; số bước lấy từ iPhone", async () => {
    await mount("/suc-khoe", { cfg: { profile }, vit: { [today()]: { at: Date.now(), steps: 4321, km: 3.2, kcal: 250, sleep: { min: 432, deep: 80, rem: 90, hr: 56 } } } });
    expect(screen.getByText("Giấc ngủ & nhịp tim")).toBeTruthy();
    expect(screen.getAllByText("7g12").length).toBeGreaterThan(0);
    expect(screen.getByText("56")).toBeTruthy();
    expect(screen.getByRole("img", { name: /Đã đi 4\.321/ })).toBeTruthy();
  });
  it("chưa nối iPhone: khối vẫn hiện, ghi tay được giờ ngủ, có nút nối", async () => {
    await mount("/suc-khoe", { cfg: { profile } });
    expect(screen.getByText("Giấc ngủ & nhịp tim")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Ngủ lúc"), { target: { value: "23:15" } });
    fireEvent.change(screen.getByLabelText("Dậy lúc"), { target: { value: "06:45" } });
    const card = screen.getByText("Giấc ngủ & nhịp tim").closest(".card");
    fireEvent.click([...card.querySelectorAll("button")].find((b) => b.textContent === "Lưu 7g30"));
    expect(card.textContent).toContain("7g30");
    expect(screen.getByRole("button", { name: /Kết nối iPhone, vòng tay/ })).toBeTruthy();
  });
  it("25/12: tab Giấc ngủ có nhật ký 7 đêm, ghi bù đêm cũ, sửa rồi xoá được", async () => {
    await mount("/suc-khoe?tab=ngu", { cfg: { profile } });
    const list = screen.getByRole("list", { name: "Các đêm" });
    expect(list.children.length).toBe(7);
    const k2 = dayKeyOf(Date.now() - 2 * 86400000), row = list.children[2];
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: /^Ghi giấc ngủ/ })); });
    fireEvent.change(within(row).getByLabelText("Ngủ lúc"), { target: { value: "00:30" } });
    fireEvent.change(within(row).getByLabelText("Dậy lúc"), { target: { value: "06:00" } });
    fireEvent.click(within(row).getByRole("button", { name: "Mệt" }));
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: "Lưu 5g30" })); });
    expect(cached().days[k2].sleep).toEqual({ from: "00:30", to: "06:00", min: 330, feel: "met" });
    expect(row.textContent).toMatch(/00:30 – 06:00 · Mệt.*5g30.*Thiếu nhiều/);
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: /^Sửa giấc ngủ/ })); });
    await act(async () => { fireEvent.click(within(row).getByRole("button", { name: "Xoá đêm này" })); });
    expect(cached().days[k2].sleep).toBeUndefined();
    expect(row.textContent).toContain("Chưa ghi");
    fireEvent.click(screen.getByRole("button", { name: "30 đêm" }));
    expect(screen.getByRole("list", { name: "Các đêm" }).children.length).toBe(30);
  });
  it("25/12: đầu tab Hôm nay có Đánh giá tổng thể; chưa đủ số thì nói thẳng, bấm việc cần làm mở đúng tab", async () => {
    await mount("/suc-khoe", { cfg: { profile } });
    const card = screen.getByText("Đánh giá tổng thể").closest(".card");
    expect(card.textContent).toContain("Chưa đủ số để chấm");
    expect(within(card).getByRole("list", { name: "Điểm từng mục" }).children.length).toBe(6);
    await act(async () => { fireEvent.click(within(card).getByRole("button", { name: /Ghi giấc ngủ/ })); });
    for (let i = 0; i < 40 && !screen.queryByText("Nhật ký giấc ngủ"); i++) await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
    expect(screen.getByText("Nhật ký giấc ngủ")).toBeTruthy();
  });
});
