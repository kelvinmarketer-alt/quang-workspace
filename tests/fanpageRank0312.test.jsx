// 03/12: Fanpage mặc định mở dạng Xếp hạng — trước không có thẻ nào lọt màn hình nên KHÔNG tải bài đăng → mất số click.
// Kiểm: mở Xếp hạng là tải bài của mọi page có số (để cộng click), xếp theo Click dùng đúng số click. Dữ liệu giả.
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, act, cleanup, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

const DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
const PAGES = [{ page_id: "p1", name: "Page Mẫu Một", category: "Quán ăn", fans: 100 }, { page_id: "p2", name: "Page Mẫu Hai", category: "Quán ăn", fans: 50 }];
const sum = (id, msg) => ({ id, errors: [], cur: { reach: 1000, views: 2000, engagement: 50, messages: msg, followers: 10, netFollows: 1, videoViews: 0 }, prev: { reach: 900, messages: 1 }, daily: [], verdict: { key: "flat", label: "Ổn định", tone: "sky" } });
const clk = vi.fn(async (p) => (p.page_id === "p1" ? 3 : 40));
const posts = vi.fn(async (p) => ({ posts: [{ id: "x", clicks: p.page_id === "p1" ? 3 : 40, eng: 1 }], perWeek: 1, avgReach: 0, avgEng: 0, byType: [], bySlot: [], byDow: [] }));
vi.mock("../src/lib/fbPages.js", async (orig) => ({
  ...(await orig()),
  listPages: vi.fn(async () => ({ pages: PAGES, lastSync: null, conns: 1, offCount: 0 })),
  loadPageSummary: vi.fn(async (p) => sum(p.page_id, p.page_id === "p1" ? 9 : 2)),
  loadPagePosts: (...a) => posts(...a),
  loadPageClicks: (...a) => clk(...a),
}));

afterEach(() => { cleanup(); try { localStorage.clear(); } catch { /* bỏ qua */ } });

describe("Fanpage — Xếp hạng có đủ số click", () => {
  it("mở Xếp hạng → lấy lượt bấm của mọi page, KHÔNG kéo cả bài đăng; xếp theo Click đúng thứ tự", async () => {
    localStorage.setItem("qws_fb_view", "rank");
    const C = (await import("../src/pages/Fanpage.jsx")).default;
    await act(async () => { render(<MemoryRouter><C /></MemoryRouter>); });
    await act(async () => { await new Promise((ok) => setTimeout(ok, 80)); });
    const ids = [...new Set(clk.mock.calls.map((c) => c[0].page_id))].sort();
    expect(ids).toEqual(["p1", "p2"]);
    expect(posts).not.toHaveBeenCalled();
    expect(screen.getAllByText(/40 click/).length).toBeGreaterThan(0);
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Click" })); });
    const names = screen.getAllByText(/Page Mẫu (Một|Hai)/).map((e) => e.textContent);
    expect(names.indexOf("Page Mẫu Hai")).toBeLessThan(names.indexOf("Page Mẫu Một")); // Hai 40 click > Một 3 click
  });
});
