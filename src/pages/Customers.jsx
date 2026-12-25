import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Search, X, Plus, MessageCircle, Trash2, Pencil, Users, CheckSquare, Square, ListPlus, Power, ChevronDown, Repeat, Sparkles, FolderPlus, ImagePlus, TrendingUp } from "lucide-react";
import { Card, Badge, formatShort } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { projectMetrics, customerLastIncome } from "../lib/selectors.js";
import { customerMonthly, monthName } from "../lib/ketoanMonthly.js";
import { ProjectDrawer, ProjectModal } from "./Projects.jsx";
import { AiImportModal } from "../components/AiImport.jsx";
import { imageToDataUrl } from "../lib/ai.js";
import { usePasteImages } from "../lib/paste.js";
import { ask, guardClose, markDirty } from "../components/ConfirmDialog.jsx";
import BrandJump from "../components/BrandJump.jsx";
import BrandConnections from "../components/BrandConnections.jsx";
import CustomerDocs from "../components/CustomerDocs.jsx";
import { jobKind } from "../lib/selectors.js";
import { fold } from "../lib/text.js"; // bỏ dấu + chữ thường → tìm không cần gõ dấu

const AVA = ["from-indigo-500 to-indigo-600", "from-indigo-500 to-indigo-600", "from-indigo-500 to-indigo-600", "from-indigo-500 to-indigo-600", "from-indigo-500 to-indigo-600", "from-indigo-500 to-indigo-600"];
const CAT_TONE = { Web: "indigo", App: "sky", ADS: "rose", Coaching: "amber", Seo: "emerald", Landing: "sky", "Lương": "violet", Khác: "slate" };
const STATUS = { doing: ["amber", "Đang làm"], done: ["emerald", "Hoàn thành"], paused: ["sky", "Tạm dừng"], cancel: ["rose", "Đã huỷ"] };
const STATUS_ORDER = { doing: 0, paused: 1, done: 2, cancel: 3 };
const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2";
const num = (v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;

function zaloLink(phone, zalo) {
  const n = String(zalo || phone || "").replace(/[^\d]/g, "");
  return n ? `https://zalo.me/${n}` : null;
}

// 03/12: kiểm form khách trước khi lưu — trả câu lỗi hoặc null. Tên bắt buộc; email / SĐT chỉ kiểm khi có nhập.
export function validateCustomer(f) {
  if (!String(f?.name || "").trim()) return "Nhập tên khách / thương hiệu";
  const email = String(f.email || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "Email chưa đúng dạng (vd ten@congty.com)";
  for (const [k, l] of [["phone", "SĐT"], ["zalo", "Zalo"]]) {
    const raw = String(f[k] || "").trim();
    if (raw && !/^[+\d\s.()-]+$/.test(raw)) return `${l} chỉ gồm chữ số`;
    const d = raw.replace(/\D/g, "");
    if (raw && (d.length < 8 || d.length > 13)) return `${l} cần 8–13 chữ số`;
  }
  return null;
}

function CustomerModal({ initial, onClose, onSave }) {
  const [f, setF0] = useState(initial);
  const [err, setErr] = useState("");
  const setF = (v) => { setErr(""); setF0(v); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const filled = [initial.phone, initial.email, initial.address, initial.note].filter(Boolean).length;
  const [more, setMore] = useState(false);
  const logoRef = useRef(null);
  const handleLogo = async (files) => { const file = files && files[0]; if (!file || !file.type?.startsWith("image/")) return; try { const logo = await imageToDataUrl(file, 256, 0.85); setF((p) => ({ ...p, logo })); } catch { setErr("Không đọc được ảnh logo — thử ảnh khác (JPG / PNG)"); } };
  const save = () => {
    const bad = validateCustomer(f);
    if (bad) { setErr(bad); if (!/tên/i.test(bad)) setMore(true); return; } // lỗi ở ô liên hệ → mở phần liên hệ cho thấy ô sai
    onSave({ ...f, name: f.name.trim(), email: (f.email || "").trim(), phone: (f.phone || "").trim(), zalo: (f.zalo || "").trim(), note: (f.note || "").trim(), active: f.active ?? true });
    onClose();
  };
  const pickLogo = async (e) => { await handleLogo(e.target.files); e.target.value = ""; };
  usePasteImages(handleLogo);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label={initial.id ? "Sửa khách hàng" : "Thêm khách hàng"} className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{initial.id ? "Sửa khách hàng" : "Thêm khách hàng"}</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>

        {/* Logo */}
        <div className="mb-4 flex items-center gap-3">
          <button type="button" onClick={() => logoRef.current?.click()} className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 text-slate-400 hover:border-indigo-300">
            {f.logo ? <img src={f.logo} alt="logo" className="h-full w-full object-contain" /> : <ImagePlus size={22} />}
          </button>
          <div className="text-sm">
            <button type="button" onClick={() => logoRef.current?.click()} className="font-bold text-indigo-600">{f.logo ? "Đổi logo" : "Thêm logo"}</button>
            {f.logo && <button type="button" onClick={() => setF({ ...f, logo: "" })} className="ml-3 font-semibold text-rose-500">Xoá</button>}
            <div className="text-[11px] text-slate-400">Ảnh đại diện · có thể <b>dán ảnh (Ctrl/Cmd+V)</b></div>
          </div>
          <input ref={logoRef} type="file" accept="image/*" onChange={pickLogo} className="hidden" />
        </div>

        <label className="mb-3 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Tên khách / thương hiệu *</span><input value={f.name || ""} onChange={set("name")} autoFocus aria-label="Tên khách / thương hiệu" className={inputCls} placeholder="VD: Vua Đóng Gói" /></label>

        {/* 01/11 sếp duyệt: chỉ cần tên; liên hệ + ghi chú thu gọn. Bỏ "loại khách" — lương / % phí nằm ở từng dự án */}
        <button type="button" onClick={() => setMore((v) => !v)} aria-expanded={more} className="mb-3 flex w-full items-center gap-1.5 text-sm font-bold text-indigo-600"><ChevronDown size={16} className={`transition ${more ? "" : "-rotate-90"}`} /> Thêm thông tin liên hệ{!more && filled ? <span className="font-medium text-slate-400">· đã có {filled}</span> : ""}</button>
        {more && <div className="mb-3 space-y-3 rounded-xl bg-slate-50 p-3">
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">SĐT / Zalo</span><input value={f.phone || ""} onChange={set("phone")} inputMode="tel" className={inputCls} placeholder="0901234567" /></label>
          {f.zalo && f.zalo !== f.phone && <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Zalo (số khác)</span><input value={f.zalo} onChange={set("zalo")} inputMode="tel" className={inputCls} /></label>}
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Email</span><input value={f.email || ""} onChange={set("email")} inputMode="email" className={inputCls} placeholder="email@congty.com" /></label>
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Địa chỉ</span><input value={f.address || ""} onChange={set("address")} className={inputCls} placeholder="Số nhà, đường, quận, tỉnh…" /></label>
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Ghi chú</span><textarea value={f.note || ""} onChange={set("note")} rows={2} className={inputCls} placeholder="Ghi chú về khách (tuỳ chọn)" /></label>
        </div>}

        <button type="button" onClick={() => setF({ ...f, active: !(f.active ?? true) })} className={`mb-4 flex w-full items-center justify-center gap-2 rounded-xl border py-2.5 text-sm font-bold ${(f.active ?? true) ? "border-emerald-200 bg-emerald-50 text-emerald-600" : "border-rose-200 bg-rose-50 text-rose-600"}`}>
          <Power size={15} /> {(f.active ?? true) ? "Đang hợp tác (bấm để OFF)" : "Đã OFF (bấm để bật lại)"}
        </button>

        {err && <div role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
        <button onClick={save} className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white">Lưu</button>
      </div>
    </div>
  );
}

// Khoá trùng: tên (bỏ dấu, gộp khoảng trắng) + SĐT (chỉ chữ số)
const custKey = (c) => `${fold(c.name).replace(/\s+/g, " ").trim()}|${String(c.phone || "").replace(/\D/g, "")}`;
// Dán danh sách khách → { add: khách mới, dup: số dòng trùng (trong danh sách dán hoặc đã có trong app) }
export function parseBulkCustomers(text, existing = []) {
  const seen = new Set(existing.map(custKey));
  const add = []; let dup = 0;
  for (const l of String(text).split("\n").map((x) => x.trim()).filter(Boolean)) {
    const parts = l.split(/[,\t;|]/).map((x) => x.trim());
    const c = { name: parts[0] || "", phone: parts[1] || "", zalo: parts[2] || "", note: "" };
    if (!c.name) continue;
    const k = custKey(c);
    if (seen.has(k)) { dup++; continue; }
    seen.add(k); add.push(c);
  }
  return { add, dup };
}

function BulkAddModal({ existing, onClose, onSave }) {
  const [text, setText] = useState("");
  const { add: parsed, dup } = useMemo(() => parseBulkCustomers(text, existing), [text, existing]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label="Thêm khách hàng số lượng lớn" className="relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">Thêm khách hàng số lượng lớn</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p className="mb-3 text-xs text-slate-400">Mỗi dòng 1 khách, theo định dạng <b>Tên, SĐT, Zalo</b> (SĐT/Zalo tuỳ chọn). Dán từ Excel cũng được.</p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} className={`${inputCls} font-mono text-sm`} placeholder={"Anh Nam, 0901234567\nChị Hoa, 0912345678\nVua Đóng Gói"} autoFocus />
        <div className="mt-3 flex items-center justify-between">
          <span className="text-sm font-bold text-slate-500">Sẽ thêm <span className="text-indigo-600">{parsed.length}</span> khách{dup > 0 && <span className="font-semibold text-amber-600"> · bỏ {dup} dòng trùng (cùng tên + SĐT)</span>}</span>
          <button onClick={() => { if (parsed.length) { onSave(parsed); onClose(); } }} disabled={!parsed.length} className="rounded-xl bg-indigo-600 px-5 py-2 text-sm font-bold text-white disabled:opacity-40">Thêm {parsed.length || ""}</button>
        </div>
      </div>
    </div>
  );
}

// 1 dự án (dòng gọn trong phần xổ của khách)
function ProjectRow({ p, onOpen }) {
  const m = projectMetrics(p);
  const [stone, slabel] = STATUS[p.status] || STATUS.doing;
  const cnt = (p.installments || []).length;
  return (
    <button onClick={onOpen} className="flex w-full items-center gap-2.5 rounded-xl border border-slate-100 bg-white p-2.5 text-left transition hover:border-indigo-200 hover:bg-indigo-50/30">
      <Badge tone={CAT_TONE[jobKind(p)] || "slate"}>{jobKind(p)}</Badge>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-bold text-slate-700">{p.name}</div>
        <div className="text-[11px] text-slate-400">Lương {formatShort(m.grossProfit)}{m.debt > 0 ? <> · <span className="text-rose-500">nợ {formatShort(m.debt)}</span></> : ""} · <Repeat size={9} className="inline" /> {cnt}</div>
      </div>
      <Badge tone={stone}>{slabel}</Badge>
    </button>
  );
}

const NONE = []; // 03/12: mảng rỗng cố định — tài khoản phụ có thể thiếu khoá dữ liệu, không để useMemo tính lại mỗi lần vẽ
export default function Customers() {
  const {
    customerList = NONE, projects = NONE, addCustomer, addCustomers, updateCustomer, deleteCustomer, deleteCustomers,
    addProject, updateProject, deleteProject, addInstallment, updateInstallment, deleteInstallment, canEdit, isOwner,
  } = useData();
  const canW = canEdit ? canEdit("customers") : true; // quyền Sửa module Khách & Dự án
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null);       // customer add/edit
  const [bulk, setBulk] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [picking, setPicking] = useState(false); // 22/12: ô chọn từng khách chỉ hiện sau khi bấm "Chọn"
  const togglePicking = () => { setPicking((v) => !v); setPicked(new Set()); };
  const [typeF, setTypeF] = useState("all");
  const [expanded, setExpanded] = useState(() => new Set());
  const [projModal, setProjModal] = useState(null);   // project add/edit
  const [projDrawerId, setProjDrawerId] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [hi, setHi] = useState(null);
  const [chanOpen, setChanOpen] = useState(null); // {id, t}: khách mở sẵn "Kết nối đo lường" (từ thông báo / nút trong job)
  const [sp, setSp] = useSearchParams();
  // 11/11: sắp xếp — "Gần đây" (mặc định) hoặc "Lãi nhiều nhất" (LN gộp mọi lúc, khớp Kế toán)
  const [sortBy, setSortBy0] = useState(() => { try { return localStorage.getItem("qws_cust_sort") === "profit" ? "profit" : "recent"; } catch { return "recent"; } });
  const setSortBy = (v) => { setSortBy0(v); try { localStorage.setItem("qws_cust_sort", v); } catch {} };
  const [profitOpen, setProfitOpen] = useState(() => new Set()); // khách đang mở "Lãi theo tháng"
  const toggleProfit = (id) => setProfitOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  // Gom dự án theo khách (sort: đang làm trước → hoạt động gần nhất)
  const projByCust = useMemo(() => {
    const lastDate = (p) => (p.installments || []).reduce((mx, i) => (i.date && i.date > mx ? i.date : mx), "");
    const m = new Map();
    for (const p of projects) { if (!m.has(p.customerId)) m.set(p.customerId, []); m.get(p.customerId).push(p); }
    for (const arr of m.values()) arr.sort((a, b) => (STATUS_ORDER[a.status] ?? 9) - (STATUS_ORDER[b.status] ?? 9) || lastDate(b).localeCompare(lastDate(a)));
    return m;
  }, [projects]);

  // 03/12: số liệu từng khách (công nợ, doanh thu, lần thu cuối) + chuỗi tìm kiếm tính 1 lần khi dữ liệu đổi —
  // trước tính lại cho MỌI khách mỗi lần gõ 1 chữ vào ô tìm (và lần thu cuối quét hết dự án của mọi khách).
  const base = useMemo(() => customerList.map((c) => {
    const cps = projByCust.get(c.id) || [];
    let debt = 0, revenue = 0, grossProfit = 0;
    for (const p of cps) { const mm = projectMetrics(p); debt += mm.debt; revenue += mm.revenue; grossProfit += mm.grossProfit; }
    const lastIncome = customerLastIncome(cps, c.id);
    const jobs = [...new Set(cps.filter((p) => p.status === "doing").map(jobKind).filter(Boolean))];
    const hay = fold([c.name, c.phone, c.zalo, c.email, c.note, ...cps.map((p) => p.name)].filter(Boolean).join(" "));
    return { ...c, name: c.name || "(chưa đặt tên)", active: c.active ?? true, debt, revenue, grossProfit, projects: cps, projectCount: cps.length, lastIncome, jobs, hay };
  }), [customerList, projByCust]);

  const rows = useMemo(() => {
    const lq = fold(q.trim());
    return base // Tìm theo tên / SĐT / Zalo / email / ghi chú / TÊN DỰ ÁN (không cần dấu)
      .filter((c) => !lq || c.hay.includes(lq))
      // Mặc định chỉ khách đang hoạt động; OFF chỉ hiện khi chọn bộ lọc "Off". Đang TÌM thì tìm cả khách Off (01/11)
      .filter((c) => (lq ? true : typeF === "off" ? !c.active : c.active))
      .sort((a, b) => (a.active === b.active ? 0 : a.active ? -1 : 1) || (sortBy === "profit" ? b.grossProfit - a.grossProfit : 0) || (b.lastIncome || "").localeCompare(a.lastIncome || "") || b.revenue - a.revenue);
  }, [base, q, typeF, sortBy]);

  const counts = useMemo(() => {
    const r = { active: 0, off: 0, pActive: 0, pOff: 0 }; // 25/12: số dự án đếm theo đúng nhóm khách đang xem (trước cộng cả dự án của khách Off)
    for (const c of base) { if (c.active) { r.active++; r.pActive += c.projectCount; } else { r.off++; r.pOff += c.projectCount; } }
    return r;
  }, [base]);

  // Đổi ô tìm / bộ lọc → bỏ chọn (tránh xoá hàng loạt cả khách đang bị ẩn khỏi danh sách)
  useEffect(() => { setPicked((s) => (s.size ? new Set() : s)); }, [q, typeF]);
  const toggle = (id) => setPicked((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allPicked = rows.length > 0 && rows.every((c) => picked.has(c.id));
  const toggleAll = () => setPicked(allPicked ? new Set() : new Set(rows.map((c) => c.id)));
  const toggleExp = (id) => setExpanded((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const drawerProject = projDrawerId ? projects.find((p) => p.id === projDrawerId) : null;
  const drawerCust = drawerProject ? customerList.find((c) => c.id === drawerProject.customerId) : null;

  // Mở từ link: ?id=<khách> → xổ + cuộn tới + làm nổi; ?project=<dự án> → mở chi tiết dự án
  const qId = sp.get("id"), qProj = sp.get("project");
  useEffect(() => {
    if (!qId && !qProj) return;
    let custId = qId;
    if (qProj) { const p = projects.find((x) => x.id === qProj); if (!p) return; setProjDrawerId(p.id); custId = p.customerId; }
    else setProjDrawerId(null); // bấm "Quản lý kết nối" trong job → đóng job, mở thẻ thương hiệu
    const c = customerList.find((x) => x.id === custId);
    if (!c && !qProj) return; // dữ liệu chưa tải xong → chờ
    if (c) {
      setQ(""); setTypeF((c.active ?? true) ? "all" : "off");
      setExpanded((s) => new Set(s).add(c.id));
      setHi(c.id);
      if (sp.get("kenh")) setChanOpen({ id: c.id, t: Date.now() });
      setTimeout(() => document.getElementById("cust-" + c.id)?.scrollIntoView({ block: "center", behavior: "smooth" }), 80);
      setTimeout(() => setHi(null), 2500);
    }
    const n = new URLSearchParams(sp); n.delete("id"); n.delete("project"); n.delete("kenh"); setSp(n, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qId, qProj, projects, customerList]);

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <Card className="relative z-20">{/* 10/11: menu "Thêm ▾" phải nổi trên thẻ khách bên dưới */}
        {/* MOBILE: dòng 1 = tiêu đề; dòng 2 = 1 hàng nút gọn; dòng 3 = ô tìm full width. DESKTOP giữ bố cục cũ. */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full min-w-0 sm:mr-auto sm:w-auto">
            <div className="text-sm font-bold text-slate-800">{typeF === "off" ? `${counts.off} khách Off · ${counts.pOff} dự án` : `${counts.active} khách · ${counts.pActive} dự án`}</div>
            <div className="truncate text-xs text-slate-400">Bấm vào khách để xổ danh sách dự án</div>
          </div>
          {canW && <AddMenu onOne={() => setModal({ name: "", phone: "", zalo: "", email: "", address: "", logo: "", note: "", active: true })} onBulk={() => setBulk(true)} onAi={() => setAiOpen(true)} />}
          {/* MOBILE: Chọn nằm cùng hàng nút */}
          {canW && rows.length > 0 && (
            <button onClick={togglePicking} aria-pressed={picking} className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl border border-slate-200 px-2 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 sm:hidden">
              {picking ? <X size={16} /> : <CheckSquare size={16} />} {picking ? "Thôi" : "Chọn"}
            </button>
          )}
          {!canW && <span className="shrink-0 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-sky-600">Chỉ xem</span>}
        </div>
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 sm:min-w-[150px]">
            <Search size={16} className="shrink-0 text-slate-400" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / SĐT / Zalo / dự án…" className="qws-bare w-full min-w-0 text-sm outline-none" />
          </div>
          {canW && rows.length > 0 && (
            <button onClick={togglePicking} aria-pressed={picking} className="hidden items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 sm:flex">
              {picking ? <X size={16} /> : <CheckSquare size={16} />} {picking ? "Thôi" : "Chọn"}
            </button>
          )}
        </div>
        {/* MOBILE: dropdown lọc */}
        <div className="mt-2.5 flex flex-wrap gap-2 sm:hidden">
          <select value={typeF} onChange={(e) => setTypeF(e.target.value)} aria-label="Lọc khách theo trạng thái" className="max-w-full flex-auto rounded-xl border border-slate-200 px-2 py-2 text-sm font-semibold">
            {[["all", "Đang hợp tác", counts.active], ["off", "Off", counts.off]].map(([v, l, n]) => (
              <option key={v} value={v}>{l}{n > 0 ? ` (${n})` : ""}</option>
            ))}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sắp xếp" className="max-w-full flex-auto rounded-xl border border-slate-200 px-2 py-2 text-sm font-semibold">
            <option value="recent">Thu gần đây</option>
            <option value="profit">Lãi nhiều nhất</option>
          </select>
        </div>
        {/* DESKTOP: chips lọc */}
        <div className="mt-3 hidden flex-wrap gap-1 sm:flex">
          {[["all", "Đang hợp tác", counts.active], ["off", "Off", counts.off]].map(([v, l, n]) => (
            <button key={v} onClick={() => setTypeF(v)} className={`rounded-lg px-3 py-1.5 text-sm font-bold ${typeF === v ? (v === "off" ? "bg-rose-500 text-white" : "bg-indigo-500 text-white") : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>{l} {n > 0 && <span className="opacity-90">{n}</span>}</button>
          ))}
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sắp xếp" className="ml-auto rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-semibold text-slate-600">
            <option value="recent">Thu gần đây</option>
            <option value="profit">Lãi nhiều nhất</option>
          </select>
        </div>
        {picking && rows.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-indigo-50 px-3 py-2.5 sm:px-4">
            <span className="text-sm font-bold text-indigo-700">Đã chọn {picked.size} khách</span>
            <div className="ml-auto flex gap-2">
              <button onClick={toggleAll} className="rounded-lg px-3 py-1.5 text-sm font-bold text-indigo-600 hover:bg-white">{allPicked ? "Bỏ chọn" : "Chọn tất cả"}</button>
              {picked.size > 0 && <button onClick={async () => { if (await ask(`Xoá ${picked.size} khách đã chọn?\nToàn bộ DỰ ÁN và TÀI NGUYÊN (tài khoản, mật khẩu) của các khách này cũng bị xoá theo. Có thể bấm "Hoàn tác" trong 10 giây.`)) { deleteCustomers([...picked]); setPicked(new Set()); setPicking(false); } }} className="flex items-center gap-1.5 rounded-lg bg-rose-500 px-3 py-1.5 text-sm font-bold text-white hover:bg-rose-600"><Trash2 size={14} /> Xoá đã chọn</button>}
            </div>
          </div>
        )}
      </Card>

      {rows.length === 0 ? (
        <Card><div className="py-12 text-center"><Users size={28} className="mx-auto text-slate-300" />{q.trim() || (typeF === "off" && customerList.length)
          ? <><div className="mt-2 text-sm font-bold text-slate-600">{q.trim() ? `Không thấy khách nào khớp "${q.trim()}"` : "Không có khách Off"}</div>{q.trim() && <button onClick={() => setQ("")} className="mt-2 text-xs font-bold text-indigo-600">Xoá ô tìm</button>}</>
          : <><div className="mt-2 text-sm font-bold text-slate-600">Chưa có khách hàng</div><div className="mt-1 text-xs text-slate-400">Bấm "Thêm khách" hoặc "Hàng loạt" để nhập danh sách.</div></>}</div></Card>
      ) : (
        <div className="space-y-2.5">
          {rows.map((c, i) => {
            const isPicked = picked.has(c.id);
            const open = expanded.has(c.id);
            const zl = zaloLink(c.phone, c.zalo);
            return (
              <div key={c.id} id={"cust-" + c.id} className={`card overflow-hidden !p-0 transition ${isPicked ? "ring-2 ring-indigo-400" : hi === c.id ? "ring-2 ring-amber-400" : ""} ${!c.active ? "opacity-70" : ""}`}>
                {/* DÒNG KHÁCH */}
                <div className="flex items-center gap-2 p-3 sm:gap-3 sm:p-3.5">
                  {canW && picking && (
                    <button onClick={() => toggle(c.id)} aria-label={isPicked ? `Bỏ chọn ${c.name}` : `Chọn ${c.name}`} aria-pressed={isPicked} className="-m-1.5 shrink-0 p-1.5 text-slate-300 hover:text-indigo-600 sm:m-0 sm:p-0">
                      {isPicked ? <CheckSquare size={20} className="text-indigo-600" /> : <Square size={20} />}
                    </button>
                  )}
                  <button onClick={() => toggleExp(c.id)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2.5 text-left sm:gap-3">
                    <ChevronDown size={18} className={`shrink-0 text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
                    {c.logo ? (
                      <img src={c.logo} alt="" className={`h-10 w-10 shrink-0 rounded-2xl bg-black object-contain ${!c.active ? "grayscale" : ""}`} />
                    ) : (
                      <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-gradient-to-br ${!c.active ? "from-slate-400 to-slate-500" : AVA[i % AVA.length]} text-sm font-extrabold text-white`}>{c.name.slice(0, 2).toUpperCase()}</div>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate font-extrabold text-slate-800">{c.name}</span>
                        {/* DESKTOP: badge cạnh tên */}
                        <span className="hidden shrink-0 items-center gap-1.5 sm:inline-flex">
                          {c.jobs.slice(0, 3).map((j) => <Badge key={j} tone={CAT_TONE[j] || "slate"}>{j}</Badge>)}
                          {!c.active && <Badge tone="rose">OFF</Badge>}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-slate-400 sm:mt-0">
                        {/* MOBILE: badge xuống dòng 2 để tên đủ chỗ */}
                        <span className="inline-flex shrink-0 items-center gap-1 sm:hidden">
                          {c.jobs.slice(0, 2).map((j) => <Badge key={j} tone={CAT_TONE[j] || "slate"}>{j}</Badge>)}
                          {!c.active && <Badge tone="rose">OFF</Badge>}
                        </span>
                        <span className="truncate">{c.projectCount} dự án</span>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      {sortBy === "profit"
                        ? <div className={`text-sm font-extrabold ${c.grossProfit < 0 ? "text-rose-600" : "text-emerald-600"}`} title="Lợi nhuận gộp mọi lúc">{i < 3 && c.grossProfit > 0 && c.active ? <TrendingUp size={12} className="mr-0.5 inline" /> : null}LN {formatShort(c.grossProfit)}</div>
                        : <div className="text-sm font-extrabold text-slate-800">{formatShort(c.revenue)}</div>}
                      <div className={`text-[11px] font-bold ${c.debt > 0 ? "text-rose-600" : "text-emerald-500"}`}>{c.debt > 0 ? `nợ ${formatShort(c.debt)}` : "đủ"}</div>
                    </div>
                  </button>
                </div>

                {/* XỔ: dự án của khách */}
                {open && (
                  <div className="space-y-2 border-t border-slate-100 bg-slate-50/50 p-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canW && <button onClick={() => setModal(customerList.find((x) => x.id === c.id) || c)} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] sm:py-1.5 font-bold text-slate-600 hover:text-indigo-600"><Pencil size={12} /> Sửa khách</button>}
                      {zl && <a href={zl} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg bg-[#0068FF]/10 px-2.5 py-2 text-[11px] sm:py-1.5 font-bold text-[#0068FF] hover:bg-[#0068FF]/20"><MessageCircle size={12} /> Zalo</a>}
                      {isOwner && <BrandJump custId={c.id} from="cust" />}
                      {canW && <button onClick={async () => { const nP = c.projectCount; if (await ask(`Xoá khách "${c.name}"${nP ? ` và ${nP} dự án` : ""}?\nTài nguyên (tài khoản, mật khẩu) gắn với khách này cũng bị xoá. Có thể bấm "Hoàn tác" trong 10 giây.`)) deleteCustomer(c.id); }} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-[11px] sm:py-1.5 font-bold text-slate-600 hover:text-rose-600"><Trash2 size={12} /> Xoá</button>}
                      {canW && <button onClick={() => setProjModal({ name: "", customerId: c.id, category: "Lương", service: "Khác", status: "doing", note: "" })} className="ml-auto flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-[11px] sm:py-1.5 font-bold text-white"><FolderPlus size={13} /> Thêm dự án</button>}
                    </div>
                    {c.projectCount > 0 && <CustomerProfit projects={c.projects} customerId={c.id} open={profitOpen.has(c.id)} onToggle={() => toggleProfit(c.id)} />}
                    {isOwner && <BrandConnections customer={c} startOpen={chanOpen?.id === c.id ? chanOpen.t : 0} />}
                    {isOwner && <CustomerDocs customerId={c.id} />}
                    {c.projects.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-white py-4 text-center text-xs text-slate-400">Chưa có dự án. Bấm "Thêm dự án".</div>
                    ) : (
                      c.projects.map((p) => <ProjectRow key={p.id} p={p} onOpen={() => setProjDrawerId(p.id)} />)
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modal && <CustomerModal initial={modal} onClose={() => setModal(null)} onSave={(data) => (modal.id ? updateCustomer(modal.id, data) : addCustomer(data))} />}
      {bulk && <BulkAddModal existing={customerList} onClose={() => setBulk(false)} onSave={addCustomers} />}
      {aiOpen && <AiImportModal mode="project" onClose={() => setAiOpen(false)} />}
      {projModal && (
        <ProjectModal
          initial={projModal} customers={customerList}
          onClose={() => setProjModal(null)}
          onSave={(data) => (projModal.id ? updateProject(projModal.id, data) : addProject(data))}
        />
      )}
      {drawerProject && (
        <ProjectDrawer
          project={drawerProject}
          custSalary={num(drawerCust?.monthlySalary)}
          onClose={() => setProjDrawerId(null)}
          onEdit={() => { setProjModal(drawerProject); setProjDrawerId(null); }}
          onDelete={() => deleteProject(drawerProject.id)}
          addInstallment={addInstallment} updateInstallment={updateInstallment} deleteInstallment={deleteInstallment}
        />
      )}
    </div>
  );
}

// 11/11: Lãi theo tháng của 1 khách — 12 tháng gần nhất (doanh thu, chi phí job, LN gộp) + tổng. Số lấy từ cùng công thức Kế toán.
function CustomerProfit({ projects, customerId, open, onToggle }) {
  const [months, setMonths] = useState(6);
  const data = useMemo(() => (open ? customerMonthly(projects, customerId, { months }) : null), [open, projects, customerId, months]);
  const max = data ? Math.max(1, ...data.rows.map((r) => Math.abs(r.grossProfit))) : 1;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-100 bg-white">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50">
        <TrendingUp size={15} className="shrink-0 text-emerald-500" />
        <span className="flex-1 text-sm font-bold text-slate-700">Lương theo tháng</span>
        <ChevronDown size={15} className={`shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && data && (
        <div className="border-t border-slate-100 px-3 pb-3 pt-2">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-400">Theo ngày của từng đợt · tới hôm nay</span>
            <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5 text-[11px] font-bold">
              {[6, 12].map((m) => <button key={m} type="button" onClick={() => setMonths(m)} className={`rounded-md px-2 py-1 ${months === m ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{m} tháng</button>)}
            </div>
          </div>
          <div className="grid grid-cols-[3.6rem_minmax(0,1fr)] gap-x-2 border-b border-slate-100 pb-1 text-[10px] font-bold uppercase text-slate-400">
            <span>Tháng</span><span className="text-right">Lương</span>
          </div>
          <div className="divide-y divide-slate-50">
            {data.rows.map((r) => (
              <div key={r.key} className={`relative grid grid-cols-[3.6rem_minmax(0,1fr)] items-center gap-x-2 py-1.5 text-[12px] tabular-nums ${r.count ? "" : "text-slate-300"}`}>
                <span className="font-bold text-slate-600">{monthName(r.key).replace(/\/\d{2}(\d{2})$/, "/$1")}</span>
                <span className={`truncate text-right font-extrabold ${!r.count ? "" : r.grossProfit < 0 ? "text-rose-600" : "text-emerald-600"}`}>{r.count ? formatShort(r.grossProfit) : "—"}</span>
                {r.count > 0 && <span className={`absolute bottom-0 right-0 h-0.5 rounded-full ${r.grossProfit < 0 ? "bg-rose-300" : "bg-emerald-300"}`} style={{ width: `${(Math.abs(r.grossProfit) / max) * 25}%` }} />}
              </div>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-[3.6rem_minmax(0,1fr)] gap-x-2 rounded-lg bg-slate-50 py-1.5 text-[12px] font-extrabold tabular-nums">
            <span className="pl-1 text-slate-600">{months} th</span>
            <span className={`truncate pr-1 text-right ${data.sum.grossProfit < 0 ? "text-rose-600" : "text-emerald-600"}`}>{formatShort(data.sum.grossProfit)}</span>
          </div>
          <div className="mt-2 text-[11px] text-slate-500">Mọi lúc: <b className={data.all.grossProfit < 0 ? "text-rose-600" : "text-emerald-600"}>{formatShort(data.all.grossProfit)}</b></div>
        </div>
      )}
    </div>
  );
}

// 10/11: 3 nút thêm (AI · Thêm · Hàng loạt) gộp thành 1 nút "Thêm ▾"
function AddMenu({ onOne, onBulk, onAi }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", off); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", off); document.removeEventListener("keydown", esc); };
  }, [open]);
  const pick = (f) => () => { setOpen(false); f(); };
  const item = "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50";
  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-haspopup="menu" className="flex items-center gap-1 whitespace-nowrap rounded-xl bg-indigo-600 px-2.5 py-2 text-xs font-bold text-white sm:px-3.5 sm:text-sm"><Plus size={16} /> Thêm<span className="hidden sm:inline"> khách</span><ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} /></button>
      {open && (
        <div role="menu" className="absolute left-0 top-full z-30 mt-1.5 w-60 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          <button role="menuitem" onClick={pick(onOne)} className={item}><Plus size={16} className="mt-0.5 shrink-0 text-indigo-500" /><span><span className="block text-sm font-bold text-slate-800">Thêm 1 khách</span><span className="block text-[11px] text-slate-400">Điền tên, SĐT, Zalo…</span></span></button>
          <button role="menuitem" onClick={pick(onBulk)} className={item}><ListPlus size={16} className="mt-0.5 shrink-0 text-slate-500" /><span><span className="block text-sm font-bold text-slate-800">Nhập hàng loạt</span><span className="block text-[11px] text-slate-400">Dán danh sách nhiều khách</span></span></button>
          <button role="menuitem" onClick={pick(onAi)} className={item}><Sparkles size={16} className="mt-0.5 shrink-0 text-violet-500" /><span><span className="block text-sm font-bold text-slate-800">Nhập bằng AI</span><span className="block text-[11px] text-slate-400">Từ tin nhắn hoặc ảnh chụp</span></span></button>
        </div>
      )}
    </div>
  );
}
