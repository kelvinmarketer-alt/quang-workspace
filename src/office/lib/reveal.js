import { useEffect, useLayoutEffect, useRef } from "react";

// Link khách: mỗi khối nội dung hiện dần khi vào màn hình và CHẠY LẠI mỗi lần lướt ra rồi lướt vào (sếp yêu cầu 01/11/2026).
// Đánh dấu bằng thuộc tính data-rv (React không ghi đè): "in" đang hiện, "below" / "top" đang chờ ở dưới / trên màn hình. CSS ở index.css, in PDF luôn hiện đủ.
// Tự chia khối theo bố cục nên trang mới, tab mới không phải khai báo gì. Người dùng bật "giảm chuyển động" thì không chạy.
const LAYOUT = /(^|\s)(space-y-\S+|flex-wrap|grid|divide-y)(\s|$)/;
const MAX_STAGGER = 10, STAGGER_MS = 55;

function blocks(el, out, depth = 0) {
  for (const c of el.children) {
    if (c.matches(".fixed, [role='dialog']")) continue;
    if (c.matches(".sticky")) { out.push(c); continue; } // thanh tab: hiện một lần, không chui vào trong
    const box = c.matches(".card, section, article"), layout = c.children.length > 1 && LAYOUT.test(c.getAttribute("class") || "");
    if (box || !layout) out.push(c); // khung bố cục tự nó không có gì để nhìn, chỉ các ô bên trong
    if ((box || layout) && depth < 7) blocks(c, out, depth + 1);
  }
}

// Trả về replay(): chạy lại từ đầu các khối đang thấy (vd sau khi đóng hộp chọn giao diện)
export function useReveal(ref) {
  const replay = useRef(() => {});
  const io = useRef(null), seen = useRef(new WeakSet());
  const scan = () => {
    const out = [];
    if (ref.current) blocks(ref.current, out);
    for (const el of out) if (!seen.current.has(el)) { seen.current.add(el); el.dataset.rv ||= "below"; io.current.observe(el); }
  };
  useLayoutEffect(() => { // trước lần vẽ đầu, để khối không nháy hiện rồi mới ẩn
    if (!ref.current || !window.IntersectionObserver || matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    io.current = new IntersectionObserver((entries) => {
      const coming = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left);
      coming.forEach((e, i) => { e.target.style.setProperty("--rv-d", `${Math.min(i, MAX_STAGGER) * STAGGER_MS}ms`); e.target.dataset.rv = "in"; });
      for (const e of entries) if (!e.isIntersecting) e.target.dataset.rv = e.boundingClientRect.bottom <= 0 ? "top" : "below"; // đã lướt qua phía trên thì lần sau đi xuống từ trên
    });
    seen.current = new WeakSet(); // bộ theo dõi mới: phải đăng ký lại mọi khối
    scan();
    replay.current = () => { for (const el of ref.current?.querySelectorAll("[data-rv]") || []) { io.current.unobserve(el); el.dataset.rv = "below"; io.current.observe(el); } };
    return () => { io.current?.disconnect(); io.current = null; replay.current = () => {}; };
  }, []);
  useEffect(() => {
    if (!ref.current || !io.current) return undefined;
    // Đổi tab, đổi kỳ, số tải xong: quét lại ngay trong lần vẽ này. Biểu đồ tự vẽ lại liên tục nên bỏ qua
    const mo = new MutationObserver((recs) => {
      const real = recs.filter((r) => !r.target.closest?.("svg, .recharts-wrapper"));
      if (!real.length) return;
      for (const r of real) for (const n of r.removedNodes) if (n.nodeType === 1) { if (n.dataset?.rv) io.current?.unobserve(n); for (const k of n.querySelectorAll?.("[data-rv]") || []) io.current?.unobserve(k); }
      scan();
    });
    mo.observe(ref.current, { childList: true, subtree: true });
    return () => mo.disconnect();
  }, []);
  return () => replay.current();
}
