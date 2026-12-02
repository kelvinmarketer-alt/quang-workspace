// 03/12: Hiệu quả Website vòng 2 — thẻ web có nút Thử lại riêng (không lồng nút), chú thích nguồn bấm bằng bàn phím,
// không tải trùng lúc mở trang, kết quả cũ về muộn không đè số mới, tự làm mới khi đang xem (giữ số cũ lúc tải),
// web lỗi không bị gom vào "chưa có số", kỳ Hôm nay không kẹt "Đang lấy số…", số kiểu Việt, ẩn web hỏi bằng popup app.
// Toàn bộ là số / tên miền GIẢ.
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, fireEvent, cleanup, act, within, renderHook } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { StrictMode } from "react";
import axe from "axe-core";
import { makeData } from "./fixture.js";

let DATA;
const freshData = () => ({ ...makeData(), isOwner: true, settings: { reportLinks: {}, measureSkip: {} }, setSettings: vi.fn() });
DATA = freshData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const defer = () => { let ok, fail; const p = new Promise((a, b) => { ok = a; fail = b; }); return { p, ok, fail }; };

// Google giả: 2 web Search Console (a.vn, b.vn) + 1 GA4 ghép a.vn. G.sum[domain] = hàm trả số tổng theo ngày (có thể ném lỗi / chờ)
const G = { props: 0, sumCalls: [], sum: {} };
const gscRow = (clicks) => [{ keys: [day(-5)], clicks, impressions: clicks * 10, ctr: 10, position: 4 }];
vi.mock("../src/lib/google.js", async (orig) => ({ ...(await orig()),
  listGoogleProps: vi.fn(async () => { G.props++; return { props: [{ kind: "gsc", prop_id: "sc-domain:a.vn" }, { kind: "gsc", prop_id: "sc-domain:b.vn" }, { kind: "ga4", prop_id: "111", name: "a.vn - GA4" }], conn: null }; }),
  gscQuery: vi.fn(async (site, { dims }) => {
    const d = site.replace("sc-domain:", "");
    if (dims[0] === "date") { G.sumCalls.push(d); return (G.sum[d] || (() => gscRow(1)))(); }
    return [];
  }),
  gaReport: vi.fn(async (_p, { dims = [], ranges }) => {
    if (dims[0] === "sessionSource") return [{ sessionSource: "google", sessionMedium: "organic", dateRange: "date_range_0", sessions: 40, activeUsers: 30, engagementRate: 0.6, keyEvents: 2 },
      { sessionSource: "zalo", sessionMedium: "referral", dateRange: "date_range_0", sessions: 10, activeUsers: 8, engagementRate: 0.3, keyEvents: 0 }];
    if (!dims.length && ranges.length === 2) return [{ dateRange: "date_range_0", activeUsers: 50, sessions: 60, engagementRate: 0.5, keyEvents: 3 }, { dateRange: "date_range_1", activeUsers: 40, sessions: 50, engagementRate: 0.5, keyEvents: 2 }];
    return [];
  }),
}));
// Tự làm mới: bắt tham số trang truyền vào để gọi tay (thay cho đợi 30 phút)
let AUTO = null;
vi.mock("../src/lib/visibleRefresh.js", async (orig) => ({ ...(await orig()), useVisibleRefresh: (fn, ms, enabled, getLast) => { AUTO = { fn, ms, enabled, getLast }; } }));

const { acceptSum, isBusy, cached, clearWebCache, useSiteSums } = await import("../src/lib/webSums.js");
const { SiteCard, SourceBar, Delta, WEB_AUTO_MS } = await import("../src/pages/Web.jsx");
const { ConfirmHost } = await import("../src/components/ConfirmDialog.jsx");
const { rangesOf } = await import("../src/lib/webData.js");
const Web = (await import("../src/pages/Web.jsx")).default;

const flush = async (ms = 60) => { await act(async () => { await new Promise((ok) => setTimeout(ok, ms)); }); };
async function mountWeb(path = "/website", strict = false) {
  const tree = <MemoryRouter initialEntries={[path]}><ConfirmHost /><Web /></MemoryRouter>;
  let r;
  await act(async () => { r = render(strict ? <StrictMode>{tree}</StrictMode> : tree); });
  await flush();
  return r;
}
const card = (domain) => screen.getByRole("button", { name: `Xem chi tiết ${domain}` }).closest(".card");

beforeEach(() => {
  clearWebCache(); G.props = 0; G.sumCalls = []; G.sum = {}; AUTO = null;
  try { localStorage.clear(); localStorage.setItem("qws_web_view", JSON.stringify("cards")); } catch { /* bỏ qua */ }
});
afterEach(() => { cleanup(); DATA = freshData(); });

describe("webSums — cache + nhận kết quả theo thứ tự", () => {
  it("acceptSum: lượt cũ về sau lượt mới → bỏ", () => {
    const newer = acceptSum(undefined, 5, { n: "mới" }, 1);
    expect(acceptSum(newer, 3, { n: "cũ" }, 0)).toBe(newer);
    expect(acceptSum(newer, 6, { n: "mới hơn" }, 1).v.n).toBe("mới hơn");
  });
  it("isBusy: chưa có / đang tải / số của lần làm mới trước", () => {
    expect(isBusy(undefined, 0)).toBe(true);
    expect(isBusy({ gen: 0, busy: true }, 0)).toBe(true);
    expect(isBusy({ gen: 0 }, 1)).toBe(true);
    expect(isBusy({ gen: 1 }, 1)).toBe(false);
  });
  it("cached: 2 nơi hỏi cùng lúc = 1 lần tải; kết quả có lỗi không giữ lại", async () => {
    const fn = vi.fn(async () => ({ errors: ["GSC: lỗi mạng"] }));
    const keep = (v) => !v.errors.length;
    const [x, y] = await Promise.all([cached("k1", fn, keep), cached("k1", fn, keep)]);
    expect(x).toBe(y);
    expect(fn).toHaveBeenCalledTimes(1);
    await cached("k1", fn, keep); // lỗi không giữ → tải lại thật
    expect(fn).toHaveBeenCalledTimes(2);
    const ok = vi.fn(async () => ({ errors: [] }));
    await cached("k2", ok, keep); await cached("k2", ok, keep);
    expect(ok).toHaveBeenCalledTimes(1);
  });
  it("useSiteSums: lượt làm mới trước về MUỘN không đè số lượt sau", async () => {
    const R = rangesOf({ since: day(-29), until: day(0) });
    const sites = [{ domain: "a.vn", gsc: "sc-domain:a.vn", ga: null }];
    const d1 = defer(), d2 = defer();
    G.sum["a.vn"] = () => d1.p;
    const { result, rerender } = renderHook(({ gen }) => useSiteSums(sites, R, gen), { initialProps: { gen: 0 } });
    G.sum["a.vn"] = () => d2.p;
    clearWebCache();
    rerender({ gen: 1 });
    await act(async () => { d2.ok(gscRow(20)); await d2.p; });
    await flush(10);
    expect(result.current.get(sites[0]).gsc.cur.clicks).toBe(20);
    await act(async () => { d1.ok(gscRow(10)); await d1.p; });
    await flush(10);
    expect(result.current.get(sites[0]).gsc.cur.clicks).toBe(20);
    expect(result.current.busy(sites[0])).toBe(false);
  });
});

describe("thẻ web + chú thích nguồn", () => {
  const site = { domain: "loi.vn", gsc: "sc-domain:loi.vn", ga: null };
  const sum = { domain: "loi.vn", gsc: null, ga: null, errors: ["GSC: hết hạn mức"], sources: [{ key: "google", label: "Google tìm kiếm", color: "#4285F4", share: 80, cur: { sessions: 80 } }, { key: "direct", label: "Truy cập thẳng", color: "#94a3b8", share: 20, cur: { sessions: 20 } }] };
  it("thẻ lỗi có nút Thử lại riêng, không nút nào lồng trong nút", () => {
    const onOpen = vi.fn(), onRetry = vi.fn();
    const { container } = render(<SiteCard site={site} sum={sum} onOpen={onOpen} onRetry={onRetry} />);
    for (const b of container.querySelectorAll("button")) expect(b.querySelector("button, a, [role=button], input, select")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại tải số loi.vn" }));
    expect(onRetry).toHaveBeenCalledWith(site);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Xem chi tiết loi.vn" }));
    expect(onOpen).toHaveBeenCalledWith("loi.vn");
    expect(container.textContent).toContain("GSC: hết hạn mức");
  });
  it("chú thích nguồn là <button> thật (Tab/Enter được), aria-pressed + hiện số phiên", () => {
    const { container } = render(<SourceBar groups={sum.sources} />);
    expect(container.querySelector("[role=button]")).toBeNull();
    const b = screen.getByRole("button", { name: /Google tìm kiếm: 80,0% phiên/ });
    expect(b.tagName).toBe("BUTTON");
    expect(b.getAttribute("type")).toBe("button");
    b.focus();
    expect(document.activeElement).toBe(b);
    fireEvent.click(b);
    expect(b.getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(b); // không bị dựng lại → giữ tiêu điểm bàn phím
    expect(container.textContent).toContain("Google tìm kiếm: 80 phiên");
    fireEvent.click(b);
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });
  it("% thay đổi lớn có dấu chấm nghìn (vi-VN)", () => {
    const { container } = render(<Delta cur={12440} prev={1000} />);
    expect(container.textContent).toBe("1.144%");
    expect(container.querySelector("[aria-label]").getAttribute("aria-label")).toBe("tăng 1.144% so kỳ trước");
  });
});

describe("trang Website", () => {
  it("mở trang không tải trùng: 1 lần danh sách web + 1 lần số mỗi web", async () => {
    G.sum["a.vn"] = () => gscRow(1234);
    await mountWeb();
    expect(G.props).toBe(1);
    expect(G.sumCalls.sort()).toEqual(["a.vn", "b.vn"]);
    expect(card("a.vn").textContent).toContain("1.234");
    // khổ 390px: lưới thẻ dùng cột minmax(0,1fr) → tên miền dài không đẩy thẻ tràn ngang (đã đo trên Chrome 390px)
    expect(card("a.vn").parentElement.className).toContain("grid-cols-1");
  });
  it("chi tiết web chưa có số theo ngày / thiết bị: báo rõ thay vì khung trống", async () => {
    G.sum["b.vn"] = () => [];
    const { container } = await mountWeb("/website?site=b.vn");
    expect(container.ownerDocument.body.textContent).toContain("Chưa có số theo ngày trong kỳ này");
    fireEvent.click(screen.getByRole("button", { name: "Thiết bị & khu vực" }));
    expect(container.ownerDocument.body.textContent).toContain("Chưa có số thiết bị / khu vực trong kỳ này");
  });
  it("StrictMode (hiệu ứng chạy 2 lần): số mỗi web vẫn chỉ tải 1 lần", async () => {
    // (danh sách web: listGoogleProps tự giữ lời hứa 5 phút trong google.js → cũng 1 lần gọi máy chủ)
    await mountWeb("/website", true);
    expect(G.sumCalls.sort()).toEqual(["a.vn", "b.vn"]);
  });

  it("1 web lỗi: thẻ hiện lỗi + Thử lại (không bị gom vào 'chưa có số'), bấm chỉ tải lại web đó", async () => {
    let fail = true;
    G.sum["b.vn"] = async () => { if (fail) throw new Error("Google lỗi 503"); return gscRow(7); };
    await mountWeb();
    const c = card("b.vn");
    expect(c.closest("details")).toBeNull();
    expect(c.textContent).toContain("Google lỗi 503");
    expect(screen.getByRole("alert").textContent).toContain("1 web lỗi khi lấy số (b.vn)");
    G.sumCalls = []; fail = false;
    await act(async () => { fireEvent.click(within(c).getByRole("button", { name: "Thử lại tải số b.vn" })); });
    await flush();
    expect(G.sumCalls).toEqual(["b.vn"]);
    expect(card("b.vn").textContent).not.toContain("Google lỗi 503");
    expect(screen.queryByText(/web lỗi khi lấy số/)).toBeNull();
  });

  it("trợ năng (axe): thẻ web có nút Thử lại + chú thích nguồn không vi phạm nút lồng nút", async () => {
    G.sum["b.vn"] = async () => { throw new Error("Google lỗi 503"); };
    const { container } = await mountWeb();
    expect(container.querySelectorAll(".card button").length).toBeGreaterThan(3);
    const r = await axe.run(container, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } } });
    expect(r.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
  });

  it("tự làm mới chỉ khi đang xem (30 phút) — số cũ vẫn hiện trong lúc tải, xong thay số mới", async () => {
    G.sum["a.vn"] = () => gscRow(1234);
    await mountWeb();
    expect(AUTO.enabled).toBe(true);
    expect(AUTO.ms).toBe(WEB_AUTO_MS);
    expect(WEB_AUTO_MS).toBe(30 * 60000);
    const d = defer();
    G.sum["a.vn"] = () => d.p;
    G.props = 0;
    await act(async () => { AUTO.fn(); });
    await flush();
    expect(G.props).toBe(1);
    expect(card("a.vn").textContent).toContain("1.234"); // không nháy về khung xám
    expect(card("a.vn").getAttribute("aria-busy")).toBe("true");
    expect(screen.getByRole("button", { name: /Đang tải/ }).getAttribute("aria-busy")).toBe("true") // 03/12: nút không khoá (lượt treo vẫn bấm lại được), chỉ báo đang tải; // chống bấm Làm mới chồng
    await act(async () => { d.ok(gscRow(2500)); await d.p; });
    await flush();
    expect(card("a.vn").textContent).toContain("2.500");
    expect(card("a.vn").getAttribute("aria-busy")).toBeNull();
    expect(AUTO.getLast()).toBeGreaterThan(Date.now() - 5000);
  });

  it("kỳ Hôm nay (Search Console chưa có số): không kẹt 'Đang lấy số các web…'", async () => {
    localStorage.setItem("qws-period", JSON.stringify({ key: "today" }));
    const { container } = await mountWeb();
    expect(container.textContent).not.toContain("Đang lấy số các web");
    expect(container.textContent).toContain("Google chưa có số cho kỳ này");
    expect(G.sumCalls).toEqual([]); // không gọi Search Console vô ích
  });

  it("chi tiết: dòng nguồn truy cập mở bằng nút (aria-expanded), ô GA4 có nhãn, tab báo đang chọn", async () => {
    await mountWeb("/website?site=a.vn");
    const body = document.body;
    expect(screen.getByRole("combobox", { name: "Property GA4 ghép với a.vn" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Nguồn truy cập" }).getAttribute("aria-pressed")).toBe("true");
    const row = screen.getByRole("button", { name: /Google tìm kiếm: xem 1 nguồn chi tiết/ });
    expect(row.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(row);
    expect(row.getAttribute("aria-expanded")).toBe("true");
    expect(body.textContent).toContain("/ organic");
    fireEvent.click(row); // 1 lần bấm = đảo 1 lần (nút không bắt click riêng → không đảo 2 lần)
    expect(row.getAttribute("aria-expanded")).toBe("false");
  });

  it("ẩn web hỏi bằng popup của app; Huỷ thì không ẩn, đồng ý mới ghi", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    await mountWeb("/website?site=a.vn");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ẩn web" })); });
    const dlg = screen.getAllByRole("dialog").find((d) => d.getAttribute("aria-modal") === "true");
    expect(dlg.textContent).toContain("Ẩn a.vn khỏi trang Website");
    await act(async () => { fireEvent.click(within(dlg).getByRole("button", { name: "Huỷ" })); });
    expect(DATA.setSettings).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Ẩn web" })); });
    const dlg2 = screen.getAllByRole("dialog").find((d) => d.getAttribute("aria-modal") === "true");
    await act(async () => { fireEvent.click(within(dlg2).getByRole("button", { name: "Ẩn web" })); });
    expect(DATA.setSettings).toHaveBeenCalledWith({ webHidden: ["a.vn"] });
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});
