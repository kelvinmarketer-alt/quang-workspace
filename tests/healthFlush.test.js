// 02/12/2026: Sức khoẻ — sửa trong lúc đang lưu không được mất cờ "chưa lưu"
import { describe, it, expect, vi } from "vitest";
let release;
const upsert = vi.fn(() => new Promise((r) => { release = () => r({ error: null }); }));
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => ({ upsert }) } }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: null }) }));
import { __resetHealth, flush, setDay } from "../src/lib/healthStore.js";

describe("healthStore flush", () => {
  it("khoá bị sửa thêm khi đang gửi vẫn còn trong danh sách chưa lưu", async () => {
    __resetHealth({ uid: "u1", ready: true, cloud: "ok" });
    setDay("2026-12-01", (d) => ({ ...d, weight: 70 }));
    const p = flush();
    setDay("2026-12-01", (d) => ({ ...d, weight: 71 })); // sửa giữa chừng
    release();
    await p;
    const { useHealth } = await import("../src/lib/healthStore.js");
    expect(useHealth).toBeTypeOf("function");
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0][0].data.weight).toBe(70);
    // lần gửi tiếp theo phải mang bản 71
    const p2 = flush(); release(); await p2;
    expect(upsert.mock.calls.at(-1)[0][0].data.weight).toBe(71);
  });
});
