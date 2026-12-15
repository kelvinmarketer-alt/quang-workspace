import { useEffect, useRef, useState } from "react";
import { HelpCircle, X, Bot, BriefcaseBusiness, Megaphone, PenLine, Video, Code2, FileText, Wallet, Users, Compass, Palette, Activity, Target, UtensilsCrossed } from "lucide-react";
import { STATUS, PRIORITY } from "../lib/meta.js";
import { ask } from "./dialog.jsx";
import { setBackGuard } from "../lib/backGuard.js";

// Ô nhập chat: Enter = gửi trên máy tính. Điện thoại Enter = xuống dòng (gửi bằng nút); đang gõ Telex dở thì không gửi.
export const enterSends = (e) => e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229 && !window.matchMedia?.("(pointer: coarse)").matches;

// Mỗi nhân viên AI một biểu tượng nét, thay emoji (cùng bộ icon với menu).
const AGENT_ICON = { "00-truong-phong": BriefcaseBusiness, "01-ads": Megaphone, "02-seo-content": PenLine, "07-video": Video, "03-dev": Code2, "04-bao-cao": FileText, "05-ke-toan": Wallet, "06-nhan-su": Users, "10-chien-luoc": Compass, "08-sang-tao": Palette, "09-phan-tich": Activity, "11-chien-luoc-mkt": Target, "12-dieu-hanh-fnb": UtensilsCrossed };
export const AgentIcon = ({ id, size = 16, className = "" }) => { const I = AGENT_ICON[id] || Bot; return <I size={size} aria-hidden="true" className={`shrink-0 ${className}`} />; };

export const StatusBadge = ({ s }) => {
  const m = STATUS[s] || STATUS.moi;
  return <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${m.cls}`}><span className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />{m.label}</span>;
};
export const PrioBadge = ({ p }) => (p && p !== "thuong" ? <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${PRIORITY[p]?.cls}`}>{PRIORITY[p]?.label}</span> : null);

// Popup: điện thoại = tấm trượt từ dưới lên, chừa ~120px đầu màn hình (+ tai thỏ) cho thanh trình duyệt trong app (Zalo/FB…)
// đè lên trang — đỉnh popup + nút ✕ luôn nhìn thấy;
// bấm nền mờ / phím Esc / nút ✕ / vuốt thanh kéo xuống để đóng; khoá cuộn trang phía sau
// dirty (tuỳ chọn, true hoặc câu hỏi riêng): hỏi lại trước khi đóng bằng nền, ✕, vuốt, Esc, nút Back
export function Sheet({ onClose, children, wide, dirty }) {
  const box = useRef(null), drag = useRef(null);
  const live = useRef({}), asking = useRef(false), leaving = useRef(false);
  live.current = { onClose, dirty };
  const tryClose = async () => {
    const d = live.current.dirty;
    if (d) {
      if (asking.current) return;
      asking.current = true;
      const ok = await ask(typeof d === "string" ? d : "Nội dung chưa gửi sẽ mất. Vẫn đóng?", { danger: true, ok: "Vẫn đóng", cancel: "Ở lại" });
      asking.current = false;
      if (!ok) return;
    }
    leaving.current = true;
    live.current.onClose?.();
  };
  // Back khi còn nội dung: quay lại chỗ cũ rồi mới hỏi; đồng ý đóng thì mới cho đi (lib/backGuard.js)
  useEffect(() => {
    if (!dirty) return;
    const idx = window.history.state?.idx;
    return setBackGuard(() => { if (leaving.current) return null; tryClose(); return { to: idx }; });
  }, [!!dirty]);
  // Vuốt xuống ở thanh kéo đầu popup (điện thoại): kéo theo tay, quá 90px thì đóng, chưa đủ thì bật về
  const tStart = (e) => { drag.current = e.touches[0].clientY; };
  const tMove = (e) => { if (drag.current == null || !box.current) return; const dy = Math.max(0, e.touches[0].clientY - drag.current); box.current.style.transform = `translateY(${dy}px)`; box.current.style.transition = "none"; };
  const tEnd = (e) => {
    if (drag.current == null || !box.current) return;
    const dy = e.changedTouches[0].clientY - drag.current; drag.current = null;
    box.current.style.transition = "transform .18s ease-out"; box.current.style.transform = "";
    if (dy > 90) tryClose();
  };
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") tryClose(); };
    window.addEventListener("keydown", k);
    const o = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = o; };
  }, []);
  // trợ năng (QA 20/10): mở popup → con trỏ bàn phím vào popup; đóng → trả về chỗ cũ (chỉ 1 lần, không theo onClose đổi mỗi lần vẽ)
  const opener = useRef(typeof document !== "undefined" ? document.activeElement : null); // chỗ con trỏ trước khi mở (ghi lúc vẽ lần đầu, trước khi ô bên trong tự focus)
  useEffect(() => { if (!box.current?.contains(document.activeElement)) box.current?.focus({ preventScroll: true }); const prev = opener.current; return () => prev?.focus?.({ preventScroll: true }); }, []);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px]" onClick={tryClose} />
      <div ref={box} role="dialog" aria-modal="true" tabIndex={-1} className={`relative flex outline-none max-h-[calc(100vh-120px)] w-full min-w-0 flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl [max-height:calc(100dvh-120px-env(safe-area-inset-top))] ${wide ? "sm:w-[80vw] sm:max-w-[1400px]" : "sm:max-w-2xl"} sm:rounded-3xl sm:[max-height:92dvh]`}>
        <div onTouchStart={tStart} onTouchMove={tMove} onTouchEnd={tEnd} aria-hidden className="flex h-7 shrink-0 touch-none justify-center pt-2 sm:hidden"><span className="h-1.5 w-12 rounded-full bg-slate-300" /></div>
        <button onClick={tryClose} aria-label="Đóng" className="absolute right-2.5 top-2.5 z-20 grid h-11 w-11 place-items-center rounded-full bg-white/95 text-slate-500 shadow-md ring-1 ring-slate-200 hover:bg-slate-100 hover:text-slate-800 sm:right-3 sm:top-3 sm:h-10 sm:w-10 sm:shadow-none sm:ring-0"><X size={20} /></button>
        {children}
      </div>
    </div>
  );
}

export const Empty = ({ children }) => <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">{children}</div>;

export const Avatar = ({ a, size = "md", busy, off }) => {
  const sz = size === "lg" ? "h-14 w-14 text-3xl" : size === "sm" ? "h-8 w-8 text-lg" : "h-11 w-11 text-2xl";
  return (
    <span className={`relative grid shrink-0 place-items-center rounded-xl bg-slate-100 ring-1 ring-slate-200 ${sz} ${busy ? "ring-busy" : ""}`}>
      <span className={`text-indigo-600 ${busy ? "typing" : ""}`}><AgentIcon id={a?.id} size={size === "lg" ? 22 : size === "sm" ? 16 : 18} /></span>
      <span className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white ${off ? "bg-slate-300" : busy ? "bg-amber-500" : "bg-emerald-500"}`} />
    </span>
  );
};

// ===== Khuôn chung (đánh giá UX 14/10/2026: mỗi trang 1 kiểu đầu trang, 4 độ rộng khác nhau) =====
// Đầu trang: biểu tượng + tiêu đề + 1 dòng mô tả, nút chính bên phải, hàng tab (nếu có) ngay dưới.
// Mô tả dài (hướng dẫn) gập sau nút "?" để đầu trang gọn, nhất là trên điện thoại (rà giao diện 09/11/2026). Mô tả ngắn (trạng thái) vẫn hiện thẳng.
export function PageHeader({ icon: Icon, title, desc, actions, children }) {
  const long = !!desc && (typeof desc !== "string" || desc.length > 70);
  const [help, setHelp] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
        <div className="min-w-0 flex-[1_1_240px]">
          <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900">{Icon && <Icon size={21} className="shrink-0 text-indigo-500" />}<span className="min-w-0">{title}</span>
            {long && <button type="button" onClick={() => setHelp((v) => !v)} aria-expanded={help} aria-label={help ? "Ẩn hướng dẫn" : "Xem hướng dẫn trang này"} title={help ? "Ẩn hướng dẫn" : "Trang này dùng để làm gì?"} className={`-my-2 grid h-11 w-11 shrink-0 place-items-center rounded-full md:h-10 md:w-10 ${help ? "text-indigo-600" : "text-slate-400 hover:text-indigo-600"}`}><HelpCircle size={17} /></button>}
          </h1>
          {desc && (!long || help) && <p className="mt-0.5 max-w-3xl text-[13px] leading-relaxed text-slate-500">{desc}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </div>
  );
}
// Mọi trang làm việc đều rộng hết màn hình (sếp chốt 01/11/2026)
export const PAGE_NARROW = "w-full";

// Khung xám giữ chỗ khi đang tải (thay chữ "Đang tải…" trơn — trang không nhảy bố cục khi số về)
export function Skeleton({ rows = 3, card = true, className = "" }) {
  return (
    <div className={`${card ? "card p-4" : ""} space-y-3 ${className}`} aria-busy="true" aria-label="Đang tải">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="animate-pulse space-y-2">
          <div className="h-3.5 rounded-full bg-slate-200/80" style={{ width: `${55 + ((i * 17) % 35)}%` }} />
          <div className="h-3 w-4/5 rounded-full bg-slate-100" />
        </div>
      ))}
    </div>
  );
}
