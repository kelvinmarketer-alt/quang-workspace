// 03/12: gọi định kỳ dùng chung (Coin Tổng quan / Đầu tư / Bot Forex / Thị trường):
// - chạy ngay khi bật; ẨN TAB → không gọi (đỡ pin, mạng); HIỆN LẠI → gọi bù ngay nếu đã quá 1 chu kỳ (trước phải chờ hết chu kỳ mới có số mới).
// - fn(isCurrent): isCurrent() = false khi đã có lượt gọi mới hơn hoặc đã tắt → bỏ kết quả về muộn (chống phản hồi cũ đè số mới).
import { useCallback, useEffect, useRef } from "react";

const isHidden = (doc) => !!doc && doc.hidden;

export function startPoll(fn, ms, { doc = typeof document !== "undefined" ? document : null, now = Date.now } = {}) {
  let seq = 0, last = 0, dead = false;
  const run = () => {
    if (dead) return undefined;
    const my = ++seq; last = now();
    try { const p = fn(() => !dead && my === seq); if (p && typeof p.catch === "function") p.catch(() => {}); return p; }
    catch { return undefined; } // lỗi trong fn không được làm chết vòng gọi
  };
  const t = setInterval(() => { if (!isHidden(doc)) run(); }, ms);
  const onVis = () => { if (!isHidden(doc) && now() - last >= ms) run(); };
  doc?.addEventListener?.("visibilitychange", onVis);
  if (!isHidden(doc)) run();
  return {
    refresh: run,
    stop() { dead = true; clearInterval(t); doc?.removeEventListener?.("visibilitychange", onVis); },
  };
}

// Hook: usePoll(fn, ms, active, deps) → trả hàm "làm mới ngay" (nút Thử lại / Cập nhật). fn luôn là bản mới nhất (không cần đưa vào deps).
export function usePoll(fn, ms, active = true, deps = []) {
  const ref = useRef(fn); ref.current = fn;
  const ctl = useRef(null);
  useEffect(() => {
    if (!active) return undefined;
    const c = startPoll((ok) => ref.current(ok), ms);
    ctl.current = c;
    return () => { c.stop(); if (ctl.current === c) ctl.current = null; };
  }, [active, ms, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return useCallback(() => ctl.current?.refresh(), []);
}
