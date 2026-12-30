import { NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  LayoutDashboard, BarChart3, MoreHorizontal, Users, CalendarDays, ListChecks,
  Menu, X, Bell, BellRing, Search, Settings as SettingsIcon, Calculator, CloudOff, RefreshCw, Coins, KeyRound, FolderOpen, Megaphone, Building2, ExternalLink, Pin, PinOff, Globe, ThumbsUp, Check, ChevronsLeft, ChevronsRight, Palette, Library, Dumbbell, CandlestickChart, Bot, Plug, UtensilsCrossed, Clapperboard,
} from "lucide-react";
import { lazy, Suspense, useState, useMemo, useEffect, useRef, useCallback } from "react";
// 01/11: ô tìm kiếm ⌘K + đồng hồ Pomodoro tải thành phần riêng, song song sau khi app hiện (gói code đầu nhẹ hơn)
const CommandPalette = lazy(() => import("./CommandPalette.jsx"));
const OpenElsewhere = lazy(() => import("./OpenElsewhere.jsx"));
const IcalSync = lazy(() => import("./IcalSync.jsx")); // 09/11: đẩy lịch sang link đăng ký (chỉ chủ đã bật)
const PomodoroPill = lazy(() => import("./PomodoroPill.jsx"));
const KBD_HINT = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "") ? "⌘K" : "Ctrl K";
import { lunarInfo } from "../lib/lunar.js";
import { useData } from "../lib/store.jsx";
import { useSyncStatus } from "../lib/storeSignals.jsx";
import { tasksOn } from "../lib/features.js";
import { useTheme, useSkin, SKINS } from "../lib/theme.js";
import { useAuth } from "../lib/auth.jsx";
import { generateCalendarEvents } from "../lib/events.js";
import { pushSupported, permission, enablePush, isSubscribed } from "../lib/push.js";
import { todayISO, fmtDateVI } from "../lib/format.js";
import { useOwnerUi } from "../lib/ownerUi.js";
import { HeadSlotContext } from "../lib/headSlot.js";
import { createPortal } from "react-dom";
import { OFFICE_URL, officeHref, useOfficeNotifications, useOfficeAccess, officeAgo } from "../lib/office.js";
import { MeasureList } from "./MeasureAlerts.jsx";

function PushPrompt() {
  const { user } = useAuth();
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pushErr, setPushErr] = useState("");
  useEffect(() => {
    if (!user) return;
    let alive = true;
    (async () => {
      const standalone = window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true;
      if (!pushSupported() || permission() !== "default" || !standalone) return;
      try { if (sessionStorage.getItem("qws_push_prompt_off")) return; } catch {}
      const sub = await isSubscribed().catch(() => false);
      if (alive && !sub) setShow(true);
    })();
    return () => { alive = false; };
  }, [user?.id]);
  if (!show) return null;
  const enable = async () => { setBusy(true); setPushErr(""); try { await enablePush(user.id); setShow(false); } catch (e) { setPushErr(e?.message || "Không bật được thông báo"); } setBusy(false); }; // 02/12: trước lỗi im lặng
  const later = () => { try { sessionStorage.setItem("qws_push_prompt_off", "1"); } catch {} setShow(false); };
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
      <BellRing size={20} className="shrink-0 text-amber-500" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-bold text-amber-800">Bật thông báo nhắc việc & sự kiện?</div>
        <div className="text-[12px] text-amber-700">Nhận nhắc quỹ đến hạn, việc, sự kiện & cập nhật thu/chi kể cả khi đóng app.</div>
        {pushErr && <div role="alert" className="mt-1 text-[12px] font-semibold text-rose-600">{pushErr}</div>}
      </div>
      <div className="flex shrink-0 gap-2">
        <button onClick={later} className="rounded-xl px-3 py-2 text-sm font-bold text-amber-700 hover:bg-amber-100">Để sau</button>
        <button onClick={enable} disabled={busy} className="rounded-xl bg-amber-500 px-4 py-2 text-sm font-bold text-white hover:bg-amber-600 disabled:opacity-50">{busy ? "…" : "Bật ngay"}</button>
      </div>
    </div>
  );
}

const NAV = [
  { to: "/", label: "Tổng quan", icon: LayoutDashboard, end: true, feat: "dashboard", group: "today" },
  { to: "/bao-cao", label: "Trung tâm báo cáo", icon: BarChart3, ownerOnly: true, group: "biz" },
  { to: "/khach-hang", label: "Khách & Dự án", icon: Users, feat: "customers", group: "biz" },
  { to: "/ke-toan", label: "Kế toán & Chi phí", icon: Calculator, feat: "ketoan", group: "fin" },
  // Quỹ / Dòng tiền: ẩn khỏi menu theo yêu cầu (giữ route /quy + dữ liệu để bật lại khi cần)
  { to: "/cong-viec", label: "Công việc & Lịch", icon: ListChecks, feat: "tasks", group: "today" },
  { to: "/coin", label: "Đầu tư Coin", icon: Coins, feat: "coin", group: "inv" },
  { to: "/thi-truong", label: "Thị trường", icon: CandlestickChart, feat: "coinMarket", group: "inv" }, // 01/12: biểu đồ Coin + Forex kiểu TradingView, tách khỏi Coin
  { to: "/quang-cao", label: "Quảng cáo", icon: Megaphone, feat: "ads", group: "biz" },
  { to: "/tai-nguyen", label: "Tài nguyên", icon: FolderOpen, feat: "resources", group: "biz" },
  { to: "/website", label: "Hiệu quả Website", icon: Globe, feat: "web", group: "biz" },
  { to: "/fanpage", label: "Hiệu quả Fanpage", icon: ThumbsUp, feat: "fanpage", group: "biz" },
  { to: "/tai-khoan", label: "Tài khoản & Thẻ", icon: KeyRound, ownerOnly: true, group: "me" },
  { to: "/kho-tai-lieu", label: "Kho tài liệu", icon: Library, feat: "library", group: "me" },
  { to: "/suc-khoe", label: "Sức khoẻ", icon: Dumbbell, ownerOnly: true, group: "me" }, // 20/11: uống nước, tập gym, ăn uống (dữ liệu riêng của chủ)
  { to: "/an-gi", label: "Ăn gì, ở đâu", icon: UtensilsCrossed, ownerOnly: true, group: "me" }, // 23/12: bản đồ quán / khách sạn đã đi, muốn đi
  // 15/12/2026 sếp chốt BỎ Văn phòng AI (đội NV AI dừng): Thương hiệu + Tiến độ & đội ngũ + Kết nối chạy thẳng trong QWS (src/office)
  { to: "/thuong-hieu", label: "Thương hiệu", icon: Building2, ownerOnly: true, group: "biz" },
  { to: "/tien-do", label: "Tiến độ & đội ngũ", icon: ListChecks, ownerOnly: true, group: "biz" },
  { to: "/ket-noi", label: "Vận hành & Kết nối", icon: Plug, ownerOnly: true, group: "sys" },
  { to: "/cai-dat", label: "Cài đặt", icon: SettingsIcon, group: "sys" },
  // 04/12: trang quản trị extension "2bkin - Automation" (ví xu khách, duyệt nạp), chỉ chủ. 15/12: chạy ngay trong QWS (/automation), không sang tên miền khác
  { to: "/automation", label: "2bkin Automation", icon: Bot, ownerOnly: true, group: "sys" },
  { to: "/2bkin-edit", label: "2bkin Edit", icon: Clapperboard, ownerOnly: true, group: "sys" }, // 23/12: tiền vào, đơn, khách của app dựng video
];
// Nhóm menu (thứ tự hiển thị). Thứ tự mục TRONG nhóm theo `order` (key = to|href); mục không có group → "Khác".
// 09/12 (đợt 3): 5 nhóm theo việc sếp làm trong ngày — Hôm nay · Kinh doanh · Tiền · Đầu tư · Cá nhân (+ Hệ thống ở cuối)
const NAV_GROUPS = [
  { id: "today", label: "Hôm nay", order: ["/", "/cong-viec"] },
  { id: "biz", label: "Kinh doanh", order: ["/khach-hang", "/thuong-hieu", "/bao-cao"] },
  { id: "fin", label: "Tiền", order: ["/ke-toan"] },
  { id: "inv", label: "Đầu tư", order: ["/coin", "/thi-truong"] },
  { id: "me", label: "Cá nhân", order: ["/kho-tai-lieu", "/suc-khoe", "/an-gi"] },
  { id: "sys", label: "Hệ thống", order: ["/ket-noi", "/cai-dat", "/automation", "/2bkin-edit"] },
];
const navKey = (n) => n.key || n.to || n.href;
const NONE = [], NOSET = {}; // 03/12: mặc định ổn định cho dữ liệu chưa tải / thành viên

// 01/11 sếp duyệt gộp menu: trang cùng loại → 1 mục menu + thanh tab đầu trang (route cũ giữ nguyên, quyền theo từng tab).
// key = tab đầu → ghim cũ của /bao-cao, /khach-hang vẫn dùng được.
const HUBS = [
  { id: "report", label: "Báo cáo", icon: BarChart3, group: "biz", tabs: [["/bao-cao", "Tổng hợp", BarChart3], ["/quang-cao", "Quảng cáo", Megaphone], ["/website", "Website", Globe], ["/fanpage", "Fanpage", ThumbsUp]] },
  // 09/11: Kho tài liệu + Tài khoản & Thẻ → 1 mục "Kho" (Tài khoản & Thẻ vẫn chỉ chủ; thành viên chỉ có Kho tài liệu thì không hiện thanh tab)
  { id: "store", label: "Kho", icon: Library, group: "me", tabs: [["/kho-tai-lieu", "Kho tài liệu", Library], ["/tai-nguyen", "Tài nguyên", FolderOpen], ["/tai-khoan", "Tài khoản & Thẻ", KeyRound]] }, // 17/11: Tài nguyên chuyển từ Khách & Dự án sang Kho
  // 15/12: Thương hiệu + Tiến độ & đội ngũ → 1 mục, 2 tab
  { id: "brand", label: "Thương hiệu", icon: Building2, group: "biz", tabs: [["/thuong-hieu", "Thương hiệu", Building2], ["/tien-do", "Tiến độ & đội ngũ", ListChecks]] },
  { id: "cust", label: "Khách & Dự án", icon: Users, group: "biz", tabs: [["/khach-hang", "Khách & dự án", Users]], also: ["/du-an", "/don-hang"] },
];
const inPath = (path, t) => path === t || path.startsWith(t + "/");
const hubOf = (path) => HUBS.find((h) => h.tabs.some(([t]) => inPath(path, t)) || (h.also || []).some((t) => inPath(path, t)));
function mergeHubs(items) {
  const out = [], seen = new Set();
  for (const n of items) {
    const h = n.to && n.to !== "/" && hubOf(n.to);
    if (!h) { out.push(n); continue; }
    if (seen.has(h.id)) continue;
    seen.add(h.id);
    const first = h.tabs.map(([t]) => t).find((t) => items.some((x) => x.to === t));
    out.push({ key: h.tabs[0][0], to: first, label: h.label, icon: h.icon, group: h.group, match: [...h.tabs.map(([t]) => t), ...(h.also || [])] });
  }
  return out;
}
function HubTabs({ items }) {
  const loc = useLocation();
  const h = hubOf(loc.pathname);
  if (!h || !h.tabs.some(([t]) => loc.pathname === t)) return null; // trang chi tiết (vd /bao-cao/:id) không hiện tab
  const tabs = h.tabs.filter(([t]) => items.some((n) => n.to === t));
  if (tabs.length < 2) return null;
  return (
    <div className="no-print px-3 pt-3 sm:px-5 sm:pt-5">
      <div className="no-scrollbar flex w-full gap-1 overflow-x-auto rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-100 sm:inline-flex sm:w-auto">
        {tabs.map(([t, l, I]) => (
          <NavLink key={t} to={t} end className={({ isActive }) => `flex shrink-0 grow items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-bold transition sm:grow-0 sm:px-4 ${isActive ? "tab-active bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-50"}`}>
            <I size={15} className="hidden shrink-0 sm:block" /> {l}
          </NavLink>
        ))}
      </div>
    </div>
  );
}

// Mục menu được phép thấy (quyền thành viên / chỉ chủ / văn phòng AI) — dùng chung cho sidebar + ô tìm kiếm
function useNavItems() {
  const { perms, isOwner: ownerReal, settings, tasks } = useData();
  const { ownerUi: isOwner, pending } = useOwnerUi(); // 24/12: vừa mở app, chủ chưa xác định → vẽ menu theo lần trước trên máy này cho khỏi thiếu mục rồi nhảy (chỉ là đường link, quyền xem dữ liệu vẫn theo từng trang)
  const officeReal = useOfficeAccess(ownerReal), officeOk = officeReal || (pending && isOwner);
  const allFeat = pending && isOwner;
  const taskOn = tasksOn(settings, tasks);
  const featOff = settings?.featOff || NONE;
  return useMemo(
    () => NAV.filter((n) => (!n.feat || allFeat || (perms || []).includes(n.feat)) && (!n.ownerOnly || isOwner) && (!n.office || officeOk) && !featOff.includes(n.to || n.href)) // 09/12: công tắc tính năng ở Cài đặt
      .map((n) => (n.to === "/cong-viec" && !taskOn ? { ...n, label: "Lịch", icon: CalendarDays } : n)), // 10/11: chưa dùng Công việc → mục menu chỉ còn "Lịch"
    [perms, isOwner, officeOk, allFeat, taskOn, featOff]
  );
}

// Ghim menu — localStorage "qws_nav_pins" (mảng key to|href)
const PIN_KEY = "qws_nav_pins";
function readPins() {
  try { const v = JSON.parse(localStorage.getItem(PIN_KEY) || "[]"); return Array.isArray(v) ? [...new Set(v.filter((x) => typeof x === "string").map((x) => (x === "/tai-khoan" ? "/kho-tai-lieu" : x)))] : []; } catch { return []; } // ghim cũ "Tài khoản & Thẻ" → mục Kho (09/11)
}
function useNavPins() {
  const [pins, setPins] = useState(readPins);
  useEffect(() => {
    const h = (e) => { if (!e || e.key === PIN_KEY) setPins(readPins()); };
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, []);
  const toggle = useCallback((key) => {
    setPins((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try { localStorage.setItem(PIN_KEY, JSON.stringify(next)); } catch {}
      return next;
    });
  }, []);
  return [pins, toggle];
}
// Tiêu đề cho các route phụ (tab con) không nằm trong NAV
// Tên ngắn trên điện thoại (thanh trên chật: 4 nút bên phải) — 01/11
const SHORT_TITLE = { "Kế toán & Chi phí": "Kế toán", "Công việc & Lịch": "Công việc", "Tài khoản & Thẻ": "Tài khoản", "Tài sản": "Tài sản", "Trung tâm báo cáo": "Báo cáo", "Khách & Dự án": "Khách & Dự án", "Vận hành & Kết nối": "Kết nối", "2bkin Automation": "Automation" };
const EXTRA_TITLES = { "/bao-cao": "Trung tâm báo cáo", "/chi-phi": "Kế toán & Chi phí", "/cong-no": "Kế toán & Chi phí", "/lich": "Công việc & Lịch", "/du-an": "Khách & Dự án", "/don-hang": "Khách & Dự án", "/quy": "Kế toán & Chi phí", "/quy-thong-ke": "Kế toán & Chi phí", "/tai-san": "Tài sản" }; // 09/12: /tai-san không có trong NAV → thanh trên trống tiêu đề

function Brand({ mini }) {
  return (
    <div className={`flex items-center gap-3 ${mini ? "justify-center" : "px-2"}`}>
      <img src="/logo-mark-96.webp" width="40" height="40" alt="2BKIN" className="h-10 w-10 rounded-xl bg-white object-contain ring-1 ring-slate-100" />
      <div className={`leading-tight ${mini ? "hidden" : ""}`}>
        <div className="text-[15px] font-extrabold tracking-tight">Quang Workspace</div>
        <div className="text-[11px] font-medium text-slate-400">by 2BKIN</div>
      </div>
    </div>
  );
}

function NavItem({ n, onNavigate, pinned, onTogglePin, mobile, mini, onTip }) {
  const loc = useLocation();
  const hubOn = !!n.match?.some((t) => inPath(loc.pathname, t));
  const tip = mini ? { onMouseEnter: (e) => onTip?.({ label: n.label, y: e.currentTarget.getBoundingClientRect().top + 20 }), onMouseLeave: () => onTip?.(null), onFocus: (e) => onTip?.({ label: n.label, y: e.currentTarget.getBoundingClientRect().top + 20 }), onBlur: () => onTip?.(null) } : {};
  const pinBtn = (
    <button
      type="button"
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); onTogglePin(navKey(n)); }}
      title={pinned ? "Bỏ ghim" : "Ghim lên đầu"}
      aria-label={pinned ? "Bỏ ghim " + n.label : "Ghim " + n.label}
      className={`absolute right-1.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 transition ${
        mobile ? "text-slate-300 opacity-70" : "text-slate-400 opacity-0 focus:opacity-100 group-hover/item:opacity-100"
      } ${pinned ? "hover:text-rose-500" : "hover:text-indigo-600"} hover:bg-slate-100/80`}
    >
      {pinned ? <PinOff size={13} /> : <Pin size={13} />}
    </button>
  );
  return (
    <div className="group/item relative">
      {n.href ? (
        <a href={n.href} {...(n.href.startsWith("/") ? {} : { target: "_blank", rel: "noopener" })} onClick={onNavigate} aria-label={mini ? n.label : undefined} {...tip}
          className={`group flex items-center gap-3 py-2.5 text-sm font-semibold transition ${mini ? "mx-auto h-11 w-11 justify-center rounded-2xl px-0 text-slate-400 hover:bg-white/10 hover:text-white" : "rounded-xl px-3 pr-9 text-slate-500 hover:bg-white hover:text-slate-900"}`}>
          <n.icon size={18} className="shrink-0" />
          {!mini && n.label}
          {!mini && !n.href.startsWith("/") && <ExternalLink size={13} className="ml-auto opacity-50" />}
        </a>
      ) : (
        <NavLink
          to={n.to}
          end={n.end}
          onClick={onNavigate}
          aria-label={mini ? n.label : undefined}
          {...tip}
          className={({ isActive: a }) => { const isActive = a || hubOn; return mini
            ? `group mx-auto flex h-11 w-11 items-center justify-center rounded-2xl transition ${isActive ? "rail-active bg-indigo-400/25 text-white ring-1 ring-indigo-300/40" : "text-slate-400 hover:bg-white/10 hover:text-white"}`
            : `group flex items-center gap-3 rounded-xl px-3 py-2.5 pr-9 text-sm font-semibold transition ${
              isActive
                ? "nav-active bg-indigo-600 text-white"
                : "text-slate-500 hover:bg-white hover:text-slate-900"
            }`; }
          }
        >
          <n.icon size={18} className="shrink-0" />
          {!mini && n.label}
        </NavLink>
      )}
      {!mini && pinBtn}
    </div>
  );
}

function SideNav({ onNavigate, pins = [], onTogglePin, mobile, mini, onTip }) {
  const raw = useNavItems();
  const items = useMemo(() => mergeHubs(raw), [raw]);
  const sections = useMemo(() => {
    const pinnedItems = pins.map((k) => items.find((n) => navKey(n) === k)).filter(Boolean);
    const pinnedSet = new Set(pinnedItems.map(navKey));
    const rest = items.filter((n) => !pinnedSet.has(navKey(n)));
    const out = [];
    if (pinnedItems.length) out.push({ id: "pin", label: "Ghim", items: pinnedItems });
    const known = new Set(NAV_GROUPS.map((g) => g.id));
    for (const g of NAV_GROUPS) {
      const pos = (n) => { const i = g.order.indexOf(navKey(n)); return i < 0 ? 999 : i; };
      const gi = rest.filter((n) => n.group === g.id).sort((a, b) => pos(a) - pos(b));
      if (gi.length) out.push({ id: g.id, label: g.label, items: gi });
    }
    const other = rest.filter((n) => !known.has(n.group));
    if (other.length) out.push({ id: "other", label: "Khác", items: other });
    return out;
  }, [items, pins]);
  return (
    <nav className={`mt-5 flex min-h-0 flex-col gap-1 overflow-y-auto pb-2 ${mini ? "px-2.5 no-scrollbar" : "px-3 [scrollbar-gutter:stable]"}`}>
      {sections.map((s, si) => (
        <div key={s.id} className={si ? "mt-3" : ""}>
          {mini ? si > 0 && <div className="mx-3 mb-2 border-t border-white/10" /> : <div className={`mb-1 flex items-center gap-1 px-3 text-[10px] font-bold uppercase tracking-wider ${s.id === "pin" ? "text-indigo-400" : "text-slate-400"}`}>
            {s.id === "pin" && <Pin size={10} />}{s.label}
          </div>}
          <div className="flex flex-col gap-1">
            {s.items.map((n) => (
              <NavItem key={navKey(n)} n={n} onNavigate={onNavigate} pinned={s.id === "pin"} onTogglePin={onTogglePin} mobile={mobile} mini={mini} onTip={onTip} />
            ))}
          </div>
        </div>
      ))}
    </nav>
  );
}

// Có bản app mới (vừa deploy) → nút "Tải lại": 5 phút/lần + khi quay lại tab, so danh sách file đang chạy với bản trên máy chủ
function UpdatePill() {
  const [nu, setNu] = useState(false);
  useEffect(() => {
    // 25/12: so BẢNG TÊN FILE (importmap) — sửa 1 trang giờ không còn làm đổi tên file chính
    const mapOf = (h) => h.match(/<script type="importmap">([^<]+)</)?.[1];
    const mine = document.querySelector('script[type="importmap"]')?.textContent;
    if (!mine) return undefined;
    const check = async () => {
      if (document.hidden) return;
      try { const h = await fetch("/?v=" + Date.now(), { cache: "no-store" }).then((r) => r.text()); const cur = mapOf(h); if (cur && cur !== mine) setNu(true); } catch { /* mất mạng */ }
    };
    const t = setInterval(check, 300000); document.addEventListener("visibilitychange", check);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", check); };
  }, []);
  if (!nu) return null;
  return <button onClick={() => location.reload()} title="App vừa được cập nhật — bấm để dùng bản mới" className="flex items-center gap-1 rounded-lg bg-indigo-600 px-2 py-1 text-[11px] font-bold text-white shadow animate-pulse"><RefreshCw size={12} /> <span className="hidden sm:inline">Có bản mới · </span>Tải lại</button>;
}

// Giao diện: 4 bộ màu tối + sáng (lib/theme.js) — nhớ theo máy. 01/11 sếp chọn "Than chì & Băng" mặc định, cho đổi màu khi muốn đỡ nhàm
function ThemeButton() {
  const [t, setT] = useTheme();
  const [skin, setSkin] = useSkin();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const k = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);
  const Opt = ({ on, onClick, sw, label, sub }) => (
    <button type="button" onClick={() => { onClick(); setOpen(false); }} aria-pressed={on}
      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition ${on ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-slate-50"}`}>
      <span className="flex shrink-0 overflow-hidden rounded-lg ring-1 ring-slate-200">{sw.map((c) => <span key={c} className="h-7 w-3.5" style={{ background: c }} />)}</span>
      <span className="min-w-0 flex-1"><span className="block text-[13px] font-bold text-slate-800">{label}</span><span className="block truncate text-[11px] text-slate-400">{sub}</span></span>
      {on && <Check size={15} className="shrink-0 text-indigo-600" />}
    </button>
  );
  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} title="Đổi giao diện" aria-label="Đổi giao diện" aria-expanded={open}
        className="grid h-9 w-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:text-slate-900">
        <Palette size={17} />
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 rounded-2xl border border-slate-100 bg-white p-2 shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:w-72">
          <div className="px-2.5 pb-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Giao diện tối</div>
          {SKINS.map((x) => <Opt key={x.id} on={t === "dark" && skin === x.id} onClick={() => setSkin(x.id)} sw={x.sw} label={x.label} sub={x.sub} />)}
          <div className="mt-1 border-t border-slate-100 pt-1">
            <Opt on={t === "light"} onClick={() => setT("light")} sw={["#f5f7fb", "#ffffff", "#6366f1"]} label="Sáng" sub="Nền trắng, dùng ban ngày" />
          </div>
        </div>
      )}
    </div>
  );
}

// Nút giả ô tìm kiếm → mở CommandPalette (Ctrl/Cmd+K, "/")
function SearchButton({ onOpen, compact = false }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Tìm mọi thứ… ${KBD_HINT}`}
      title={compact ? `Tìm mọi thứ… ${KBD_HINT}` : undefined}
      className={`flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-sm text-slate-400 transition hover:border-indigo-200 hover:text-slate-600 ${compact ? "" : "sm:px-3"}`}
    >
      <Search size={18} className={`text-slate-500 ${compact ? "" : "sm:hidden"}`} />
      {!compact && (<>
        <Search size={16} className="hidden sm:block" />
        <span className="hidden w-32 text-left sm:inline">Tìm mọi thứ…</span>
        <kbd className="hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-sans text-[10px] font-bold text-slate-400 md:inline">{KBD_HINT}</kbd>
      </>)}
    </button>
  );
}

// Trạng thái lưu: Mất mạng / Đang lưu / Chưa đồng bộ / Đã lưu (hiện cả trên điện thoại)
function SyncBadge() {
  const syncStatus = useSyncStatus(); // context riêng (02/12): đổi trạng thái lưu không vẽ lại cả app
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [savedAt, setSavedAt] = useState(0), prev = useRef(syncStatus);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  useEffect(() => { if (prev.current === "saving" && syncStatus === "idle") setSavedAt(Date.now()); prev.current = syncStatus; }, [syncStatus]);
  useEffect(() => { if (!savedAt) return undefined; const t = setTimeout(() => setSavedAt(0), 2500); return () => clearTimeout(t); }, [savedAt]);
  const pill = "flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold";
  if (!online)
    return <span title="Mất mạng — bản sửa được giữ trong máy, có mạng sẽ tự lưu lên cloud" className={`${pill} bg-slate-800 text-white`}><CloudOff size={12} /> <span className="hidden sm:inline">Mất mạng</span><span className="sm:hidden">Offline</span></span>;
  if (syncStatus === "saving")
    return <span aria-label="Đang lưu" className={`${pill} bg-slate-100 text-slate-500`}><RefreshCw size={12} className="animate-spin" /> <span className="hidden sm:inline">Đang lưu</span></span>;
  if (syncStatus === "error")
    return <span title="Bản sửa chưa lên cloud — app đang tự thử lại" className={`${pill} bg-amber-100 text-amber-700`}><CloudOff size={12} /> <span className="hidden sm:inline">Chưa đồng bộ</span></span>;
  if (savedAt)
    return <span aria-label="Đã lưu" className={`${pill} bg-emerald-50 text-emerald-700`}><Check size={12} /> <span className="hidden sm:inline">Đã lưu</span></span>;
  return null;
}

const OFFICE_TONE = { xong: "bg-emerald-500", can_duyet: "bg-violet-500", loi: "bg-rose-500", tin_nhan: "bg-sky-500", he_thong: "bg-slate-400" };

function Notifications() {
  // 03/12: mặc định mảng rỗng ổn định — thành viên / dữ liệu tải dở (tasks, family chưa có) trước làm chuông văng lỗi .filter
  const { tasks = NONE, family = NONE, perms = NONE, isOwner, ownerId, customerList = NONE, projects = NONE, settings = NOSET, passive } = useData();
  const canTasks = perms.includes("tasks"); // nhắc việc/lịch dẫn tới /cong-viec, /lich — không có quyền thì không hiện (bấm vào sẽ bị chặn)
  const officeOk = false; // 15/12/2026: bỏ Văn phòng AI → chuông không còn tab văn phòng // 11/12: tắt Văn phòng AI ở Tính năng → chuông bỏ luôn tab + chấm tím của văn phòng
  const office = useOfficeNotifications(officeOk, !!isOwner);
  const [open, setOpen] = useState(false);
  // 01/11: tách 2 tab — "Của tôi" (nhắc việc + đo lường của QWS) và "Văn phòng AI" (tin của đội AI), trước trộn chung, số 15 toàn tin AI
  const [tab, setTab] = useState("me");
  const go = useNavigate();
  const ref = useRef(null);
  const today = todayISO();

  // 16/11/2026 gộp: chuông này là CHUÔNG CHUNG (nhắc việc Workspace + tin Văn phòng AI). Văn phòng mở "/?chuong=1" (hoặc =vp) → tự bật chuông
  useEffect(() => {
    const q = new URLSearchParams(window.location.search), c = q.get("chuong");
    if (!c) return;
    setOpen(true); if (c === "vp") setTab("office"); // chỉ chủ có link =vp (bên văn phòng)
    q.delete("chuong"); window.history.replaceState(window.history.state, "", window.location.pathname + (q.size ? `?${q}` : "") + window.location.hash);
  }, []);
  // 03/12: chỉ nghe bấm-ra-ngoài + Esc khi chuông đang mở (trước gắn listener suốt đời app); Esc đóng và trả focus về nút chuông
  const btnRef = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const k = (e) => { if (e.key === "Escape" && !e.defaultPrevented) { setOpen(false); btnRef.current?.focus(); } };
    document.addEventListener("mousedown", h); document.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); document.removeEventListener("keydown", k); };
  }, [open]);

  const items = useMemo(() => {
    if (!canTasks) return NONE;
    const from = new Date();
    const to = new Date(from.getTime() + 7 * 86400000);
    const ev = generateCalendarEvents(from, to, family).filter((e) => e.date >= today && e.type !== "lunar-phase");
    const od = tasks.filter((t) => t.date && t.status !== "done" && t.date < today).sort((a, b) => a.date.localeCompare(b.date));
    // Việc quá hạn gom 1 dòng (trước chiếm hết 8 chỗ, đẩy mất việc hôm nay + lịch)
    const overdue = od.length > 1 ? [{ date: od[0].date, title: `${od.length} việc quá hạn`, sub: od.slice(0, 2).map((t) => t.title).join(" · "), type: "overdue", to: "/cong-viec" }]
      : od.map((t) => ({ date: t.date, title: "Quá hạn: " + t.title, type: "overdue", to: `/cong-viec?id=${t.id}` }));
    const dueToday = tasks.filter((t) => t.date === today && t.status !== "done").map((t) => ({ date: t.date, title: t.title, type: "task", to: `/cong-viec?id=${t.id}` }));
    return [...overdue, ...dueToday, ...ev.map((e) => ({ ...e, to: "/lich" }))].slice(0, 8);
  }, [tasks, family, today, canTasks]);
  // Job chưa gắn đo lường — dùng số kênh đang nhớ (Tổng quan / Báo cáo đã tải), không tải thêm
  // 28/11: module báo cáo (webData/fbPages/adsDiagnose) tải SAU khi app mở (hoặc ngay khi mở chuông) — nhẹ lần mở đầu
  const [rep, setRep] = useState(null);
  useEffect(() => {
    if (!isOwner || rep) return undefined;
    const t = setTimeout(() => { import("../lib/reports.js").then(setRep).catch(() => {}); }, open ? 0 : 4000);
    return () => clearTimeout(t);
  }, [isOwner, open, rep]);
  const miss = useMemo(() => {
    const data = isOwner && rep ? rep.peekReportData(ownerId) : null;
    if (!data?.at) return [];
    return rep.missingMeasure(rep.buildBrandRows({ customers: customerList, projects, tasks, data, links: settings.reportLinks || {} }), data, settings.measureSkip || {});
  }, [rep, isOwner, ownerId, open, customerList, projects, tasks, settings.reportLinks, settings.measureSkip]); // eslint-disable-line react-hooks/exhaustive-deps

  // 02/12: nguồn thu thụ động quá hẹn chưa về (lib/passive.js) — tải giao dịch ngân hàng 60 ngày, chạy ngầm sau khi app mở
  const [pLib, setPLib] = useState(null);
  const hasPassive = isOwner && (passive?.sources || []).some((x) => x.active !== false && x.every !== "irregular");
  useEffect(() => {
    if (!hasPassive || pLib) return undefined;
    const t = setTimeout(() => {
      Promise.all([import("../lib/passive.js"), import("../lib/bank.js")]).then(async ([P, B]) => {
        let txs = [], internal = new Set();
        try { const b = await B.loadBankCached(60); txs = b.txs; // 03/12: dùng chung bộ nhớ đệm với trang Quỹ/Thụ động
        internal = B.internalIds(txs, b.accounts.map((a) => a.tail)); } catch { /* không đọc được ngân hàng: chỉ tính khoản ghi tay */ }
        setPLib({ P, txs, internal });
      }).catch(() => {});
    }, open ? 0 : 5000);
    return () => clearTimeout(t);
  }, [hasPassive, pLib, open]);
  const pAlerts = useMemo(() => (hasPassive && pLib ? pLib.P.passiveAlerts(passive, pLib.txs, undefined, pLib.internal) : []), [hasPassive, pLib, passive]);
  const badge = items.filter((x) => x.type === "overdue" || x.type === "task").length + miss.length + pAlerts.length;
  const openPassive = () => { try { localStorage.setItem("qws_kt_tab", "passive"); } catch { /* bỏ qua */ } window.dispatchEvent(new CustomEvent("qws-kt-tab", { detail: "passive" })); setOpen(false); go("/ke-toan"); };

  return (
    <div ref={ref} className="relative">
      <button ref={btnRef} onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="true" aria-label={badge > 0 ? `Thông báo · ${badge} việc cần xem` : "Thông báo"} className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:text-indigo-600">
        <Bell size={18} />
        {/* Số đỏ = việc của sếp (quá hạn + hôm nay + job chưa gắn đo); tin Văn phòng AI chỉ là chấm tím */}
        {badge > 0
          ? <span aria-hidden="true" className="absolute -right-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{badge}</span>
          : office.unread > 0 && <span aria-hidden="true" className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-violet-500" />}
      </button>
      {open && (
        <div className="fixed inset-x-3 top-16 z-50 max-h-[80vh] overflow-y-auto rounded-2xl border border-slate-100 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-12 sm:max-h-none sm:w-80 sm:overflow-hidden">
          {officeOk && (
            <div className="flex gap-1 border-b border-slate-100 p-1.5">
              {[["me", "Của tôi"], ["office", `Văn phòng AI${office.unread ? ` · ${office.unread}` : ""}`]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setTab(k)} className={`flex-1 rounded-lg px-2 py-1.5 text-[12px] font-bold ${tab === k ? "bg-slate-100 text-slate-800" : "text-slate-400 hover:text-slate-700"}`}>{l}</button>
              ))}
            </div>
          )}
          {officeOk && tab === "office" && (
            <div className="border-b border-slate-100">
              <div className="flex items-center gap-2 px-4 py-3">
                <span className="text-sm font-extrabold text-slate-800">🏢 Văn phòng AI</span>
                {office.unread > 0 && <button onClick={() => office.markRead(office.rows.filter((r) => !r.read_at).map((r) => r.id))} className="text-[11px] font-bold text-slate-400 hover:text-indigo-600">Đã đọc hết</button>}
                <a href={OFFICE_URL} className="ml-auto text-[11px] font-bold text-indigo-600">Mở văn phòng →</a>
              </div>
              {office.rows.length === 0 && <div className="px-4 pb-3 text-sm text-slate-400">Chưa có thông báo từ đội AI.</div>}
              <div className="max-h-64 overflow-y-auto">
                {office.rows.slice(0, 8).map((r) => (
                  <a key={r.id} href={officeHref(r.url)} onClick={() => !r.read_at && office.markRead([r.id])}
                    className={`flex items-start gap-3 border-t border-slate-50 px-4 py-2.5 hover:bg-slate-50 ${r.read_at ? "opacity-60" : ""}`}>
                    <span className={`mt-0.5 h-8 w-1.5 shrink-0 rounded-full ${OFFICE_TONE[r.kind] || "bg-slate-400"}`} />
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm ${r.read_at ? "font-medium text-slate-600" : "font-bold text-slate-800"}`}>{r.title}</div>
                      {r.body && <div className="truncate text-[11px] text-slate-400">{r.body}</div>}
                      <div className="text-[10px] text-slate-400">{officeAgo(r.created_at)}</div>
                    </div>
                    {!r.read_at && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-violet-500" />}
                  </a>
                ))}
              </div>
            </div>
          )}
          {(!officeOk || tab === "me") && <>
          {pAlerts.length > 0 && (
            <div className="border-b border-slate-100 px-4 pb-2">
              <div className="py-3 text-sm font-extrabold text-slate-800">Thu nhập thụ động chưa về · {pAlerts.length}</div>
              {pAlerts.slice(0, 4).map((r) => (
                <button key={r.source.id} type="button" onClick={openPassive} className="flex w-full items-start gap-3 rounded-lg px-1 py-1.5 text-left hover:bg-slate-50">
                  <span className="mt-0.5 h-8 w-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-slate-800">{r.source.name}</span>
                    <span className="block text-[11px] text-slate-400">{r.status === "late" ? `Trễ ${r.lateDays} ngày` : "Về thiếu"} · đã về {Math.round(r.received / 1000).toLocaleString("vi-VN")}k / dự kiến {Math.round(r.expected / 1000).toLocaleString("vi-VN")}k</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {miss.length > 0 && (
            <div className="border-b border-slate-100 px-3 pb-3">
              <div className="px-1 py-3 text-sm font-extrabold text-slate-800">Chưa gắn đo lường · {miss.length} job</div>
              <MeasureList items={miss} max={3} compact onPick={() => setOpen(false)} />
            </div>
          )}
          {canTasks ? <>
          <div className="border-b border-slate-50 px-4 py-3 text-sm font-extrabold text-slate-800">Nhắc nhở · 7 ngày tới</div>
          {items.length === 0 && <div className="p-4 text-sm text-slate-400">Không có nhắc nhở.</div>}
          </> : !miss.length && !pAlerts.length && <div className="p-4 text-sm text-slate-400">Không có thông báo mới.</div>}
          <div className="max-h-80 overflow-y-auto">
            {items.map((e, i) => {
              const isOver = e.type === "overdue";
              return (
                <button key={i} type="button" onClick={() => { setOpen(false); go(e.to); }} className="flex w-full items-center gap-3 border-b border-slate-50 px-4 py-2.5 text-left hover:bg-slate-50">
                  <span className={`h-8 w-1.5 shrink-0 rounded-full ${isOver ? "bg-rose-500" : e.type === "task" ? "bg-emerald-500" : e.type === "lunar-holiday" ? "bg-amber-500" : e.type === "family" ? "bg-rose-500" : "bg-sky-500"}`} />
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-sm font-semibold ${isOver ? "text-rose-600" : "text-slate-700"}`}>{e.title}</div>
                    <div className="truncate text-[11px] text-slate-400">{e.sub || `${fmtDateVI(e.date)}${e.date === today ? " · Hôm nay" : ""}`}</div>
                  </div>
                </button>
              );
            })}
          </div>
          </>}
        </div>
      )}
    </div>
  );
}

// 22/10: mở app ở trang khác → máy rảnh 6 giây thì tính sẵn Demo ngầm (1 lần / lần mở app): nến + kết quả được nhớ sẵn,
// vào Coin là có số mới ngay thay vì chờ 2–3 giây tải nến. Chỉ khi có quyền xem Demo và đang có phiên.
function useDemoWarm() {
  const { settings = {}, perms = [], ownerId } = useData();
  const loc = useLocation();
  const done = useRef(false);
  const ok = !!ownerId && !!settings.paperBot && perms.includes("coinDemo");
  useEffect(() => {
    if (!ok || done.current || loc.pathname.startsWith("/coin")) return undefined;
    const t = setTimeout(() => {
      if (done.current || document.hidden) return;
      done.current = true;
      const go = () => import("../lib/coinShared.js").then((m) => m.demoWarm(settings.paperBot)).catch(() => {}); // 14/11: điện thoại không tính ngầm · 03/12: bản lưu < 30 phút cũng không tính lại
      if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 5000 }); else go();
    }, 6000);
    return () => clearTimeout(t);
  }, [ok, loc.pathname]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Điện thoại / máy tính bảng: thanh 4 mục chính + "Thêm" (mở menu đầy đủ) dưới đáy
const BAR = ["/", "/bao-cao", "/khach-hang", "/ke-toan"];
function BottomBar({ items, onMenu, className = "" }) {
  const merged = useMemo(() => mergeHubs(items), [items]);
  // 03/12: thành viên thiếu quyền vài mục chính (Báo cáo/Kế toán…) → lấp chỗ trống bằng mục được phép kế tiếp (trước thanh chỉ còn 1–2 nút)
  const list = useMemo(() => {
    const main = BAR.map((k) => merged.find((n) => navKey(n) === k)).filter(Boolean);
    const rest = merged.filter((n) => n.to && !n.href && !main.includes(n) && n.to !== "/cai-dat");
    return [...main, ...rest].slice(0, 4);
  }, [merged]);
  const short = { "/": "Tổng quan", "/bao-cao": "Báo cáo", "/khach-hang": "Khách", "/ke-toan": "Kế toán" };
  const loc = useLocation();
  // 09/11: iPhone — mở bàn phím / bảng chọn (ô chọn, ô gõ) xong, thanh menu dưới bị "kẹt" lơ lửng giữa màn hình. Ẩn thanh khi đang chọn/gõ,
  // đóng xong thì nhích trang 1px để trình duyệt tính lại khung nhìn.
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const edit = (el) => !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
    let t;
    const on = (e) => { clearTimeout(t); if (edit(e.target)) setTyping(true); };
    const off = (e) => {
      if (!edit(e.target)) return;
      clearTimeout(t);
      t = setTimeout(() => { if (edit(document.activeElement)) return; setTyping(false); const y = window.scrollY; window.scrollTo(window.scrollX, y + 1); window.scrollTo(window.scrollX, y); }, 250);
    };
    document.addEventListener("focusin", on); document.addEventListener("focusout", off);
    return () => { clearTimeout(t); document.removeEventListener("focusin", on); document.removeEventListener("focusout", off); };
  }, []);
  // 03/12 (sếp chụp lại: menu lơ lửng giữa màn hình ở Thị trường sau khi gõ tìm mã): cách nhích 1px chưa đủ trên iPhone (app ở màn hình chính).
  // Đo thẳng: đáy thanh menu ≠ đáy vùng đang thấy (visualViewport) → dịch thanh xuống đúng chỗ. Bình thường lệch 0 → không làm gì.
  const navRef = useRef(null);
  useEffect(() => {
    const vv = window.visualViewport; const el = navRef.current;
    if (!vv || !el || typing) return undefined;
    let shift = 0, raf = 0;
    const fix = () => {
      raf = 0;
      const base = el.getBoundingClientRect().bottom - shift; // đáy thanh khi chưa dịch
      const want = vv.offsetTop + vv.height;
      const next = Math.abs(want - base) > 2 && want > base ? Math.round(want - base) : 0;
      if (next !== shift) { shift = next; el.style.transform = shift ? `translateY(${shift}px)` : ""; }
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(fix); };
    kick(); const t2 = setTimeout(kick, 400); // bàn phím iPhone đóng xong mới báo đúng kích thước
    vv.addEventListener("resize", kick); vv.addEventListener("scroll", kick); window.addEventListener("scroll", kick, { passive: true });
    return () => { cancelAnimationFrame(raf); clearTimeout(t2); vv.removeEventListener("resize", kick); vv.removeEventListener("scroll", kick); window.removeEventListener("scroll", kick); el.style.transform = ""; };
  }, [typing]);
  return (
    <nav ref={navRef} aria-label="Menu nhanh" className={`no-print fixed inset-x-0 bottom-0 z-30 ${typing ? "hidden" : "flex"} justify-around rounded-t-3xl bg-slate-900 px-2 pt-1.5 lg:hidden ${className}`} style={{ paddingBottom: "calc(6px + env(safe-area-inset-bottom, 0px))" }}>
      {list.map((n) => (
        <NavLink key={navKey(n)} to={n.to} end={n.end} className={({ isActive }) => `flex min-w-[64px] flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] font-semibold ${isActive || n.match?.some((t) => inPath(loc.pathname, t)) ? "rail-active bg-indigo-400/25 text-white" : "text-slate-400"}`}>
          <n.icon size={20} />{short[navKey(n)] || n.label}
        </NavLink>
      ))}
      <button onClick={onMenu} className="flex min-w-[64px] flex-col items-center gap-0.5 rounded-2xl px-2 py-1.5 text-[11px] font-semibold text-slate-400"><MoreHorizontal size={20} />Thêm</button>
    </nav>
  );
}

export default function Layout({ children }) {
  useDemoWarm();
  const me = useAuth()?.user?.email || ""; // 03/12: chữ đầu email người đang đăng nhập (thành viên không còn thấy chữ "Q" của chủ)
  const [open, setOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [headSlot, setHeadSlot] = useState(null); // trang cần trọn chiều cao (Thị trường) → bỏ thanh tiêu đề, nút chuyển vào thẻ của trang
  const [pins, togglePin] = useNavPins();
  // Thu gọn menu trái (máy tính): chỉ còn biểu tượng → nội dung (biểu đồ Coin…) rộng hơn; nhớ theo máy
  // 31/10 (giao diện bento): mặc định thanh icon tối; ai đã chủ động mở rộng ("0") thì giữ
  const [mini, setMiniState] = useState(() => { try { return localStorage.getItem("qws_nav_mini") !== "0"; } catch { return true; } });
  const [tip, setTip] = useState(null);
  const setMini = (v) => { setMiniState(v); try { localStorage.setItem("qws_nav_mini", v ? "1" : "0"); } catch {} };
  const navItems = useNavItems();
  const loc = useLocation();
  useEffect(() => { setOpen(false); }, [loc.pathname]); // điện thoại: đổi trang (kể cả nút Back) thì đóng menu
  // 01/11: Esc đóng cửa sổ nổi / ngăn chi tiết trên cùng (trước 12/16 cửa sổ không đóng bằng Esc) — đi qua đúng đường "bấm ra ngoài"
  // của từng cửa sổ nên form đang nhập dở vẫn được hỏi lại. Hộp xác nhận (role=dialog) tự xử lý Esc riêng.
  useEffect(() => {
    const h = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      const layers = [...document.querySelectorAll(".fixed.inset-0")].filter((el) => { const cs = getComputedStyle(el); return cs.display !== "none" && cs.visibility !== "hidden" && cs.pointerEvents !== "none"; });
      const top = layers[layers.length - 1];
      if (!top || top.getAttribute("role") === "dialog" || top.closest('[role="dialog"]')) return;
      (top.querySelector(":scope > .absolute.inset-0") || top).dispatchEvent(new MouseEvent("click", { bubbles: true }));
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  // Phím N ở bất kỳ đâu → ô thêm việc nhanh (không bắt khi đang gõ chữ)
  const navTo = useNavigate();
  useEffect(() => {
    const h = (e) => {
      if (e.key !== "n" && e.key !== "N") return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const el = document.activeElement; if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      // 01/11: đang mở form / hộp thoại / ngăn chi tiết (lớp phủ toàn màn) → không chuyển trang, tránh mất nội dung đang nhập
      if (document.querySelector('[role="dialog"], [aria-modal="true"], .fixed.inset-0, [data-dirty="1"]')) return;
      e.preventDefault(); navTo(`/cong-viec?quick=${Date.now()}`);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [navTo]);
  const dayKey = todayISO();
  const li = useMemo(() => lunarInfo(new Date(dayKey + "T12:00:00")), [dayKey]); // 03/12: âm lịch tính 1 lần/ngày, không phải mỗi lần đổi trang
  const title0 = hubOf(loc.pathname)?.label || NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to) && n.to !== "/"))?.label
    || EXTRA_TITLES[loc.pathname]
    || (loc.pathname === "/" ? "Tổng quan" : "");
  const title = title0 === "Công việc & Lịch" && navItems.some((n) => n.to === "/cong-viec" && n.label === "Lịch") ? "Lịch" : title0; // 10/11: chưa dùng Công việc → tiêu đề "Lịch"

  // 10/11: ô tìm kiếm ⌘K — chưa gõ thì hiện đúng các mục menu đã gộp; gõ chữ thì vẫn tìm được trang con, kèm tên mục cha
  const paletteMenu = useMemo(() => mergeHubs(navItems), [navItems]);
  const paletteHub = useMemo(() => Object.fromEntries(navItems.filter((n) => n.to).map((n) => { const h = n.to !== "/" && hubOf(n.to); return [n.to, h && h.tabs[0][0] !== n.to ? h.label : ""]; })), [navItems]);
  return (
    <div className="aurora min-h-screen">
      {/* Sidebar desktop */}
      <aside className={`no-print fixed z-30 hidden flex-col transition-[width] duration-200 lg:flex ${mini ? "rail inset-y-3 left-3 w-[68px] rounded-[28px] bg-slate-900 shadow-xl shadow-slate-900/20" : "inset-y-0 left-0 w-64 border-r border-white/60 bg-white/60 backdrop-blur-xl"}`}>
        <div className={`relative ${mini ? "pt-4" : "pt-6"}`}>
          <Brand mini={mini} />
          <button type="button" onClick={() => setMini(!mini)} title={mini ? "Mở rộng menu" : "Thu gọn menu"} aria-label={mini ? "Mở rộng menu" : "Thu gọn menu"}
            className={`absolute z-10 grid h-6 w-6 place-items-center rounded-full border border-slate-200 bg-white text-slate-400 shadow-sm transition hover:text-slate-800 ${mini ? "-right-3 top-[26px]" : "right-3 top-[34px]"}`}>
            {mini ? <ChevronsRight size={14} /> : <ChevronsLeft size={14} />}
          </button>
        </div>
        <SideNav pins={pins} onTogglePin={togglePin} mini={mini} onTip={setTip} />
        {mini && tip && <div style={{ top: tip.y }} className="pointer-events-none fixed left-[88px] z-50 -translate-y-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1.5 text-[12px] font-semibold text-white shadow-lg">{tip.label}</div>}
        <div className={`mt-auto p-4 ${mini ? "hidden" : ""}`}>
          <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-900 p-4 text-white">
            <div className="text-[11px] font-medium uppercase tracking-wide text-indigo-200">Âm lịch hôm nay</div>
            <div className="mt-1 text-2xl font-extrabold">{li.label}</div>
            <div className="text-[12px] text-indigo-200">
              {li.special ? li.special + " · " : ""}Ngày {li.canChiDay} · {li.canChiYear}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <div role="dialog" aria-modal="true" aria-label="Menu" className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white/95 backdrop-blur-xl">
            <div className="flex items-center justify-between pr-3 pt-5">
              <Brand />
              <button aria-label="Đóng" title="Đóng" onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
                <X size={20} />
              </button>
            </div>
            <SideNav onNavigate={() => setOpen(false)} pins={pins} onTogglePin={togglePin} mobile />
          </div>
        </div>
      )}

      {/* Main */}
      <div className={`pb-20 transition-[padding] duration-200 lg:pb-0 ${headSlot ? "land:pb-0" : ""} ${mini ? (headSlot ? "lg:pl-[84px]" : "lg:pl-[92px]") : "lg:pl-64"}`}>
        {headSlot ? createPortal(<>
          <UpdatePill />
          <SyncBadge />
          <SearchButton compact onOpen={() => setPaletteOpen(true)} />
          <span className="max-sm:hidden land:hidden"><ThemeButton /></span>
          <Notifications />
          {/* Xoay ngang: thanh menu dưới ẩn để biểu đồ được trọn chiều cao → mở menu bằng nút này */}
          <button type="button" onClick={() => setOpen(true)} aria-label="Mở menu" className="hidden h-8 w-8 shrink-0 place-items-center rounded-lg border border-slate-200 text-slate-600 land:grid"><Menu size={16} /></button>
          <div title={me || undefined} aria-label={me ? `Đang đăng nhập: ${me}` : undefined} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-600 text-sm font-bold uppercase text-white max-xl:hidden">
            {(me || "Q").charAt(0)}
          </div>
        </>, headSlot) : <header className="no-print sticky top-0 z-20 border-b border-white/50 bg-white/55 backdrop-blur-xl">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <button onClick={() => setOpen(true)} aria-label="Mở menu" className="rounded-lg p-2 text-slate-600 hover:bg-white lg:hidden">
              <Menu size={20} />
            </button>
            <h1 className="min-w-0 truncate text-base font-extrabold tracking-tight text-slate-900 sm:text-lg"><span className="sm:hidden">{SHORT_TITLE[title] || title}</span><span className="hidden sm:inline">{title}</span></h1>
            <div className="ml-auto flex items-center gap-2">
              <UpdatePill />
              <SyncBadge />
              <SearchButton onOpen={() => setPaletteOpen(true)} />
              <ThemeButton />
              <Notifications />
              <div title={me || undefined} aria-label={me ? `Đang đăng nhập: ${me}` : undefined} className="grid h-9 w-9 place-items-center rounded-full bg-indigo-600 text-sm font-bold uppercase text-white">
                {(me || "Q").charAt(0)}
              </div>
            </div>
          </div>
        </header>}

        <HeadSlotContext.Provider value={setHeadSlot}>
          <main className="qws-full w-full"><PushPrompt /><Suspense fallback={null}><OpenElsewhere /></Suspense><HubTabs items={navItems} />{children}</main>
        </HeadSlotContext.Provider>
      </div>
      <BottomBar items={navItems} onMenu={() => setOpen(true)} className={headSlot ? "land:hidden" : ""} />
      <Suspense fallback={null}><PomodoroPill /><CommandPalette open={paletteOpen} setOpen={setPaletteOpen} navItems={navItems} menuItems={paletteMenu} hubLabel={paletteHub} /><IcalSync /></Suspense>
    </div>
  );
}
