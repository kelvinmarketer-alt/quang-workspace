// 05/12: tab Bot thật dùng lại bảng tín hiệu + biểu đồ của Demo — lệnh thật đổi sang dạng lệnh Demo (dữ liệu giả)
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: { auth: { storageKey: "sb-test" }, functions: { invoke: vi.fn() } } }));
const { liveCfg, liveTrades } = await import("../src/components/coinbot/LiveBoard.jsx");

const st = {
  mode: "live",
  cfgSummary: { coins: ["AAA", "BBB"], tfs: ["4h"], cfgVer: 14 },
  active: {
    AAAUSDT: { id: "AAA-4h-1-SW3", coin: "AAA", tf: "4h", side: -1, stage: "open", lim: 10, sl: 10, dist: 1, tp: 9.25, openedAt: 1000, partDone: true, partFrac: 0.2, setup: "SW3" },
    CCCUSDT: { id: "CCC-4h-2-SW3", coin: "CCC", tf: "4h", side: 1, stage: "entry", lim: 5, sl: 4.5, tp: 5.4, signalAt: 2000, until: 9000, setup: "SW3" },
  },
};
const hist = { trades: [
  { id: "BBB-4h-0-SW3", coin: "BBB", tf: "4h", side: 1, lim: 2, exit: 1.9, exitAt: 500, openedAt: 100, pnl: -3, riskUsd: 3, mode: "live", setup: "SW3" },
  { id: "BBB-4h-9-SW3", coin: "BBB", tf: "4h", side: 1, lim: 2, exitAt: 600, openedAt: 200, pnl: 1, riskUsd: 3, mode: "testnet", setup: "SW3" },
  { id: "T", coin: "BBB", tf: "4h", setup: "TEST", exitAt: 1, pnl: 0, mode: "live" },
] };

describe("LiveBoard — lệnh thật → dạng Demo", () => {
  it("cặp còn lệnh nhưng không trong danh sách vẫn hiện", () => {
    expect(liveCfg(st).coins).toEqual(["AAA", "BBB", "CCC"]);
    expect(liveCfg(null)).toMatchObject({ coins: [], tfs: ["4h"] });
  });
  it("lệnh mở: cắt lỗ ban đầu từ dist, cắt lỗ hiện tại từ sàn, R theo giá realtime", () => {
    const { trades } = liveTrades(st, hist, { AAA: 9 });
    const o = trades.find((t) => t.status === "open");
    expect(o).toMatchObject({ entry: 10, sl: 11, curSl: 10, part: 0.2, entryAt: 1000 });
    expect(o.uR).toBeCloseTo(1);
  });
  it("lệnh chờ vào pending; lịch sử chỉ lấy đúng chế độ, bỏ lệnh thử", () => {
    const { trades, pending } = liveTrades(st, hist, {});
    expect(pending.map((p) => p.coin)).toEqual(["CCC"]);
    const done = trades.filter((t) => t.status === "done");
    expect(done.map((t) => t.id)).toEqual(["BBB-4h-0-SW3"]);
    expect(done[0].r).toBeCloseTo(-1);
  });
});
