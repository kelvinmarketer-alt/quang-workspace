// 03/12: phím mũi tên cho thanh tab (role="tablist") — chuẩn ARIA: ←/→ chuyển tab kế bên, Home/End về đầu/cuối,
// chỉ tab đang chọn nằm trong vòng Tab (tabIndex 0), các tab khác -1. Dùng chung: Demo tự động, Sức khoẻ, Kho tài liệu.
export function tabKeyNext(key, keys, cur) {
  const i = Math.max(0, keys.indexOf(cur)), n = keys.length;
  if (!n) return null;
  if (key === "ArrowRight" || key === "ArrowDown") return keys[(i + 1) % n];
  if (key === "ArrowLeft" || key === "ArrowUp") return keys[(i - 1 + n) % n];
  if (key === "Home") return keys[0];
  if (key === "End") return keys[n - 1];
  return null;
}
// Gắn vào onKeyDown của từng nút tab: onKeyDown={(e) => onTabKey(e, keys, tab, setTab)}
export function onTabKey(e, keys, cur, set) {
  const next = tabKeyNext(e.key, keys, cur);
  if (next == null || next === cur) return;
  e.preventDefault();
  set(next);
  const list = e.currentTarget?.closest?.('[role="tablist"]');
  const idx = keys.indexOf(next);
  setTimeout(() => list?.querySelectorAll('[role="tab"]')[idx]?.focus(), 0);
}
