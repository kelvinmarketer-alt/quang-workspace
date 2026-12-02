// 03/12: kiểm logic mới của đợt nâng cấp Kinh doanh + Hệ thống (dữ liệu MẪU)
import { describe, it, expect, vi } from "vitest";
import { makeData } from "./fixture.js";

vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData({}), DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" } }), AuthProvider: ({ children }) => children }));

describe("danh sách cảnh báo báo cáo nhớ theo TÀI KHOẢN (không lộ sang người đăng nhập sau)", () => {
  it("peek chỉ trả đúng uid đã nhớ; đăng xuất / đổi tài khoản → xoá", async () => {
    const { supabase } = await import("../src/lib/supabase.js");
    let cb = null;
    supabase.auth.onAuthStateChange = (f) => { cb = f; return { data: { subscription: { unsubscribe() {} } } }; };
    vi.resetModules();
    const R = await import("../src/lib/reports.js");
    expect(typeof cb).toBe("function");
    R.rememberAlerts("u1", [{ id: "a" }]);
    expect(R.peekAlerts("u1")).toEqual([{ id: "a" }]);
    expect(R.peekAlerts("u2")).toBeNull();
    expect(R.peekAlerts(null)).toBeNull();
    cb("TOKEN_REFRESHED", { user: { id: "u1" } }); // cùng người → giữ
    expect(R.peekAlerts("u1")).toEqual([{ id: "a" }]);
    cb("SIGNED_IN", { user: { id: "u2" } }); // người khác đăng nhập → bỏ
    expect(R.peekAlerts("u1")).toBeNull();
    R.rememberAlerts("u2", [{ id: "b" }]);
    cb("SIGNED_OUT", null);
    expect(R.peekAlerts("u2")).toBeNull();
    R.rememberAlerts("", [{ id: "x" }]); // không có uid → không nhớ
    expect(R.peekAlerts("")).toBeNull();
  });
});

describe("Tài nguyên: link an toàn + kiểm form", () => {
  it("safeHref thêm https, chặn scheme lạ", async () => {
    const { safeHref } = await import("../src/lib/resources.js");
    expect(safeHref("drive.google.com/abc")).toBe("https://drive.google.com/abc");
    expect(safeHref("https://figma.com/x")).toBe("https://figma.com/x");
    expect(safeHref("javascript:alert(1)")).toBe("");
    expect(safeHref("data:text/html,hi")).toBe("");
    expect(safeHref("chỉ là chữ")).toBe("");
    expect(safeHref("")).toBe("");
  });
  it("normalizeResource: cần ít nhất 1 trường; link sai báo lỗi; tự đặt tên", async () => {
    const { normalizeResource } = await import("../src/lib/resources.js");
    expect(normalizeResource({}).error).toMatch(/Cần ít nhất/);
    expect(normalizeResource({ url: "khong phai link" }).error).toMatch(/Link chưa đúng/);
    const ok = normalizeResource({ url: "docs.google.com/spreadsheets/d/1" });
    expect(ok.data.url).toBe("https://docs.google.com/spreadsheets/d/1");
    expect(ok.data.title).toMatch(/Google Sheet/);
    expect(normalizeResource({ username: "tk-mau" }).data.title).toBe("tk-mau"); // tài khoản không link vẫn lưu
  });
  it("parseResourceLines tách dòng hợp lệ / dòng bỏ qua", async () => {
    const { parseResourceLines } = await import("../src/lib/resources.js");
    const r = parseResourceLines("Kế hoạch | docs.google.com/document/d/1\nhttps://canva.com/a\nghi chú lung tung\n\n");
    expect(r.items.map((x) => x.title)).toEqual(["Kế hoạch", expect.stringMatching(/Canva/)]);
    expect(r.items[0].type).toBe("doc");
    expect(r.bad).toEqual(["ghi chú lung tung"]);
  });
});

describe("Khách & Dự án / Công việc / Lịch: kiểm form", () => {
  it("validateCustomer", async () => {
    const { validateCustomer } = await import("../src/pages/Customers.jsx");
    expect(validateCustomer({ name: " " })).toMatch(/Nhập tên/);
    expect(validateCustomer({ name: "A", email: "sai" })).toMatch(/Email/);
    expect(validateCustomer({ name: "A", phone: "09abc" })).toMatch(/chữ số/);
    expect(validateCustomer({ name: "A", zalo: "0912" })).toMatch(/8–13/);
    expect(validateCustomer({ name: "A", phone: "0912 345 678", email: "a@b.vn" })).toBeNull();
  });
  it("taskFromForm", async () => {
    const { taskFromForm } = await import("../src/pages/Tasks.jsx");
    expect(taskFromForm({ title: "" }).error).toMatch(/Nhập tên việc/);
    expect(taskFromForm({ title: "Họp", time: "09:00" }).error).toMatch(/chọn ngày/);
    expect(taskFromForm({ title: "Họp", repeat: "weekly" }).error).toMatch(/ngày bắt đầu/);
    const ok = taskFromForm({ title: "  Họp  ", date: "2026-12-03", time: "09:00", dur: "45", remind: 10, customerId: "" });
    expect(ok.data).toMatchObject({ title: "Họp", dur: 45, remind: 10, customerId: null });
    expect(taskFromForm({ title: "Gửi", date: "2026-12-03", remind: 10 }).data.remind).toBe(0); // không giờ → không nhắc trước
  });
  it("countNewEvents dùng cùng khoá trùng như store (tên không phân biệt hoa thường)", async () => {
    const { countNewEvents } = await import("../src/pages/Calendar.jsx");
    const have = [{ title: "Giỗ ông", day: 10, month: 3, calendar: "am" }];
    expect(countNewEvents(have, [{ title: "giỗ ông ", day: 10, month: 3, calendar: "am" }, { title: "Sinh nhật", day: 1, month: 2, calendar: "duong" }, { title: "", day: 1 }])).toBe(1);
    expect(countNewEvents(undefined, undefined)).toBe(0);
  });
  it("instFromForm (job Lương): nhãn theo tháng, bỏ trống thực thu = số lương, không còn trường ADS", async () => {
    const { instFromForm } = await import("../src/pages/Projects.jsx");
    const x = instFromForm({ date: "2026-11-05", amount: "8.000.000", collected: "", note: " ok " });
    expect(x).toMatchObject({ label: "Th11/2026", amount: 8000000, collected: 8000000, note: "ok", feeRate: 0, serviceFee: 0, spend: 0 });
    expect(instFromForm({ date: "2026-11-05", amount: "8000000", collected: "5000000" }).collected).toBe(5000000);
  });
});

describe("Cài đặt & phân quyền", () => {
  it("checkNewPassword", async () => {
    const { checkNewPassword } = await import("../src/pages/Settings.jsx");
    expect(checkNewPassword("123", "123")).toMatch(/tối thiểu/);
    expect(checkNewPassword(" abcdef", " abcdef")).toMatch(/dấu cách/);
    expect(checkNewPassword("abcdef", "abcdeg")).toMatch(/chưa khớp/);
    expect(checkNewPassword("abcdef", "abcdef")).toBe("");
  });
  it("mẫu quyền: đủ khoá, Coin luôn Không, kho tài liệu tối đa Xem, giới hạn phạm vi thì bỏ Kế toán", async () => {
    const { presetAccess, MEMBER_PRESETS, ALL_KEYS, memberAccess } = await import("../src/lib/permissions.js");
    for (const [id] of MEMBER_PRESETS) {
      const a = presetAccess(id);
      for (const k of ALL_KEYS) expect(a[k], `${id}.${k}`).toBeDefined();
      expect(a.coin).toBe("none"); expect(a.coinInvest).toBe("none"); expect(a.coinLive).toBe("none");
      expect(["none", "view"]).toContain(a.library);
      expect(memberAccess({ access: a })).toMatchObject({ coin: "none", coinInvest: "none" }); // qua memberAccess vẫn giữ
    }
    expect(presetAccess("sale")).toMatchObject({ customers: "edit", resources: "edit", tasks: "edit", ketoan: "none", ads: "none" });
    expect(presetAccess("ketoan").ketoan).toBe("edit");
    expect(presetAccess("ketoan", { scoped: true }).ketoan).toBe("none");
    expect(presetAccess("khong-co")).toBeNull();
  });
  it("checkMemberEmail", async () => {
    const { checkMemberEmail } = await import("../src/lib/permissions.js");
    expect(checkMemberEmail("").error).toMatch(/Nhập email/);
    expect(checkMemberEmail("abc@").error).toMatch(/đúng dạng/);
    expect(checkMemberEmail("Chu@Example.com", [], "chu@example.com").error).toMatch(/chủ workspace/);
    expect(checkMemberEmail("a@b.vn", ["A@B.VN"]).error).toMatch(/đã có/);
    expect(checkMemberEmail("  Moi@Congty.VN ")).toEqual({ email: "moi@congty.vn" });
  });
});
