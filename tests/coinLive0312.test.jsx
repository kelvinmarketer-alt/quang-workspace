// 03/12/2026 (lượt 2): Bot thật — mở tab không chạy lại phiên Demo; lỗi tải có Thử lại; phản hồi cũ về muộn không đè số mới; có giờ đọc
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { makeData } from "./fixture.js";

const NOW = Date.now();
const status = (maxOpen) => ({ at: NOW, mode: "testnet", risk: 1, maxOpen, dailyStop: 6, active: {}, events: [] });
// Mỗi lượt đọc bảng = 1 phần tử trong hàng đợi: { st } trả ngay, { err } lỗi, { wait: true } treo tới khi gọi release()
let Q = [], pending = [];
const rows = (st) => ({ data: [{ id: "status", data: st }, { id: "command", data: { config: { rules: { startAt: NOW - 86400000, cfg: { coins: ["BTC"] } } } } }, { id: "history", data: { trades: [] } }], error: null });
vi.mock("../src/lib/supabase.js", () => ({
  WORKSPACE_TABLE: "qws_workspaces",
  supabase: {
    from: () => ({ select: () => {
      const q = Q.shift() || { st: status(3) };
      if (q.err) return Promise.resolve({ data: null, error: { message: q.err } });
      if (q.wait) return new Promise((ok) => pending.push((st) => ok(rows(st))));
      return Promise.resolve(rows(q.st));
    } }),
    functions: { invoke: async () => ({ data: {}, error: null }) },
  },
}));
const runSessionAsync = vi.fn(() => new Promise(() => {}));
vi.mock("../src/lib/botRunner.js", () => ({ runSessionAsync: (...a) => runSessionAsync(...a) }));
const SESSION = { createdAt: 1, startAt: NOW - 86400000, cfg: { coins: ["BTC"], tfs: ["1h"] } };
let DATA;
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1" } }), AuthProvider: ({ children }) => children }));

beforeEach(() => { Q = []; pending = []; runSessionAsync.mockClear(); DATA = { ...makeData(), isOwner: true, setSettings: () => {}, settings: { paperBot: SESSION } }; });
afterEach(() => { cleanup(); localStorage.clear(); });
const tick = (ms = 30) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
async function mount() {
  const L = (await import("../src/pages/CoinLive.jsx")).default;
  await act(async () => { render(<L active />); });
  await tick();
}

describe("03/12 Bot thật", () => {
  it("mở tab (có phiên Demo, máy tính) → KHÔNG chạy lại phiên Demo", async () => {
    await mount();
    await tick(80);
    expect(screen.getByText("Lãi/lỗ hôm nay")).toBeTruthy();
    expect(runSessionAsync).not.toHaveBeenCalled();
  });

  it("lần đầu đọc lỗi → báo lỗi + Thử lại; bấm Thử lại đọc được thì hiện trạng thái", async () => {
    Q = [{ err: "Failed to fetch" }, { st: status(4) }];
    await mount();
    expect(screen.getByRole("alert").textContent).toMatch(/Không đọc được trạng thái bot: Failed to fetch/);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /Thử lại/ })); });
    await tick();
    expect(screen.getByText(/tối đa 4 lệnh/)).toBeTruthy();
    expect(screen.getByText(/app đọc lúc/)).toBeTruthy();
  });

  it("phản hồi CŨ về muộn (sau lượt mới) bị bỏ — không hiện lại số cũ", async () => {
    Q = [{ st: status(3) }, { wait: true }, { st: status(7) }];
    await mount();
    expect(screen.getByText(/tối đa 3 lệnh/)).toBeTruthy();
    const btn = screen.getByRole("button", { name: "Làm mới trạng thái bot" });
    await act(async () => { fireEvent.click(btn); }); // lượt 2: treo
    await act(async () => { fireEvent.click(btn); }); // lượt 3: về ngay (maxOpen 7)
    await tick();
    expect(screen.getByText(/tối đa 7 lệnh/)).toBeTruthy();
    await act(async () => { pending[0](status(5)); }); // lượt 2 về muộn với số cũ
    await tick();
    expect(screen.queryByText(/tối đa 5 lệnh/)).toBeNull();
    expect(screen.getByText(/tối đa 7 lệnh/)).toBeTruthy();
  });

  it("đang có trạng thái mà lượt sau lỗi → vẫn hiện số cũ + dòng lỗi có Thử lại", async () => {
    Q = [{ st: status(3) }, { err: "timeout" }];
    await mount();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Làm mới trạng thái bot" })); });
    await tick();
    expect(screen.getByText(/tối đa 3 lệnh/)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/timeout · đang hiện trạng thái đọc lúc/);
    expect(screen.getByRole("button", { name: /Thử lại/ })).toBeTruthy();
  });
});

describe("22/12 ghi chú vốn tính lệnh lớn hơn ví", () => {
  const st = (extra) => ({ ...status(15), mode: "live", risk: 1.5, dailyStop: 20, wallet: { balance: 265.11, avail: 265.11 }, ...extra });
  it("vốn 500$, ví 265$ → nói mức thật so với ví", async () => {
    Q = [{ st: st({ settings: { capitalCap: 500 } }) }];
    await mount();
    const t = screen.getByText(/Các % trên tính theo vốn/).textContent;
    expect(t).toContain("ví đang $265");
    expect(t).toContain("$7,50 (2,8% ví)");
    expect(t).toContain("lỗ $100 (38% ví)");
  });
  it("không đặt vốn tính lệnh → không hiện", async () => {
    Q = [{ st: st({ settings: { capitalCap: 0 } }) }];
    await mount();
    expect(screen.queryByText(/Các % trên tính theo vốn/)).toBeNull();
  });
});
