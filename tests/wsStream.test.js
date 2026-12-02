// 02/12: luồng giá WebSocket — ẩn tab tạm ngắt, hiện lại mở lại, rớt mạng nối lại chờ tăng dần (tối đa 60s)
import { describe, it, expect, vi, afterEach } from "vitest";
import { backoffDelay, openStream } from "../src/lib/wsStream.js";

class FakeWS {
  static all = [];
  constructor(url) { this.url = url; this.closed = false; FakeWS.all.push(this); }
  close() { this.closed = true; }
}
const setHidden = (v) => { Object.defineProperty(document, "hidden", { configurable: true, get: () => v }); document.dispatchEvent(new Event("visibilitychange")); };

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); FakeWS.all = []; Object.defineProperty(document, "hidden", { configurable: true, get: () => false }); });

describe("backoffDelay", () => {
  it("tăng gấp đôi, trần 60s", () => {
    const mid = () => 0.5; // không dao động
    expect([0, 1, 2, 3].map((n) => backoffDelay(n, 1000, 60000, mid))).toEqual([1000, 2000, 4000, 8000]);
    expect(backoffDelay(10, 1000, 60000, mid)).toBe(60000);
    expect(backoffDelay(20, 1000, 60000, () => 0.999)).toBeLessThanOrEqual(60000);
  });
});

describe("openStream", () => {
  it("rớt kết nối → nối lại chờ tăng dần; ẩn tab → ngắt, hiện lại → mở lại; đóng hẳn → thôi", () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    vi.stubGlobal("WebSocket", FakeWS);
    const msg = vi.fn();
    const close = openStream("wss://vi-du.test/stream", msg);
    expect(FakeWS.all.length).toBe(1);
    FakeWS.all[0].onmessage({ data: "x" });
    expect(msg).toHaveBeenCalled();
    FakeWS.all[0].onclose();           // rớt lần 1 → chờ 1s
    vi.advanceTimersByTime(999); expect(FakeWS.all.length).toBe(1);
    vi.advanceTimersByTime(1); expect(FakeWS.all.length).toBe(2);
    FakeWS.all[1].onclose();           // rớt lần 2 → chờ 2s
    vi.advanceTimersByTime(1999); expect(FakeWS.all.length).toBe(2);
    vi.advanceTimersByTime(1); expect(FakeWS.all.length).toBe(3);
    FakeWS.all[2].onopen();            // nối được → đặt lại bộ đếm
    setHidden(true);
    expect(FakeWS.all[2].closed).toBe(true);
    vi.advanceTimersByTime(120000); expect(FakeWS.all.length).toBe(3); // ẩn: không nối lại
    setHidden(false);
    expect(FakeWS.all.length).toBe(4);
    close();
    expect(FakeWS.all[3].closed).toBe(true);
    vi.advanceTimersByTime(120000); expect(FakeWS.all.length).toBe(4);
    Math.random.mockRestore();
  });
});
