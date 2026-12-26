// 26/12/2026: số iPhone (v:ngày) về máy chủ mà app không hiện — bộ lọc dùng chặn trên 'v;', máy chủ xếp chữ bỏ qua dấu câu.
import { describe, it, expect, vi } from "vitest";
let filter = "";
const query = { eq: () => query, neq: () => query, gt: () => query, or: (s) => { filter = s; return query; }, then: (ok) => ok({ data: [], error: null }) };
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => ({ select: () => query }) } }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: null }) }));
import { __resetHealth, refresh } from "../src/lib/healthStore.js";

// giống cách Postgres (en_US.UTF-8) so chữ: dấu câu không tính ở lượt đầu
const db = new Intl.Collator("en", { ignorePunctuation: true }).compare;
const lay = (k) => [...filter.matchAll(/and\(k\.gte\."([^"]*)",k\.lt\."([^"]*)"\)/g)].some(([, tu, den]) => db(k, tu) >= 0 && db(k, den) < 0);

describe("healthStore tải từ máy chủ", () => {
  it.each(["", "2026-12-26T00:38:05Z"])("lấy cả ngày ghi tay lẫn số iPhone, không lấy ảnh quán (mốc đồng bộ %j)", async (sync) => {
    filter = "";
    __resetHealth({ uid: "u1", sync });
    refresh(-1);
    await Promise.resolve();
    expect(lay("d:2026-12-26")).toBe(true);
    expect(lay("v:2026-12-26")).toBe(true);
    expect(lay("ph:abc")).toBe(false);
    expect(lay("pl:abc")).toBe(false);
  });
});
