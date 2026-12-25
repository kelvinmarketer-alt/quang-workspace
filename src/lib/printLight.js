// In / Lưu PDF luôn trên nền sáng: tạm bỏ giao diện tối (html.theme-dark) rồi trả lại sau khi hộp in đóng.
// 25/12: trước chỉ bỏ lớp "dark" của Văn phòng AI cũ → PDF ra thẻ tối trên giấy trắng, chữ mờ.
let busy = false;
export function printLight(bodyClass, onDone) {
  if (busy) return;
  busy = true;
  const h = document.documentElement, dark = h.classList.contains("theme-dark");
  if (dark) h.classList.remove("theme-dark");
  if (bodyClass) document.body.classList.add(bodyClass);
  let opened = false, t = 0;
  const start = () => { opened = true; };
  const done = () => {
    if (!busy) return;
    busy = false; clearTimeout(t);
    window.removeEventListener("beforeprint", start); window.removeEventListener("afterprint", done);
    if (bodyClass) document.body.classList.remove(bodyClass);
    if (dark) h.classList.add("theme-dark");
    onDone?.();
  };
  window.addEventListener("beforeprint", start); window.addEventListener("afterprint", done);
  setTimeout(() => { window.print(); t = setTimeout(() => { if (!opened) done(); }, 3000); }, 80); // máy không mở được hộp in → tự trả giao diện cũ
}
