// Đường quay lại trong trang cho link khách (/t/, /p/, cổng khách): đổi tab = 1 bước lịch sử (#tab) → nút ← Quay lại trên đầu trang,
// vuốt / nút Back của máy đều về tab trước. Trình duyệt dựng sẵn trong app (Zalo, Facebook…) trên iPhone không có thanh Back.
import { useEffect, useState } from "react";

let depth = 0; // số bước đã đổi tab kể từ khi mở trang
const subs = new Set();
const emit = () => subs.forEach((f) => f(depth));
if (typeof window !== "undefined") window.addEventListener("popstate", (e) => { depth = e.state?.viewDepth || 0; emit(); });

export function pushView(key) {
  if (location.hash === `#${key}`) return;
  depth += 1;
  history.pushState({ ...(history.state || {}), viewDepth: depth }, "", `#${key}`);
  emit();
}
// Tab hiện tại theo #hash, đổi theo nút Back của máy
export function useHashView(valid, fallback) {
  const read = () => { const h = decodeURIComponent(location.hash.slice(1)); return valid(h) ? h : fallback; };
  const [v, setV] = useState(read);
  useEffect(() => { const f = () => setV(read()); window.addEventListener("popstate", f); return () => window.removeEventListener("popstate", f); });
  return [v, (k) => { pushView(k); setV(k); }];
}
export function useViewDepth() {
  const [d, setD] = useState(depth);
  useEffect(() => { subs.add(setD); return () => subs.delete(setD); }, []);
  return d;
}
export const viewBack = () => (depth > 0 ? history.back() : window.scrollTo({ top: 0, behavior: "smooth" }));
// Về trang đầu (tab đầu tiên, đầu trang)
export const viewHome = () => { if (depth > 0) history.go(-depth); setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 60); };
