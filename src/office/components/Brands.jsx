import { useEffect, useMemo, useState } from "react";
import { Plus, Save, Trash2, Upload, FileText, Music, Film, Image as ImageIcon, Type, BarChart3 } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { uploadThumb } from "../lib/thumb.js";
import { ACCESS } from "../lib/data.jsx";
import { loadBrands } from "../lib/brands.js";
import { ask, toast } from "./dialog.jsx";
import { signedUrl } from "../lib/signed.js";

// Kho thương hiệu: thông tin + file chuẩn (logo, ảnh sản phẩm, cảnh quay, nhạc nền, font) — NV Thiết kế / Video / Ads lấy bằng `office.mjs brand get`.
const KINDS = [["logo", "Logo", ImageIcon], ["anh", "Ảnh sản phẩm", ImageIcon], ["video", "Cảnh quay", Film], ["nhac", "Nhạc nền", Music], ["font", "Font", Type], ["khac", "Khác", FileText]];
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-60);
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round((n || 0) / 1024))}KB`);
const HEX = /#[0-9a-f]{6}\b/gi;

function Thumb({ f }) {
  const [url, setUrl] = useState(null);
  const img = /\.(png|jpe?g|webp|gif|svg)$/i.test(f.name);
  useEffect(() => { if (img) signedUrl(f.thumb_path || f.path).then(setUrl); }, [f.path, f.thumb_path]); // ảnh thu nhỏ nếu có; nhiều ảnh gom 1 lệnh
  if (img) return url ? <img src={url} alt={f.name} className="h-20 w-full rounded-lg bg-[repeating-conic-gradient(#f1f5f9_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-contain" /> : <div className="h-20 rounded-lg bg-slate-100" />;
  const I = KINDS.find((k) => k[0] === f.kind)?.[2] || FileText;
  return <div className="grid h-20 place-items-center rounded-lg bg-slate-100 text-slate-400"><I size={26} /></div>;
}

// Tài nguyên của thương hiệu (link Sheet / web / fanpage…) đồng bộ từ Quang Workspace — sửa ở QWS
function BrandResources({ name }) {
  const [rows, setRows] = useState([]);
  useEffect(() => { supabase.from("office_resources").select("qws_id,type,title,url,note").eq("brand", name).order("type").then(({ data }) => setRows(data || [])); }, [name]);
  if (!rows.length) return null;
  return (
    <div className="card p-4">
      <div className="mb-2 text-sm font-extrabold text-slate-700">Tài nguyên · {rows.length} <span className="text-xs font-bold text-slate-400">từ Quang Workspace</span></div>
      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">{rows.map((r) => <a key={r.qws_id} href={r.url || "#"} target="_blank" rel="noreferrer" className="truncate rounded-xl border border-slate-100 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-indigo-200">{({ sheet: "📊", web: "🌐", facebook: "📘", youtube: "▶️" })[r.type] || "🔗"} {r.title || r.url}</a>)}</div>
    </div>
  );
}

export default function Brands({ fixed }) {
  const [brands, setBrands] = useState(null), [files, setFiles] = useState([]), [sel, setSel] = useState(fixed || null);
  const [form, setForm] = useState(null), [kind, setKind] = useState("logo"), [busy, setBusy] = useState(""), [msg, setMsg] = useState("");
  const load = async () => {
    const [b, f] = await Promise.all([supabase.from("office_brands").select("*").order("sort").order("name"), supabase.from("office_brand_files").select("*").order("created_at")]);
    setBrands(b.data || []); setFiles(f.data || []);
    setSel((s) => s ?? b.data?.[0]?.id ?? "chung");
  };
  useEffect(() => { load(); }, []);
  const cur = brands?.find((b) => b.id === sel);
  useEffect(() => { setForm(cur ? { ...cur } : null); setMsg(""); }, [sel, brands]);
  const mine = useMemo(() => files.filter((f) => (sel === "chung" ? !f.brand_id : f.brand_id === sel)), [files, sel]);

  const saveInfo = async () => {
    setBusy("save");
    const { name, colors, fonts, contact, notes, keywords } = form;
    const { error } = await supabase.from("office_brands").update({ name, colors, fonts, contact, notes, keywords, updated_at: new Date().toISOString() }).eq("id", sel);
    setBusy(""); setMsg(error ? error.message : "Đã lưu ✓"); load(); loadBrands(true);
  };
  const addBrand = async () => {
    const name = (await ask("Tên thương hiệu / dự án mới?", { input: "" }));
    if (!name?.trim()) return;
    const { data, error } = await supabase.from("office_brands").insert({ owner_id: ACCESS.ownerId, name: name.trim(), sort: (brands?.length || 0) + 1 }).select("id").single();
    if (error) return toast(`Không thêm được thương hiệu: ${error.message}`, "err");
    await load(); loadBrands(true); if (data) setSel(data.id);
  };
  const upload = async (list) => {
    setBusy("up"); setMsg("");
    let n = 0;
    for (const f of list) {
      if (f.size > 50 * 1048576) { setMsg(`${f.name}: quá 50MB — để bản gốc trên Drive`); continue; }
      const path = `${ACCESS.ownerId}/brand/${sel}/${Date.now()}-${slug(f.name)}`;
      const { error } = await supabase.storage.from("office-files").upload(path, f, { contentType: f.type || "application/octet-stream" });
      if (error) { setMsg(error.message); continue; }
      const thumb_path = await uploadThumb(supabase, path, f);
      const { error: e2 } = await supabase.from("office_brand_files").insert({ owner_id: ACCESS.ownerId, brand_id: sel === "chung" ? null : sel, kind, name: f.name, path, size: f.size, thumb_path });
      if (e2) { setMsg(`${f.name}: ${e2.message}`); await supabase.storage.from("office-files").remove([path, thumb_path].filter(Boolean)); continue; } // không để file mồ côi trong kho
      n++;
    }
    setBusy(""); if (n) setMsg(`Đã tải lên ${n} file ✓`); load();
  };
  const remove = async (f) => {
    if (!(await ask(`Xoá "${f.name}" khỏi kho thương hiệu?`, { danger: true, ok: "Xoá" }))) return;
    // Xoá dòng trước, thành công mới xoá file (trước đây xoá file trước → lỗi thì còn dòng trỏ tới file không tồn tại)
    const { error } = await supabase.from("office_brand_files").delete().eq("id", f.id);
    if (error) return toast(`Không xoá được: ${error.message}`, "err");
    await supabase.storage.from("office-files").remove([f.path, f.thumb_path].filter(Boolean));
    load();
  };
  // Xoá thương hiệu (sếp 23/11/2026): xoá thương hiệu + file kho + kế hoạch tổng + dự án / tài nguyên gắn tên; khách QWS ghi vào prefs.brands_removed để máy chạy không chép lại
  const delBrand = async () => {
    if (!cur || !(await ask(`Xoá thương hiệu "${cur.name}" khỏi Văn phòng AI? Mất luôn file kho, kế hoạch, dự án, tài nguyên và link báo cáo khách của thương hiệu này. Bên Quang Workspace giữ nguyên.`, { danger: true, ok: "Xoá thương hiệu" }))) return;
    setBusy("del");
    if (cur.qws_customer_id) {
      const { data: st } = await supabase.from("office_settings").select("prefs").maybeSingle();
      const prefs = st?.prefs || {}, list = (prefs.brands_removed || []).filter((x) => (x?.qws_customer_id || x) !== cur.qws_customer_id);
      const { error } = await supabase.from("office_settings").upsert({ owner_id: ACCESS.ownerId, prefs: { ...prefs, brands_removed: [...list, { qws_customer_id: cur.qws_customer_id, name: cur.name, at: new Date().toISOString() }] }, updated_at: new Date().toISOString() });
      if (error) { setBusy(""); return toast(`Không xoá được: ${error.message}`, "err"); }
    }
    const paths = files.filter((f) => f.brand_id === cur.id).flatMap((f) => [f.path, f.thumb_path]).filter(Boolean);
    const { error } = await supabase.from("office_brands").delete().eq("id", cur.id);
    if (error) { setBusy(""); return toast(`Không xoá được: ${error.message}`, "err"); }
    await Promise.all([supabase.from("office_projects").delete().eq("brand", cur.name), supabase.from("office_resources").delete().eq("brand", cur.name), paths.length && supabase.storage.from("office-files").remove(paths)]);
    toast(`Đã xoá thương hiệu ${cur.name}`); setBusy(""); setSel(null); await load(); loadBrands(true);
  };
  if (!brands) return <div className="text-sm text-slate-400">Đang tải…</div>;

  return (
    <div className="space-y-3">
      {!fixed && <p className="text-sm text-slate-500">Danh sách thương hiệu / dự án GỐC của văn phòng — dự án mới chỉ cần bấm <b>+ Thêm</b> và điền từ khoá, mọi trang (Kết nối, Khách hàng, Lịch, Dữ liệu chốt) tự nhận. Nhân viên AI lấy logo, ảnh, cảnh quay, nhạc nền ở đây khi thiết kế ảnh / làm video — ảnh cho thương hiệu nào bắt buộc có logo đúng thương hiệu đó.</p>}
      {!fixed && <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-1">
        {brands.map((b) => {
          const logo = files.some((f) => f.brand_id === b.id && f.kind === "logo");
          return <button key={b.id} onClick={() => setSel(b.id)} className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold ${sel === b.id ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{b.name}{!logo && <span title="Chưa có logo" className="h-2 w-2 rounded-full bg-amber-400" />}</button>;
        })}
        <button onClick={() => setSel("chung")} className={`shrink-0 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold ${sel === "chung" ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>🎵 Kho chung</button>
        <button onClick={addBrand} className="flex shrink-0 items-center gap-1 rounded-xl px-3 py-2 text-sm font-bold text-indigo-600 hover:bg-indigo-50"><Plus size={15} />Thêm</button>
      </div>}

      {form && (
        <div className="card grid gap-2 p-4 sm:grid-cols-2">
          <label className="text-xs font-bold text-slate-500">Tên<input value={form.name || ""} onChange={(e) => setForm({ ...form, name: e.target.value })} className={`${input} mt-1`} /></label>
          <label className="text-xs font-bold text-slate-500">Màu (mã HEX)
            <div className="mt-1 flex items-center gap-2"><input value={form.colors || ""} onChange={(e) => setForm({ ...form, colors: e.target.value })} placeholder="#C81E1E chính · #F5A623 phụ" className={input} />
              <div className="flex shrink-0 gap-1">{(form.colors || "").match(HEX)?.map((c) => <span key={c} title={c} className="h-6 w-6 rounded-md ring-1 ring-black/10" style={{ background: c }} />)}</div></div></label>
          <label className="text-xs font-bold text-slate-500">Font<input value={form.fonts || ""} onChange={(e) => setForm({ ...form, fonts: e.target.value })} placeholder="vd Asap (tiêu đề), Be Vietnam Pro (nội dung)" className={`${input} mt-1`} /></label>
          <label className="text-xs font-bold text-slate-500 sm:col-span-2">Từ khoá nhận diện (cách nhau dấu phẩy)<input value={form.keywords || ""} onChange={(e) => setForm({ ...form, keywords: e.target.value })} placeholder="vd: busansan, quán nam, mì cay — dùng để tự gom nhóm Zalo, page, TK quảng cáo, web, khách vào thương hiệu này" className={`${input} mt-1`} /></label>
          <label className="text-xs font-bold text-slate-500">Lưu ý (giọng văn, điều cấm)<textarea rows={3} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={`${input} mt-1`} /></label>
          <label className="text-xs font-bold text-slate-500 sm:col-span-2">Khối liên hệ chân bài<textarea value={form.contact || ""} onChange={(e) => setForm({ ...form, contact: e.target.value })} rows={3} placeholder="Hotline / Zalo · địa chỉ · website · fanpage" className={`${input} mt-1`} /></label>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">{ACCESS.role === "owner" && <button disabled={busy === "del"} onClick={delBrand} className="flex items-center gap-1 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50"><Trash2 size={15} />{busy === "del" ? "Đang xoá…" : "Xoá thương hiệu"}</button>}<Link to={`/thuong-hieu/${sel}/bao-cao`} className="flex items-center gap-1 whitespace-nowrap rounded-xl bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-700"><BarChart3 size={15} /><span className="sm:hidden">Báo cáo</span><span className="hidden sm:inline">Báo cáo & link khách</span></Link><span className="mr-auto" />{msg && <span className="text-xs font-semibold text-emerald-600">{msg}</span>}<button disabled={busy === "save"} onClick={saveInfo} className="flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />Lưu thông tin</button></div>
        </div>
      )}

      {cur && !fixed && <BrandResources name={cur.name} />}
      <div className="card space-y-3 p-4" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files]); }}>
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-sm font-extrabold text-slate-700">File · {mine.length}</div>
          <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại tệp" className="ml-auto rounded-xl border border-slate-200 px-2.5 py-2 text-sm font-semibold">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <label className={`flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white ${busy === "up" ? "opacity-50" : ""}`}><Upload size={15} />{busy === "up" ? "Đang tải…" : "Tải lên"}<input type="file" multiple className="hidden" onChange={(e) => { upload([...e.target.files]); e.target.value = ""; }} /></label>
        </div>
        <p className="-mt-1 text-xs text-slate-400">Chọn loại rồi tải lên (hoặc kéo thả vào đây). Logo nên là PNG nền trong suốt, có cả bản nền sáng và nền tối. Tối đa 50MB / file.</p>
        {KINDS.map(([k, label]) => {
          const list = mine.filter((f) => f.kind === k);
          if (!list.length) return null;
          return (
            <div key={k}>
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">{label}</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">{list.map((f) => (
                <div key={f.id} className="group relative rounded-xl border border-slate-100 p-1.5">
                  <Thumb f={f} />
                  <div className="mt-1 truncate text-xs font-semibold text-slate-600" title={f.name}>{f.name}</div>
                  <div className="text-xs text-slate-400">{kb(f.size)}</div>
                  <button onClick={() => remove(f)} title="Xoá" aria-label={`Xoá ${f.name}`} className="absolute right-1 top-1 flex h-9 w-9 items-center justify-center rounded-lg bg-white/90 text-slate-400 shadow-sm hover:text-rose-600 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"><Trash2 size={15} /></button>
                </div>))}</div>
            </div>
          );
        })}
        {!mine.length && <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-400">Chưa có file. {sel === "chung" ? "Kho chung dùng cho nhạc nền / tài nguyên dùng chung mọi thương hiệu." : "Bắt đầu bằng logo (PNG nền trong suốt)."}</div>}
      </div>
    </div>
  );
}
