// 23/12/2026 sếp: đưa trang quản trị app dựng video 2bkin Edit vào QWS, giống 2bkin Automation (/qt-auto).
// /qt-edit/* lấy trang + API quản trị từ máy chủ tài khoản (Pages project 2bkin-edit-web), cùng tên miền QWS nên nhúng iframe được.
// Phiên quản trị nằm trong cookie HttpOnly "qte" (chỉ gửi cho /qt-edit), hàm này gắn hộ thành Authorization.
const UP = "https://2bkin-edit-web.pages.dev";
const FILE = ["/quan-tri", "/web.css", "/web.js", "/logo-2bkin.png"];
const API = [/^\/api\/quan-tri\/[a-z-]+$/, /^\/api\/don\/2BKE[A-Z0-9]{6}$/];

// Sửa đường dẫn cho chạy dưới /qt-edit và báo cho trang biết đang nằm trong QWS (window.BK)
export function suaTrang(html) {
  return html
    .replace("<head>", '<head><script>window.BK={goc:"/qt-edit"}</script>')
    .replace(/(href|src)="\/(web\.css|web\.js|logo-2bkin\.png)"/g, '$1="/qt-edit/$2"')
    .replace(/href="\/(tai-khoan)?"/g, (m, p) => `target="_blank" rel="noopener" href="https://edit.2bkin.io.vn/${p || ""}"`);
}

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/^\/qt-edit/, "");
  if (!FILE.includes(p) && !API.some((r) => r.test(p))) return new Response("Không có trang này", { status: 404 });
  const h = new Headers();
  for (const k of ["content-type", "accept"]) { const v = request.headers.get(k); if (v) h.set(k, v); }
  const ck = (request.headers.get("cookie") || "").match(/(?:^|;\s*)qte=([\w-]+)/);
  if (ck && p.startsWith("/api/")) h.set("authorization", "Bearer " + ck[1]); // không chuyển cookie nào của QWS sang
  const res = await fetch(UP + p + url.search, {
    method: request.method, headers: h, redirect: "manual",
    body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
  });
  const out = new Headers({ "cache-control": "no-store", "x-content-type-options": "nosniff" });
  const loai = res.headers.get("content-type") || "";
  if (loai) out.set("content-type", loai);
  if (p === "/api/quan-tri/dang-nhap-qws") { // giữ phiên ở cookie, không trả cho mã chạy trên trang
    const j = await res.json().catch(() => ({}));
    if (res.ok && j.phien) out.set("set-cookie", `qte=${j.phien}; Path=/qt-edit; Max-Age=43200; HttpOnly; Secure; SameSite=Strict`);
    return new Response(JSON.stringify(res.ok && j.phien ? { ok: true } : { error: j.error || "Máy chủ 2bkin Edit không trả lời" }), { status: res.status, headers: out });
  }
  if (p === "/quan-tri" && loai.includes("text/html")) {
    out.set("x-frame-options", "SAMEORIGIN"); out.set("content-security-policy", "frame-ancestors 'self'");
    return new Response(suaTrang(await res.text()), { status: res.status, headers: out });
  }
  return new Response(res.body, { status: res.status, headers: out });
}
