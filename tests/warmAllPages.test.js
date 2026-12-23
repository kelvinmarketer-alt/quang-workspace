// 23/12: hẹn giờ tải trước mã trang (warmAllPages) còn chạy sau khi môi trường kiểm thử đã đóng → "window is not defined",
// CI trượt chập chờn dù mọi bài đều đạt. Mất window thì chuỗi tải phải dừng êm, không tải thêm trang nào.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const loaded = vi.hoisted(() => ({ dashboard: false }));
vi.mock("../src/pages/Dashboard.jsx", () => { loaded.dashboard = true; return { default: () => null }; });

let warmAllPages;
beforeEach(async () => {
  vi.resetModules(); // mỗi bài 1 bản routes.js mới (cờ "đã tải sẵn" nằm trong module)
  loaded.dashboard = false;
  ({ warmAllPages } = await import("../src/lib/routes.js"));
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("tải trước mã trang khi môi trường bị huỷ", () => {
  it("huỷ trước khi hết thời gian chờ đầu: không lỗi, không hẹn thêm", () => {
    warmAllPages({ delay: 2500 });
    vi.stubGlobal("window", undefined);
    expect(() => vi.advanceTimersByTime(2500)).not.toThrow();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("huỷ khi đang chờ máy rảnh: không tải trang nữa", async () => {
    warmAllPages({ delay: 2500 });
    vi.advanceTimersByTime(2500); // đã hẹn việc đầu tiên (Tổng quan), chưa chạy
    vi.stubGlobal("window", undefined);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.dynamicImportSettled();
    expect(loaded.dashboard).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });
});
