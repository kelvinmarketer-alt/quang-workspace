import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

// Hàng nút cuộn ngang (tab, bộ chọn kỳ) cho điện thoại: còn mục bị khuất thì hiện bóng mờ + mũi tên ‹ › ở mép (bấm để cuộn),
// mục đang chọn (data-active) tự kéo vào giữa — trước đây hàng bị cắt mép phải mà không có dấu hiệu còn mục.
//   <ScrollRow active={tab} className="gap-1">{…<button data-active={tab === k}>…}</ScrollRow>
// fade = màu nền chỗ đặt hàng (bóng mờ hoà vào nền), vd "from-slate-100 via-slate-100/80"
export default function ScrollRow({ children, className = "", active, fade = "from-white via-white/80" }) {
  const ref = useRef(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  const upd = () => { const el = ref.current; if (el) setEdge({ l: el.scrollLeft > 4, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 }); };
  useEffect(() => {
    const el = ref.current; if (!el) return;
    upd();
    const ro = new ResizeObserver(upd); ro.observe(el); [...el.children].forEach((c) => ro.observe(c));
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const el = ref.current, a = el?.querySelector('[data-active="true"]');
    if (a) el.scrollTo({ left: a.offsetLeft - (el.clientWidth - a.offsetWidth) / 2, behavior: "smooth" });
    setTimeout(upd, 350);
  }, [active]);
  const nudge = (d) => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.7, behavior: "smooth" });
  const arrow = "absolute inset-y-0 z-[1] flex w-10 items-center text-slate-500";
  return (
    <div data-scrollhint className="relative min-w-0 max-w-full">
      <div ref={ref} onScroll={upd} className={`no-scrollbar relative flex overflow-x-auto ${className}`}>{children}</div>
      {edge.l && <button type="button" tabIndex={-1} aria-label="Cuộn sang trái" onClick={() => nudge(-1)} className={`${arrow} left-0 justify-start bg-gradient-to-r ${fade} to-transparent`}><ChevronLeft size={18} /></button>}
      {edge.r && <button type="button" tabIndex={-1} aria-label="Cuộn sang phải" onClick={() => nudge(1)} className={`${arrow} right-0 justify-end bg-gradient-to-l ${fade} to-transparent`}><ChevronRight size={18} /></button>}
    </div>
  );
}
