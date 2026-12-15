import { useEffect, useState } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import { ArrowLeft, BarChart3, Users, LineChart, Plus, Trash2, ExternalLink, ListChecks, Library, Briefcase, Plug, Target, FolderOpen, Send } from "lucide-react";
import { supabase, pageAll } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { BASE } from "../lib/base.js";
import Brands from "../components/Brands.jsx";
import { JobConnections } from "../components/BrandConnections.jsx";
import BusinessProfile from "../components/BusinessProfile.jsx";
import ReportSettings from "../components/ReportSettings.jsx";
import ChannelPlan from "../components/ChannelPlan.jsx";
import DailyChecklist from "../components/DailyChecklist.jsx";
import { ClientInfoEditor } from "../components/ClientInfo.jsx";
import WorkSheetBox from "../components/WorkSheetBox.jsx";
import PlanImport from "../components/PlanImport.jsx";
import { templateCats } from "../lib/kpi.js";
import { todayVN } from "../components/ProjectView.jsx";
import { chOf, cycleDayOf } from "../lib/kpi.js";
import { ensurePlan } from "../lib/brands.js";
import { ItemEditor, ProjectDetail } from "./Projects.jsx";
import { ask, toast } from "../components/dialog.jsx";

// TRANG THƯƠNG HIỆU (Dự án → bấm 1 thương hiệu): KẾ HOẠCH & CHỈ TIÊU THEO KÊNH (không hiện job) + tài nguyên & bộ nhận diện chung 1 chỗ
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
// Tab ↔ #địa chỉ để link thẳng tới 1 tab (link cũ #ket-noi, #ho-so, #tai-nguyen vẫn đúng)
const TAB_HASH = { daily: "#checklist", proj: "#du-an", conn: "#ket-noi", client: "#bao-cao-khach", profile: "#ho-so", res: "#tai-nguyen" };
const HASH_TAB = Object.fromEntries(Object.entries(TAB_HASH).map(([k, h]) => [h, k]));
const TYPE_ICON = { sheet: "📊", doc: "📄", web: "🌐", facebook: "📘", youtube: "▶️", drive: "📁", figma: "🎨", canva: "🎨", khac: "🔗" };

export default function BrandHub() {
  const { brandId } = useParams(), loc = useLocation();
  const owner = ACCESS.role === "owner";
  const [projs, setProjs] = useState([]), [d, setD] = useState(null), [tab, setTab] = useState(() => HASH_TAB[location.hash] || "work"), [members, setMembers] = useState([]), [staff, setStaff] = useState([]), [logo, setLogo] = useState(null), [projSel, setProjSel] = useState(() => new URLSearchParams(location.search).get("p"));
  const load = async () => {
    const { data: b, error: be } = await supabase.from("office_brands").select("id,name,client_id,share_on,sales,contact,client_info,work_sheet,report_opts,qws_customer_id").eq("id", brandId).maybeSingle();
    if (be) return setD((old) => (old?.brand ? old : { netErr: be.message })); // lỗi mạng ≠ không có thương hiệu
    if (!b) return setD({ none: true });
    const plan = await ensurePlan(b);
    const since = new Date(Date.now() - 400 * 86400_000).toISOString().slice(0, 10);
    const [c, i, s, src, met] = await Promise.all([
      plan ? supabase.from("office_project_cats").select("*").eq("project_id", plan.id).order("sort").order("name") : { data: [] },
      plan ? pageAll(() => supabase.from("office_project_items").select("*").eq("project_id", plan.id).gte("date", since).order("date").order("id")) : { data: [] }, // đọc đủ trang, không mất dòng mới nhất
      pageAll(() => supabase.from("office_brand_sales").select("date,m").eq("brand_id", b.id).order("date")),
      b.client_id ? supabase.from("office_client_sources").select("kind,ref_id,name").eq("client_id", b.client_id) : { data: [] },
      b.client_id ? pageAll(() => supabase.from("office_client_metrics").select("kind,ref_id,date,m").eq("client_id", b.client_id).gte("date", since).order("date").order("kind").order("ref_id")) : { data: [] }]);
    if (met.error || c.error || i.error) toast(`Một phần số liệu chưa tải được (mạng chập) — tải lại trang để lấy đủ`, "err");
    setD({ brand: b, plan, cats: c.data || [], items: i.data || [], sales: s.data || [], client: { sources: src.data || [], metrics: met.data || [] } });
  };
  useEffect(() => {
    load();
    if (owner) supabase.from("office_brands").select("name").eq("id", brandId).maybeSingle().then(({ data: b }) => b && supabase.from("office_projects").select("id,name,code,status,brand_plan_id").eq("brand", b.name).is("brand_plan_id", null).order("name").then(({ data }) => setProjs(data || [])));
    // Người làm: thành viên văn phòng + nhân viên dự án được giao thương hiệu này (chọn phụ trách kênh / giao việc)
    if (owner) Promise.all([supabase.from("office_members").select("email,name").eq("active", true), supabase.from("office_staff").select("email,name,title,active").contains("brands", [brandId]).order("name")])
      .then(([m, st]) => { setMembers((m.data || []).map((x) => ({ ...x, kind: "member" }))); setStaff(st.data || []); });
    supabase.from("office_brand_files").select("path,thumb_path").eq("brand_id", brandId).eq("kind", "logo").order("created_at").limit(1).then(async ({ data }) => { if (data?.[0]) { const { data: u } = await supabase.storage.from("office-files").createSignedUrl(data[0].thumb_path || data[0].path, 3600); setLogo(u?.signedUrl || null); } });
  }, [brandId]);
  // Link nội trang (vd Kết nối › Phễu bán hàng "Sửa" → #bao-cao-khach) đổi #tab mà không tải lại trang → chuyển tab theo
  useEffect(() => { const f = () => { const k = HASH_TAB[location.hash]; if (k) setTab(k); }; window.addEventListener("hashchange", f); window.addEventListener("popstate", f); f(); return () => { window.removeEventListener("hashchange", f); window.removeEventListener("popstate", f); }; }, [loc.hash]);
  if (!d) return <div className="text-sm text-slate-400">Đang tải…</div>;
  if (d.netErr) return <div className="card p-6 text-sm text-slate-500">Chưa tải được thương hiệu (mạng chập): {d.netErr} <button onClick={load} className="ml-2 font-bold text-indigo-600">Thử lại</button></div>;
  if (d.none) return <div className="card p-6 text-sm text-slate-500">Không thấy thương hiệu. <Link to="/thuong-hieu" className="text-indigo-600">← Dự án</Link></div>;
  const { brand, plan, cats, items } = d;
  const keyOf = (c) => `${c.channel || "other"}|${c.kind}|${String(c.metric || c.name).toLowerCase().trim()}`;
  // Bỏ chỉ tiêu đề xuất: xoá luôn việc máy tự đếm / từ Sheet gắn vào (lần đếm sau tự gắn lại nếu có chỉ tiêu khớp); việc người ghi giữ lại
  const dropCats = async (ids) => {
    if (!ids.length) return;
    await supabase.from("office_project_items").delete().in("cat_id", ids).in("assignee_kind", ["auto", "sheet"]);
    const { error } = await supabase.from("office_project_cats").delete().in("id", ids);
    if (error) toast(error.message, "err");
  };
  const onCats = async ({ add, update, updates, remove, approveAll, staffChannel, approveOne, rejectOne, rejectAll, applyProposal, dropProposal, redo }) => {
    if (!plan) return;
    if (approveOne) { const { error } = await supabase.from("office_project_cats").update({ approved: true }).eq("id", approveOne); error ? toast(error.message, "err") : toast("Đã duyệt ✓"); }
    if (rejectOne) { await dropCats([rejectOne]); toast("Đã bỏ đề xuất"); }
    if (rejectAll) {
      await dropCats(cats.filter((c) => c.approved === false).map((c) => c.id));
      await supabase.from("office_project_cats").update({ proposed_target: null, proposed_note: null }).eq("project_id", plan.id).not("proposed_target", "is", null);
      toast("Đã bỏ hết đề xuất");
    }
    if (applyProposal) { const { error } = await supabase.from("office_project_cats").update({ target: applyProposal.proposed_target, note: applyProposal.proposed_note, proposed_target: null, proposed_note: null }).eq("id", applyProposal.id); error ? toast(error.message, "err") : toast("Đã áp dụng mức mới ✓"); }
    if (dropProposal) await supabase.from("office_project_cats").update({ proposed_target: null, proposed_note: null }).eq("id", dropProposal);
    if (redo) { // tính lại theo số 3 tháng: đề xuất chưa duyệt cập nhật mức, thiếu thì thêm; chỉ tiêu đã duyệt chỉ ghi "AI đề xuất đổi mức"
      const cur = new Map(cats.map((c) => [keyOf(c), c])), ins = [];
      for (const t of redo) {
        const c = cur.get(keyOf(t));
        if (!c) ins.push(t);
        else if (c.approved === false) await supabase.from("office_project_cats").update({ target: t.target, note: t.note }).eq("id", c.id);
        else if (+c.target !== +t.target) await supabase.from("office_project_cats").update({ proposed_target: t.target, proposed_note: `AI tính lại theo số 3 tháng: ${+c.target} → ${t.target}` }).eq("id", c.id);
      }
      if (ins.length) { const { error } = await supabase.from("office_project_cats").insert(ins.map((c) => ({ owner_id: ACCESS.ownerId, project_id: plan.id, ...c }))); if (error) toast(error.message, "err"); }
      toast("Đã tính lại đề xuất ✓");
    }
    if (staffChannel) { // người phụ trách cả kênh → mọi hạng mục của kênh đó (hiện trên link khách)
      let q = supabase.from("office_project_cats").update({ staff_email: staffChannel.email }).eq("project_id", plan.id);
      q = staffChannel.channel === "other" ? q.or("channel.is.null,channel.eq.other") : q.eq("channel", staffChannel.channel);
      const { error } = await q; if (error) toast(error.message, "err"); else toast("Đã giao người phụ trách ✓");
    }
    if (updates?.length) { const r = await Promise.all(updates.map((u) => supabase.from("office_project_cats").update({ name: u.name, target: u.target, note: u.note, approved: true }).eq("id", u.id))); const e = r.find((x) => x.error); e ? toast(e.error.message, "err") : toast("Đã lưu & duyệt ✓"); }
    if (add?.length) {
      const have = new Set(cats.map(keyOf)), fresh = add.filter((c) => !have.has(keyOf(c)));
      if (fresh.length < add.length) toast(`${add.length - fresh.length} chỉ tiêu đã có — bỏ qua, không thêm trùng`);
      const { error } = fresh.length ? await supabase.from("office_project_cats").insert(fresh.map((c) => ({ owner_id: ACCESS.ownerId, project_id: plan.id, ...c }))) : {};
      if (error) toast(/duplicate|unique/i.test(error.message) ? "Chỉ tiêu này đã có trong kênh" : error.message, "err");
    }
    if (update) await supabase.from("office_project_cats").update({ name: update.name, target: update.target, note: update.note, approved: true }).eq("id", update.id); // sếp lưu = duyệt
    if (approveAll) { const { error } = await supabase.from("office_project_cats").update({ approved: true }).eq("project_id", plan.id).eq("approved", false); error ? toast(error.message, "err") : toast("Đã duyệt chỉ tiêu ✓"); }
    if (remove) await supabase.from("office_project_cats").delete().eq("id", remove);
    load();
  };
  const onItem = async (i, patch) => {
    if (!i) return load();
    const row = { ...patch, ...(patch.status === "hoan_thanh" ? { done_at: new Date().toISOString() } : {}), updated_by: owner ? "sếp" : ACCESS.name, updated_at: new Date().toISOString() };
    setD((x) => ({ ...x, items: x.items.map((y) => (y.id === i.id ? { ...y, ...row } : y)) }));
    const { error } = await supabase.from("office_project_items").update(row).eq("id", i.id);
    if (error) { toast(error.message, "err"); load(); }
  };
  const qtyCats = cats.filter((c) => c.kind !== "metric").map((c) => ({ ...c, name: `${chOf(c.channel).l} · ${c.name}` }));
  const Editor = (p) => <ItemEditor project={plan} members={[...staff.filter((x) => x.active).map((x) => ({ ...x, kind: "staff" })), ...members]} full {...p} cats={qtyCats} />;
  const tabs = [["work", "Chỉ tiêu theo kênh", Target, "Chỉ tiêu"], ["daily", "Checklist theo ngày", ListChecks, "Checklist"], owner && projs.length > 0 && ["proj", `Dự án (${projs.length})`, FolderOpen, "Dự án"], owner && ["conn", "Kết nối", Plug, "Kết nối"], owner && ["client", "Báo cáo khách", Send, "Link khách"], owner && ["profile", "Hồ sơ kinh doanh", Briefcase, "Hồ sơ"], owner && ["res", "Tài nguyên & nhận diện", Library, "Tài nguyên"]].filter(Boolean);
  // Dự án đang mở trong tab Dự án: ?p=<id>, mặc định dự án đầu tiên
  const curProj = projs.some((p) => p.id === projSel) ? projSel : projs[0]?.id || null;
  const pickProj = (id) => { setProjSel(id); history.replaceState(null, "", `${location.pathname}?p=${id}#du-an`); };
  const go = (k) => { setTab(k); history.replaceState(null, "", location.pathname + location.search + (TAB_HASH[k] || "")); };
  return (
    <div className="w-full space-y-4">
      {/* Đầu trang gọn 1 thẻ (rà 09/11/2026: trước 3 khối — link quay lại, thẻ tên, thẻ Dự án — chiếm nửa màn hình điện thoại) */}
      <div className="card flex flex-wrap items-center gap-x-3 gap-y-2 p-3 sm:p-4">
        <Link to="/thuong-hieu" aria-label="Tất cả thương hiệu" title="Tất cả thương hiệu" className="-ml-1 grid h-11 w-11 shrink-0 place-items-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-indigo-600 md:h-10 md:w-10 pointer-coarse:h-11 pointer-coarse:w-11"><ArrowLeft size={18} /></Link>
        {logo ? <img src={logo} alt="" className="h-10 w-10 shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-slate-100" /> : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 text-lg font-extrabold text-indigo-600">{brand.name.slice(0, 1)}</span>}
        <h1 className="line-clamp-2 min-w-0 flex-1 text-lg font-extrabold leading-tight text-slate-900 sm:text-xl">{brand.name}</h1>
        {owner && <Link to={`/thuong-hieu/${brand.id}/bao-cao`} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white md:min-h-[40px]"><BarChart3 size={15} /><span className="sm:hidden">Báo cáo</span><span className="hidden sm:inline">Báo cáo & link khách</span></Link>}
        {/* 17/11/2026 sếp duyệt: chạy chung trong Quang Workspace → nút sang trang của CÙNG thương hiệu bên Workspace (không chép tiền sang đây). Bản bán riêng (BASE rỗng) không có. */}
        {BASE && owner && brand.qws_customer_id && <div className="flex w-full flex-wrap gap-1.5 sm:w-auto">
          <a href={`/khach-hang?id=${encodeURIComponent(brand.qws_customer_id)}`} className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 hover:text-indigo-600 md:min-h-[40px]"><Users size={15} />Khách & Dự án</a>
          <a href={`/bao-cao/${encodeURIComponent(brand.qws_customer_id)}`} className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-[13px] font-semibold text-slate-600 hover:text-indigo-600 md:min-h-[40px]"><LineChart size={15} />Thương hiệu 360</a>
        </div>}
      </div>
      {/* 1 hàng tab duy nhất: Checklist theo ngày lên ngang hàng (trước nằm trong tab Chỉ tiêu = tab lồng 2 tầng) */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-white/60 p-1 ring-1 ring-slate-100 sm:flex">{tabs.map(([k, l, I, sh]) => <button key={k} onClick={() => go(k)} aria-pressed={tab === k} className={`flex min-h-[44px] min-w-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-1 text-[12.5px] font-bold sm:min-h-[40px] sm:flex-1 sm:px-2 sm:text-sm ${tab === k ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500 hover:bg-white/70"}`}><I size={15} className="hidden shrink-0 sm:block" /><span className="lg:hidden">{sh}</span><span className="hidden lg:inline">{l}</span></button>)}</div>

      {(tab === "work" || tab === "daily") && owner && <div className="flex flex-wrap items-center justify-end gap-2">
        {/* chu kỳ tháng: vd Divi chạy 15 → 14 tháng sau (đủ 30 ngày lịch đăng); checklist, chỉ tiêu, Sheet, link khách tính theo chu kỳ này */}
        <label className="flex items-center gap-1.5 text-[12px] font-bold text-slate-500">Tháng tính từ ngày
          <select value={cycleDayOf(brand)} onChange={async (e) => { const cd = +e.target.value; const { error } = await supabase.from("office_brands").update({ report_opts: { ...(brand.report_opts || {}), cycle_day: cd } }).eq("id", brand.id); if (error) return toast(error.message, "err"); toast(cd === 1 ? "Đã đổi về tháng lịch (1 → cuối tháng) ✓" : `Đã đổi: tháng tính từ ngày ${cd} → ${cd - 1} tháng sau ✓`); load(); }}
            className="min-h-[44px] rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-700 md:min-h-[36px]">{Array.from({ length: 28 }, (_, k) => <option key={k + 1} value={k + 1}>{k + 1}{k === 0 ? " (tháng lịch)" : ""}</option>)}</select></label>
      </div>}
      {tab === "daily" && <DailyChecklist key={`d${cycleDayOf(brand)}`} cycleDay={cycleDayOf(brand)} items={items} cats={cats} mode={owner ? "owner" : "view"} staff={staff.filter((x) => x.active)}
        onToggle={(i, done, link) => onItem(i, { status: done ? "hoan_thanh" : "chua_lam", ...(done ? {} : { done_at: null }), ...(link ? { link } : {}) })}
        onAssign={(i, st) => onItem(i, st ? { assignee_kind: "staff", assignee: st.email.toLowerCase(), assignee_name: st.name } : { assignee_kind: i.assignee_kind === "staff" ? "name" : i.assignee_kind, assignee: null, assignee_name: null })} />}
      {tab === "work" && <ChannelPlan key={`p${cycleDayOf(brand)}`} cycleDay={cycleDayOf(brand)} cats={cats} items={items} client={d.client} sales={d.sales} editable={owner} onItem={onItem} onCats={onCats} Editor={plan ? Editor : null} staff={owner ? staff : undefined}
        planAI={owner && plan ? (mode, close) => <div className="space-y-2">
          {mode === "redo" && <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 ring-1 ring-slate-100"><span className="min-w-0 flex-[1_1_240px] text-[13px] text-slate-600"><b>Cách 1:</b> tính lại theo số thật 3 tháng gần nhất (+12%) — nhanh, không cần gửi gì.</span>
            <button onClick={async () => { await onCats({ redo: templateCats(d.client, d.sales, todayVN()) }); close(); }} className="min-h-[44px] md:min-h-[40px] rounded-xl bg-indigo-600 px-3.5 text-sm font-bold text-white">Tính lại ngay</button>
            <span className="basis-full text-[13px] text-slate-600"><b>Cách 2:</b> gửi kế hoạch / yêu cầu cho AI làm lại (bên dưới).</span></div>}
          <PlanImport brand={brand} redo={mode === "redo"} onClose={(id) => { close(); if (id) setTimeout(load, 1000); }} />
        </div> : undefined} />}
      {tab === "work" && owner && plan && <WorkSheetBox brand={brand} cats={cats} onSaved={load} />}
      {tab === "work" && owner && plan && <details className="text-[12px] text-slate-500"><summary className="flex min-h-[44px] cursor-pointer items-center font-semibold text-slate-500 md:min-h-[40px]">Tiến độ tự cập nhật thế nào?</summary><p className="pb-2">Tiến độ tự cập nhật 3 đường: ⚙️ máy tự đếm bài fanpage / bài web / mẫu quảng cáo mới (1 giờ / lần) · 👤 nhân viên dự án đăng nhập ghi việc + link · 📄 Google Sheet (máy điền sẵn tab Checklist, nhân viên tick). Việc giao cho nhân viên AI tới ngày tự giao trên bảng việc, xong tự chuyển Hoàn thành kèm link.</p></details>}

      {/* Dự án của thương hiệu mở NGAY trong trang này (đợt 3, 09/11/2026: trước là trang riêng /du-an/<id>, link cũ tự chuyển về đây) */}
      {tab === "proj" && owner && projs.length > 0 && <div className="space-y-3">
        {projs.length > 1 && <div className="no-scrollbar flex gap-1.5 overflow-x-auto">{projs.map((p) => <button key={p.id} onClick={() => pickProj(p.id)} aria-pressed={curProj === p.id} className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 text-sm font-bold md:min-h-[38px] ${curProj === p.id ? "bg-slate-900 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200 hover:text-indigo-600"}`}><Briefcase size={14} />{p.name}{p.status === "hoan_thanh" && <span className="text-xs font-semibold opacity-60">· xong</span>}</button>)}</div>}
        {curProj && <ProjectDetail id={curProj} embedded />}
      </div>}
      {tab === "conn" && owner && <JobConnections brandId={brand.id} />}
      {tab === "client" && owner && <ReportSettings brandId={brand.id} goTab={go} />}
      {tab === "profile" && owner && <ClientInfoEditor brand={brand} onSaved={(ci) => setD((x) => ({ ...x, brand: { ...x.brand, client_info: ci } }))} />}
      {tab === "profile" && owner && <BusinessProfile brand={brand} />}

      {tab === "res" && owner && <div className="space-y-4">
        <Resources brand={brand} />
        <section className="card p-4"><h3 className="mb-2 text-[14px] font-extrabold text-slate-800">Bộ nhận diện thương hiệu</h3><Brands fixed={brand.id} /></section>
      </div>}
    </div>
  );
}

// Tài nguyên (link Sheet / Drive / web / fanpage…): từ Quang Workspace (tự đồng bộ) + thêm ngay ở đây → lưu vào hệ thống của thương hiệu (nhân viên AI đọc được)
function Resources({ brand }) {
  const [rows, setRows] = useState(null), [f, setF] = useState({ title: "", url: "", type: "sheet", note: "" }), [err, setErr] = useState("");
  const load = () => supabase.from("office_resources").select("*").eq("brand", brand.name).order("type").order("title").then(({ data }) => setRows(data || []));
  useEffect(() => { load(); }, [brand.id]);
  const add = async () => {
    if (!f.title.trim() || !/^https?:\/\//.test(f.url.trim())) return setErr("Cần tên và link (bắt đầu bằng http)");
    setErr("");
    const { error } = await supabase.from("office_resources").insert({ owner_id: ACCESS.ownerId, qws_id: `office:${crypto.randomUUID()}`, brand: brand.name, title: f.title.trim(), url: f.url.trim(), type: f.type, note: f.note.trim() || null, updated_at: new Date().toISOString() });
    if (error) return setErr(error.message);
    setF({ title: "", url: "", type: f.type, note: "" }); load();
  };
  const del = async (r) => { if (!(await ask(`Xoá tài nguyên "${r.title}"?`, { danger: true, ok: "Xoá" }))) return; await supabase.from("office_resources").delete().eq("qws_id", r.qws_id); load(); };
  return (
    <section className="card p-4">
      <div className="mb-2 flex flex-wrap items-baseline gap-2"><h3 className="text-[14px] font-extrabold text-slate-800">Tài nguyên · {rows?.length ?? 0}</h3><span className="text-xs text-slate-400">Link Sheet, Drive, web, fanpage, công cụ… Mục có nhãn QWS tự đồng bộ từ Quang Workspace (sửa bên đó); thêm ở đây lưu thẳng vào thương hiệu này.</span></div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] gap-1.5">{(rows || []).map((r) => (
        <div key={r.qws_id} className="group flex items-start gap-2 rounded-xl border border-slate-100 px-3 py-2 hover:border-indigo-200">
          <span className="text-lg leading-none">{TYPE_ICON[r.type] || "🔗"}</span>
          <a href={r.url || "#"} target="_blank" rel="noreferrer" className="min-w-0 flex-1"><span title={r.title || r.url} className="flex items-center gap-1 truncate text-sm font-semibold text-slate-700">{r.title || r.url}<ExternalLink size={11} className="shrink-0 text-slate-300" /></span><span className="block break-all text-xs text-slate-400 md:truncate md:break-normal">{[r.qws_id.startsWith("office:") ? "Văn phòng" : "QWS", r.type, r.username && `tài khoản: ${r.username}`, r.note].filter(Boolean).join(" · ")}</span></a>
          {r.qws_id.startsWith("office:") && <button onClick={() => del(r)} className="text-slate-300 hover:text-rose-600 sm:opacity-0 sm:group-hover:opacity-100"><Trash2 size={14} /></button>}
        </div>))}</div>
      <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} aria-label="Loại tài nguyên" className="rounded-xl border border-slate-200 px-2 py-2 text-sm">{[["sheet", "📊 Sheet"], ["doc", "📄 Tài liệu"], ["drive", "📁 Drive"], ["web", "🌐 Web"], ["facebook", "📘 Fanpage"], ["youtube", "▶️ YouTube"], ["canva", "🎨 Thiết kế"], ["khac", "🔗 Khác"]].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Tên — vd Kế hoạch nội dung T11" aria-label="Tên tài nguyên" className={`${input} flex-[1_1_200px]`} />
        <input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="Link https://…" aria-label="Link tài nguyên" type="url" className={`${input} flex-[2_1_260px]`} />
        <input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Ghi chú (không bắt buộc)" aria-label="Ghi chú tài nguyên" className={`${input} flex-[1_1_180px]`} />
        <button onClick={add} className="flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white"><Plus size={15} />Thêm</button>
      </div>
      {err && <div className="mt-1 text-xs text-rose-600">{err}</div>}
    </section>
  );
}
