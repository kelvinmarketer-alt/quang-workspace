// 25/12: biểu đồ báo cáo thương hiệu ra màu đen vì thiếu biến màu trong index.css; PDF ra nền tối vì không bỏ html.theme-dark
import { describe, it, expect, vi, afterEach } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { COLORS } from "../src/office/components/Charts.jsx";
import { printLight } from "../src/lib/printLight.js";

const css = fs.readFileSync("src/index.css", "utf8");
const files = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(path.join(d, f.name)) : /\.(jsx?|css)$/.test(f.name) ? [path.join(d, f.name)] : []));

describe("biến màu", () => {
  it("10 màu biểu đồ có ở cả nền sáng lẫn nền tối", () => {
    const light = css.match(/:root \{ --chart-0[^}]*\}/)[0], dark = css.match(/html\.theme-dark \{ --chart-0[^}]*\}/)[0];
    for (const c of COLORS) { const v = c.match(/--chart-\d/)[0]; expect(light).toContain(`${v}:`); expect(dark).toContain(`${v}:`); }
  });
  it("mọi var(--x) không có giá trị dự phòng đều được khai báo", () => {
    const all = files("src").map((f) => fs.readFileSync(f, "utf8")).join("\n");
    const def = new Set([...all.matchAll(/(--[\w-]+)["'\]]*\s*:/g), ...all.matchAll(/setProperty\(\s*["'`](--[\w-]+)/g)].map((m) => m[1]));
    const miss = [...new Set([...all.matchAll(/var\(\s*(--[\w-]*\w)\s*\)/g)].map((m) => m[1]))].filter((v) => !def.has(v));
    expect(miss).toEqual([]);
  });
});

describe("in / lưu PDF", () => {
  const H = document.documentElement;
  afterEach(() => { vi.useRealTimers(); H.className = ""; document.body.className = ""; });
  it("bỏ giao diện tối lúc in, đóng hộp in thì trả lại", () => {
    vi.useFakeTimers(); H.classList.add("theme-dark"); const done = vi.fn(); let seen = null;
    window.print = vi.fn(() => { window.dispatchEvent(new Event("beforeprint")); seen = [H.classList.contains("theme-dark"), document.body.classList.contains("report-printing")]; });
    printLight("report-printing", done); vi.advanceTimersByTime(100);
    expect(seen).toEqual([false, true]);
    vi.advanceTimersByTime(5000); expect(done).not.toHaveBeenCalled(); // hộp in còn mở
    window.dispatchEvent(new Event("afterprint"));
    expect([H.classList.contains("theme-dark"), document.body.classList.contains("report-printing"), done.mock.calls.length]).toEqual([true, false, 1]);
  });
  it("máy không mở được hộp in thì tự về giao diện tối; đang sáng thì giữ sáng", () => {
    vi.useFakeTimers(); window.print = vi.fn(); H.classList.add("theme-dark");
    printLight(); vi.advanceTimersByTime(3200); expect(H.classList.contains("theme-dark")).toBe(true);
    H.classList.remove("theme-dark"); printLight(); vi.advanceTimersByTime(3200); expect(H.classList.contains("theme-dark")).toBe(false);
  });
});
