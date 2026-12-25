import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ListChecks, ArrowLeft, FileSpreadsheet, BarChart3, FolderKanban, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { cycleDayOf } from "../lib/kpi.js";
import { todayVN } from "../lib/dates.js";
import { loadChecklists, brandStats } from "../lib/checklists.js";
import { useBrandFocus, setBrandFocus } from "../lib/brands.js";
import DailyChecklist from "../components/DailyChecklist.jsx";
import StaffPerf from "../components/StaffPerf.jsx";
import StaffTab from "../components/StaffTab.jsx";
import { PageHeader, Skeleton } from "../components/ui.jsx";
import { toast } from "../components/dialog.jsx";

// CHECKLIST CÔNG VIỆC MỌI DỰ ÁN (sếp yêu cầu 15/10/2026 — trước nằm sâu trong Dự án → thương hiệu → Kế hoạch):
// tổng quan tiến độ tháng từng dự án → bấm vào 1 dự án = checklist theo ngày × nền tảng: tick xong, dán link, giao người làm.
// Tick ở đây = tick trên tab "✅ Checklist tiến độ" của Google Sheet (máy đồng bộ 1 giờ / lần) + hiện trên link báo cáo khách.
export default function Checklist() {
  const [data, setData] = useState(null), [err, setErr] = useState("");
  const focus = useBrandFocus(); // bộ lọc thương hiệu chung
  const [sel, setSel] = useState(() => new URLSearchParams(location.search).get("b"));
  // Tiến độ & đội ngũ (rà giao diện 09/11/2026): gộp Checklist + Nhân sự. ?tab=nguoi | quyen (link cũ /nhan-su chuyển về đây)
  const [view, setViewS] = useState(() => ({ nguoi: "nhan-vien", quyen: "quyen" })[new URLSearchParams(location.search).get("tab")] || "du-an");
  const setView = (k) => { setViewS(k); history.replaceState(null, "", k === "du-an" ? location.pathname : `?tab=${k === "quyen" ? "quyen" : "nguoi"}`); };
  const today = todayVN();
  const load = async () => { try { setErr(""); setData(await loadChecklists()); } catch (e) { setErr(e.message || String(e)); } };
  useEffect(() => { load(); }, []);
  const open = (id) => { setSel(id); history.replaceState(null, "", id ? `?b=${id}` : location.pathname); window.scrollTo({ top: 0 }); };
  const catsOf = useMemo(() => { const m = {}; for (const c of data?.cats || []) (m[c.project_id] ||= []).push(c); return m; }, [data]);
  const itemsOf = useMemo(() => { const m = {}; for (const i of data?.items || []) (m[i.project_id] ||= []).push(i); return m; }, [data]);

  if (err) return <div className="card p-6 text-sm text-slate-500">Chưa tải được checklist: {err} <button onClick={load} className="ml-2 font-bold text-indigo-600">Thử lại</button></div>;
  if (!data) return <Skeleton rows={4} />;
  const brand = sel && data.brands.find((b) => b.id === sel);
  if (brand) return <BrandChecklist brand={brand} cats={catsOf[brand.plan] || []} items={itemsOf[brand.plan] || []} staff={data.staff} onBack={() => open(null)} onPerms={() => { open(null); setView("quyen"); }}
    onChange={(id, row) => setData((d) => ({ ...d, items: d.items.map((x) => (x.id === id ? { ...x, ...row } : x)) }))} reload={load} />;

  const rows = data.brands.filter((b) => !focus || b.id === focus.id).map((b) => ({ b, st: brandStats(b, itemsOf[b.plan] || [], today), un: (itemsOf[b.plan] || []).filter((i) => !i.assignee && i.assignee_kind !== "auto" && i.status !== "hoan_thanh" && i.date >= today).length }));
  // Chưa có nhân viên thật nào → ẩn tab "Theo người" / "Phân quyền" (trống), chỉ hiện nút thêm người đầu tiên (rà UX 10/11/2026)
  const hasStaff = (data.staff || []).some((x) => x.active);
  const tabs = [["du-an", "Theo dự án"], ...(hasStaff || view === "nhan-vien" ? [["nhan-vien", "Theo người"]] : []), ...(ACCESS.role === "owner" && (hasStaff || view === "quyen") ? [["quyen", "Phân quyền"]] : [])];
  const live = rows.filter((r) => r.st.total > 0), empty = rows.filter((r) => !r.st.total);
  const T = live.reduce((a, r) => ({ total: a.total + r.st.total, done: a.done + r.st.done, late: a.late + r.st.late, today: a.today + r.st.today, todayDone: a.todayDone + r.st.todayDone }), { total: 0, done: 0, late: 0, today: 0, todayDone: 0 });
  return (
    <div className="space-y-4">
      <PageHeader icon={ListChecks} title="Tiến độ & đội ngũ" desc="Tiến độ tháng của từng dự án: nhân viên tick xong việc (trên web hoặc Google Sheet), máy tự đếm bài đăng, số này hiện thẳng trên link báo cáo khách. Có nhân viên thật thì hiện thêm tab Theo người và Phân quyền (thêm người bằng email, cho Xem / Sửa từng dự án)."
        actions={view !== "quyen" && <button onClick={load} title="Tải lại" aria-label="Tải lại" className="grid h-11 w-11 place-items-center rounded-xl text-slate-500 hover:bg-white md:h-10 md:w-10"><RefreshCw size={16} /></button>}>
        {tabs.length > 1 && <div className="no-scrollbar flex w-full gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:w-fit">{tabs.map(([k, l]) =>
          <button key={k} onClick={() => setView(k)} aria-pressed={view === k} className={`min-h-[44px] flex-1 shrink-0 whitespace-nowrap rounded-lg px-3.5 text-[13px] font-bold sm:flex-none md:min-h-[40px] ${view === k ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500"}`}>{l}</button>)}</div>}
        {!hasStaff && view === "du-an" && ACCESS.role === "owner" && <button onClick={() => setView("quyen")} className="min-h-[44px] shrink-0 rounded-xl px-3 text-[13px] font-bold text-indigo-600 ring-1 ring-indigo-100 hover:bg-indigo-50 md:min-h-[40px]">+ Thêm nhân viên thật</button>}
      </PageHeader>
      {view !== "quyen" && focus && <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-[13px] text-indigo-800"><span className="min-w-0 flex-1">Đang xem riêng <b>{focus.name}</b>.</span><button onClick={() => setBrandFocus("")} className="min-h-[36px] rounded-lg px-2 font-bold underline">Xem tất cả</button></div>}
      {view === "quyen" ? <StaffTab /> : <>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">{[["Việc tháng này", `${T.done}/${T.total}`, "xong", "text-slate-900"], ["Hôm nay", `${T.todayDone}/${T.today}`, "xong", "text-indigo-700"], ["Trễ hạn", T.late, "việc", T.late ? "text-rose-600" : "text-slate-400"], ["Dự án có checklist", live.length, `/ ${rows.length}`, "text-slate-900"]].map(([l, v, u, c]) => (
        <div key={l} className="card p-3"><div className="text-xs font-bold uppercase tracking-wide text-slate-400">{l}</div><div className={`mt-0.5 text-xl font-extrabold tabular-nums ${c}`}>{v} <span className="text-[12px] font-semibold text-slate-400">{u}</span></div></div>))}</div>

      {view === "nhan-vien" ? <StaffPerf data={data} onOpen={open} /> : <>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-3">{live.map(({ b, st, un }) => { const pct = st.total ? Math.round((st.done / st.total) * 100) : 0, exp = st.M.cur ? Math.round((st.M.elapsed / st.M.days) * 100) : 100;
          return (
            <button key={b.id} onClick={() => open(b.id)} className="card group p-4 text-left transition hover:ring-2 hover:ring-indigo-200">
              <div className="flex items-baseline gap-2"><span className="min-w-0 flex-1 truncate text-[15px] font-extrabold text-slate-800 group-hover:text-indigo-700">{b.name}</span><span className="shrink-0 text-xs font-semibold text-slate-400">{st.M.label}</span></div>
              <div className="mt-2 flex items-baseline justify-between text-[13px]"><span><b className="text-lg tabular-nums text-slate-900">{st.done}</b><span className="text-slate-500">/{st.total} việc xong</span></span><span className={`font-bold ${pct >= exp ? "text-emerald-600" : "text-amber-600"}`}>{pct}%</span></div>
              {/* vạch dọc = mức nên đạt tới hôm nay theo số ngày đã qua của tháng */}
              <div className="relative mt-1 h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${pct >= exp ? "bg-emerald-500" : "bg-indigo-600"}`} style={{ width: `${pct}%` }} />{st.M.cur && <span className="absolute -top-0.5 h-3 w-0.5 rounded bg-slate-400" style={{ left: `${exp}%` }} title={`Nên đạt ~${exp}% tới hôm nay`} />}</div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-500">
                <span>Hôm nay <b className="text-slate-700">{st.todayDone}/{st.today}</b></span>
                {st.late > 0 ? <b className="text-rose-600">{st.late} trễ hạn</b> : <span className="text-emerald-600">không trễ</span>}
                {un > 0 && <span className="text-amber-700">{un} việc chưa giao ai</span>}
              </div>
            </button>); })}</div>
        {!live.length && <div className="card p-6 text-center text-sm text-slate-500">Chưa dự án nào có checklist tháng này. Vào <Link to="/thuong-hieu" className="font-bold text-indigo-600">Dự án</Link> → thương hiệu → đặt chỉ tiêu theo kênh (hoặc nối Sheet kế hoạch) để máy tạo checklist.</div>}
        {empty.length > 0 && <div className="text-[12px] text-slate-500"><div>Chưa có checklist <span className="text-slate-400">— bấm để đặt chỉ tiêu</span></div><div className="flex flex-wrap gap-x-2">{empty.map(({ b }) => <Link key={b.id} to={`/thuong-hieu/${b.id}`} className="inline-flex min-h-[44px] min-w-[44px] items-center pr-2 font-semibold text-slate-600 hover:text-indigo-600 md:min-h-[36px] md:min-w-0">{b.name}</Link>)}</div></div>}
      </>}
      </>}
    </div>
  );
}

function BrandChecklist({ brand, cats, items, staff, onBack, onChange, reload, onPerms }) {
  const owner = ACCESS.role === "owner";
  const team = staff.filter((s) => s.active && s.brands.includes(brand.id));
  const viewers = staff.filter((s) => s.active && (s.view_brands || []).includes(brand.id) && !s.brands.includes(brand.id));
  const save = async (i, patch) => {
    const row = { ...patch, updated_by: owner ? "sếp" : ACCESS.name, updated_at: new Date().toISOString() };
    onChange(i.id, row);
    const { error } = await supabase.from("office_project_items").update(row).eq("id", i.id);
    if (error) { toast(error.message, "err"); reload(); }
  };
  return (
    <div className="space-y-3">
      <button onClick={onBack} className="inline-flex min-h-[44px] items-center gap-1 text-sm font-bold text-slate-500 hover:text-indigo-600 md:min-h-[36px]"><ArrowLeft size={15} />Tất cả dự án</button>
      <div className="card flex flex-wrap items-center gap-2 p-4">
        <div className="min-w-0 flex-[1_1_220px]"><h1 className="truncate text-xl font-extrabold text-slate-900">{brand.name}</h1>
          <div className="mt-0.5 text-[12px] text-slate-500">{team.length ? <>Người làm: <b className="text-slate-700">{team.map((s) => s.name).join(", ")}</b></> : <span className="text-amber-700">Chưa giao nhân viên nào quyền Sửa</span>}{viewers.length > 0 && <> · Xem: {viewers.map((s) => s.name).join(", ")}</>}</div></div>
        {brand.work_sheet?.url && <a href={brand.work_sheet.url} target="_blank" rel="noreferrer" className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-bold text-emerald-700 ring-1 ring-slate-200"><FileSpreadsheet size={15} />Google Sheet</a>}
        <Link to={`/thuong-hieu/${brand.id}`} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-bold text-slate-700 ring-1 ring-slate-200"><FolderKanban size={15} />Chỉ tiêu & kế hoạch</Link>
        {owner && <Link to={`/thuong-hieu/${brand.id}/bao-cao#tien-do`} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-[13px] font-bold text-white"><BarChart3 size={15} />Báo cáo khách</Link>}
      </div>
      {owner && !team.length && <div className="rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900">Muốn nhân viên tự tick việc: vào <button onClick={onPerms} className="-my-3 inline-block py-3 font-bold underline">Phân quyền</button> → thêm email nhân viên → đặt quyền <b>Sửa</b> cho dự án {brand.name}.</div>}
      <DailyChecklist key={`${brand.id}:${cycleDayOf(brand)}`} cycleDay={cycleDayOf(brand)} items={items} cats={cats} mode={owner ? "owner" : "view"} staff={owner ? team : []}
        onToggle={(i, done, link) => save(i, { status: done ? "hoan_thanh" : "chua_lam", done_at: done ? i.done_at || new Date().toISOString() : null, ...(link ? { link } : {}) })}
        onAssign={owner ? (i, st) => save(i, st ? { assignee_kind: "staff", assignee: st.email.toLowerCase(), assignee_name: st.name } : { assignee_kind: i.assignee_kind === "staff" ? "name" : i.assignee_kind, assignee: null, assignee_name: null }) : undefined} />
    </div>
  );
}
