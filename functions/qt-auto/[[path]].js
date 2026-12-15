// 15/12/2026 sếp: "đồng bộ quản trị 2bkin Automation trực tiếp trên QWS thay vì sang tên miền khác".
// app.2bkin.io.vn/qt-auto/* lấy trang quản trị + API quản trị từ máy chủ ví xu (Pages project 2bkin-automation-web).
// Cùng tên miền với QWS → trang /automation nhúng được (iframe), cookie quản trị (qt) nằm ở tên miền QWS.
// Chỉ mở đúng 2 đường: trang /quan-tri và API /api/quan-tri/* (không lộ phần khác của máy chủ ví xu qua đây).
const UP = "https://2bkin-automation-web.pages.dev";
const PUB = "https://auto.2bkin.io.vn"; // link tải bản extension / hướng dẫn cài vẫn trỏ về trang gốc

// Sửa đường dẫn trong trang quản trị cho chạy dưới /qt-auto/, và gọn lại khi nằm trong QWS (?nhung=1).
export function suaTrang(html, nhung) {
  let s = html
    .split('"/api/quan-tri/').join('"/qt-auto/api/quan-tri/')
    .split('location.origin + "/tai/').join(`"${PUB}/tai/`)
    .split('href="/huong-dan-cai"').join(`href="${PUB}/huong-dan-cai"`);
  if (nhung) s = s.replace("</head>", "<style>header{display:none}.wrap{padding-top:4px}</style></head>");
  return s;
}

export async function onRequest({ request }) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/^\/qt-auto/, "");
  if (p !== "/quan-tri" && !/^\/api\/quan-tri\/[a-z-]+$/.test(p)) return new Response("Không có trang này", { status: 404 });
  const h = new Headers();
  for (const k of ["content-type", "accept"]) { const v = request.headers.get(k); if (v) h.set(k, v); }
  const qt = (request.headers.get("cookie") || "").match(/(?:^|;\s*)qt=([^;]+)/);
  if (qt) h.set("cookie", "qt=" + qt[1]); // chỉ chuyển cookie quản trị, không gửi cookie khác của QWS sang
  const res = await fetch(UP + p + url.search, {
    method: request.method, headers: h, redirect: "manual",
    body: ["GET", "HEAD"].includes(request.method) ? undefined : await request.arrayBuffer(),
  });
  const out = new Headers();
  for (const k of ["content-type", "set-cookie"]) { const v = res.headers.get(k); if (v) out.set(k, v); }
  out.set("cache-control", "no-store");
  if (p === "/quan-tri" && (res.headers.get("content-type") || "").includes("text/html"))
    return new Response(suaTrang(await res.text(), url.searchParams.get("nhung") === "1"), { status: res.status, headers: out });
  return new Response(res.body, { status: res.status, headers: out });
}
