// 02/12: toast + syncStatus tách khỏi useData() → hiện thông báo không vẽ lại các trang đang dùng dữ liệu
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act } from "@testing-library/react";

vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: null }), AuthProvider: ({ children }) => children }));
afterEach(cleanup);

describe("store: context riêng cho toast / trạng thái lưu", () => {
  it("setToast hiện thông báo mà không vẽ lại thành phần chỉ dùng useData()", async () => {
    const { DataProvider, useData } = await import("../src/lib/store.jsx");
    const { useSyncStatus } = await import("../src/lib/storeSignals.jsx");
    const { ToastHost } = await import("../src/components/Toast.jsx");
    let renders = 0, api = null;
    function Consumer() { renders++; api = useData(); return <div>trang</div>; }
    function Badge() { return <span>lưu:{useSyncStatus()}</span>; }
    render(<DataProvider><Consumer /><Badge /><ToastHost /></DataProvider>);
    const before = renders;
    expect(screen.getByText("lưu:idle")).toBeTruthy();
    expect(api.toast).toBeUndefined(); // không còn nằm trong useData
    await act(async () => { api.setToast({ text: "Thông báo mẫu", at: 1 }); });
    expect(screen.getByText("Thông báo mẫu")).toBeTruthy();
    expect(renders).toBe(before);
  });

  it("settings giữ nguyên tham chiếu khi sửa dữ liệu khác", async () => {
    const { DataProvider, useData } = await import("../src/lib/store.jsx");
    let api = null;
    function Consumer() { api = useData(); return null; }
    render(<DataProvider><Consumer /></DataProvider>);
    const s0 = api.settings, p0 = api.perms;
    await act(async () => { api.addTask({ title: "Việc mẫu" }); });
    expect(api.tasks[0].title).toBe("Việc mẫu");
    expect(api.settings).toBe(s0);
    expect(api.perms).toBe(p0);
  });
});
