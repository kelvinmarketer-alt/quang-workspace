// 05/12: biểu đồ tab Bot thật = bộ biểu đồ Thị trường + lệnh thật (dữ liệu giả)
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: { auth: { storageKey: "sb-test" }, functions: { invoke: vi.fn() }, from: vi.fn() } }));
const { liveMarks, liveLines } = await import("../src/components/coinbot/LiveProChart.jsx");

const H4 = 4 * 3600000;
const open = { id: "A", coin: "AAA", tf: "4h", side: -1, setup: "SW3", entry: 10, sl: 11, curSl: 10.5, tp: 9.25, part: 0.2, partFrac: 0.2, entryAt: 100 * H4 + 5000, status: "open" };
const done = { id: "B", coin: "AAA", tf: "4h", side: 1, setup: "SW3", entry: 2, sl: 1.9, entryAt: 90 * H4, exitAt: 95 * H4 + 1, r: -1, status: "done" };

describe("LiveProChart — lệnh thật trên biểu đồ Thị trường", () => {
  it("mốc vào/ra khớp mở nến của khung đang xem (đổi khung vẫn đúng)", () => {
    const m4 = liveMarks([open, done], "4h");
    expect(m4.map((x) => x.time)).toEqual([100 * 14400, 90 * 14400, 95 * 14400]);
    expect(m4[0]).toMatchObject({ shape: "arrowDown", text: "S" });
    expect(m4[2].text).toContain("1");
    const m1d = liveMarks([open], "1d");
    expect(m1d[0].time % 86400).toBe(0);
  });
  it("lệnh mở: Vào, cắt lỗ hiện tại, đã chốt 20%, kỳ vọng, mục tiêu xa, mốc dời cắt lỗ; lệnh chờ; lệnh đã đóng không vẽ", () => {
    const L = liveLines([open, done], [{ side: 1, lim: 5 }], { AAA: { hi: 10.2, lo: 9 } });
    const t = L.map((l) => l.title);
    expect(L.find((l) => l.title.startsWith("Vào")).price).toBe(10);
    expect(L.find((l) => l.title === "Cắt lỗ").price).toBe(10.5);
    expect(t.some((x) => x.startsWith("Đã chốt"))).toBe(true);
    expect(t.some((x) => x.startsWith("Chốt lời kỳ vọng"))).toBe(true);
    expect(t.some((x) => x.startsWith("Mục tiêu xa"))).toBe(true);
    expect(L.find((l) => l.title.startsWith("Mốc dời")).price).toBe(10.2);
    expect(L.find((l) => l.title === "Chờ MUA").price).toBe(5);
    expect(L.filter((l) => l.price === 2)).toHaveLength(0);
  });
});
