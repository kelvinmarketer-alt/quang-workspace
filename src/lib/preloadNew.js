// 22/12 (sếp duyệt): sau mỗi lần cập nhật app, tải sẵn NGẦM các file của bản mới — chỉ những trang máy này đã từng mở
// (so tên file bỏ mã băm với bộ nhớ của service worker), để lần mở sau không phải chờ tải lại.
// Chỉ chạy khi app đang mở (hoặc quay lại app); app đóng hẳn thì không tải trước được.
const CACHE = "qws-shell-v2"; // khớp public/sw.js
const base = (p) => p.replace(/-[A-Za-z0-9_-]{8}\.(js|css)$/, ".$1");

export function pickPreload(list, cached) {
  const have = new Set(cached), names = new Set(cached.map(base));
  return list.filter((f) => !have.has(f) && names.has(base(f)));
}

export async function preloadNewVersion() {
  if (!navigator.serviceWorker?.controller || !window.caches || navigator.connection?.saveData) return 0;
  const res = await fetch("/asset-list.json", { cache: "no-store" });
  if (!res.ok || !(res.headers.get("content-type") || "").includes("json")) return 0;
  const list = await res.json();
  const cached = (await (await caches.open(CACHE)).keys()).map((r) => new URL(r.url).pathname).filter((p) => p.startsWith("/assets/"));
  const todo = pickPreload(Array.isArray(list) ? list : [], cached);
  for (const f of todo) await fetch(f, { priority: "low" }).catch(() => {}); // service worker tự lưu
  return todo.length;
}

export function watchNewVersion(gap = 15 * 60000) {
  let last = 0;
  const run = () => {
    if (document.visibilityState !== "visible" || Date.now() - last < gap) return;
    last = Date.now();
    preloadNewVersion().catch(() => {});
  };
  setTimeout(run, 12000); // để trang đang mở tải xong đã
  setInterval(run, gap);
  document.addEventListener("visibilitychange", run);
}
