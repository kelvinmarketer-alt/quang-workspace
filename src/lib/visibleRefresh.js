// 03/12: TỰ LÀM MỚI CHỈ KHI ĐANG XEM — trước trang Quảng cáo đặt hẹn giờ 5 phút chạy mãi (tab ẩn vẫn đếm, quay lại
// không tải ngay dù số đã cũ). Giờ: tab ẩn (document.hidden) → dừng hẳn; quay lại tab mà số đã cũ quá `ms` → tải ngay 1 lần;
// đang xem → cứ `check` giây soát 1 lần, số cũ quá `ms` (tính từ lần tải THẬT gần nhất, kể cả bấm Làm mới tay) mới tải.
import { useEffect, useRef } from "react";

// Thuần, kiểm thử được: có nên tải lại chưa
export const isStale = (lastAt, ms, now = Date.now()) => !lastAt || now - lastAt >= ms;

// fn: hàm tải lại · ms: tuổi tối đa của số · enabled: bật/tắt · getLast(): mốc tải gần nhất (ms) · check: chu kỳ soát
export function useVisibleRefresh(fn, ms, enabled, getLast, check = 30000) {
  const fnRef = useRef(fn), lastRef = useRef(getLast);
  useEffect(() => { fnRef.current = fn; lastRef.current = getLast; });
  useEffect(() => {
    if (!enabled || typeof document === "undefined") return undefined;
    let t = null;
    const tick = () => { if (!document.hidden && isStale(lastRef.current?.(), ms)) fnRef.current?.(); };
    const start = () => { if (!t) t = setInterval(tick, Math.min(check, ms)); };
    const stop = () => { if (t) clearInterval(t); t = null; };
    const onVis = () => { if (document.hidden) stop(); else { tick(); start(); } };
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => { stop(); document.removeEventListener("visibilitychange", onVis); };
  }, [enabled, ms, check]);
}
