// Mở hộp thoại → con trỏ bàn phím vào trong hộp; đóng → trả về nút vừa bấm. Tab chạy vòng trong hộp.
import { useEffect, useRef } from "react";

export function useDialogFocus() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current, before = document.activeElement;
    el?.focus({ preventScroll: true });
    const onKey = (e) => {
      if (e.key !== "Tab" || !el) return;
      const items = [...el.querySelectorAll("a[href],button:not([disabled]),input:not([disabled]),select,textarea")].filter((x) => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items.at(-1), at = document.activeElement;
      if (e.shiftKey && (at === first || at === el)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && at === last) { e.preventDefault(); first.focus(); }
    };
    el?.addEventListener("keydown", onKey);
    return () => { el?.removeEventListener("keydown", onKey); if (before?.isConnected) before.focus?.({ preventScroll: true }); };
  }, []);
  return ref;
}
