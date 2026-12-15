// 15/12/2026: quản trị 2bkin Automation chạy trong QWS qua /qt-auto/* (functions/qt-auto)
import { describe, it, expect, vi, afterEach } from "vitest";
import { suaTrang, onRequest } from "../functions/qt-auto/[[path]].js";

const HTML = `<html><head></head><body><a href="/huong-dan-cai">x</a><script>
fetch("/api/quan-tri/" + path); fetch("/api/quan-tri/dang-nhap"); const LINK_ZIP = location.origin + "/tai/2bkin-automation.zip";</script></body></html>`;

describe("qt-auto", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("đổi đường API sang /qt-auto, link tải/hướng dẫn về trang gốc; ?nhung=1 ẩn đầu trang", () => {
    const s = suaTrang(HTML, true);
    expect(s).not.toMatch(/"\/api\/quan-tri\//);
    expect(s.match(/"\/qt-auto\/api\/quan-tri\//g)).toHaveLength(2);
    expect(s).toContain('"https://auto.2bkin.io.vn/tai/2bkin-automation.zip"');
    expect(s).toContain('href="https://auto.2bkin.io.vn/huong-dan-cai"');
    expect(s).toContain("header{display:none}");
    expect(suaTrang(HTML, false)).not.toContain("header{display:none}");
  });
  it("chỉ mở /quan-tri và /api/quan-tri/*, chỉ chuyển cookie qt", async () => {
    const f = vi.fn(async () => new Response("{}", { headers: { "content-type": "application/json", "set-cookie": "qt=1.a; Path=/" } }));
    vi.stubGlobal("fetch", f);
    const r404 = await onRequest({ request: new Request("https://app.2bkin.io.vn/qt-auto/api/check") });
    expect(r404.status).toBe(404);
    expect(f).not.toHaveBeenCalled();
    const r = await onRequest({ request: new Request("https://app.2bkin.io.vn/qt-auto/api/quan-tri/tong-quan?q=a", { headers: { cookie: "sb=xyz; qt=9.b; other=1" } }) });
    const [url, o] = f.mock.calls[0];
    expect(url).toBe("https://2bkin-automation-web.pages.dev/api/quan-tri/tong-quan?q=a");
    expect(o.headers.get("cookie")).toBe("qt=9.b");
    expect(r.headers.get("set-cookie")).toBe("qt=1.a; Path=/");
  });
});
