// 25/12: app chậm dần — tên file không đổi dây chuyền + số lần trước hiện ngay cả khi sang ngày mới
import { describe, it, expect, beforeEach, vi } from "vitest";
import { renderHook, waitFor, cleanup } from "@testing-library/react";
import { stabilize, patchHelper, mapTags } from "../vite.stableChunks.js";
import { usable, seenGet, seenSet, seenLabel } from "../src/lib/lastSeen.js";

const load = vi.fn();
vi.mock("../src/lib/webData.js", () => ({ loadSiteSummary: (...a) => load(...a) }));
import { useSiteSums, clearWebCache } from "../src/lib/webSums.js";

describe("tên file cố định", () => {
  const build = (uiCode, h) => ({
    [`ui-${h}.js`]: { code: uiCode, id: "src/ui.jsx", exports: ["A", "default"] },
    "Page-aaaaaaaa.js": { code: `import{A}from"./ui-${h}.js";const m=["assets/ui-${h}.js","assets/main-cccccccc.css"]`, id: "src/Page.jsx", exports: ["default"] },
    "main-cccccccc.css": { code: `.x{}`, id: "" },
  });
  const a = stabilize(build("export const A=1", "11111111")), b = stabilize(build("export const A=2", "22222222"));
  it("sửa ui → file ui đổi tên, file Page gọi nó giữ nguyên", () => {
    expect(a.rename["Page-aaaaaaaa.js"]).toBe(b.rename["Page-aaaaaaaa.js"]);
    expect(a.rename["ui-11111111.js"]).not.toBe(b.rename["ui-22222222.js"]);
    expect(a.out[a.rename["Page-aaaaaaaa.js"]]).toBe('import{A}from"./s.ui.js";const m=["assets/s.ui.js","assets/s.main.css"]');
    expect(a.imports["/assets/s.ui.js"]).toBe(`/assets/${a.rename["ui-11111111.js"]}`);
    expect(a.imports["/assets/s.main.css"]).toBe("/assets/main-cccccccc.css");
  });
  it("máy cũ không hiểu importmap: file nối trỏ đúng file thật, giữ cả default", () => {
    const f = a.rename["ui-11111111.js"];
    expect(a.shims["s.ui.js"]).toBe(`export*from"./${f}";export{default}from"./${f}";`);
    expect(a.shims["s.main.css"]).toBeUndefined();
  });
  it("2 file trùng tên → tên cố định khác nhau", () => {
    const r = stabilize({ "ui-11111111.js": { code: "1", id: "a/ui.jsx" }, "ui-22222222.js": { code: "2", id: "b/ui.jsx" } });
    expect(new Set(Object.keys(r.imports)).size).toBe(2);
    const c = stabilize({ "Res-11111111.js": { code: "1", id: "a" }, "res-22222222.js": { code: "2", id: "b" } }); // chỉ khác chữ hoa
    expect(new Set(Object.keys(c.shims).map((x) => x.toLowerCase())).size).toBe(2);
  });
  it("hàm tải sẵn của Vite đổi tên cố định ra tên thật", () => {
    const code = patchHelper('const ys="modulepreload",bs=function(e){return"/"+e},w={};');
    window.__qwsMap = { "/assets/s.ui.js": "/assets/ui-x.js" };
    expect(new Function(`${code}return [bs("assets/s.ui.js"),bs("assets/khac.js")]`)()).toEqual(["/assets/ui-x.js", "/assets/khac.js"]);
    expect(mapTags({ a: "b" })).toContain('<script type="importmap">{"imports":{"a":"b"}}</script>');
  });
});

describe("số lần trước trên máy", () => {
  beforeEach(() => { localStorage.clear(); load.mockReset(); clearWebCache(); cleanup(); });
  it("30 ngày sang hôm sau vẫn dùng tạm; Hôm nay / Tuỳ chọn thì không", () => {
    expect(usable("30d", "2026-11-24_2026-12-23", "2026-11-25_2026-12-24")).toBe(true);
    expect(usable("month", "2026-12-01_2026-12-24", "2026-12-01_2026-12-25")).toBe(true);
    expect(usable("month", "2026-12-01_2026-12-31", "2027-01-01_2027-01-01")).toBe(false);
    expect(usable("today", "2026-12-24_2026-12-24", "2026-12-25_2026-12-25")).toBe(false);
    expect(usable("custom", "2026-12-01_2026-12-07", "2026-12-02_2026-12-08")).toBe(false);
    seenSet("a", "7d", "2026-12-17_2026-12-23", { n: 1 });
    expect(seenGet("a", "7d", "2026-12-18_2026-12-24")).toMatchObject({ same: false, v: { n: 1 } });
    expect(seenLabel(new Date(2026, 11, 24, 22, 5).getTime(), new Date(2026, 11, 25, 7).getTime())).toBe("22:05 ngày 24/12");
  });
  const sites = [{ domain: "a.vn", gsc: "x", ga: "1" }], keep = { uid: "u", period: "30d" };
  const R1 = { key: "2026-11-24_2026-12-23" }, R2 = { key: "2026-11-25_2026-12-24" };
  it("Website: sang ngày mới hiện số cũ ngay, số mới về thì thay, tải lỗi thì giữ số cũ", async () => {
    load.mockResolvedValueOnce({ errors: [], n: 1 });
    const h1 = renderHook(() => useSiteSums(sites, R1, 0, keep));
    await waitFor(() => expect(h1.result.current.get(sites[0])?.n).toBe(1));
    h1.unmount(); clearWebCache();
    let done; load.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const h2 = renderHook(() => useSiteSums(sites, R2, 0, keep));
    expect(h2.result.current.get(sites[0]).n).toBe(1);
    expect(h2.result.current.wait.ids).toEqual(["a.vn"]);
    expect(isFinite(h2.result.current.wait.at)).toBe(true);
    done({ errors: ["GSC: lỗi"], n: 0 });
    await waitFor(() => expect(h2.result.current.wait).toMatchObject({ ids: [], failed: 1 }));
    expect(h2.result.current.get(sites[0]).n).toBe(1);
    h2.unmount(); clearWebCache();
    load.mockResolvedValueOnce({ errors: [], n: 2 });
    const h3 = renderHook(() => useSiteSums(sites, R2, 0, keep));
    await waitFor(() => expect(h3.result.current.get(sites[0]).n).toBe(2));
    h3.unmount(); clearWebCache();
    const calls = load.mock.calls.length;
    const h4 = renderHook(() => useSiteSums(sites, R2, 0, keep)); // vừa lấy xong → không hỏi lại máy chủ
    expect(h4.result.current.get(sites[0]).n).toBe(2);
    expect(h4.result.current.wait.ids).toEqual([]);
    expect(load.mock.calls.length).toBe(calls);
  });
});
