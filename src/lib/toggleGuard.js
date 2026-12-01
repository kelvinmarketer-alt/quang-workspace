// 01/12/2026 sếp báo: bấm dòng gập/mở (vd "Cài đặt bot") mấy lần không mở, mãi mới hiện.
// Nguyên nhân: bấm ĐÚP (hoặc bấm nhanh 2 lần vì chưa thấy gì) → mục mở rồi đóng ngay → nhìn như không ăn.
// Chặn chung cả app, ở 1 chỗ: với mọi nút gập/mở (nút có aria-expanded, <summary>, nút có mũi tên xổ xuống,
// hoặc gắn data-toggle) chỉ tính LẦN BẤM ĐẦU — bỏ lần thứ 2 của cú bấm đúp và lần bấm lặp trong 350ms
// (gồm cả các lần bấm bị dồn lại khi máy đang bận rồi chạy liền một lúc).
const SEL = "button[aria-expanded], summary, [data-toggle]";
export const GAP_MS = 350;

export function toggleOf(el) {
  if (!el || typeof el.closest !== "function") return null;
  const t = el.closest(SEL);
  if (t) return t;
  const b = el.closest("button");
  return b && b.querySelector("svg.lucide-chevron-down") ? b : null;
}

export function makeGuard(gap = GAP_MS) {
  const last = new WeakMap();
  return (target, detail, now) => {
    if (detail > 1) return true; // lần bấm thứ 2, 3… của cú bấm đúp/ba
    const p = last.get(target);
    if (p != null && now - p < gap) return true;
    last.set(target, now);
    return false;
  };
}

export function installToggleGuard(doc = typeof document !== "undefined" ? document : null) {
  if (!doc || doc.__qwsToggleGuard) return;
  doc.__qwsToggleGuard = true;
  const block = makeGuard();
  doc.addEventListener("click", (e) => {
    const t = toggleOf(e.target);
    if (!t || t.disabled) return;
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (block(t, e.detail, now)) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}
