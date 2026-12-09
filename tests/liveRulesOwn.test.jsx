// 09/12/2026 (sếp: "bỏ phần demo tự động hẳn đi, chỉ để nguyên phần tiền thật"): luật + danh sách mã của bot thật lưu riêng
// ở command.config.rules — app chép 1 lần từ phiên Demo, bot báo chạy bằng cấu hình riêng thì cất phiên Demo; sửa danh sách mã ngay ở Bot thật.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act } from "@testing-library/react";
import { makeData } from "./fixture.js";

const NOW = Date.now();
let DB;
const put = (id, data) => { DB[id] = { data, u: new Date(Date.now() + Math.random()).toISOString() }; };
vi.mock("../src/lib/supabase.js", () => ({
  WORKSPACE_TABLE: "qws_workspaces",
  supabase: {
    from: () => ({
      select: () => Object.assign(Promise.resolve({ data: Object.entries(DB).map(([id, v]) => ({ id, data: v.data, updated_at: v.u })), error: null }), {
        eq: (_, id) => ({ maybeSingle: async () => ({ data: DB[id] ? { data: DB[id].data, updated_at: DB[id].u } : null, error: null }) }),
      }),
      update: (row) => ({ eq: (_, id) => ({ eq: () => ({ select: async () => { put(id, row.data); return { data: [{ id }], error: null }; } }) }) }),
      insert: async (row) => { put(row.id, row.data); return { error: null }; },
    }),
    functions: { invoke: async () => ({ data: {}, error: null }) },
  },
}));
vi.mock("../src/components/ConfirmDialog.jsx", () => ({ ask: async () => true }));
const SESSION = { createdAt: 1, startAt: NOW - 30 * 86400000, stoppedAt: NOW - 3600000, cfg: { strategy: "sw3", coins: ["BTC", "ETH", "SOL"], riskPct: 1, maxOpen: 15 } };
const status = (rules) => ({ at: NOW, mode: "live", risk: 1, maxOpen: 15, dailyStop: 0, active: {}, events: [], rules });
let DATA, setSettings;
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1" } }), AuthProvider: ({ children }) => children }));

beforeEach(() => { DB = {}; setSettings = vi.fn(); DATA = { ...makeData(), isOwner: true, setSettings, settings: { paperBot: SESSION } }; });
afterEach(() => { cleanup(); localStorage.clear(); });
const tick = (ms = 60) => act(async () => { await new Promise((ok) => setTimeout(ok, ms)); });
async function mount() {
  const L = (await import("../src/pages/CoinLive.jsx")).default;
  await act(async () => { render(<L active />); });
  await tick();
}

describe("09/12 Bot thật tách khỏi Demo", () => {
  it("chưa có cấu hình riêng → chép luật + mốc bắt đầu từ phiên Demo vào command.config.rules, giữ nguyên cài đặt/khoá cũ", async () => {
    put("status", status("phiên Demo trong app")); put("command", { config: { mode: "live", notify: true }, keys: { live: { last4: "abcd" } } }); put("history", { trades: [] });
    await mount(); await tick(120);
    const c = DB.command.data;
    expect(c.config.rules.startAt).toBe(SESSION.startAt);
    expect(c.config.rules.cfg.coins).toEqual(["BTC", "ETH", "SOL"]);
    expect(c.config.mode).toBe("live");
    expect(c.keys.live.last4).toBe("abcd");
    // bot chưa báo chạy bằng cấu hình riêng → CHƯA cất phiên Demo
    expect(setSettings.mock.calls.some(([x]) => "paperBot" in x)).toBe(false);
  });

  it("bot báo 'cấu hình bot thật' → cất phiên Demo vào bản dự phòng (paperBot = null)", async () => {
    put("status", status("cấu hình bot thật")); put("command", { config: { mode: "live", rules: { startAt: SESSION.startAt, cfg: SESSION.cfg, at: 1 } } }); put("history", { trades: [] });
    await mount(); await tick(120);
    const call = setSettings.mock.calls.find(([x]) => "paperBot" in x)?.[0];
    expect(call.paperBot).toBeNull();
    expect(call.paperBotArchive.session).toEqual(SESSION);
  });

  it("danh sách mã: hiện đủ mã, bỏ 1 mã → lưu rules.cfg.coins + đổi mốc rules.at (bot áp dụng ngay)", async () => {
    DATA.settings = {};
    put("status", status("cấu hình bot thật")); put("command", { config: { mode: "live", rules: { startAt: SESSION.startAt, cfg: SESSION.cfg, at: 1 } } }); put("history", { trades: [] });
    await mount();
    expect(screen.queryByRole("button", { name: /Demo và Thật/ })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: /danh sách mã bot quét \(3\)/i })); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Bỏ ETH" })); });
    await tick(120);
    const r = DB.command.data.config.rules;
    expect(r.cfg.coins).toEqual(["BTC", "SOL"]);
    expect(r.at).toBeGreaterThan(1);
    expect(r.startAt).toBe(SESSION.startAt);
  });
});
