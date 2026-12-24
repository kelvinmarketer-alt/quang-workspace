import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, ExternalLink, RefreshCw, Save, ImagePlus, Trash2, Check, ChevronDown, Plug } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { timeAgo } from "../lib/meta.js";
import ClientReports from "./ClientReports.jsx";
import { fmtN } from "./ProjectView.jsx";
import { makeThumb } from "../lib/thumb.js";
import { ask, toast } from "./dialog.jsx";
import { shareUrl } from "../lib/base.js";

// CÀI ĐẶT BÁO CÁO KHÁCH của 1 thương hiệu — tab "Báo cáo khách" trong trang thương hiệu (gộp 10/11/2026, trước nằm trên đầu trang báo cáo /bao-cao/:id).
// Trang báo cáo giờ chỉ để XEM đúng như khách thấy; mọi chỗ sửa ở đây. Nguồn số marketing (web, quảng cáo, fanpage…) gắn ở tab Kết nối — không lặp lại ở đây.
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const btn = "flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold";

// 2. Phễu bán hàng của thương hiệu: Pancake + Google Sheet sale (1 SĐT = 1 khách)
function SalesConfig({ brand, extra, onDone }) {
  const [pages, setPages] = useState([]), [saEmail, setSaEmail] = useState("");
  const s0 = brand.sales || {};
  const [f, setF] = useState({ pancake: s0.pancake || [], url: s0.sheet?.url || "", tab: s0.sheet?.tab || "", cols: s0.sheet?.cols || {}, won: s0.sheet?.won || "" });
  const [msg, setMsg] = useState("");
  useEffect(() => {
    supabase.from("office_pancake_pages").select("page_id,name").eq("active", true).order("name").then(({ data }) => setPages(data || []));
    supabase.from("office_google").select("sa_email").maybeSingle().then(({ data }) => setSaEmail(data?.sa_email || "")); // chỉ email, không kéo khoá riêng về trình duyệt
  }, []);
  const info = extra.private_sheet;
  const save = async (sync) => {
    const sales = { pancake: f.pancake, ...(f.url.trim() ? { sheet: { url: f.url.trim(), tab: f.tab || null, cols: Object.fromEntries(Object.entries(f.cols).filter(([, v]) => v)), won: f.won.trim() || null } } : {}) };
    const { error } = await supabase.from("office_brands").update({ sales, ...(sync ? { sales_requested_at: new Date().toISOString() } : {}), updated_at: new Date().toISOString() }).eq("id", brand.id);
    setMsg(error ? error.message : sync ? "Đã lưu — máy văn phòng cập nhật số trong ~2 phút (tải lại trang để xem)." : "Đã lưu ✓"); onDone();
  };
  const COLN = [["date", "Ngày"], ["phone", "SĐT"], ["revenue", "Doanh thu"], ["status", "Trạng thái"], ["source", "Nguồn khách"], ["product", "Sản phẩm"], ["name", "Tên khách"]];
  return (
    <div className="card space-y-3 p-4">
      <div className="text-sm text-slate-600">Đo <b>khách tiềm năng → khách mua → doanh thu</b> của cả thương hiệu. 1 số điện thoại = 1 khách (trùng Pancake và Sheet chỉ tính 1). Khách mua = dòng Sheet có doanh thu &gt; 0 và không phải huỷ / trả hàng.</div>
      <div>
        <div className="mb-1 text-xs font-extrabold text-slate-700">Page Pancake của thương hiệu</div>
        <div className="flex flex-wrap gap-1.5">{pages.map((pg) => { const on = f.pancake.includes(pg.page_id); return <button key={pg.page_id} onClick={() => setF({ ...f, pancake: on ? f.pancake.filter((x) => x !== pg.page_id) : [...f.pancake, pg.page_id] })} className={`min-h-[44px] rounded-lg px-2.5 py-1 text-xs font-bold md:min-h-[36px] ${on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>{pg.name}</button>; })}
          {!pages.length && <span className="text-xs text-slate-400">Chưa có page Pancake — thêm ở Kết nối → Pancake.</span>}</div>
      </div>
      <div className="space-y-2">
        <div className="text-xs font-extrabold text-slate-700">Google Sheet báo cáo sale</div>
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Mở Sheet → <b>Chia sẻ</b> → thêm email <b className="select-all font-mono">{saEmail || "(kết nối Google ở trang Kết nối trước)"}</b> quyền <b>Người xem</b>. Không cần theo mẫu: 1 dòng tiêu đề + mỗi dòng 1 đơn, có cột <b>ngày, SĐT, doanh thu</b> (thêm trạng thái, nguồn khách, sản phẩm càng tốt). Sheet chia mỗi tháng 1 tab → chọn "Gộp tất cả các tab".</div>
        <div className="grid gap-2 sm:grid-cols-[1fr_220px]">
          <input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="Link Google Sheet" aria-label="Link Google Sheet khách tiềm năng" className={input} />
          <select value={f.tab} onChange={(e) => setF({ ...f, tab: e.target.value })} aria-label="Tab Google Sheet" className={input}><option value="">{info?.tab && f.tab !== "*" ? `Tab: ${info.tab} (tự chọn)` : "Tab (tự chọn theo link)"}</option><option value="*">Gộp tất cả các tab</option>{(info?.tabs || []).map((t) => <option key={t} value={t}>{t}</option>)}</select>
        </div>
        {info?.headers?.length > 0 && <div className="grid gap-2 sm:grid-cols-4">{COLN.map(([k, l]) => (
          <label key={k} className="text-xs font-bold text-slate-500">{l}
            <select value={f.cols[k] || ""} onChange={(e) => setF({ ...f, cols: { ...f.cols, [k]: e.target.value } })} className={`${input} mt-0.5 py-1.5`}><option value="">{info.cols?.[k] ? `${info.cols[k]} (tự nhận)` : "— không có —"}</option>{info.headers.filter(Boolean).map((h) => <option key={h} value={h}>{h}</option>)}</select></label>))}</div>}
        <input value={f.won} onChange={(e) => setF({ ...f, won: e.target.value })} placeholder="Trạng thái tính là ĐÃ MUA (không bắt buộc) — vd: đã chốt, đã cọc, hoàn thành" aria-label="Trạng thái tính là đã mua" className={input} />
        {info && <div className="text-xs text-slate-400">Đã đọc sheet "{info.title}" · tab {info.tab} · {fmtN(info.rows)} dòng</div>}
      </div>
      {brand.sales_error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{brand.sales_error}</div>}
      {msg && <div className="text-xs font-semibold text-emerald-600">{msg}</div>}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className="mr-auto text-xs text-slate-400">{brand.sales_synced_at ? `Cập nhật ${timeAgo(brand.sales_synced_at)} · tự cập nhật 6 tiếng/lần` : "Chưa cập nhật lần nào"}</span>
        <button onClick={() => save(false)} className={`${btn} bg-white text-slate-700 ring-1 ring-slate-200`}><Save size={15} />Lưu</button>
        <button onClick={() => save(true)} className={`${btn} bg-indigo-600 text-white`}><RefreshCw size={15} />Lưu & cập nhật số</button>
      </div>
    </div>
  );
}

// 3. Link khách của thương hiệu
function ShareBox({ brand, hidden, onDone }) {
  const url = shareUrl(`/t/${brand.share_token}`);
  const [copied, setCopied] = useState(false);
  const upd = async (patch) => { await supabase.from("office_brands").update(patch).eq("id", brand.id); onDone(); };
  return (
    <div className="card space-y-3 p-4">
      <div className="text-sm text-slate-600">Gửi link này cho khách — <b>không cần đăng nhập</b>. Khách thấy đúng trang Báo cáo (nút "Báo cáo" trên đầu trang thương hiệu): kế hoạch & chỉ tiêu theo kênh, {brand.share_revenue ? "chuyển đổi & doanh thu, " : ""}số marketing (web, quảng cáo, page, YouTube, tin nhắn). Khách KHÔNG thấy SĐT / tên khách mua, không thấy tiền / phí dịch vụ.</div>
      <div className="flex flex-wrap gap-2">
        <input readOnly value={url} aria-label="Link báo cáo khách" className={`${input} min-h-[44px] min-w-0 flex-1 basis-full font-mono text-xs sm:basis-auto md:min-h-[36px]`} onFocus={(e) => e.target.select()} />
        <button onClick={() => { navigator.clipboard?.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className={`${btn} flex-1 justify-center bg-indigo-600 text-white sm:flex-none`}><Copy size={15} />{copied ? "Đã chép" : "Chép"}</button>
        <a href={url} target="_blank" rel="noreferrer" className={`${btn} flex-1 justify-center bg-white text-slate-700 ring-1 ring-slate-200 sm:flex-none`}><ExternalLink size={15} />Mở như khách</a>
      </div>
      <label className="flex min-h-[44px] items-center gap-2 text-sm md:min-h-[36px]"><input type="checkbox" checked={brand.share_on} onChange={(e) => upd({ share_on: e.target.checked })} /> Link đang mở (bỏ tick = khoá link ngay)</label>
      <label className="flex min-h-[44px] items-center gap-2 text-sm md:min-h-[36px]"><input type="checkbox" checked={brand.share_revenue} onChange={(e) => upd({ share_revenue: e.target.checked })} /> Cho khách xem chuyển đổi & doanh thu</label>
      {hidden.length > 0 && <div className="text-xs text-slate-500">Dự án đang ẩn khỏi link: {hidden.map((p) => p.name).join(", ")} (bỏ ẩn ở Dự án → Sửa thông tin).</div>}
      <button onClick={async () => { if ((await ask("Đổi link mới? Link cũ khách đang giữ sẽ không mở được nữa.", { danger: true, ok: "Đổi link" }))) upd({ share_token: crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "") }); }} className="min-h-[44px] self-start text-xs font-bold text-rose-600 md:min-h-[36px]">Đổi link mới (thu hồi link cũ)</button>
    </div>
  );
}

// 4. Ảnh bìa (không bắt buộc — không tải thì không hiện) + logo (tự lấy logo đầu tiên trong bộ nhận diện)
function CoverBox({ brand, cover, hasLogo, onDone }) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const up = async (f) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) return setMsg("Chọn file ảnh (jpg, png, webp)");
    if (f.size > 8 * 1048576) return setMsg("Ảnh quá 8MB — nén nhỏ lại");
    setBusy(true); setMsg("");
    const small = await makeThumb(f, 1800, 0); // ảnh bìa thu về rộng tối đa 1800px (webp) → link khách mở nhanh
    const body = small || f, ext = small ? (small.type === "image/webp" ? "webp" : "jpg") : (f.name.split(".").pop() || "jpg").toLowerCase();
    const path = `${ACCESS.ownerId}/brand/${brand.id}/cover-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("office-files").upload(path, body, { contentType: body.type || f.type });
    if (error) { setBusy(false); return setMsg(error.message); }
    await supabase.from("office_brand_files").insert({ owner_id: ACCESS.ownerId, brand_id: brand.id, kind: "cover", name: f.name, path, size: body.size });
    if (cover) { await supabase.from("office_brand_files").delete().eq("id", cover.id); await supabase.storage.from("office-files").remove([cover.path]); }
    setBusy(false); setMsg("Đã cập nhật ảnh bìa ✓"); onDone();
  };
  const del = async () => { if (!cover || !(await ask("Gỡ ảnh bìa khỏi báo cáo?", { danger: true, ok: "Gỡ" }))) return; await supabase.from("office_brand_files").delete().eq("id", cover.id); await supabase.storage.from("office-files").remove([cover.path]); onDone(); };
  return (
    <div className="card space-y-2 p-4">
      <div className="text-sm text-slate-600"><b>Logo</b> tự lấy từ bộ nhận diện thương hiệu {hasLogo ? "✓" : <span className="text-amber-700">(chưa có logo — tải ở Dự án → thương hiệu → Tài nguyên & nhận diện, loại Logo)</span>}. <b>Ảnh bìa</b> hiện trên đầu báo cáo khách — không tải thì không hiện. Nên dùng ảnh ngang ~1600×400.</div>
      <div className="flex flex-wrap items-center gap-2">
        <label className={`${btn} cursor-pointer bg-indigo-600 text-white ${busy ? "opacity-50" : ""}`}><ImagePlus size={15} />{busy ? "Đang tải…" : cover ? "Đổi ảnh bìa" : "Tải ảnh bìa"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { up(e.target.files?.[0]); e.target.value = ""; }} /></label>
        {cover && <button onClick={del} className={`${btn} text-rose-600 hover:bg-rose-50`}><Trash2 size={15} />Gỡ ảnh bìa</button>}
        {msg && <span className="text-xs font-semibold text-emerald-600">{msg}</span>}
      </div>
    </div>
  );
}

// Mỗi mục 1 khung gập (điện thoại không phải cuộn qua cả 4 form): tiêu đề + ✓ đã xong / chưa
function Sec({ title, ok, sub, open, children }) {
  return (
    <details open={open} className="card group overflow-hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 py-2">
        <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-bold ${ok ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-700"}`}>{ok ? <Check size={13} /> : "!"}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-extrabold text-slate-800">{title}</span>{sub && <span className="block truncate text-[12px] text-slate-500">{sub}</span>}</span>
        <ChevronDown size={16} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
      </summary>
      <div className="border-t border-slate-100 [&>.card]:!rounded-none [&>.card]:!border-0 [&>.card]:!bg-transparent [&>.card]:!shadow-none">{children}</div>
    </details>
  );
}

export default function ReportSettings({ brandId, goTab }) {
  const [d, setD] = useState(null);
  const load = async () => {
    const [b, ex, cv, lg] = await Promise.all([
      supabase.from("office_brands").select("*").eq("id", brandId).maybeSingle(),
      supabase.from("office_brand_sales_extra").select("key,data").eq("brand_id", brandId),
      supabase.from("office_brand_files").select("id,path").eq("brand_id", brandId).eq("kind", "cover").order("created_at", { ascending: false }).limit(1),
      supabase.from("office_brand_files").select("id").eq("brand_id", brandId).eq("kind", "logo").limit(1),
    ]);
    if (b.error || !b.data) return setD({ err: b.error?.message || "Không thấy thương hiệu" });
    setD({ b: b.data, extra: Object.fromEntries((ex.data || []).map((x) => [x.key, x.data])), cover: cv.data?.[0] || null, hasLogo: !!lg.data?.length });
  };
  useEffect(() => { load(); }, [brandId]);
  if (ACCESS.role !== "owner") return null;
  if (!d) return <div className="card p-4 text-sm text-slate-400">Đang tải…</div>;
  if (d.err) return <div className="card p-4 text-sm text-rose-600">Chưa tải được: {d.err} <button onClick={load} className="ml-1 font-bold underline">Thử lại</button></div>;
  const b = d.b, opts = b.report_opts || {};
  const toggle = async (k, on) => { const { error } = await supabase.from("office_brands").update({ report_opts: { ...opts, [k]: !on } }).eq("id", b.id); if (error) return toast(`Không lưu được: ${error.message}`, "err"); load(); };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-indigo-50/70 px-4 py-2.5 text-[13px] text-slate-600">
        <span className="min-w-0 flex-[1_1_240px]">Thiết lập link báo cáo gửi khách. Nguồn số marketing (web, quảng cáo, fanpage…) gắn ở tab <b>Kết nối</b>.</span>
        {goTab && <button onClick={() => goTab("conn")} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-indigo-700 ring-1 ring-indigo-100 md:min-h-[36px]"><Plug size={14} />Mở Kết nối</button>}
        <Link to={`/thuong-hieu/${b.id}/bao-cao`} className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-bold text-white md:min-h-[36px]">Xem báo cáo</Link>
      </div>
      <Sec title="Link khách" ok={b.share_on} sub={b.share_on ? "Đang mở · khách xem không cần đăng nhập" : "Đang khoá"} open>
        <ShareBox brand={b} hidden={[]} onDone={load} />
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4">
          <span className="basis-full text-xs font-bold uppercase tracking-wide text-slate-400 sm:basis-auto">Hiện cho khách:</span>
          {[["info", "Thông tin khách"], ["work", "Kế hoạch & chỉ tiêu"], ["sales", "Bán hàng"]].map(([k, l]) => { const on = opts[k] !== false; return (
            <button key={k} onClick={() => toggle(k, on)} aria-pressed={on} title={on ? "Đang hiện cho khách — bấm để ẩn" : "Đang ẩn — bấm để hiện"}
              className={`flex min-h-[44px] items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold md:min-h-[36px] ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-400"}`}><span className={`h-2 w-2 rounded-full ${on ? "bg-emerald-400" : "bg-slate-300"}`} />{l}</button>); })}
        </div>
      </Sec>
      <Sec title="Phễu bán hàng" ok={!!(b.sales?.pancake?.length || b.sales?.sheet?.url)} sub="Pancake + Google Sheet sale → khách tiềm năng, khách mua, doanh thu">
        <SalesConfig brand={b} extra={d.extra} onDone={load} />
      </Sec>
      <Sec title="Ảnh bìa & logo" ok={!!(d.cover || d.hasLogo)} sub={d.cover ? "Đã có ảnh bìa" : "Không bắt buộc"}>
        <CoverBox brand={b} cover={d.cover} hasLogo={d.hasLogo} onDone={load} />
      </Sec>
      <Sec title="Bài báo cáo gửi khách" ok={!!b.client_id} sub="Nhân viên AI viết; anh công bố thì khách mới thấy">
        {/* Tự công bố (sếp duyệt 10/11/2026): mặc định TẮT; bật thì bài chờ duyệt quá 48 giờ tự lên link khách — runner autoPublishReports */}
        {b.client_id && (() => { const on = opts.auto_publish === true; return (
          <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3">
            <div className="min-w-0 flex-[1_1_220px]"><div className="text-sm font-bold text-slate-800">Tự công bố sau 48 giờ</div>
              <div className="text-xs text-slate-500">{on ? "Đang bật: bài chờ duyệt quá 48 giờ mà anh không sửa sẽ tự lên link khách, có tin báo." : "Đang tắt: bài chỉ lên link khách khi anh bấm công bố."}</div></div>
            <button onClick={() => toggle("auto_publish", on)} aria-pressed={on} className={`flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-bold md:min-h-[36px] ${on ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-600"}`}><span className={`h-2 w-2 rounded-full ${on ? "bg-white" : "bg-slate-300"}`} />{on ? "Đang bật" : "Bật"}</button>
          </div>); })()}
        <div className="p-4">{b.client_id ? <ClientReports clientId={b.client_id} /> : <div className="text-sm text-slate-500">Gắn nguồn số ở tab Kết nối trước, rồi mới viết bài báo cáo gửi khách.</div>}</div>
      </Sec>
    </div>
  );
}
