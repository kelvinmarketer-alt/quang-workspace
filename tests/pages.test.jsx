// Kiểm thử MỞ TỪNG TRANG + thao tác dễ sập (01/11): trang nào lỗi khi hiển thị là chặn bản cập nhật.
// Dữ liệu mẫu ở fixture.js; Supabase giả lập ở setup.js (không gọi mạng).
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Suspense } from "react";
import { makeData } from "./fixture.js";

let DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1", email: "chu@example.com" }, signOut: async () => {}, changePassword: async () => ({}) }), AuthProvider: ({ children }) => children }));
// Bắt lỗi React (vd "Rendered fewer hooks") SUỐT cả bài — kể cả lỗi xảy ra sau khi bấm / đổi ô chọn.
// React có thể nuốt lỗi khi vẽ lại → bắt cả console.error lẫn lỗi ném ra ngoài.
let errors = [], spy;
beforeEach(() => {
  errors = [];
  spy = vi.spyOn(console, "error").mockImplementation((...a) => { const m = String(a[0]?.message || a[0]); if (!/act\(|not wrapped|ReactDOMTestUtils|width\(0\)|height\(0\)/.test(m)) errors.push(m.slice(0, 300)); });
});
afterEach(() => { spy.mockRestore(); cleanup(); DATA = makeData(); });
const onWinErr = (e) => { errors.push(String(e.error?.message || e.message).slice(0, 300)); e.preventDefault(); };
window.addEventListener("error", onWinErr);

async function mount(el, path = "/") {
  let r;
  await act(async () => { r = render(<MemoryRouter initialEntries={[path]}><Suspense fallback={<div>đang tải</div>}>{el}</Suspense></MemoryRouter>); });
  await act(async () => { await new Promise((ok) => setTimeout(ok, 50)); });
  return { ...r, errors };
}
// Đổi giá trị / bấm có bắt lỗi ném ra (React 18 ném lỗi vẽ lại qua act)
async function safely(fn) { try { await act(async () => { fn(); await new Promise((ok) => setTimeout(ok, 20)); }); } catch (e) { errors.push(String(e?.message || e).slice(0, 300)); } }

const PAGES = [
  ["Tổng quan", () => import("../src/pages/Dashboard.jsx"), "/"],
  ["Trung tâm báo cáo", () => import("../src/pages/Reports.jsx"), "/bao-cao"],
  ["Khách & Dự án", () => import("../src/pages/Customers.jsx"), "/khach-hang"],
  ["Kế toán", () => import("../src/pages/Ketoan.jsx"), "/ke-toan"],
  ["Quỹ / Dòng tiền", () => import("../src/pages/Funds.jsx"), "/quy"],
  ["Công việc", () => import("../src/pages/Tasks.jsx"), "/cong-viec"],
  ["Tài nguyên", () => import("../src/pages/Resources.jsx"), "/tai-nguyen"],
  ["Tài sản", () => import("../src/pages/Assets.jsx"), "/tai-san"],
  ["Tài khoản & Thẻ", () => import("../src/pages/Vault.jsx"), "/tai-khoan"],
  ["Quảng cáo", () => import("../src/pages/Ads.jsx"), "/quang-cao"],
  ["Website", () => import("../src/pages/Web.jsx"), "/website"],
  ["Fanpage", () => import("../src/pages/Fanpage.jsx"), "/fanpage"],
  ["Cài đặt", () => import("../src/pages/Settings.jsx"), "/cai-dat"],
  ["Kho tài liệu", () => import("../src/pages/Library.jsx"), "/kho-tai-lieu"],
  ["Bot Demo (CoinBot, tách file 28/11)", () => import("../src/pages/CoinBot.jsx"), "/coin"],
];

describe("mở từng trang không lỗi", () => {
  for (const [name, load, path] of PAGES) {
    it(name, async () => {
      const C = (await load()).default;
      const { errors, container } = await mount(<C />, path);
      expect(errors).toEqual([]);
      expect(container.textContent.length).toBeGreaterThan(20);
    });
  }
});

describe("Kế toán: 3 tab (11/12 gộp Công nợ vào Thu nhập; 14/12 bỏ mục Chi phí cố định)", () => {
  it("Thu nhập (+ mục Công nợ) → Thu chi → Tài sản → Thu nhập, không còn mục Chi phí cố định", async () => {
    const K = (await import("../src/pages/Ketoan.jsx")).default;
    const { errors } = await mount(<K />, "/ke-toan");
    expect(screen.queryByRole("button", { name: /^Chi phí$/ })).toBeNull();
    await safely(() => fireEvent.click(screen.getAllByRole("button", { name: /^Công nợ/ })[0]));
    for (const t of ["Thu chi", "Tài sản", "Thu nhập"]) {
      await safely(() => fireEvent.click(screen.getAllByRole("button", { name: new RegExp(`^${t}$`) })[0]));
      if (t === "Thu chi") expect(screen.queryByRole("button", { name: /^Chi phí cố định/ })).toBeNull();
    }
    expect(errors).toEqual([]);
  });
});

describe("form Thêm dự án", () => {
  it("13/11: chỉ còn loại Lương — chọn mảng việc không sập, lưu ra category Lương + service", async () => {
    const { ProjectModal } = await import("../src/pages/Projects.jsx");
    const onSave = vi.fn();
    const { errors } = await mount(<ProjectModal initial={{ name: "", customerId: "c1", category: "Lương", service: "Khác", status: "doing", note: "" }} customers={DATA.customerList} onClose={() => {}} onSave={onSave} />);
    const sel = [...document.querySelectorAll("select")].find((s) => [...s.options].some((o) => o.value === "ADS"));
    expect(sel).toBeTruthy();
    expect([...sel.options].some((o) => o.value === "Lương")).toBe(false);
    for (const v of ["Web", "ADS", "Seo"]) await safely(() => fireEvent.change(sel, { target: { value: v } }));
    await safely(() => fireEvent.click(screen.getByRole("button", { name: "Tạo dự án" })));
    expect(errors).toEqual([]);
    expect(onSave.mock.calls[0][0]).toMatchObject({ category: "Lương", service: "Seo" });
  });
});

describe("thành viên", () => {
  it("không thấy tab Đầu tư / Bot thật của Coin", async () => {
    DATA = makeData({ isOwner: false, ownerId: "chu", perms: ["coin", "coinMarket", "coinDemo"] });
    const C = (await import("../src/pages/Coin.jsx")).default;
    const { container } = await mount(<C />, "/coin");
    expect(container.textContent).not.toMatch(/Bot thật/);
    expect(container.textContent).not.toMatch(/Đầu tư/);
  });
});

// Nến giả cho Binance (không gọi mạng thật)
const fakeKlines = () => Array.from({ length: 120 }, (_, i) => { const t = 1_700_000_000_000 + i * 3_600_000, o = 100 + Math.sin(i / 5) * 5; return [t, o, o + 2, o - 2, o + Math.cos(i / 3), 1000 + i, t + 1, 0, 0, 500]; });

describe("Coin · nhiều biểu đồ (05/11)", () => {
  it("chọn 4 ô → 4 biểu đồ, đổi khung 1 ô + đổi nhãn không sập", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u) => ({ ok: true, status: 200, json: async () => (String(u).includes("/klines") ? fakeKlines() : { lastPrice: "101", priceChangePercent: "1.2", quoteVolume: "1" }) })));
    localStorage.removeItem("qws_mkt_grid");
    const M = (await import("../src/pages/CoinMarket.jsx")).default;
    const { errors } = await mount(<M />, "/coin");
    await safely(() => fireEvent.click(screen.getByRole("button", { name: "4" })));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 80)); });
    const cellSelects = screen.getAllByRole("combobox", { name: /Coin ô/ });
    expect(cellSelects.length).toBe(4);
    expect(screen.getByRole("button", { name: "Đường ngang" })).toBeTruthy(); // chủ có thanh công cụ vẽ (06/11)
    await safely(() => fireEvent.click(screen.getAllByRole("button", { name: "M15" })[1]));
    await safely(() => fireEvent.change(cellSelects[2], { target: { value: "ETH" } }));
    await safely(() => fireEvent.click(screen.getByRole("button", { name: /^Giá GD nhiều nhất:/ })));
    await safely(() => fireEvent.click(screen.getByRole("button", { name: "1 ô" })));
    expect(screen.queryAllByRole("combobox", { name: /Coin ô/ }).length).toBe(0);
    expect(JSON.parse(localStorage.getItem("qws_mkt_tags")).poc).toBe("full"); // lớp tắt sẵn → bấm 1 lần là bật
    // jsdom không có canvas thật → thư viện biểu đồ báo "Value is null" khi đo trục giá (máy thật không có); lỗi khác vẫn chặn
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    vi.unstubAllGlobals();
  });
});

describe("thành viên · Thị trường Coin", () => {
  it("không có công cụ vẽ (hình vẽ chỉ của chủ)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => [] })));
    DATA = makeData({ isOwner: false, ownerId: "chu", perms: ["coin", "coinMarket", "coinDemo"], settings: { coinDrawings: { BTC: [{ id: "x", type: "hline", price: 1 }] } } });
    const M = (await import("../src/pages/CoinMarket.jsx")).default;
    await mount(<M />, "/coin");
    expect(screen.queryByRole("button", { name: "Đường ngang" })).toBeNull();
    vi.unstubAllGlobals();
  });
});

// ---- 09/11: Trade COIN (gộp Demo + Bot thật) · Trade Forex · Thị trường Forex ----
// 01/12: đổi tên Bot Coin / Bot Forex; Thị trường tách thành trang riêng /thi-truong
describe("Coin · Bot Coin / Bot Forex (09/11 → 01/12)", () => {
  const stubNet = () => vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => [] })));
  it("thanh tab: Bot Coin, không còn Thị trường / Demo tự động / Bot thật / EA MT5 ở hàng trên; Bot Forex ẩn khi cầu nối MT5 chưa chạy (10/11)", async () => {
    stubNet(); localStorage.removeItem("qws_coin_tab");
    const C = (await import("../src/pages/Coin.jsx")).default;
    const { container } = await mount(<C />, "/coin");
    const tabs = [...container.querySelectorAll("button")].map((b) => b.textContent.trim());
    expect(tabs.some((t) => /Bot Coin/.test(t))).toBe(true);
    expect(tabs.some((t) => /^Thị trường$/.test(t))).toBe(false); // 01/12: thành trang riêng
    expect(tabs.some((t) => /Bot Forex/.test(t))).toBe(false); // test không có dữ liệu cầu nối MT5 → tab ẩn
    expect(tabs.some((t) => /^EA MT5$/.test(t))).toBe(false);
    vi.unstubAllGlobals();
  });
  it("link cũ ?tab=live mở Bot Coin (chỉ còn Bot thật); ?tab=mt5 mở Bot Forex", async () => {
    stubNet(); localStorage.removeItem("qws_coin_tab"); localStorage.removeItem("qws_trade_sub");
    const C = (await import("../src/pages/Coin.jsx")).default;
    const { errors, unmount } = await mount(<C />, "/coin?tab=live");
    expect(localStorage.getItem("qws_coin_tab")).toBe("trade");
    expect(localStorage.getItem("qws_trade_sub")).toBe("live");
    expect(screen.queryByRole("button", { name: /Demo tự động/ })).toBeNull(); // 09/12: bỏ hẳn tab Demo — chỉ còn Bot thật
    unmount();
    await mount(<C />, "/coin?tab=mt5");
    expect(localStorage.getItem("qws_coin_tab")).toBe("forex");
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    vi.unstubAllGlobals();
  });
  it("tab nhớ cũ = Thị trường → mở Tổng quan (không nhảy trang); link ?tab=fxmarket → chuyển sang /thi-truong", async () => {
    stubNet(); localStorage.setItem("qws_coin_tab", "market");
    const C = (await import("../src/pages/Coin.jsx")).default;
    const { errors, container, unmount } = await mount(<C />, "/coin");
    expect(container.textContent).not.toMatch(/Thị trường Forex · MT5/);
    unmount();
    await mount(<C />, "/coin?tab=fxmarket");
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    localStorage.removeItem("qws_coin_tab");
    vi.unstubAllGlobals();
  });
});

// ---- 01/12: trang Thị trường kiểu TradingView ----
describe("Thị trường (/thi-truong)", () => {
  class FakeWS { constructor() { FakeWS.n = (FakeWS.n || 0) + 1; } close() {} }
  it("danh sách theo dõi Coin + Forex, ô tìm gợi ý; Forex không sập khi cầu nối MT5 chưa chạy", async () => {
    vi.stubGlobal("fetch", vi.fn(async (u) => ({ ok: true, status: 200, json: async () => (/ticker\/24hr$/.test(String(u)) ? [{ symbol: "SOLUSDT", lastPrice: "150", openPrice: "140", highPrice: "155", lowPrice: "139", quoteVolume: "1000000" }, { symbol: "SOLVUSDT", lastPrice: "0.01", openPrice: "0.01", highPrice: "0.01", lowPrice: "0.01", quoteVolume: "10" }] : []) })));
    vi.stubGlobal("WebSocket", FakeWS);
    localStorage.setItem("qws_tv_v", "forex");
    const M = (await import("../src/pages/Market.jsx")).default;
    const { errors, container } = await mount(<M />, "/thi-truong");
    expect(container.textContent).toMatch(/Coin · Binance/);
    // 09/12: vàng/bạc/dầu/EURUSD… lấy giá công khai (Binance/Kraken) — không cần cầu nối MT5; chỉ số (US500…) vẫn chờ MT5
    expect(container.textContent).toMatch(/Forex · Binance, Kraken/);
    expect(container.textContent).toMatch(/MT5 tắt · chỉ số chờ/);
    expect(container.textContent).not.toMatch(/Cầu nối giá MT5 chưa chạy/);
    const box = screen.getByRole("combobox", { name: "Tìm mã" });
    await act(async () => { fireEvent.change(box, { target: { value: "sol" } }); });
    await waitFor(() => expect(screen.getAllByRole("option").length).toBeGreaterThan(0));
    expect(screen.getAllByRole("option")[0].textContent).toMatch(/SOLUSDT/);
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    localStorage.removeItem("qws_tv_v");
    vi.unstubAllGlobals();
  });
});

describe("Thị trường Forex · có dữ liệu MT5 (09/11)", () => {
  it("hiện giá + nến + AI + cảnh báo giá; không có Futures/Spot, dòng tiền lớn; không sập", async () => {
    vi.resetModules();
    const T0 = 1_700_000_000;
    const bars = Array.from({ length: 320 }, (_, i) => { const o = 2600 + Math.sin(i / 7) * 30, c = 2600 + Math.sin((i + 1) / 7) * 30; return { time: T0 + i * 3600, open: o, high: Math.max(o, c) + 4, low: Math.min(o, c) - 4, close: c, volume: 200 + i, buy: 100 + i / 2, sell: 100 + i / 2, nf: true }; });
    const q = { ts: Date.now(), live: true, ok: ["XAUUSD"], missing: [], q: { XAUUSD: { bid: 2650.12, ask: 2650.4, digits: 2, f: { "4h": [bars[319].time, 1, 2, 0.5, 1.5, 9], "1d": [T0, 2600, 2660, 2590, 2650, 1] } } } };
    vi.doMock("../src/lib/mt5Source.js", async (orig) => ({
      ...(await orig()),
      mt5Klines: async () => bars, mt5Ticker: async () => ({ price: 2650.12, chg: 1.9, vol: 0 }), mt5Exists: async () => true,
      subscribeQuotes: (cb) => { cb(q); return () => {}; },
      useMt5Feed: () => ({ q, err: null, loaded: true, ts: q.ts, online: true, ok: q.ok, missing: [] }),
      useMt5Live: () => {},
    }));
    localStorage.removeItem("qws_fx_grid"); localStorage.removeItem("qws_fx_sym");
    localStorage.setItem("qws_fx_src", JSON.stringify("mt5")); // 09/12: người dùng chọn nguồn MT5 → vẫn chạy như cũ
    const M = (await import("../src/pages/CoinMarket.jsx")).default;
    const { errors, container } = await mount(<M venue="forex" />, "/coin");
    const t = container.textContent;
    expect(t).toMatch(/MT5 đang gửi giá/);
    expect(t).toMatch(/XAUUSD/);
    expect(t).not.toMatch(/Dòng tiền lớn/);
    expect(t).toMatch(/Cảnh báo giá/); // 09/11: Forex có cảnh báo giá riêng (qua Worker + cầu nối MT5)
    expect(screen.queryByRole("button", { name: "Futures" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Spot" })).toBeNull();
    expect(screen.getAllByRole("button", { name: /Phân tích/ }).length).toBeGreaterThan(0);
    await safely(() => fireEvent.click(screen.getByRole("button", { name: "4" })));
    await act(async () => { await new Promise((ok) => setTimeout(ok, 80)); });
    expect(screen.getAllByRole("combobox", { name: /Coin ô/ }).length).toBe(4);
    expect(JSON.parse(localStorage.getItem("qws_fx_grid")).cells[0].sym).toBe("XAUUSD"); // lưới Forex tách khỏi lưới Coin
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    vi.doUnmock("../src/lib/mt5Source.js"); localStorage.removeItem("qws_fx_src");
  });
});

describe("Cảnh báo giá Forex (09/11)", () => {
  it("Forex chỉ hiện cảnh báo market=mt5, Coin chỉ hiện cảnh báo Binance; link ?v=forex (01/12: trang /thi-truong) mở Forex", async () => {
    vi.resetModules();
    const T0 = 1_700_000_000;
    const bars = Array.from({ length: 320 }, (_, i) => { const o = 2600 + Math.sin(i / 7) * 30, c = 2600 + Math.sin((i + 1) / 7) * 30; return { time: T0 + i * 3600, open: o, high: Math.max(o, c) + 4, low: Math.min(o, c) - 4, close: c, volume: 200 + i, buy: 100, sell: 100, nf: true }; });
    const q = { ts: Date.now(), live: true, ok: ["XAUUSD"], missing: [], q: { XAUUSD: { bid: 2650.12, ask: 2650.4, digits: 2, f: { "4h": [bars[319].time, 1, 2, 0.5, 1.5, 9], "1d": [T0, 2600, 2660, 2590, 2650, 1] } } } };
    vi.doMock("../src/lib/mt5Source.js", async (orig) => ({ ...(await orig()), mt5Klines: async () => bars, mt5Ticker: async () => ({ price: 2650.12, chg: 1.9, vol: 0 }), subscribeQuotes: (cb) => { cb(q); return () => {}; }, useMt5Feed: () => ({ q, err: null, loaded: true, ts: q.ts, online: true, ok: q.ok, missing: [] }), useMt5Live: () => {} }));
    vi.doMock("../src/lib/coinShared.js", async (orig) => ({ ...(await orig()), mergeCmd: async () => ({ error: null }) }));
    const rows = { command: { priceAlerts: [{ id: "a1", symbol: "XAUUSD", market: "mt5", op: ">=", price: 2700, createdAt: 1 }, { id: "a2", symbol: "BTCUSDT", market: "futures", op: ">=", price: 99999, createdAt: 2 }] } };
    vi.doMock("../src/lib/supabase.js", async () => {
      const mk = (id) => ({ data: rows[id] ? { data: rows[id] } : null, error: null });
      const chain = () => { const p = Promise.resolve({ data: null, error: null }); const c = new Proxy(() => {}, { get: (_, k) => (k === "then" ? p.then.bind(p) : k === "eq" ? (_c, id) => ({ maybeSingle: async () => mk(id), then: (f) => Promise.resolve(mk(id)).then(f) }) : () => c), apply: () => c }); return c; };
      return { WORKSPACE_TABLE: "qws_workspaces", supabase: { from: () => chain(), rpc: () => chain(), functions: { invoke: async () => ({ data: {}, error: null }) }, auth: { getUser: async () => ({ data: { user: { id: "u1" } } }), getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} } };
    });
    vi.stubGlobal("WebSocket", class { close() {} });
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => [] })));
    localStorage.removeItem("qws_tv_v"); localStorage.setItem("qws_fx_sym", JSON.stringify("XAUUSD"));
    localStorage.setItem("qws_mkt_tab", JSON.stringify("alert")); // 09/12: dưới biểu đồ chia tab — mở tab Cảnh báo giá
    localStorage.removeItem("qws_fx_grid"); // test trước để lại lưới 4 ô → trang nặng, máy chậm thì quá hạn chờ
    await import("../src/components/market/PriceAlerts.jsx"); await import("../src/pages/CoinMarket.jsx"); // nạp trước phần tải lười — chạy cả bộ máy bận thì nạp lúc chờ quá hạn
    const M = (await import("../src/pages/Market.jsx")).default;
    const { errors } = await mount(<M />, "/thi-truong?v=forex");
    await act(async () => { await new Promise((ok) => setTimeout(ok, 120)); });
    // 28/11: chờ tới khi có nội dung (tối đa 5 giây) thay vì chờ cố định — chạy song song cả bộ kiểm thử thì máy chậm hơn
    await act(async () => { await vi.waitFor(() => expect(document.body.textContent).toMatch(/XAUUSD ≥ 2\.700/), { timeout: 9000, interval: 50 }); });
    const txt = document.body.textContent;
    expect(txt).toMatch(/XAUUSD/);
    expect(txt).toMatch(/Cảnh báo giá · 1 đang chờ/); // 2 cảnh báo trên cloud, tab Forex chỉ đếm cảnh báo MT5
    expect(txt).toMatch(/XAUUSD ≥ 2\.700/);
    expect(txt).not.toMatch(/BTC ≥ 99\.999/);
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    vi.doUnmock("../src/lib/mt5Source.js"); vi.doUnmock("../src/lib/coinShared.js"); vi.doUnmock("../src/lib/supabase.js");
    vi.unstubAllGlobals(); localStorage.removeItem("qws_tv_v"); localStorage.removeItem("qws_mkt_tab");
  });
});

describe("Thị trường Forex · lệnh EA MT5 trên biểu đồ (09/11)", () => {
  it("có dòng 'Hiện lệnh EA MT5' + thống kê lệnh của mã đang xem; tắt được; không sập", async () => {
    vi.resetModules();
    const T0 = 1_700_000_000;
    const bars = Array.from({ length: 320 }, (_, i) => { const o = 2600 + Math.sin(i / 7) * 30, c = 2600 + Math.sin((i + 1) / 7) * 30; return { time: T0 + i * 3600, open: o, high: Math.max(o, c) + 4, low: Math.min(o, c) - 4, close: c, volume: 200 + i, buy: 100, sell: 100, nf: true }; });
    const q = { ts: Date.now(), live: true, ok: ["XAUUSD"], missing: [], q: { XAUUSD: { bid: 2650.12, ask: 2650.4, digits: 2, f: { "4h": [bars[319].time, 1, 2, 0.5, 1.5, 9], "1d": [T0, 2600, 2660, 2590, 2650, 1] } } } };
    const ea = { loaded: true, hist: { trades: [{ id: 1, sym: "XAUUSD", side: 1, t_in: (T0 + 200 * 3600) * 1000, t_out: (T0 + 210 * 3600) * 1000, pnl: 15, risk: 10, R: 1.5, closed: true }, { id: 2, sym: "XAUUSD", side: -1, t_in: (T0 + 250 * 3600) * 1000, t_out: (T0 + 260 * 3600) * 1000, pnl: -10, risk: 10, R: -1, closed: true }] }, st: { positions: [{ ticket: 3, sym: "XAUUSD", side: 1, open: 2640, sl: 2600, tp: null, t: (T0 + 300 * 3600) * 1000 }], orders: [] } };
    vi.doMock("../src/lib/mt5Source.js", async (orig) => ({ ...(await orig()), mt5Klines: async () => bars, mt5Ticker: async () => ({ price: 2650.12, chg: 1.9, vol: 0 }), subscribeQuotes: (cb) => { cb(q); return () => {}; }, useMt5Feed: () => ({ q, err: null, loaded: true, ts: q.ts, online: true, ok: q.ok, missing: [] }), useMt5Live: () => {}, useEaTrades: () => ea }));
    localStorage.setItem("qws_chart_clean_v1", "1"); localStorage.setItem("qws_fx_ea", "true"); localStorage.removeItem("qws_fx_grid"); localStorage.setItem("qws_fx_sym", JSON.stringify("XAUUSD"));
    const M = (await import("../src/pages/CoinMarket.jsx")).default;
    const { errors, container } = await mount(<M venue="forex" />, "/coin");
    await act(async () => { await vi.waitFor(() => expect(container.textContent).toMatch(/lệnh EA L\/S/), { timeout: 5000, interval: 50 }); });
    expect(container.textContent).toMatch(/Hiện lệnh EA MT5/);
    expect(container.textContent).toMatch(/3 lệnh XAUUSD:\s*1 thắng\s*·\s*1 thua\s*·\s*1 đang mở/);
    expect(container.textContent).toMatch(/lệnh EA L\/S/);
    const box = screen.getByRole("checkbox", { name: /Hiện lệnh EA MT5/ });
    await safely(() => fireEvent.click(box));
    expect(container.textContent).not.toMatch(/3 lệnh XAUUSD/);
    expect(JSON.parse(localStorage.getItem("qws_fx_ea"))).toBe(false);
    expect(errors.filter((m) => m !== "Value is null")).toEqual([]);
    localStorage.removeItem("qws_fx_ea");
    vi.doUnmock("../src/lib/mt5Source.js");
  });
});

