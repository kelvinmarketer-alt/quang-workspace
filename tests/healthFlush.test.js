// 02/12/2026: Sức khoẻ — sửa trong lúc đang lưu không được mất cờ "chưa lưu"
// 03/12/2026: trước khi ghi, gộp với bản trên máy chủ (máy khác vừa thêm ly nước không bị xoá); chỉ 1 lượt gửi một lúc
import { describe, it, expect, vi, beforeEach } from "vitest";
let release, remoteRows = [];
const upsert = vi.fn(() => new Promise((r) => { release = () => r({ error: null }); }));
const select = vi.fn(() => ({ eq: () => ({ in: async () => ({ data: remoteRows, error: null }) }) }));
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => ({ upsert, select }) } }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: null }) }));
import { __resetHealth, flush, setDay } from "../src/lib/healthStore.js";

const until = async (fn) => { for (let i = 0; i < 50 && !fn(); i++) await new Promise((ok) => setTimeout(ok, 2)); };

describe("healthStore flush", () => {
  beforeEach(() => { upsert.mockClear(); select.mockClear(); remoteRows = []; release = null; localStorage.clear(); });

  it("khoá bị sửa thêm khi đang gửi vẫn còn trong danh sách chưa lưu", async () => {
    __resetHealth({ uid: "u1", ready: true, cloud: "ok" });
    setDay("2026-12-01", (d) => ({ ...d, weight: 70 }));
    const p = flush();
    await until(() => upsert.mock.calls.length === 1);
    setDay("2026-12-01", (d) => ({ ...d, weight: 71 })); // sửa giữa chừng
    release();
    await p;
    expect(upsert).toHaveBeenCalledTimes(1);
    expect(upsert.mock.calls[0][0][0].data.weight).toBe(70);
    // lần gửi tiếp theo phải mang bản 71
    const p2 = flush(); await until(() => upsert.mock.calls.length === 2); release(); await p2;
    expect(upsert.mock.calls.at(-1)[0][0].data.weight).toBe(71);
  });

  it("03/12: máy khác vừa thêm ly nước (máy chủ có, máy này chưa kéo về) → gửi bản GỘP, không xoá ly của máy kia", async () => {
    __resetHealth({ uid: "u1", ready: true, cloud: "ok" });
    remoteRows = [{ k: "d:2026-12-02", data: { water: [{ t: 1000, ml: 250 }] } }];
    setDay("2026-12-02", (d) => ({ ...d, water: [...(d.water || []), { t: 2000, ml: 350 }] }));
    const p = flush();
    await until(() => upsert.mock.calls.length === 1);
    release(); await p;
    const sent = upsert.mock.calls[0][0][0].data.water.map((w) => w.ml);
    expect(sent).toEqual([250, 350]);
  });

  it("03/12: ly đã xoá ở máy này không bị bản máy chủ hồi sinh khi gộp", async () => {
    __resetHealth({ uid: "u1", ready: true, cloud: "ok", days: { "2026-12-03": { water: [{ t: 1000, ml: 250 }] } } });
    remoteRows = [{ k: "d:2026-12-03", data: { water: [{ t: 1000, ml: 250 }] } }];
    setDay("2026-12-03", (d) => ({ ...d, water: [], _rm: ["w:1000:250"] }));
    const p = flush();
    await until(() => upsert.mock.calls.length === 1);
    release(); await p;
    expect(upsert.mock.calls[0][0][0].data.water).toEqual([]);
  });

  it("03/12: gọi flush lúc đang gửi → không chạy 2 lượt chồng nhau, xong lượt đầu mới gửi tiếp", async () => {
    __resetHealth({ uid: "u1", ready: true, cloud: "ok" });
    setDay("2026-12-04", (d) => ({ ...d, steps: 100 }));
    const p = flush();
    await until(() => upsert.mock.calls.length === 1);
    setDay("2026-12-04", (d) => ({ ...d, steps: 200 }));
    flush(); flush(); // gọi trùng khi lượt 1 chưa xong
    await new Promise((ok) => setTimeout(ok, 10));
    expect(upsert).toHaveBeenCalledTimes(1);
    release(); await p;
    await until(() => upsert.mock.calls.length === 2);
    expect(upsert.mock.calls[1][0][0].data.steps).toBe(200);
    release();
  });
});
