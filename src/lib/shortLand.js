// Điện thoại xoay ngang: rộng hơn mốc điện thoại (640px) nhưng chỉ cao ~390px, nên không dùng được bố cục máy tính.
// Cùng điều kiện với biến thể `land:` trong index.css. min-width 540px: bàn phím Android bật ở máy dọc không bị tính là "ngang".
import { useEffect, useState } from "react";

export const SHORT_LAND = "(orientation: landscape) and (max-height: 500px) and (min-width: 540px) and (max-width: 1023px)";

export function useShortLand() {
  const [on, setOn] = useState(() => typeof window !== "undefined" && !!window.matchMedia?.(SHORT_LAND).matches);
  useEffect(() => { const m = window.matchMedia?.(SHORT_LAND); if (!m) return undefined; const f = () => setOn(m.matches); f(); m.addEventListener?.("change", f); return () => m.removeEventListener?.("change", f); }, []);
  return on;
}
