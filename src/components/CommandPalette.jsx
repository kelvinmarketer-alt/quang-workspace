import { useState, useMemo, useEffect, useRef, useId } from "react";
import { useNavigate } from "react-router-dom";
import {
  Search, Users, ShoppingBag, FolderOpen, ListChecks, CalendarHeart, KeyRound, ExternalLink, CornerDownLeft, Globe, ThumbsUp,
} from "lucide-react";
import { useData } from "../lib/store.jsx";
import { formatVND, fmtDateVI } from "../lib/format.js";
import { normEvent } from "../lib/events.js";
import { findSubPages } from "../lib/subPages.js";

// Bỏ dấu tiếng Việt + đ→d + lowercase để so khớp không phân biệt dấu
export const normVI = (s) =>
  String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/đ/g, "d");

const MAX_PER_GROUP = 5;
const NONE = [];
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent || "");
export const KBD_HINT = isMac ? "⌘K" : "Ctrl K";

const VAULT_TYPE = { app: "Ứng dụng", card: "Thẻ", bank: "Thanh toán" };
const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
const fmtDate = (d) => { try { return d ? fmtDateVI(d) : ""; } catch { return ""; } };

// Danh sách Website (GSC/GA4) + Fanpage bên Văn phòng AI — tải 1 lần khi mở ô tìm lần đầu (chỉ chủ), tải lười để không nặng bundle chính
let extCache = null;
async function loadExt({ web, fanpage }) {
  if (extCache) return extCache;
  const [w, f] = await Promise.allSettled([
    web ? import("../lib/webData.js").then((m) => m.loadSites()) : null,
    fanpage ? import("../lib/fbPages.js").then((m) => m.listPages()) : null,
  ]);
  const r = { sites: (w.status === "fulfilled" && w.value?.sites) || [], pages: (f.status === "fulfilled" && f.value?.pages) || [] };
  if (w.status === "fulfilled" || f.status === "fulfilled") extCache = r; // lỗi mạng cả 2 → lần mở sau thử lại
  return r;
}

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || el.isContentEditable;
}

// navItems: các mục menu ĐÃ lọc quyền (Layout truyền vào) — {to|href, label, icon}
export default function CommandPalette({ open, setOpen, navItems = [], menuItems, hubLabel = {} }) {
  const data = useData();
  const { perms = NONE, isOwner } = data;
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const uid = useId();
  const [ext, setExt] = useState(extCache || { sites: [], pages: [] });
  const canWeb = isOwner && perms.includes("web"), canFb = isOwner && perms.includes("fanpage");
  useEffect(() => {
    if (!open || (!canWeb && !canFb) || extCache) return;
    let alive = true;
    loadExt({ web: canWeb, fanpage: canFb }).then((r) => alive && setExt(r)).catch(() => {});
    return () => { alive = false; };
  }, [open, canWeb, canFb]);

  // Phím tắt toàn cục: Ctrl/Cmd+K bật/tắt, "/" mở (khi không gõ trong ô nhập)
  useEffect(() => {
    const h = (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setOpen((o) => !o);
      } else if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target) && !isTypingTarget(document.activeElement)) {
        e.preventDefault();
        setOpen(true);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [setOpen]);

  useEffect(() => {
    if (!open) return;
    setQ(""); setSel(0);
    const t = setTimeout(() => inputRef.current?.focus(), 10);
    const back = document.activeElement; // 03/12: đóng ô tìm → trả focus về chỗ cũ (người dùng bàn phím không bị "rơi" về đầu trang)
    let prev = "";
    try { prev = document.body.style.overflow; document.body.style.overflow = "hidden"; } catch {}
    return () => {
      clearTimeout(t); try { document.body.style.overflow = prev; } catch {}
      if (back && back !== document.body && document.contains(back)) try { back.focus({ preventScroll: true }); } catch {}
    };
  }, [open]);

  // 03/12: chuẩn hoá chữ (bỏ dấu) 1 lần mỗi lần mở / khi dữ liệu đổi — trước MỖI phím gõ lại normVI toàn bộ khách, việc, chi phí…
  // (vài nghìn dòng là giật). Quyền lọc ngay ở đây: mục không được phép thì không có trong chỉ mục.
  const index = useMemo(() => {
    if (!open) return null;
    const has = (f) => perms.includes(f);
    const names = new Map((data.customerList || []).map((c) => [c.id, c.name || ""]));
    const mk = (arr, fields, titleOf) => (arr || []).map((x) => ({ x, hay: normVI(fields(x).filter(Boolean).join(" ")), head: normVI(titleOf(x)) }));
    return {
      names,
      custs: has("customers") ? mk(data.customerList, (c) => [c.name, c.phone, c.zalo, c.note], (c) => c.name).map((r) => ({ ...r, digits: String(r.x.phone || "").replace(/\D/g, "") })) : NONE,
      projs: has("customers") ? mk(data.projects, (p) => [p.name, p.customerName || names.get(p.customerId), p.category, p.service], (p) => p.name) : NONE,
      res: has("resources") ? mk(data.resources, (r) => [r.title, r.url, r.username, r.note, names.get(r.customerId)], (r) => r.title) : NONE,
      tasks: has("tasks") ? mk(data.tasks, (t) => [t.title, t.note], (t) => t.title) : NONE,
      evs: has("tasks") ? mk(data.family, (f) => [f.title, f.name, f.note, f.category], (f) => f.title || f.name) : NONE,
      sites: canWeb ? mk(ext.sites, (x) => [x.domain, x.gaName], (x) => x.domain) : NONE,
      pages: canFb ? mk(ext.pages, (x) => [x.name, x.category], (x) => x.name) : NONE,
      // Tài khoản & Thẻ — CHỈ chủ, chỉ TÊN (không bao giờ hiện/so khớp trường bí mật)
      vault: isOwner ? mk(data.vault, (v) => [v.title], (v) => v.title) : NONE,
    };
  }, [open, perms, isOwner, canWeb, canFb, ext, data.customerList, data.projects, data.resources, data.tasks, data.family, data.vault]);

  const groups = useMemo(() => {
    if (!open || !index) return [];
    const tokens = normVI(q).trim().split(/\s+/).filter(Boolean);
    const qDigits = q.replace(/\D/g, "");
    const match = (...fields) => {
      if (!tokens.length) return true;
      const hay = normVI(fields.filter(Boolean).join(" "));
      return tokens.every((t) => hay.includes(t));
    };
    const hit = (r) => tokens.every((t) => r.hay.includes(t));
    // Lọc + xếp (tên bắt đầu bằng chữ đầu tiên lên trước, giữ thứ tự gốc) + cắt MAX_PER_GROUP
    const take = (rows, extra) => rows
      .map((r, i) => (hit(r) || (extra && extra(r)) ? { x: r.x, i, s: r.head.startsWith(tokens[0]) ? 0 : 1 } : null))
      .filter(Boolean).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, MAX_PER_GROUP).map((o) => o.x);
    const out = [];
    const go = (to) => () => nav(to);
    const custName = (id) => index.names.get(id) || "";
    const push = (label, items) => { if (items.length) out.push({ label, items }); };

    // Trang
    const pages = tokens.length ? navItems.filter((n) => match(n.label, hubLabel[n.to])) : (menuItems || navItems);
    const rankPages = (arr) => arr.map((n, i) => ({ n, i, s: normVI(n.label).startsWith(tokens[0]) ? 0 : 1 })).sort((a, b) => a.s - b.s || a.i - b.i).slice(0, MAX_PER_GROUP).map((o) => o.n);
    push("Trang", (tokens.length ? rankPages(pages) : pages).map((n) => ({
      key: "nav:" + (n.to || n.href), icon: n.icon, title: n.label,
      sub: n.href?.startsWith("/") ? "Văn phòng AI" : n.href ? "Mở tab mới" : tokens.length && hubLabel[n.to] ? `Trong ${hubLabel[n.to]}` : "",
      ext: !!n.href && !n.href.startsWith("/"),
      run: n.href?.startsWith("/") ? () => location.assign(n.href) : n.href ? () => window.open(n.href, "_blank", "noopener") : go(n.to),
    })));

    if (!tokens.length) return out;
    // 25/12: thẻ con không nằm trong menu (Tài sản, Quỹ, Công nợ, Giấc ngủ…) — trước gõ vào là "Không tìm thấy"
    const had = out[0]?.items || [];
    const subs = findSubPages(tokens, { navItems, isOwner }).filter((s) => !had.some((x) => x.title === s.label))
      .map((s) => ({ key: "sub:" + s.to, icon: s.icon, title: s.label, sub: `Trong ${s.parent}`, run: () => { s.before?.(); nav(s.to); } }));
    const phrase = tokens.join(" "), named = (x) => normVI(x.title).startsWith(phrase);
    const both = [...subs, ...had]; // tên bắt đầu đúng chữ đang gõ → lên đầu (gõ "lịch" ra Lịch trước); rồi thẻ con khớp từ khoá, rồi trang khớp một phần chữ
    if (subs.length) out.splice(0, 1, { label: "Trang", items: [...both.filter(named), ...both.filter((x) => !named(x))] });

    push("Khách hàng", take(index.custs, (r) => qDigits.length >= 3 && r.digits.includes(qDigits)).map((c) => ({
      key: "c:" + c.id, icon: Users, tone: "text-indigo-500", title: c.name || "(chưa đặt tên)", sub: c.phone || "", run: go(`/khach-hang?id=${encodeURIComponent(c.id)}`),
    })));
    push("Dự án", take(index.projs).map((p) => {
      const total = (p.installments || []).reduce((s, i) => s + (Number(i.amount) || 0), 0);
      return {
        key: "p:" + p.id, icon: ShoppingBag, tone: "text-sky-500", title: p.name || "(chưa đặt tên)",
        sub: [p.customerName || custName(p.customerId), total ? formatVND(total) : ""].filter(Boolean).join(" · "), run: go(`/khach-hang?project=${encodeURIComponent(p.id)}`),
      };
    }));
    push("Tài nguyên", take(index.res).map((r) => {
      const url = safeUrl(r.url);
      let host = "";
      try { host = url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch {}
      return {
        key: "r:" + r.id, icon: FolderOpen, tone: "text-amber-500", title: r.title || host || "(không tên)",
        sub: [custName(r.customerId), host].filter(Boolean).join(" · "),
        ext: !!url,
        run: url ? () => window.open(url, "_blank", "noopener") : go("/tai-nguyen"),
        alt: url ? { label: "Xem trong Tài nguyên", run: go("/tai-nguyen") } : null,
      };
    }));
    push("Công việc", take(index.tasks).map((t) => ({
      key: "t:" + t.id, icon: ListChecks, tone: "text-emerald-500", title: t.title || "(không tên)",
      sub: [fmtDate(t.date) + (t.time ? " · " + t.time : ""), t.status === "done" ? "Đã xong" : ""].filter(Boolean).join(" · "),
      run: go(`/cong-viec?id=${encodeURIComponent(t.id)}`),
    })));
    push("Sự kiện", take(index.evs).map((f) => {
      let sub = "";
      try {
        const e = normEvent(f);
        sub = [e.category, e.day ? `${e.day}${e.month ? "/" + e.month : " hằng tháng"}${e.calendar === "am" ? " âm lịch" : ""}` : ""].filter(Boolean).join(" · ");
      } catch {}
      return { key: "f:" + f.id, icon: CalendarHeart, tone: "text-rose-500", title: f.title || f.name || "(không tên)", sub, run: go("/lich") };
    }));
    // Website + Fanpage (Văn phòng AI) — chỉ chủ, danh sách tải lười khi mở ô tìm
    push("Website", take(index.sites).map((x) => ({
      key: "w:" + x.domain, icon: Globe, tone: "text-sky-500", title: x.domain, sub: [x.gsc ? "Search Console" : "", x.ga ? "GA4" : ""].filter(Boolean).join(" + "),
      run: go(`/website?site=${encodeURIComponent(x.domain)}`),
    })));
    push("Fanpage", take(index.pages).map((x) => ({
      key: "fb:" + x.page_id, icon: ThumbsUp, tone: "text-blue-500", title: x.name || x.page_id, sub: [x.category, x.fans ? `${Number(x.fans).toLocaleString("vi-VN")} theo dõi` : ""].filter(Boolean).join(" · "),
      run: go(`/fanpage?page=${encodeURIComponent(x.page_id)}`),
    })));
    push("Tài khoản", take(index.vault).map((v) => ({
      key: "v:" + v.id, icon: KeyRound, tone: "text-slate-500", title: v.title || VAULT_TYPE[v.type] || "(không tên)",
      sub: VAULT_TYPE[v.type] || "", run: go("/tai-khoan"),
    })));
    return out;
  }, [open, q, index, navItems, menuItems, hubLabel, nav, isOwner]);

  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => { setSel(0); }, [q]);
  useEffect(() => { setSel((s) => (s >= flat.length ? Math.max(0, flat.length - 1) : s)); }, [flat.length]); // danh sách co lại (web/fanpage tải xong) → không trỏ ra ngoài
  useEffect(() => {
    const el = listRef.current?.querySelector(`[data-idx="${sel}"]`);
    el?.scrollIntoView?.({ block: "nearest" });
  }, [sel]);

  if (!open) return null;

  const close = () => setOpen(false);
  const pick = (it) => { if (!it) return; close(); it.run(); };

  // 03/12: thêm PageUp/PageDown (nhảy 5), Home/End (khi ô trống), Shift+Enter = nút phụ, Tab giữ focus trong ô tìm (bẫy focus của hộp thoại)
  const last = Math.max(0, flat.length - 1);
  const onKey = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => (flat.length ? (s + 1) % flat.length : 0)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => (flat.length ? (s - 1 + flat.length) % flat.length : 0)); }
    else if (e.key === "PageDown") { e.preventDefault(); setSel((s) => Math.min(last, s + MAX_PER_GROUP)); }
    else if (e.key === "PageUp") { e.preventDefault(); setSel((s) => Math.max(0, s - MAX_PER_GROUP)); }
    else if ((e.key === "Home" || e.key === "End") && !q) { e.preventDefault(); setSel(e.key === "Home" ? 0 : last); }
    else if (e.key === "Tab") { e.preventDefault(); }
    else if (e.key === "Enter" && e.shiftKey && flat[sel]?.alt) { e.preventDefault(); close(); flat[sel].alt.run(); }
    else if (e.key === "Enter") { e.preventDefault(); pick(flat[sel]); }
  };
  const optId = (i) => `${uid}-o${i}`;

  let idx = -1;
  return (
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label="Tìm kiếm">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onMouseDown={close} />
      <div className="relative mx-4 mt-16 overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-2xl sm:mx-auto sm:mt-[12vh] sm:max-w-xl">
        <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-3">
          <Search size={18} className="shrink-0 text-slate-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            role="combobox"
            aria-expanded={flat.length > 0}
            aria-controls={`${uid}-list`}
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? optId(sel) : undefined}
            aria-label="Tìm trong Workspace"
            placeholder="Tìm khách, dự án, tài nguyên, việc, chi phí, web, fanpage…"
            className="min-w-0 flex-1 bg-transparent text-base text-slate-800 outline-none placeholder:text-slate-400 sm:text-sm"
            autoComplete="off"
            spellCheck={false}
          />
          <button type="button" onClick={close} aria-label="Đóng tìm kiếm" className="min-h-[28px] shrink-0 rounded-md border border-slate-200 px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-slate-600"><span className="sm:hidden">Đóng</span><span className="hidden sm:inline">Esc</span></button>
        </div>
        <div ref={listRef} id={`${uid}-list`} role="listbox" aria-label="Kết quả" className="max-h-[60vh] overflow-y-auto p-2">
          {flat.length === 0 && <div role="status" className="px-3 py-6 text-center text-sm text-slate-400">Không tìm thấy “{q}”.</div>}
          {groups.map((g, gi) => (
            <div key={g.label} role="group" aria-labelledby={`${uid}-g${gi}`} className="mb-1">
              <div id={`${uid}-g${gi}`} className="px-2 pb-1 pt-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">{g.label}</div>
              {g.items.map((it) => {
                idx += 1;
                const i = idx;
                const active = i === sel;
                const Icon = it.icon;
                return (
                  <div
                    key={it.key}
                    id={optId(i)}
                    role="option"
                    aria-selected={active}
                    data-idx={i}
                    onMouseMove={() => sel !== i && setSel(i)}
                    onClick={() => pick(it)}
                    className={`group flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 ${active ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                  >
                    {Icon && <Icon size={16} className={`shrink-0 ${it.tone || (active ? "text-indigo-600" : "text-slate-400")}`} />}
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm font-semibold ${active ? "text-indigo-700" : "text-slate-700"}`}>{it.title}</div>
                      {it.sub && <div className="truncate text-[11px] text-slate-400">{it.sub}</div>}
                    </div>
                    {it.alt && (
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => { e.stopPropagation(); close(); it.alt.run(); }}
                        className="min-h-[28px] shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold text-slate-400 hover:bg-white hover:text-indigo-600"
                        title={it.alt.label}
                      >
                        {it.alt.label}
                      </button>
                    )}
                    {it.ext && <ExternalLink size={13} className="shrink-0 text-slate-400" />}
                    {active && <CornerDownLeft size={13} className="hidden shrink-0 text-indigo-400 sm:block" />}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        <div className="hidden items-center gap-3 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-400 sm:flex">
          <span><b>↑↓</b> chọn</span><span><b>Enter</b> mở</span><span><b>Shift+Enter</b> mục phụ</span><span><b>Esc</b> đóng</span>
          <span className="ml-auto">Không cần gõ dấu</span>
        </div>
      </div>
    </div>
  );
}
