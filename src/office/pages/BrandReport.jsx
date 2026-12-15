import { useEffect, useRef, useState } from "react";
import { printWhole, savePdf } from "../lib/reportPrint.js";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Settings2, Printer } from "lucide-react";
import { supabase, pageAll } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import BrandDashboard from "../components/BrandDashboard.jsx";
import { Skeleton } from "../components/ui.jsx";
import { toast } from "../components/dialog.jsx";
import ShareHeader from "../components/ShareHeader.jsx";
import { LookButton, LookDialog } from "../components/LookPicker.jsx";
import { savedLook, setLook } from "../lib/theme.js";
import { useReveal } from "../lib/reveal.js";

// BÁO CÁO THƯƠNG HIỆU (sếp chốt 07/10/2026): mọi số của 1 thương hiệu chung 1 trang + 1 link khách (/t/<mã>, không đăng nhập):
// kế hoạch & checklist mọi dự án · chuyển đổi & doanh thu (Pancake + sheet sale) · marketing (web, quảng cáo, page, YouTube, tin nhắn).

// Ảnh logo / bìa nằm trong kho riêng → tạo link xem tạm 1 giờ (link khách đọc được nhờ quyền office_files_brand_public)
function useSigned(path) {
  const [u, setU] = useState(null);
  useEffect(() => { setU(null); if (path) supabase.storage.from("office-files").createSignedUrl(path, 3600).then(({ data }) => setU(data?.signedUrl || null)); }, [path]);
  return u;
}
export function BrandLogo({ path, name, className = "h-9 w-9" }) {
  const u = useSigned(path);
  return u ? <img src={u} alt="" className={`${className} shrink-0 rounded-xl bg-white object-contain p-0.5 ring-1 ring-slate-100`} /> : <span className={`${className} grid shrink-0 place-items-center rounded-xl bg-indigo-50 font-extrabold text-indigo-600`}>{(name || "?").slice(0, 1)}</span>;
}
// Đầu trang: ảnh bìa (nếu có tải lên) + logo tự lấy từ bộ nhận diện + tên thương hiệu
const dmyS = (s) => (/^\d{4}-\d\d-\d\d$/.test(s || "") ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s || "");
function BrandTitle({ data }) {
  const cover = useSigned(data.cover), ci = data.brand?.report_opts?.info === false ? null : data.info?.client;
  return (
    <div className="card overflow-hidden">
      {cover && <img src={cover} alt="" className="h-36 w-full object-cover sm:h-52" />}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 p-4 ${cover ? "-mt-10 sm:-mt-12" : ""}`}>
        <BrandLogo path={data.logo} name={data.brand.name} className={cover ? "h-16 w-16 shadow-lg sm:h-20 sm:w-20" : "h-12 w-12"} />
        <div className={`min-w-0 ${cover ? "self-end" : ""}`}><h1 className="text-xl font-extrabold text-slate-900">{data.brand.name}</h1>
          <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">Báo cáo hiệu quả marketing</span></div>
        {ci && (ci.package || ci.pm_name || ci.start) && <div className="flex basis-full flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-slate-500">
          {ci.package && <span>Gói: <b className="text-slate-700">{ci.package}</b></span>}
          {(ci.start || ci.end) && <span>Thời hạn: <b className="text-slate-700">{[ci.start, ci.end].map(dmyS).filter(Boolean).join(" → ")}</b></span>}
          {ci.pm_name && <span>Phụ trách: <b className="text-slate-700">{ci.pm_name}</b>{(ci.pm_phone || ci.pm_zalo) && <a href={`tel:${String(ci.pm_phone || ci.pm_zalo).replace(/[^\d+]/g, "")}`} className="relative ml-1 font-semibold text-indigo-600 before:absolute before:-inset-x-1 before:-inset-y-4 before:content-['']">{ci.pm_phone || ci.pm_zalo}</a>}</span>}
        </div>}
      </div>
    </div>
  );
}

// Tải PDF: in đúng tab đang xem (Tổng quan / Quảng cáo / …) qua hộp in của trình duyệt → chọn "Lưu dưới dạng PDF".
// Tạm bỏ chế độ tối để chữ in rõ; thanh tab / chọn kỳ / menu tự ẩn khi in (print:hidden), kỳ đang xem vẫn in ở dòng ghi chú.
export function PdfButton({ className = "" }) {
  const [open, setOpen] = useState(false);
  const item = "flex min-h-[44px] w-full items-center rounded-lg px-3 text-left text-[13px] font-semibold text-slate-700 hover:bg-slate-100";
  return (
    <div className={`relative shrink-0 print:hidden ${className}`}>
      <button onClick={() => setOpen(!open)} aria-expanded={open} title="Tải PDF" className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-white px-3 text-[13px] font-bold text-slate-700 ring-1 ring-slate-200 hover:text-indigo-600 md:min-h-[40px]"><Printer size={15} />PDF</button>
      {open && <>
        <div className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
        <div className="absolute right-0 top-full z-40 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
          <button className={item} onClick={() => { setOpen(false); printWhole(); }}>Cả báo cáo</button>
          <button className={item} onClick={() => { setOpen(false); savePdf(); }}>Chỉ tab đang xem</button>
        </div>
      </>}
    </div>
  );
}

// Đánh giá AI chỉ ở trang sếp (bảng office_brand_ai, xoá được); link khách đã bỏ từ 01/11/2026
const ownerAi = (brandId) => ({
  list: async () => (await supabase.from("office_brand_ai").select("*").eq("brand_id", brandId).order("created_at", { ascending: false }).limit(30)).data || [],
  request: async (p) => {
    const { data: run } = await supabase.from("office_brand_ai").select("id").eq("brand_id", brandId).in("status", ["cho", "dang"]).limit(1);
    if (run?.length) return { error: "Đang có 1 đánh giá chạy — đợi xong rồi yêu cầu tiếp" };
    const { data, error } = await supabase.from("office_brand_ai").insert({ owner_id: ACCESS.ownerId, brand_id: brandId, mode: p.mode, date_from: p.from, date_to: p.to, grain: p.grain, focus: p.focus || [], ask: p.ask, requested_by: "sep", published: false }).select("id").single();
    return error ? { error: error.message } : data;
  },
  manage: {
    remove: async (id) => { const { error } = await supabase.from("office_brand_ai").delete().eq("id", id); if (error) toast(`Chưa xoá được: ${error.message}`, "err"); },
  },
});

// ---------- Link khách /t/<mã> (không đăng nhập) ----------
// Chỉ tải bảng chi tiết của kỳ đang xem (mặc định 28 ngày); đổi kỳ thì tải thêm kỳ đó → trang mở nhanh
const mergeDetail = (d, add, dk) => (!d?.client ? { ...d, dkey: dk } : { ...d, dkey: dk, client: { ...d.client, extra: [...d.client.extra.filter((e) => e.key !== `detail_${dk}`), ...add] } });
export function BrandShare({ token }) {
  const [d, setD] = useState(undefined);
  const [have] = useState(() => new Set(["28"]));
  const [tryN, setTryN] = useState(0);
  // Lỗi mạng ≠ link hết hạn: lỗi thì hiện nút Thử lại; chỉ khi máy chủ trả "không có" mới báo link hết hiệu lực
  useEffect(() => { supabase.rpc("office_brand_share", { t: token, dkey: "28" }).then(({ data, error }) => setD(error ? { netErr: error.message } : data)); }, [token, tryN]);
  useEffect(() => { document.title = d?.brand?.name ? `Báo cáo ${d.brand.name}` : "Báo cáo"; }, [d?.brand?.name]); // tab của khách không ghi tên nội bộ
  const onDkey = async (dk) => {
    if (have.has(dk)) return setD((x) => x && ({ ...x, dkey: dk }));
    const { data, error } = await supabase.rpc("office_brand_share", { t: token, dkey: dk });
    if (error) return toast("Chưa tải được số kỳ này (mạng chập) — bấm lại kỳ đó để thử lại", "err"); // không đánh dấu đã tải → bấm lại là tải lại, không kẹt "Đang tải…"
    have.add(dk);
    setD((x) => mergeDetail(x, (data?.client?.extra || []).filter((e) => e.key === `detail_${dk}`), dk));
  };
  if (d === undefined) return <div className="aurora grid min-h-screen place-items-center text-sm text-slate-400">Đang tải báo cáo…</div>;
  if (d?.netErr) return <div className="aurora grid min-h-screen place-items-center p-4"><div className="card max-w-md p-6 text-center text-sm text-slate-500"><div className="mb-2 text-3xl">📡</div>Chưa tải được báo cáo — mạng đang chập hoặc máy chủ phản hồi chậm.<button onClick={() => { setD(undefined); setTryN((n) => n + 1); }} className="mx-auto mt-3 block rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white">Thử lại</button></div></div>;
  if (!d) return <div className="aurora grid min-h-screen place-items-center p-4"><div className="card max-w-md p-6 text-center text-sm text-slate-500">Link báo cáo không còn hiệu lực. Liên hệ đơn vị phụ trách để nhận link mới.</div></div>;
  return <BrandShareView d={d} onDkey={onDkey} />;
}
// Phần nhìn của link khách: rộng hết màn hình, khối chạy animation mỗi lần lướt vào, khách tự chọn giao diện
export function BrandShareView({ d, onDkey }) {
  useState(() => setLook(savedLook() || "neon", false)); // áp giao diện trước khi vẽ; chưa chọn thì tối Neon, khách được hỏi khi báo cáo mở ra
  const main = useRef(null), replay = useReveal(main);
  const [look, setLookOpen] = useState(() => (savedLook() ? null : "welcome"));
  const logo = <BrandLogo path={d.logo} name={d.brand.name} />;
  return (
    <div className="aurora min-h-screen">
      <ShareHeader max="max-w-none" logo={logo} title={d.brand.name} sub="Báo cáo thương hiệu · 2BKIN" right={<><LookButton onClick={() => setLookOpen("change")} /><PdfButton /></>} />
      <main ref={main} className="rv-root w-full pt-4" style={{ paddingLeft: "max(1rem, env(safe-area-inset-left))", paddingRight: "max(1rem, env(safe-area-inset-right))", paddingBottom: "calc(4rem + env(safe-area-inset-bottom))" }}><BrandDashboard data={d} audience="client" stickyTop="calc(57px + env(safe-area-inset-top))" onDkey={onDkey} top={<BrandTitle data={d} />} /></main>
      {look && <LookDialog welcome={look === "welcome"} brand={d.brand.name} logo={logo} onClose={() => { if (look === "welcome") replay(); setLookOpen(null); }} />}
    </div>
  );
}

// ---------- Trang nội bộ /bao-cao/:brandId (chủ): CHỈ XEM như khách (cài đặt link khách ở trang thương hiệu › Báo cáo khách, từ 10/11/2026) ----------
export default function BrandReport() {
  const { brandId } = useParams();
  const [d, setD] = useState(null);
  const load = async () => {
    const { data: b, error: be } = await supabase.from("office_brands").select("*").eq("id", brandId).maybeSingle();
    if (be) return setD((old) => (old?.row ? old : { netErr: be.message })); // lỗi mạng: giữ bản đang xem / báo Thử lại, không báo nhầm "Không thấy"
    if (!b) return setD({ none: true });
    const { data: plan } = await supabase.from("office_projects").select("id").eq("brand_plan_id", b.id).maybeSingle(); // kế hoạch tổng theo kênh
    const [c, i, lg, cv, s, e, stf] = await Promise.all([
      plan ? supabase.from("office_project_cats").select("*").eq("project_id", plan.id).order("sort") : { data: [] },
      plan ? pageAll(() => supabase.from("office_project_items").select("*").eq("project_id", plan.id).neq("status", "huy").order("date").order("id")) : { data: [] }, // đọc đủ trang; BrandDashboard tự bỏ việc của chỉ tiêu chưa duyệt
      supabase.from("office_brand_files").select("path,thumb_path").eq("brand_id", b.id).eq("kind", "logo").order("created_at").limit(1),
      supabase.from("office_brand_files").select("id,path").eq("brand_id", b.id).eq("kind", "cover").order("created_at", { ascending: false }).limit(1),
      supabase.from("office_brand_sales").select("date,m").eq("brand_id", b.id).order("date"), supabase.from("office_brand_sales_extra").select("key,data").eq("brand_id", b.id),
      supabase.from("office_staff").select("email,name,title,active").contains("brands", [b.id])]);
    let client = null, alerts = [], syncing = false;
    if (b.client_id) {
      const since = new Date(Date.now() - 185 * 86400_000).toISOString().slice(0, 10);
      const [cl, src, met, ext, rep, al] = await Promise.all([supabase.from("office_clients").select("id,name,brand,note,last_sync_at,sync_requested_at,sync_error").eq("id", b.client_id).maybeSingle(), supabase.from("office_client_sources").select("kind,ref_id,name").eq("client_id", b.client_id),
        pageAll(() => supabase.from("office_client_metrics").select("kind,ref_id,date,m").eq("client_id", b.client_id).gte("date", since).order("date").order("kind").order("ref_id")), supabase.from("office_client_extra").select("kind,ref_id,key,data").eq("client_id", b.client_id).or("key.not.like.detail_*,key.eq.detail_28"),
        supabase.from("office_client_reports").select("id,title,body,created_at").eq("client_id", b.client_id).eq("published", true).order("created_at", { ascending: false }),
        supabase.from("office_ad_alerts").select("kind,account_id,account_name,code,level,msg,first_at").is("resolved_at", null)]); // tải song song 1 lượt
      if (met.error) toast(`Số liệu tải chưa đủ (mạng chập): ${met.error.message} — tải lại trang để lấy đủ`, "err");
      client = { client: cl.data, sources: src.data || [], metrics: met.data || [], extra: (ext.data || []).filter((e) => !e.key.startsWith("_")), reports: rep.data || [] };
      alerts = (al.data || []).filter((a) => (src.data || []).some((x) => x.kind === a.kind && x.ref_id === a.account_id)).sort((a, b) => a.level.localeCompare(b.level));
      const st = cl.data;
      syncing = !!st?.sync_requested_at && (!st.last_sync_at || st.sync_requested_at > st.last_sync_at || (src.data || []).some((x) => !(met.data || []).some((m) => m.kind === x.kind && m.ref_id === x.ref_id)));
    }
    const extra = Object.fromEntries((e.data || []).map((x) => [x.key, x.data]));
    // Giống link khách: tên + chức danh người phụ trách từng hạng mục, tab Thông tin (thông tin khách, hồ sơ KD đã xác nhận, đội ngũ)
    const staffBy = Object.fromEntries((stf.data || []).filter((x) => x.active).map((x) => [x.email.toLowerCase(), x]));
    const cats = (c.data || []).map((x) => { const st = staffBy[(x.staff_email || "").toLowerCase()]; return st ? { ...x, staff_name: st.name, staff_title: st.title } : x; });
    const team = Object.values(cats.filter((x) => x.approved !== false && x.staff_name).reduce((m, x) => { const o = (m[x.staff_name] ||= { name: x.staff_name, title: x.staff_title, channels: [] }); if (!o.channels.includes(x.channel)) o.channels.push(x.channel); return m; }, {}));
    const PROF = ["san_pham", "khach", "khac_biet", "doi_thu", "muc_tieu", "kenh"];
    const info = { client: b.client_info || {}, profile: b.profile_ok_at ? Object.fromEntries(Object.entries(b.profile || {}).filter(([k, v]) => PROF.includes(k) && String(v || "").trim() && !/^chưa có/i.test(String(v).trim()))) : null, team };
    const o = b.report_opts || {}, work = o.work !== false;
    setHave(new Set(["28"]));
    setD({ row: b, syncing, cover: cv.data?.[0] || null, view: { dkey: "28", brand: b, logo: lg.data?.[0]?.thumb_path || lg.data?.[0]?.path || null, cover: cv.data?.[0]?.path || null, projects: [], cats: work ? cats : [], info, items: work ? i.data || [] : [], sales: s.data || [], sales_extra: extra, client, alerts }, extra, hidden: [] });
  };
  useEffect(() => { load(); }, [brandId]);
  const [have, setHave] = useState(() => new Set(["28"]));
  const onDkey = async (dk) => {
    if (!d?.row?.client_id) return;
    if (have.has(dk)) return setD((x) => ({ ...x, view: { ...x.view, dkey: dk } }));
    const { data: ex, error } = await supabase.from("office_client_extra").select("kind,ref_id,key,data").eq("client_id", d.row.client_id).eq("key", `detail_${dk}`);
    if (error) return toast("Chưa tải được số kỳ này (mạng chập) — bấm lại kỳ đó để thử lại", "err"); // không kẹt "Đang tải…"
    setHave((h) => new Set([...h, dk]));
    setD((x) => ({ ...x, view: mergeDetail(x.view, ex || [], dk) }));
  };
  useEffect(() => { if (!d?.syncing) return; const t = setInterval(load, 20_000); return () => clearInterval(t); }, [d?.syncing]); // đang lấy số lần đầu → tự tải lại
  if (ACCESS.role !== "owner") return <div className="card p-6 text-sm text-slate-500">Chỉ chủ tài khoản xem báo cáo thương hiệu.</div>;
  if (!d) return <Skeleton rows={5} />;
  if (d.netErr) return <div className="card p-6 text-sm text-slate-500">Chưa tải được báo cáo (mạng chập): {d.netErr} <button onClick={load} className="ml-2 font-bold text-indigo-600">Thử lại</button></div>;
  if (d.none) return <div className="card p-6 text-sm text-slate-500">Không thấy thương hiệu. <Link to="/thuong-hieu" className="text-indigo-600">← Dự án</Link></div>;
  const b = d.row;
  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <Link to={`/thuong-hieu/${brandId}`} className="inline-flex min-h-[44px] md:min-h-[36px] items-center gap-1 text-sm font-bold text-slate-500 hover:text-indigo-600"><ArrowLeft size={15} />{d.row.name}</Link>
        <PdfButton />
      </div>
      {/* Trang này chỉ để XEM đúng như khách (gộp 10/11/2026): link khách, phễu bán hàng, ảnh bìa, bài gửi khách → trang thương hiệu › Báo cáo khách; nguồn số → tab Kết nối */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-indigo-50/70 px-3 py-2 text-[13px] text-slate-600 print:hidden">
        <span className="min-w-0 flex-[1_1_220px]"><b className="text-slate-800">Đúng màn khách thấy.</b><span className="hidden sm:inline"> Cảnh báo tài khoản QC, việc nên làm và nhãn đánh giá nội bộ chỉ bạn thấy.</span></span>
        <Link to={`/thuong-hieu/${brandId}#bao-cao-khach`} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100 md:min-h-[36px]"><Settings2 size={14} />Cài đặt link khách</Link>
      </div>
      {d.syncing && <div className="rounded-2xl bg-sky-50 px-4 print:hidden py-2.5 text-sm text-sky-800">⏳ Máy văn phòng đang lấy số các nguồn vừa chọn (lần đầu ~2–3 phút, lấy 6 tháng). Trang tự tải lại khi xong.</div>}
      <BrandDashboard data={d.view} audience="owner" stickyTop={66} bleed="-mx-3 px-3 sm:px-4" onDkey={onDkey} ai={ownerAi(b.id)} onNote={async (text) => {
        const { pm_note: _pm, ...rest } = b.report_opts || {};
        const { error } = await supabase.from("office_brands").update({ report_opts: text ? { ...rest, pm_note: { text, at: new Date().toISOString() } } : rest }).eq("id", b.id);
        if (error) throw new Error(error.message);
        toast(text ? "Đã lưu, khách thấy nhận xét này ngay" : "Đã gỡ nhận xét"); load();
      }} top={<BrandTitle data={d.view} />} />
    </div>
  );
}
