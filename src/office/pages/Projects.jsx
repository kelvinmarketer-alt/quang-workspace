import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import ScrollRow from "../components/ScrollRow.jsx";
import { FolderKanban, Plus, Pencil, Save, X, Trash2, ClipboardPaste, ArrowLeft, BarChart3 } from "lucide-react";
import { supabase, pageAll } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { useAuth } from "../lib/auth.jsx";
import { AGENTS } from "../lib/meta.js";
import { useBrandList, normVi, useBrandFocus, setBrandFocus } from "../lib/brands.js";
import { brandStats } from "../lib/checklists.js";
import { cycleDayOf } from "../lib/kpi.js";
import { addD } from "../lib/dates.js";
import { ProjectHeader, CatProgress, ItemTable, STATUS, PSTATUS, todayVN } from "../components/ProjectView.jsx";
import { JobConnections } from "../components/BrandConnections.jsx";
import { ask, toast } from "../components/dialog.jsx";
import { Empty, PageHeader, Skeleton } from "../components/ui.jsx";

// MODULE DỰ ÁN: hạng mục + chỉ tiêu, lịch việc theo kỳ (nhân viên thật + NV AI), phễu bán hàng (Pancake + Google Sheet), link khách.
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const btn = "flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold";

export default function Projects() {
  const { projectId } = useParams();
  return projectId ? <Detail id={projectId} /> : <List />;
}

// ---------- Danh sách: chỉ hiện THƯƠNG HIỆU; bấm vào → công việc, chỉ tiêu, tài nguyên của thương hiệu đó ----------
function List() {
  const [rows, setRows] = useState(null), [live, setLive] = useState(new Set()), [stats, setStats] = useState({}), [logos, setLogos] = useState({}), [q, setQ] = useState(""), [all, setAll] = useState(false), [showOff, setShowOff] = useState(false), [loadErr, setLoadErr] = useState(""), [tryN, setTryN] = useState(0);
  const brands = useBrandList();
  const focus = useBrandFocus();
  const owner = ACCESS.role === "owner";
  useEffect(() => {
    (async () => {
      // Chỉ tính KẾ HOẠCH TỔNG theo kênh của thương hiệu (brand_plan_id), việc trong chu kỳ tháng của từng thương hiệu (lấy 40 ngày đủ phủ chu kỳ đang chạy, đọc đủ trang)
      const t = todayVN();
      const [p, i, c, q, br] = await Promise.all([supabase.from("office_projects").select("id,brand,brand_plan_id,status").not("brand_plan_id", "is", null), pageAll(() => supabase.from("office_project_items").select("id,project_id,status,date").gte("date", addD(t, -40)).order("date").order("id")), supabase.from("office_project_cats").select("project_id"),
        supabase.from("office_projects").select("brand").not("qws_id", "is", null).neq("status", "hoan_thanh"), supabase.from("office_brands").select("id,report_opts")]);
      const e = [p, i, c, q, br].find((x) => x.error);
      if (e) return setLoadErr(e.error.message);
      setLoadErr("");
      setRows(p.data || []);
      setLive(new Set((q.data || []).map((x) => x.brand).filter(Boolean))); // thương hiệu có dự án QWS đang chạy → luôn hiện (kể cả mới thêm, chưa đặt kế hoạch)
      const s = {};
      const brandOf = Object.fromEntries((br.data || []).map((b) => [b.id, b]));
      for (const pr of p.data || []) { // cùng hàm brandStats với trang Checklist; thương hiệu chu kỳ riêng ghi rõ khoảng ngày thay vì "Tháng này"
        const b = brandOf[pr.brand_plan_id], st = brandStats(b, (i.data || []).filter((x) => x.project_id === pr.id), t);
        s[pr.id] = { n: st.total, done: st.done, late: st.late, cats: 0, cycle: cycleDayOf(b) === 1 ? "Tháng này" : st.M.label };
      }
      for (const x of c.data || []) if (s[x.project_id]) s[x.project_id].cats++;
      setStats(s);
      if (owner) { // logo đầu tiên của từng thương hiệu trong kho nhận diện
        const { data: f } = await supabase.from("office_brand_files").select("brand_id,path,thumb_path").eq("kind", "logo").order("created_at");
        const first = {}; for (const x of f || []) if (x.brand_id && !first[x.brand_id]) first[x.brand_id] = x.thumb_path || x.path; // ảnh thu nhỏ
        const paths = Object.values(first);
        if (paths.length) { const { data: u } = await supabase.storage.from("office-files").createSignedUrls(paths, 3600); setLogos(Object.fromEntries(Object.entries(first).map(([id, pth]) => [id, u?.find((x) => x.path === pth)?.signedUrl]))); }
      }
    })();
  }, [tryN]);
  const [extra, setExtra] = useState({});
  useEffect(() => { if (owner) supabase.from("office_brands").select("id,client_id,sales,share_on").then(({ data }) => setExtra(Object.fromEntries((data || []).map((b) => [b.id, b])))); }, []);
  // Số chính trên thẻ: chi quảng cáo + kết quả tháng này (FB Ads + Google Ads) — trước thẻ chỉ có nhãn, không có số nào
  // Thẻ chỉ đọc số theo ngày cả tài khoản, không có bảng theo chiến dịch → nhãn ghi rõ phạm vi (số đúng theo mục tiêu ở trang Báo cáo → tab Quảng cáo)
  const [ads, setAds] = useState({});
  useEffect(() => {
    if (!owner) return;
    // lấy 60 ngày để biết cả ngày chi cuối: tháng này chưa chi thì thẻ ghi "QC đang dừng từ …" thay vì để trống (trước tưởng lỗi)
    const m1 = todayVN().slice(0, 8) + "01", since = new Date(Date.now() - 60 * 86400_000).toISOString().slice(0, 10);
    pageAll(() => supabase.from("office_client_metrics").select("client_id,kind,ref_id,date,m").in("kind", ["fb_ads", "gads"]).gte("date", since < m1 ? since : m1).order("date").order("client_id").order("ref_id")).then(({ data }) => {
      const o = {};
      for (const r of data || []) {
        const x = (o[r.client_id] ||= { spend: 0, res: 0, last: null }), m = r.m || {}, sp = +(r.kind === "gads" ? m.cost : m.spend) || 0;
        if (sp > 0 && (!x.last || r.date > x.last)) x.last = r.date;
        if (r.date < m1) continue;
        x.spend += sp; x.res += r.kind === "gads" ? +m.conversions || 0 : (+m.messages || 0) + (+m.leads || 0) + (+m.purchases || 0);
      }
      setAds(o);
    });
  }, []);
  const tr = (v) => (v >= 1e6 ? `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr` : `${Math.round(v / 1000).toLocaleString("vi-VN")}k`);
  // Khách off bên Quang Workspace: ẩn hẳn, gõ tìm tên hoặc bấm nút cuối trang mới thấy
  const offN = brands.filter((b) => b.off).length;
  const cards = (owner ? brands.map((b) => ({ id: b.id, name: b.name })) : [...new Set((rows || []).map((p) => p.brand).filter(Boolean))].map((name) => ({ id: brands.find((b) => b.name === name)?.id, name })))
    .map((b) => { const p = (rows || []).find((x) => x.brand_plan_id === b.id || (!b.id && x.brand === b.name)); const x = (p && stats[p.id]) || {}; return { ...b, n: x.n || 0, done: x.done || 0, late: x.late || 0, cats: x.cats || 0, cycle: x.cycle || "Tháng này", run: x.cats || x.n ? 1 : 0 }; })
    .map((b) => ({ ...b, off: brands.find((x) => x.name === b.name)?.off })).filter((b) => (!b.off || showOff || q) && (all || b.off || b.run > 0 || extra[b.id]?.client_id || live.has(b.name)) && (!q || normVi(b.name).includes(normVi(q))))
    .filter((b) => !focus || b.id === focus.id) // bộ lọc thương hiệu chung trên thanh trên
    .sort((a, b) => b.run - a.run || b.n - a.n || a.name.localeCompare(b.name, "vi"));
  const hidden = owner ? brands.length - offN - cards.filter((b) => !b.off).length : 0;
  return (
    <div className="w-full space-y-4">
      <PageHeader icon={FolderKanban} title="Thương hiệu" desc="Bấm 1 thương hiệu: chỉ tiêu theo kênh, hồ sơ kinh doanh, tài nguyên, báo cáo & link khách."
        actions={<input value={q} onChange={(e) => setQ(e.target.value)} type="search" name="tim" autoComplete="off" aria-label="Tìm thương hiệu" placeholder="Tìm thương hiệu…" className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm sm:w-56" />} />
      {focus && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-[13px] text-indigo-800"><span className="min-w-0 flex-1">Đang xem riêng <b>{focus.name}</b>.</span><button onClick={() => setBrandFocus("")} className="min-h-[36px] rounded-lg px-2 font-bold underline">Xem tất cả</button></div>}
      {loadErr && <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Chưa tải được danh sách dự án (mạng chập): {loadErr} <button onClick={() => setTryN((n) => n + 1)} className="ml-1 font-bold underline">Thử lại</button></div>}
      {rows === null && !loadErr && <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-3">{[0, 1, 2, 3].map((i) => <Skeleton key={i} rows={2} />)}</div>}
      {rows !== null && !cards.length && <Empty>{q ? `Không có thương hiệu nào khớp "${q}".` : "Chưa có thương hiệu nào có kế hoạch — thêm ở Quang Workspace hoặc Kiến thức → Kho thương hiệu."}</Empty>}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,260px),1fr))] gap-2 sm:gap-3">
        {cards.map((b) => { const ex = extra[b.id] || {}; return (
          <Link key={b.name} to={b.id ? `/thuong-hieu/${b.id}` : "/thuong-hieu"} className="card flex flex-col gap-2 p-3 hover:ring-2 hover:ring-indigo-100 sm:p-4">
            <div className="flex items-center gap-3">
              {logos[b.id] ? <img src={logos[b.id]} alt="" style={{ background: "#fff" }} className="h-11 w-11 shrink-0 rounded-xl object-contain p-1 ring-1 ring-slate-100" /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-50 text-lg font-extrabold text-indigo-600">{b.name.slice(0, 1)}</span>}
              <div className="min-w-0"><div className="flex items-center gap-1.5"><span className="truncate text-[15px] font-extrabold text-slate-800">{b.name}</span>{b.off && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-500">Đã off</span>}</div><div className="text-xs font-semibold text-slate-400">{b.cats ? `${b.cats} chỉ tiêu theo kênh` : "Chưa đặt chỉ tiêu"}{live.has(b.name) && <span className="ml-1 text-indigo-500">· dự án QWS</span>}</div></div>
            </div>
            {/* Điện thoại: thẻ gọn 1 dòng số (rà 09/11/2026: trước 1 thẻ chiếm cả màn hình, 11 thương hiệu phải lướt ~8 lần) */}
            {owner && ex.client_id && (ads[ex.client_id]?.spend > 0 || ads[ex.client_id]?.last) && <div className="-mt-1 text-[12px] font-semibold text-slate-500 sm:hidden">{ads[ex.client_id].spend > 0 ? <>QC tháng này <b className="text-slate-800">{tr(ads[ex.client_id].spend)}</b> · <b className="text-slate-800">{ads[ex.client_id].res.toLocaleString("vi-VN")}</b> kết quả</> : <>⏸ QC dừng từ {ads[ex.client_id].last.slice(8, 10)}/{ads[ex.client_id].last.slice(5, 7)}</>}</div>}
            {owner && ex.client_id && ads[ex.client_id]?.spend > 0 && <div className="hidden items-baseline gap-3 rounded-xl bg-slate-50 px-3 py-2 sm:flex">
              <div><div className="text-[15px] font-extrabold tabular-nums text-slate-800">{tr(ads[ex.client_id].spend)}</div><div className="text-xs text-slate-500">chi QC tháng này</div></div>
              <div><div className="text-[15px] font-extrabold tabular-nums text-slate-800">{ads[ex.client_id].res.toLocaleString("vi-VN")}</div><div className="text-xs text-slate-500" title="Tin nhắn + lead + đơn (Facebook) + chuyển đổi (Google), cả tài khoản">tin nhắn, lead, đơn, CĐ</div></div>
              {ads[ex.client_id].res > 0 && <div className="ml-auto text-right"><div className="text-[13px] font-bold tabular-nums text-slate-600">{tr(ads[ex.client_id].spend / ads[ex.client_id].res)}</div><div className="text-xs text-slate-500" title="Tổng chi cả tài khoản (kể cả tiền chạy tiếp cận, video) chia cho tổng kết quả">/ KQ, cả TK</div></div>}
            </div>}
            {owner && ex.client_id && !(ads[ex.client_id]?.spend > 0) && ads[ex.client_id]?.last && <div className="hidden rounded-xl bg-slate-50 px-3 py-2 text-[12px] font-semibold text-slate-500 sm:block">⏸ Quảng cáo đang dừng · chi lần cuối {ads[ex.client_id].last.slice(8, 10)}/{ads[ex.client_id].last.slice(5, 7)}</div>}
            <div><div className="flex justify-between text-xs font-semibold text-slate-500"><span>{b.n ? `${b.cycle} xong ${b.done}/${b.n} việc` : `${b.cycle} chưa có việc`}</span>{b.late > 0 && <b className="text-rose-600">trễ {b.late}</b>}</div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${b.late ? "bg-amber-500" : "bg-indigo-600"}`} style={{ width: `${b.n ? (b.done / b.n) * 100 : 0}%` }} /></div></div>
            {owner && <div className="hidden flex-wrap gap-1 sm:flex">{[["Marketing", !!ex.client_id], ["Phễu sale", !!(ex.sales?.pancake?.length || ex.sales?.sheet?.url)], ["Link khách", !!ex.client_id && ex.share_on]].map(([l, ok]) => <span key={l} className={`rounded px-1.5 py-0.5 text-xs font-bold ${ok ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-300"}`}>{ok ? "✓" : "○"} {l}</span>)}</div>}
          </Link>); })}
      </div>
      <div className="flex flex-wrap gap-x-4">
        {owner && hidden > 0 && <button onClick={() => setAll(!all)} className="min-h-[44px] md:min-h-[40px] text-xs font-bold text-indigo-600">{all ? "Ẩn thương hiệu chưa có kế hoạch" : `Hiện cả ${hidden} thương hiệu chưa có kế hoạch`}</button>}
        {offN > 0 && <button onClick={() => setShowOff(!showOff)} className="min-h-[44px] md:min-h-[36px] text-xs font-bold text-slate-500 hover:text-slate-800">{showOff ? "Ẩn khách đã off" : `Xem ${offN} khách đã off`}</button>}
      </div>
    </div>
  );
}

// Thêm job mới cho 1 thương hiệu (dùng trong trang thương hiệu)

// ---------- Thông tin dự án ----------
function InfoEditor({ init, onDone }) {
  const brands = useBrandList();
  const [f, setF] = useState({ name: "", code: "", brand: "", company: "", manager: "", website: "", note: "", start_date: "", end_date: "", status: "dang_trien_khai", share_hidden: false, ...Object.fromEntries(Object.entries(init || {}).map(([k, v]) => [k, v ?? ""])) });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    if (!f.name.trim()) return setErr("Cần tên dự án");
    setBusy(true); setErr("");
    const row = { name: f.name.trim(), code: f.code.trim() || null, brand: f.brand || null, company: f.company.trim() || null, manager: f.manager.trim() || null, website: f.website.trim() || null, note: f.note.trim() || null,
      start_date: f.start_date || null, end_date: f.end_date || null, status: f.status, share_hidden: !!f.share_hidden, updated_at: new Date().toISOString() };
    const r = init?.id ? await supabase.from("office_projects").update(row).eq("id", init.id).select("id,client_id").single() : await supabase.from("office_projects").insert({ ...row, owner_id: ACCESS.ownerId, code: row.code || `DA_${Date.now().toString(36).slice(-5).toUpperCase()}` }).select("id,client_id").single();
    if (r.error) { setBusy(false); return setErr(r.error.message); }
    setBusy(false);
    onDone(r.data.id);
  };
  return (
    <div className="card space-y-2 p-4">
      <div className="grid gap-2 sm:grid-cols-[1fr_160px_200px]">
        <input value={f.name} onChange={set("name")} placeholder="Tên dự án — vd Choco Hà Giang Loop (EN)" className={input} />
        <input value={f.code} onChange={set("code")} placeholder="Mã (tự tạo nếu trống)" className={`${input} font-mono`} />
        <select value={f.status} onChange={set("status")} className={input}>{Object.entries(PSTATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        <select value={f.brand} onChange={set("brand")} className={input}><option value="">— Thương hiệu —</option>{brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}</select>
        <input value={f.company} onChange={set("company")} placeholder="Doanh nghiệp (tên công ty khách)" className={input} />
        <input value={f.manager} onChange={set("manager")} placeholder="Người phụ trách" className={input} />
      </div>
      <div className="grid gap-2 sm:grid-cols-4">
        <label className="text-xs font-bold text-slate-500">Bắt đầu<input type="date" value={f.start_date} onChange={set("start_date")} className={`${input} mt-0.5`} /></label>
        <label className="text-xs font-bold text-slate-500">Kết thúc<input type="date" value={f.end_date} onChange={set("end_date")} className={`${input} mt-0.5`} /></label>
        <label className="text-xs font-bold text-slate-500 sm:col-span-2">Website<input value={f.website} onChange={set("website")} placeholder="vd chocohagiang.com" className={`${input} mt-0.5`} /></label>
      </div>
      <label className="flex items-center gap-2 text-xs font-semibold text-slate-500"><input type="checkbox" checked={!!f.share_hidden} onChange={(e) => setF({ ...f, share_hidden: e.target.checked })} /> Ẩn dự án này khỏi link báo cáo thương hiệu gửi khách (vd dự án nội bộ)</label>
      <div className="text-xs text-slate-400">Số marketing (web, quảng cáo, page…), phễu bán hàng và link khách cài ở <b>Báo cáo thương hiệu</b> — chung cho mọi dự án của thương hiệu.</div>
      <textarea value={f.note} onChange={set("note")} rows={2} placeholder="Ghi chú hiện cho khách — vd Gói Tiêu Chuẩn" className={input} />
      {err && <div className="text-xs text-rose-600">{err}</div>}
      <div className="flex justify-end gap-2">
        <button onClick={() => onDone(null)} className={`${btn} text-slate-500 hover:bg-slate-100`}><X size={15} />Huỷ</button>
        <button disabled={busy} onClick={save} className={`${btn} bg-indigo-600 text-white disabled:opacity-50`}><Save size={15} />{busy ? "Đang lưu…" : "Lưu"}</button>
      </div>
    </div>
  );
}

// ---------- Chi tiết ----------
// Dự án thuộc 1 thương hiệu mở NGAY TRONG trang thương hiệu (tab Dự án, rà giao diện 09/11/2026) → embedded: bỏ link quay lại, bỏ tab Kết nối (thương hiệu đã có), tab không ghi lên #địa chỉ
export function ProjectDetail(p) { return <Detail {...p} />; }
function Detail({ id, embedded }) {
  const { user } = useAuth();
  const owner = ACCESS.role === "owner";
  const [d, setD] = useState(null), [tab, setTab] = useState(() => (!embedded && location.hash.slice(1)) || "lich");
  const [editInfo, setEditInfo] = useState(false), [editItem, setEditItem] = useState(null), [members, setMembers] = useState([]), [brandId, setBrandId] = useState(null);
  const load = async () => {
    const [p, c, i] = await Promise.all([
      supabase.from("office_projects").select("*").eq("id", id).maybeSingle(), supabase.from("office_project_cats").select("*").eq("project_id", id).order("sort").order("name"),
      supabase.from("office_project_items").select("*").eq("project_id", id).order("date").order("created_at")]);
    const err = p.error || c.error || i.error;
    if (err) return setD((old) => old?.project ? old : { error: err.message }); // lỗi mạng: không hiện nhầm "Không thấy dự án"
    setD({ project: p.data, cats: c.data || [], items: i.data || [] });
    if (p.data?.brand && owner) supabase.from("office_brands").select("id").eq("name", p.data.brand).maybeSingle().then(({ data }) => setBrandId(data?.id || null));
  };
  useEffect(() => { setD(null); setTab("lich"); load(); if (owner) supabase.from("office_members").select("email,name").eq("active", true).then(({ data }) => setMembers(data || [])); }, [id]);
  if (!d) return <div className="text-sm text-slate-400">Đang tải…</div>;
  if (d.error) return <div className="card p-6 text-sm text-slate-500">Chưa tải được dự án (mạng chập): {d.error} <button onClick={load} className="ml-2 font-bold text-indigo-600">Thử lại</button></div>;
  if (!d.project) return <div className="card p-6 text-sm text-slate-500">Không thấy dự án (hoặc bạn không có việc trong dự án này). <Link to="/thuong-hieu" className="text-indigo-600">← Dự án</Link></div>;
  const p = d.project;
  const myEmail = (user?.email || "").toLowerCase();
  const canEdit = (i) => owner || (i.assignee_kind === "member" && (i.assignee || "").toLowerCase() === myEmail);
  const onItem = async (i, patch) => {
    const row = { ...patch, ...(patch.status === "hoan_thanh" ? { done_at: new Date().toISOString() } : {}), updated_by: owner ? "sếp" : ACCESS.name, updated_at: new Date().toISOString() };
    setD((x) => ({ ...x, items: x.items.map((y) => (y.id === i.id ? { ...y, ...row } : y)) }));
    const { error } = await supabase.from("office_project_items").update(row).eq("id", i.id);
    if (error) { toast(error.message, "err"); load(); }
  };
  if (!embedded && brandId) return <Navigate to={`/thuong-hieu/${brandId}?p=${id}#du-an`} replace />; // link cũ /du-an/<id> → mở trong trang thương hiệu
  const go = (k) => { setTab(k); if (!embedded) history.replaceState(null, "", `#${k}`); };
  const tabs = [["lich", "Lịch công việc"], owner && ["hang-muc", "Hạng mục & chỉ tiêu"], owner && brandId && !embedded && ["ket-noi", "Kết nối"], owner && ["tai-nguyen", "Tài nguyên"]].filter(Boolean);
  return (
    <div className="w-full space-y-4">
      {!embedded && <Link to={brandId ? `/thuong-hieu/${brandId}` : "/thuong-hieu"} className="relative inline-flex items-center gap-1 text-sm font-bold text-slate-500 before:absolute before:-inset-y-2 before:content-[''] hover:text-indigo-600"><ArrowLeft size={15} />{p.brand || "Dự án"}</Link>}
      {editInfo ? <InfoEditor init={p} onDone={() => { setEditInfo(false); load(); }} /> :
        <ProjectHeader project={p} extra={owner && <span className="ml-auto flex gap-1">{brandId && !embedded && <Link to={`/thuong-hieu/${brandId}/bao-cao`} className="flex min-h-[44px] md:min-h-[36px] items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-700"><BarChart3 size={13} />Báo cáo thương hiệu</Link>}<button onClick={() => setEditInfo(true)} className="flex min-h-[44px] md:min-h-[36px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100"><Pencil size={13} />Sửa thông tin</button></span>} />}
      <CatProgress cats={d.cats} items={d.items} />
      <ScrollRow active={tab} className="gap-1" fade="from-[#edf3f5] via-[#edf3f5]/80">
        {tabs.map(([k, l]) => <button key={k} data-active={tab === k} onClick={() => go(k)} className={`min-h-[44px] md:min-h-[40px] shrink-0 whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-bold ${tab === k ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}>{l}</button>)}
      </ScrollRow>
      {tab === "lich" && <>
        {owner && <ItemTools project={p} cats={d.cats} members={members} onDone={load} />}
        {editItem && <ItemEditor project={p} cats={d.cats} members={members} init={editItem} full={owner} onDone={() => { setEditItem(null); load(); }} />}
        <ItemTable project={p} cats={d.cats} items={d.items} canEdit={canEdit} onItem={onItem} onEdit={setEditItem} />
      </>}
      {tab === "hang-muc" && owner && <CatsEditor project={p} cats={d.cats} items={d.items} onDone={load} />}
      {tab === "ket-noi" && owner && brandId && <JobConnections brandId={brandId} category={p.category} name={p.name} />}
      {tab === "tai-nguyen" && owner && <Internal project={p} />}
    </div>
  );
}

// Người làm: NV AI · nhân viên thật (thành viên văn phòng, đăng nhập được để cập nhật) · tên tự do
function AssigneeSelect({ value, onChange, members }) {
  const v = value.kind === "name" ? `name:` : `${value.kind}:${value.id || ""}`;
  return (
    <div className="flex gap-1">
      <select value={v} onChange={(e) => { const [k, ...r] = e.target.value.split(":"); const id = r.join(":"); onChange(k === "name" ? { kind: "name", id: value.kind === "name" ? value.id : "", name: value.kind === "name" ? value.name : "" } : { kind: k, id, name: k === "agent" ? AGENTS.find((a) => a.id === id)?.name : members.find((m) => m.email === id)?.name || id.split("@")[0] }); }} className={input}>
        <option value="name:">— Người làm (gõ tên) —</option>
        <optgroup label="Nhân viên AI">{AGENTS.map((a) => <option key={a.id} value={`agent:${a.id}`}>{a.name}</option>)}</optgroup>
        {members.some((m) => m.kind === "staff") && <optgroup label="Nhân viên dự án">{members.filter((m) => m.kind === "staff").map((m) => <option key={m.email} value={`staff:${m.email}`}>{m.name || m.email}</option>)}</optgroup>}
        {members.some((m) => m.kind !== "staff") && <optgroup label="Thành viên văn phòng (có tài khoản)">{members.filter((m) => m.kind !== "staff").map((m) => <option key={m.email} value={`member:${m.email}`}>{m.name || m.email}</option>)}</optgroup>}
      </select>
      {value.kind === "name" && <input value={value.name || ""} onChange={(e) => onChange({ kind: "name", id: e.target.value, name: e.target.value })} placeholder="Tên người làm" className={input} />}
    </div>
  );
}

export function ItemEditor({ project, cats, members, init, full, onDone }) {
  const [f, setF] = useState({ date: init?.date || todayVN(), cat_id: init?.cat_id || cats[0]?.id || "", title: init?.title || "", content_type: init?.content_type || "", platform: init?.platform || "", keyword: init?.keyword || "",
    who: { kind: init?.assignee_kind || "name", id: init?.assignee || "", name: init?.assignee_name || "" }, status: init?.status || "chua_lam", link: init?.link || "", note: init?.note || "" });
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async () => {
    setBusy(true); setErr("");
    const base = { status: f.status, link: f.link.trim() || null, note: f.note.trim() || null, updated_by: full ? "sếp" : ACCESS.name, updated_at: new Date().toISOString(), ...(f.status === "hoan_thanh" && init?.status !== "hoan_thanh" ? { done_at: new Date().toISOString() } : {}) };
    const row = full ? { ...base, date: f.date || null, cat_id: f.cat_id || null, title: f.title.trim() || null, content_type: f.content_type.trim() || null, platform: f.platform.trim() || null, keyword: f.keyword.trim() || null,
      assignee_kind: f.who.kind, assignee: f.who.id || null, assignee_name: f.who.name || null } : base;
    const r = init?.id ? await supabase.from("office_project_items").update(row).eq("id", init.id) : await supabase.from("office_project_items").insert({ ...row, owner_id: ACCESS.ownerId, project_id: project.id });
    setBusy(false);
    if (r.error) return setErr(r.error.message);
    onDone();
  };
  const del = async () => { if (!(await ask("Xoá việc này khỏi lịch?", { danger: true, ok: "Xoá" }))) return; await supabase.from("office_project_items").delete().eq("id", init.id); onDone(); };
  return (
    <div className="card space-y-2 border-2 border-indigo-100 p-4">
      {full && <>
        <div className="grid gap-2 sm:grid-cols-[150px_1fr_2fr]">
          <input type="date" value={f.date} onChange={set("date")} className={input} />
          <select value={f.cat_id} onChange={set("cat_id")} className={input}><option value="">— Hạng mục —</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <input value={f.title} onChange={set("title")} placeholder="Tiêu đề nội dung" className={input} />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <input value={f.content_type} onChange={set("content_type")} list="pj-types" placeholder="Loại nội dung (Video, Blog…)" className={input} />
          <input value={f.platform} onChange={set("platform")} list="pj-platforms" placeholder="Nền tảng (Facebook, TikTok…)" className={input} />
          <input value={f.keyword} onChange={set("keyword")} placeholder="Từ khoá" className={input} />
        </div>
        <datalist id="pj-types">{["Video", "Bài đăng mạng xã hội", "Blog", "Hình ảnh", "Quảng cáo", "Báo cáo"].map((x) => <option key={x} value={x} />)}</datalist>
        <datalist id="pj-platforms">{["Facebook", "Instagram", "TikTok", "Youtube", "WEBSITE", "Zalo", "CAPCUT", "Google Ads", "Khác"].map((x) => <option key={x} value={x} />)}</datalist>
        <AssigneeSelect value={f.who} onChange={(who) => setF({ ...f, who })} members={members} />
        {f.who.kind === "agent" && <div className="text-xs text-indigo-600">🤖 Tới ngày, hệ thống tự giao việc này cho {f.who.name} trên bảng việc; xong tự chuyển Hoàn thành kèm link.</div>}
      </>}
      <div className="grid gap-2 sm:grid-cols-[170px_1fr]">
        <select value={f.status} onChange={set("status")} className={input}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <input value={f.link} onChange={set("link")} placeholder="Link sản phẩm / bài đã đăng (khách bấm xem được)" className={input} />
      </div>
      <textarea value={f.note} onChange={set("note")} rows={2} placeholder="Ghi chú (khách cũng thấy)" className={input} />
      {err && <div className="text-xs text-rose-600">{err}</div>}
      <div className="flex gap-2">
        {full && init?.id && <button onClick={del} className={`${btn} text-rose-600 hover:bg-rose-50`}><Trash2 size={15} />Xoá</button>}
        <button onClick={onDone} className={`${btn} ml-auto text-slate-500 hover:bg-slate-100`}><X size={15} />Huỷ</button>
        <button disabled={busy} onClick={save} className={`${btn} bg-indigo-600 text-white disabled:opacity-50`}><Save size={15} />{busy ? "Đang lưu…" : "Lưu"}</button>
      </div>
    </div>
  );
}

// Thêm việc · Dán lịch từ Google Sheet / Excel
const COLS = [["date", /^(ngay|date)/], ["cat", /(nhiem vu|hang muc|cong viec|task)/], ["title", /(tieu de|noi dung|title)/], ["content_type", /^(loai)/], ["platform", /(nen tang|kenh|platform)/],
  ["keyword", /(tu khoa|keyword)/], ["who", /(nguoi|phu trach|thuc hien|assignee)/], ["status", /(trang thai|status)/], ["note", /(ghi chu|note)/], ["link", /(link|url)/]];
const ST_IN = (s) => { const n = normVi(s); return /hoan thanh|xong|done/.test(n) ? "hoan_thanh" : /dang/.test(n) ? "dang_lam" : /duyet/.test(n) ? "cho_duyet" : /huy/.test(n) ? "huy" : "chua_lam"; };
const DATE_IN = (s) => { const m = String(s || "").match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; const i = String(s || "").match(/\d{4}-\d{2}-\d{2}/); return i ? i[0] : null; }; // eslint-disable-line no-useless-escape
// Tách bảng dán từ Google Sheet / Excel (tab) hoặc CSV (phẩy) đúng chuẩn: ô trong ngoặc kép giữ nguyên dấu phẩy, dấu tab,
// cả XUỐNG DÒNG trong ô ("Ghi chú\nnhiều dòng") — không bị tách thành dòng mới / cột lệch
function parseTable(text) {
  const first = text.split(/\r?\n/).find((l) => l.trim()) || "";
  const sep = first.includes("\t") ? "\t" : ",";
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; continue; }
    if (ch === '"' && cur === "") q = true;
    else if (ch === sep) { row.push(cur); cur = ""; }
    else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cur); cur = ""; if (row.some((c) => c.trim())) rows.push(row); row = []; }
    else cur += ch;
  }
  row.push(cur); if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}
function ItemTools({ project, cats, members, onDone }) {
  const [mode, setMode] = useState(null), [text, setText] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const parsed = useMemo(() => {
    const table = parseTable(text);
    if (table.length < 2) return null;
    const head = table[0].map(normVi);
    const idx = Object.fromEntries(COLS.map(([k, rx]) => [k, head.findIndex((h) => rx.test(h))]).filter(([, i]) => i >= 0));
    const rows = table.slice(1).map((r) => { const c = r.map((x) => x.trim()); const g = (k) => (idx[k] != null ? c[idx[k]] || "" : ""); return { date: DATE_IN(g("date")), cat: g("cat"), title: g("title"), content_type: g("content_type"), platform: g("platform"), keyword: g("keyword") === "-" ? "" : g("keyword"), who: g("who"), status: ST_IN(g("status")), note: g("note") === "-" ? "" : g("note"), link: g("link") }; })
      .filter((r) => r.title || r.cat);
    return { idx, rows };
  }, [text]);
  const doImport = async () => {
    if (!parsed?.rows.length) return;
    setBusy(true); setMsg("");
    const catMap = new Map(cats.map((c) => [normVi(c.name), c.id]));
    const errs = [];
    for (const name of [...new Set(parsed.rows.map((r) => r.cat).filter(Boolean))]) {
      if (catMap.has(normVi(name))) continue;
      const { data, error } = await supabase.from("office_project_cats").insert({ owner_id: ACCESS.ownerId, project_id: project.id, name, target: parsed.rows.filter((r) => normVi(r.cat) === normVi(name)).length, sort: catMap.size }).select("id").single();
      if (data) catMap.set(normVi(name), data.id); else errs.push(`hạng mục "${name}": ${error?.message || "không tạo được"}`);
    }
    const whoOf = (w) => { const a = AGENTS.find((x) => normVi(x.name) === normVi(w) || x.id === w); if (a) return { assignee_kind: "agent", assignee: a.id, assignee_name: a.name };
      const m = members.find((x) => normVi(x.name) === normVi(w) || x.email === w); if (m) return { assignee_kind: "member", assignee: m.email, assignee_name: m.name || m.email }; return { assignee_kind: "name", assignee: w || null, assignee_name: w || null }; };
    const rows = parsed.rows.map((r) => ({ owner_id: ACCESS.ownerId, project_id: project.id, cat_id: catMap.get(normVi(r.cat)) || null, date: r.date, title: r.title || null, content_type: r.content_type || null, platform: r.platform || null,
      keyword: r.keyword || null, ...whoOf(r.who), status: r.status, note: r.note || null, link: /^https?:/.test(r.link) ? r.link : null, ...(r.status === "hoan_thanh" ? { done_at: new Date().toISOString() } : {}), updated_by: "nhập từ sheet" }));
    let n = 0;
    for (let i = 0; i < rows.length; i += 200) { const { error } = await supabase.from("office_project_items").insert(rows.slice(i, i + 200)); if (error) { errs.push(error.message); break; } n += rows.slice(i, i + 200).length; }
    setBusy(false);
    // Lỗi thì báo rõ (trước đây bị đè bằng "Đã nhập ✓"), chỉ xoá ô dán khi nhập đủ
    setMsg(errs.length ? `⚠️ Nhập được ${n}/${rows.length} việc — lỗi: ${errs.join(" · ").slice(0, 200)}` : `Đã nhập ${n} việc ✓`);
    if (!errs.length) setText("");
    onDone();
  };
  return (
    <div className="flex flex-wrap items-start gap-2">
      {mode !== "add" && <button onClick={() => setMode("add")} className={`${btn} bg-indigo-600 text-white`}><Plus size={15} />Thêm việc</button>}
      {mode !== "paste" && <button onClick={() => setMode("paste")} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200`}><ClipboardPaste size={15} />Dán lịch từ Google Sheet</button>}
      {msg && <span className={`self-center text-xs font-semibold ${msg.startsWith("⚠️") ? "text-rose-600" : "text-emerald-600"}`}>{msg}</span>}
      {mode === "add" && <div className="w-full"><ItemEditor project={project} cats={cats} members={members} full onDone={() => { setMode(null); onDone(); }} /></div>}
      {mode === "paste" && (
        <div className="card w-full space-y-2 p-4">
          <div className="text-sm text-slate-600">Bôi đen bảng lịch trong Google Sheet / Excel (gồm cả dòng tiêu đề) → Ctrl+C → dán vào ô dưới. Nhận các cột: <b>Ngày, Nhiệm vụ (hạng mục), Tiêu đề, Loại nội dung, Nền tảng, Từ khoá, Người thực hiện, Trạng thái, Ghi chú, Link</b>. Hạng mục chưa có tự tạo (chỉ tiêu = số việc). Người thực hiện trùng tên NV AI / nhân viên có tài khoản thì tự gắn.</div>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} placeholder="Dán vào đây…" className={`${input} font-mono text-xs`} />
          {parsed && <div className="text-xs text-slate-500">Nhận được <b>{parsed.rows.length}</b> việc · cột: {Object.keys(parsed.idx).join(", ") || "không nhận ra tiêu đề cột"}{parsed.rows.some((r) => !r.date) ? " · ⚠️ có dòng không đọc được ngày" : ""}</div>}
          <div className="flex justify-end gap-2">
            <button onClick={() => setMode(null)} className={`${btn} text-slate-500 hover:bg-slate-100`}><X size={15} />Huỷ</button>
            <button disabled={busy || !parsed?.rows.length} onClick={doImport} className={`${btn} bg-indigo-600 text-white disabled:opacity-40`}>{busy ? "Đang nhập…" : `Nhập ${parsed?.rows.length || 0} việc`}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function CatsEditor({ project, cats, items, onDone }) {
  const [rows, setRows] = useState(cats.map((c) => ({ ...c })));
  const [name, setName] = useState(""), [target, setTarget] = useState("");
  useEffect(() => setRows(cats.map((c) => ({ ...c }))), [cats]);
  const save = async (c) => { const { error } = await supabase.from("office_project_cats").update({ name: c.name, target: +c.target || 0, sort: +c.sort || 0 }).eq("id", c.id); if (error) return toast(`Không lưu được: ${error.message}`, "err"); toast("Đã lưu ✓"); onDone(); };
  const add = async () => { if (!name.trim()) return; const { error } = await supabase.from("office_project_cats").insert({ owner_id: ACCESS.ownerId, project_id: project.id, name: name.trim(), target: +target || 0, sort: cats.length }); if (error) return toast(`Không thêm được: ${error.message}`, "err"); setName(""); setTarget(""); onDone(); };
  const del = async (c) => { if (!(await ask(`Xoá hạng mục "${c.name}"? Việc thuộc hạng mục này vẫn giữ (không còn hạng mục).`, { danger: true, ok: "Xoá" }))) return; await supabase.from("office_project_cats").delete().eq("id", c.id); onDone(); };
  return (
    <div className="card space-y-2 p-4">
      <div className="text-sm text-slate-500">Hạng mục = loại việc của dự án + <b>chỉ tiêu cả dự án</b> (vd Edit Short Video: 36). Tiến độ = số việc Hoàn thành / chỉ tiêu.</div>
      {rows.map((c, k) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2">
          {/* bỏ w-full của `input`: thiếu thì mỗi ô chiếm cả hàng, 18 hạng mục dài 3 màn PC */}
          <input value={c.name} onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)))} className={`${input.replace("w-full ", "")} min-w-0 flex-1 basis-48`} aria-label="Tên hạng mục" />
          <input type="number" value={c.target} onChange={(e) => setRows(rows.map((x, j) => (j === k ? { ...x, target: e.target.value } : x)))} className={`${input.replace("w-full ", "")} w-36`} title="Chỉ tiêu" aria-label="Chỉ tiêu" />
          <span className="w-28 text-xs text-slate-400">đã lên lịch {items.filter((i) => i.cat_id === c.id && i.status !== "huy").length}</span>
          <button onClick={() => save(c)} className="min-h-[44px] md:min-h-[36px] rounded-lg bg-indigo-50 px-3 py-1.5 text-xs font-bold text-indigo-700">Lưu</button>
          <button onClick={() => del(c)} aria-label="Xoá hạng mục" title="Xoá hạng mục" className="flex min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] items-center justify-center rounded-lg text-slate-400 hover:text-rose-600"><Trash2 size={14} /></button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Hạng mục mới — vd Đăng bài TikTok" aria-label="Tên hạng mục mới" className={`${input} flex-1`} />
        <input type="number" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="Chỉ tiêu" aria-label="Chỉ tiêu hạng mục mới" className={`${input} w-28`} />
        <button onClick={add} className={`${btn} bg-indigo-600 text-white hover:bg-indigo-700`}><Plus size={15} />Thêm</button>
      </div>
    </div>
  );
}

// Tài nguyên (link Sheet / web / fanpage…) đồng bộ từ Quang Workspace — KHÔNG có số tiền / phí dịch vụ (sếp chốt 07/10/2026)
const TYPE_ICON = { sheet: "📊", doc: "📄", web: "🌐", facebook: "📘", youtube: "▶️", drive: "📁", figma: "🎨", canva: "🎨" };
function Internal({ project }) {
  const [res, setRes] = useState(null);
  useEffect(() => {
    const ors = [project.brand && `brand.eq."${project.brand}"`, project.qws_id && `qws_project_id.eq.${project.qws_id}`].filter(Boolean);
    if (!ors.length) return setRes([]);
    supabase.from("office_resources").select("*").or(ors.join(",")).order("type").then(({ data }) => setRes(data || []));
  }, [project.id]);
  return (
    <div className="space-y-3">
      <div className="text-xs text-slate-400">Chỉ anh thấy mục này (không hiện ở link khách).{project.qws_id ? " Đồng bộ từ Quang Workspace 30 phút/lần — sửa tài nguyên ở Quang Workspace." : ""}</div>
      <div className="card p-4">
        <div className="mb-2 text-sm font-extrabold text-slate-700">Tài nguyên {project.brand && <span className="text-xs font-bold text-slate-400">· {project.brand}</span>}</div>
        {res === null ? <div className="text-sm text-slate-400">Đang tải…</div> : !res.length ? <div className="text-sm text-slate-400">Chưa có tài nguyên (thêm ở Quang Workspace → Tài nguyên).</div> :
          <div className="grid gap-1.5 sm:grid-cols-2">{res.map((r) => (
            <a key={r.qws_id} href={r.url || "#"} target="_blank" rel="noreferrer" className="flex items-start gap-2 rounded-xl border border-slate-100 px-3 py-2 hover:border-indigo-200">
              <span className="text-lg leading-none">{TYPE_ICON[r.type] || "🔗"}</span>
              <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-700">{r.title || r.url}</span><span className="block break-all text-xs text-slate-400 md:truncate md:break-normal">{[r.type, r.username && `tài khoản: ${r.username}`, r.note].filter(Boolean).join(" · ")}</span></span>
            </a>))}</div>}
      </div>
    </div>
  );
}
