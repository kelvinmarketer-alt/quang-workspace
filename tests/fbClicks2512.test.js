import { describe, it, expect, vi } from "vitest";
const invoke = vi.fn();
vi.mock("../src/lib/supabase.js", () => ({ supabase: { functions: { invoke: (...a) => invoke(...a) } } }));
import { loadPageClicks, loadPagePosts, sumClicks } from "../src/lib/fbPages.js";

const post = (id, c) => ({ id, created_time: "2026-12-10T03:00:00+0000", insights: { data: c == null ? [] : [{ name: "post_clicks", values: [{ value: c }] }] } });
describe("lượt bấm fanpage", () => {
  it("hỏi đúng 1 chỉ số, có phân trang, ra cùng số với cách cộng từ bài đăng", async () => {
    invoke.mockImplementation(async (_, { body }) => ({ data: body.next ? { data: [post("c", 5)] } : { data: [post("a", 7), post("b", null)], paging: { next: "https://graph.facebook.com/x" } } }));
    const R = { cur: ["2026-12-01", "2026-12-24"], days: 24 }, p = { page_id: "1" };
    expect(await loadPageClicks(p, R)).toBe(12);
    expect(invoke.mock.calls[0][1].body.params).toEqual({ fields: "id,insights.metric(post_clicks)", since: "2026-12-01", until: "2026-12-25", limit: 100 });
    expect(sumClicks((await loadPagePosts(p, R)).posts)).toBe(12);
  });
});
