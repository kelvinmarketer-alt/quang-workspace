/* Quang Workspace — Service Worker: Web Push nền + mở app khi MẤT MẠNG */
const CACHE = "qws-shell-v2"; // v2 (11/11): xoá bộ đệm cũ có thể đã lưu nhầm HTML thay cho file JS
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.registration.navigationPreload?.enable().catch(() => {}); // 25/12: xin trang song song với lúc khởi động file này (iPhone mất 0,1–0,3 giây)
  await self.clients.claim();
})()));

// Trang (HTML): LẤY MẠNG TRƯỚC (luôn bản mới nhất sau mỗi lần deploy), mất mạng → bản đã lưu.
// File /assets/* (tên có mã băm, không đổi nội dung): lấy bộ nhớ trước. Không đụng tới API / Supabase / Binance.
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (/\.shortcut$/.test(url.pathname)) return; // 24/12: file phím tắt iPhone tải thẳng — không được lưu nhầm làm vỏ app
  if (/^\/qt-(auto|edit)\//.test(url.pathname)) return; // 15/12: trang quản trị Automation nhúng (/qt-auto/…) — không lưu làm vỏ app
  if (/^\/assets\/s\./.test(url.pathname)) return; // 25/12: file nối cho máy cũ (vite.stableChunks.js), tên không có mã băm → không được nhớ
  if (req.mode === "navigate") {
    // 16/11/2026: Văn phòng AI (/van-phong/…) là trang riêng → lưu riêng, không đè trang Workspace khi mất mạng
    const shell = /^\/van-phong(\/|$)/.test(url.pathname) ? "/van-phong/" : "/";
    // 04/12: sóng chập chờn (có vạch nhưng không chạy) → trước chờ tới khi lỗi mạng mới dùng bản lưu (có khi 10–30 giây).
    // Nay chờ mạng tối đa 1 giây (25/12, trước 3 giây); quá thì mở bản trang đã lưu (file /assets của nó vẫn nằm trong bộ nhớ), bản mới vẫn tải ngầm cho lần sau.
    const net = Promise.resolve(event.preloadResponse).catch(() => null).then((pre) => pre || fetch(req, { cache: "no-cache" })).then(async (res) => { // luôn hỏi lại máy chủ (không dùng HTML cũ trong bộ nhớ đệm HTTP)
      if (res.ok) { const c = await caches.open(CACHE); await c.put(shell, res.clone()); }
      return res;
    });
    event.waitUntil(net.catch(() => {}));
    event.respondWith((async () => {
      const first = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(() => r("slow"), 1000))]);
      if (first && first !== "slow") return first;
      const saved = await caches.match(shell);
      if (saved) return saved;
      return first === "slow" ? net.catch(() => Response.error()) : Response.error();
    })());
    return;
  }
  if (/^\/(van-phong\/)?assets\//.test(url.pathname) || /\.(png|svg|ico|webmanifest|woff2?)$/.test(url.pathname) || /^\/health\/ex\/.+\.jpg$/.test(url.pathname)) { // 20/11: ảnh mẫu động tác (Sức khoẻ) → xem được khi mất mạng
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      // 11/11: ngay sau deploy, máy chủ có vài giây trả trang HTML (200) thay cho file /assets chưa kịp lan → KHÔNG lưu, nếu không app trắng trang mãi trên máy đó
      const html = (res.headers.get("content-type") || "").includes("text/html");
      if (res.ok && !html) {
        const c = await caches.open(CACHE);
        c.put(req, res.clone());
        const keys = await c.keys(); // giữ gọn: tối đa ~400 file, xoá file cũ nhất
        if (keys.length > 400) for (const k of keys.slice(0, keys.length - 400)) await c.delete(k);
      }
      return res;
    })());
  }
});

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { body: event.data && event.data.text() }; }
  const title = d.title || "Quang Workspace";
  const options = {
    body: d.body || "",
    icon: "/logo-mark.png",
    badge: "/logo-mark.png",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    data: { url: d.url || "/" },
    vibrate: [80, 40, 80],
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  let url = (event.notification.data && event.notification.data.url) || "/";
  // Link sang trang khác → mở cửa sổ mới, không đè app. Link cũ office.2bkin.io.vn → mở ngay trong app (/van-phong/…, gộp 16/11/2026)
  let target = new URL(url, self.location.origin);
  if (target.hostname === "office.2bkin.io.vn") target = new URL(`/van-phong${target.pathname}${target.search}${target.hash}`, self.location.origin);
  url = target.href;
  if (target.origin !== self.location.origin) {
    // Chỉ mở link ngoài thuộc hệ 2BKIN (Văn phòng AI, trang quản trị 2bkin Automation) — chặn link lạ chèn vào thông báo
    const ok2bkin = target.hostname.endsWith(".2bkin.io.vn") || target.hostname === "2bkin-automation-web.pages.dev";
    if (target.protocol === "https:" && ok2bkin) event.waitUntil(self.clients.openWindow(target.href));
    return;
  }
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ("focus" in c) { try { c.navigate(url); } catch {} return c.focus(); }
      }
      if (self.clients.openWindow) return self.clients.openWindow(url);
    })
  );
});
