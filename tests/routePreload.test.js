// 22/12: tải sẵn mã trang đang mở ngay từ index.html (vite.routePreload.js)
import { describe, it, expect, beforeEach } from "vitest";
import fs from "node:fs";
import { PATH_PAGE, PAGE_FILES, PATH_EXTRA } from "../src/lib/routePaths.js";
import { preloadMap, preloadScript } from "../vite.routePreload.js";

const chunk = (fileName, src, imports = [], isEntry = false) => ({ type: "chunk", fileName, moduleIds: [`/x/src/${src}`], imports, isEntry });
const fake = () => {
  const all = [...new Set([...Object.values(PAGE_FILES), ...Object.values(PATH_EXTRA)].flat())];
  const list = [chunk("assets/index.js", "main.jsx", ["assets/react.js"], true), chunk("assets/react.js", "r.js"),
    chunk("assets/ui.js", "components/ui.jsx", ["assets/react.js"]),
    ...all.map((s, i) => chunk(`assets/p${i}.js`, s, ["assets/ui.js", "assets/index.js"]))];
  return Object.fromEntries(list.map((c) => [c.fileName, c]));
};

describe("tải sẵn mã trang", () => {
  beforeEach(() => { localStorage.clear(); document.head.innerHTML = ""; });
  const links = () => [...document.head.querySelectorAll('link[rel="modulepreload"]')].map((l) => l.getAttribute("href"));
  const run = (path) => { window.history.pushState({}, "", path); new Function(preloadScript(preloadMap(fake())))(); };

  it("mọi trang trong bảng đường dẫn đều trỏ tới file có thật", () => {
    for (const page of Object.values(PATH_PAGE)) expect(PAGE_FILES[page], page).toBeTruthy();
    for (const f of [...Object.values(PAGE_FILES), ...Object.values(PATH_EXTRA)].flat()) expect(fs.existsSync(`src/${f}`), f).toBe(true);
  });

  it("đã đăng nhập → xin mã đúng trang, không xin lại mã chung", () => {
    localStorage.setItem("sb-abc-auth-token", "x");
    run("/tai-san");
    expect(links()).toContain("/assets/ui.js");
    expect(links().length).toBe(3); // Kế toán + Tài sản + ui
    expect(links()).not.toContain("/assets/index.js");
    expect(links()).not.toContain("/assets/react.js");
    expect(document.head.querySelector("link").getAttribute("fetchpriority")).toBe("low");
  });

  it("chưa đăng nhập hoặc đường dẫn lạ → không xin gì", () => {
    run("/ke-toan");
    expect(links()).toEqual([]);
    localStorage.setItem("sb-abc-auth-token", "x");
    run("/xem/abc");
    run("/constructor");
    expect(links()).toEqual([]);
  });
});
