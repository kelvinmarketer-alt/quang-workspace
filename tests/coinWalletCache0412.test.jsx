// 04/12: ví Binance nhớ lần đồng bộ gần nhất trên máy → mở Coin hiện số ngay, làm mới ngầm (dữ liệu giả)
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";

const invoke = vi.fn();
vi.mock("../src/lib/supabase.js", () => ({ supabase: { auth: { storageKey: "sb-test-auth-token" }, functions: { invoke: (...a) => invoke(...a) } } }));

const UID = "u-test-1";
const fresh = { version: 2, balances: [{ asset: "BTC", qty: 2, earnQty: 0, totalQty: 2 }] };
const cached = { version: 2, balances: [{ asset: "BTC", qty: 1, earnQty: 0, totalQty: 1 }] };

beforeEach(() => {
  vi.resetModules();
  invoke.mockReset();
  localStorage.clear();
  localStorage.setItem("sb-test-auth-token", JSON.stringify({ user: { id: UID }, refresh_token: "x" }));
});

describe("useBinance — nhớ ví trên máy", () => {
  it("có bản nhớ → hiện ngay, không vòng xoay, làm mới ngầm rồi cập nhật + lưu lại", async () => {
    localStorage.setItem("qws-swr:binance:" + UID, JSON.stringify({ at: Date.now() - 10 * 60000, v: cached }));
    let release; invoke.mockReturnValue(new Promise((r) => { release = r; }));
    const { useBinance } = await import("../src/lib/coinShared.js");
    const { result } = renderHook(() => useBinance(true, true));
    expect(result.current.bn.balances[0].qty).toBe(1); // số cũ hiện ngay lần vẽ đầu
    expect(result.current.syncing).toBe(false);
    expect(invoke).toHaveBeenCalledWith("qws-binance");
    await act(async () => { release({ data: fresh, error: null }); });
    await waitFor(() => expect(result.current.bn.balances[0].qty).toBe(2));
    expect(JSON.parse(localStorage.getItem("qws-swr:binance:" + UID)).v.balances[0].qty).toBe(2);
  });

  it("làm mới ngầm lỗi → giữ số cũ, không hiện lỗi đè", async () => {
    localStorage.setItem("qws-swr:binance:" + UID, JSON.stringify({ at: Date.now() - 10 * 60000, v: cached }));
    invoke.mockResolvedValue({ data: null, error: new Error("mất mạng") });
    const { useBinance } = await import("../src/lib/coinShared.js");
    const { result } = renderHook(() => useBinance(true, true));
    await waitFor(() => expect(invoke).toHaveBeenCalled());
    await act(async () => { await Promise.resolve(); });
    expect(result.current.bn.balances[0].qty).toBe(1);
    expect(result.current.err).toBe("");
  });

  it("chưa có bản nhớ → đồng bộ có vòng xoay; bản nhớ quá 7 ngày bị bỏ", async () => {
    localStorage.setItem("qws-swr:binance:" + UID, JSON.stringify({ at: Date.now() - 8 * 86400000, v: cached }));
    invoke.mockReturnValue(new Promise(() => {}));
    const { useBinance } = await import("../src/lib/coinShared.js");
    const { result } = renderHook(() => useBinance(true, true));
    expect(result.current.bn).toBe(null);
    await waitFor(() => expect(result.current.syncing).toBe(true));
  });

  it("không phải chủ → không đọc bản nhớ, không gọi hàm", async () => {
    localStorage.setItem("qws-swr:binance:" + UID, JSON.stringify({ at: Date.now(), v: cached }));
    const { useBinance } = await import("../src/lib/coinShared.js");
    const { result } = renderHook(() => useBinance(false, true));
    expect(result.current.bn).toBe(null);
    expect(invoke).not.toHaveBeenCalled();
  });
});
