// 23/12/2026 "Ăn gì, ở đâu": link chia sẻ Google Maps (maps.app.goo.gl/…) chỉ là link rút gọn — trình duyệt không đọc được nó dẫn đi đâu
// (bị chặn khác tên miền) nên máy chủ nhỏ của Cloudflare Pages đi theo giúp: /api/ban-do?u=<link> → { url: <link đầy đủ> }.
// Chỉ đi theo địa chỉ của Google, chỉ trả lại địa chỉ cuối, KHÔNG tải hay chép nội dung trang. Không cần khoá API.
const SHORT = new Set(["maps.app.goo.gl", "goo.gl", "g.co", "share.google"]);
const isGoogle = (h) => SHORT.has(h) || /^(www\.|maps\.|consent\.)?google(\.com)?(\.vn)?$/.test(h);
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const safe = (s) => {
  try { const u = new URL(s); if (u.protocol === "http:") u.protocol = "https:"; return u.protocol === "https:" && isGoogle(u.hostname.toLowerCase()) && !u.port && !u.username ? u : null; }
  catch { return null; }
};

export async function onRequestGet({ request }) {
  let cur = safe(new URL(request.url).searchParams.get("u") || "");
  if (!cur || !SHORT.has(cur.hostname)) return json({ error: "Chỉ nhận link chia sẻ của Google Maps" }, 400);
  for (let i = 0; i < 6; i++) {
    let res;
    try { res = await fetch(cur.href, { redirect: "manual", signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (compatible; QWS-Map/1.0; +https://boss.2bkin.io.vn)", "accept-language": "vi" } }); }
    catch { return json({ error: "Google không trả lời, thử lại sau" }, 502); }
    const loc = res.status >= 300 && res.status < 400 ? res.headers.get("location") : "";
    if (!loc) break;
    let next = safe(new URL(loc, cur).href);
    if (next?.hostname.startsWith("consent.")) next = safe(next.searchParams.get("continue") || ""); // trang xin đồng ý cookie → lấy đích thật
    if (!next) break;
    cur = next;
    if (/!3d-?\d/.test(cur.href) || cur.pathname.startsWith("/search")) break; // đã đủ thông tin
  }
  return SHORT.has(cur.hostname) ? json({ error: "Không đọc được link này" }, 422) : json({ url: cur.href });
}
