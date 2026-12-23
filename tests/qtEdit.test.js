// 23/12/2026: quản trị 2bkin Edit chạy trong QWS qua /qt-edit/* (functions/qt-edit)
import { describe, it, expect, vi, afterEach } from "vitest";
import { suaTrang, onRequest } from "../functions/qt-edit/[[path]].js";
const goi = (p, o) => onRequest({ request: new Request("https://boss.2bkin.io.vn/qt-edit" + p, o) });
const gia = (body, h = {}, status = 200) => { const f = vi.fn(async () => new Response(body, { status, headers: { "content-type": "application/json", ...h } })); vi.stubGlobal("fetch", f); return f; };

describe("qt-edit", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("sửa đường dẫn trang, link tài khoản mở trang gốc", () => {
    const s = suaTrang('<html><head><link href="/web.css" /></head><a href="/">a</a><a href="/tai-khoan">b</a><script src="/web.js"></script></html>');
    expect(s).toContain('window.BK={goc:"/qt-edit"}'); expect(s).toContain('href="/qt-edit/web.css"'); expect(s).toContain('src="/qt-edit/web.js"');
    expect(s).toContain('href="https://edit.2bkin.io.vn/tai-khoan"'); expect(s).not.toMatch(/href="\/(tai-khoan)?"/);
  });
  it("chỉ mở trang quản trị + API quản trị + xem đơn", async () => {
    const f = gia("{}");
    for (const p of ["/api/toi", "/api/dang-nhap", "/tai-khoan", "/api/don", "/api/quan-tri/../toi", "/api/sepay"]) expect((await goi(p)).status).toBe(404);
    expect(f).not.toHaveBeenCalled();
    expect((await goi("/api/don/2BKEABC234")).status).toBe(200);
  });
  it("gắn phiên từ cookie, không chuyển cookie khác của QWS", async () => {
    const f = gia("{}"); await goi("/api/quan-tri/tong-quan", { headers: { cookie: "sb=bimat; qte=ab-c_1; qt=9" } });
    const h = f.mock.calls[0][1].headers; expect(h.get("authorization")).toBe("Bearer ab-c_1"); expect(h.get("cookie")).toBeNull();
  });
  it("đăng nhập: phiên chỉ nằm trong cookie HttpOnly, không trả ra trang; sai thì báo lỗi", async () => {
    gia(JSON.stringify({ ok: true, phien: "phien-1" })); let r = await goi("/api/quan-tri/dang-nhap-qws", { method: "POST", body: "{}" });
    expect(await r.json()).toEqual({ ok: true }); expect(r.headers.get("set-cookie")).toMatch(/^qte=phien-1; Path=\/qt-edit; .*HttpOnly; Secure; SameSite=Strict$/);
    gia(JSON.stringify({ error: "không phải chủ" }), {}, 401); r = await goi("/api/quan-tri/dang-nhap-qws", { method: "POST", body: "{}" });
    expect(r.status).toBe(401); expect((await r.json()).error).toBe("không phải chủ"); expect(r.headers.get("set-cookie")).toBeNull();
  });
});
