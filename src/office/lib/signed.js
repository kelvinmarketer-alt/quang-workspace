// Link xem file trong kho (office-files): gom các yêu cầu cùng lúc thành 1 lệnh createSignedUrls + nhớ 50 phút
// → trang có nhiều ảnh (kho thương hiệu) không gọi máy chủ từng ảnh một.
import { supabase } from "./supabase.js";

const cache = new Map(); // path → { url, at }
let queue = new Map(), timer = null;
export function signedUrl(path) {
  if (!path) return Promise.resolve(null);
  const c = cache.get(path);
  if (c && Date.now() - c.at < 50 * 60_000) return Promise.resolve(c.url);
  return new Promise((resolve) => {
    (queue.get(path) || queue.set(path, []).get(path)).push(resolve);
    clearTimeout(timer);
    timer = setTimeout(flush, 25);
  });
}
async function flush() {
  const q = queue; queue = new Map();
  const paths = [...q.keys()];
  for (let i = 0; i < paths.length; i += 100) {
    const part = paths.slice(i, i + 100);
    const { data } = await supabase.storage.from("office-files").createSignedUrls(part, 3600);
    for (const p of part) {
      const url = data?.find((x) => x.path === p)?.signedUrl || null;
      if (url) cache.set(p, { url, at: Date.now() });
      for (const r of q.get(p)) r(url);
    }
  }
}
