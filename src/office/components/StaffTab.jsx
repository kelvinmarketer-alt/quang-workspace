import { useEffect, useRef, useState } from "react";
import { Plus, Trash2, Pencil, Save, X, UserRound, Copy } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { useBrandList } from "../lib/brands.js";
import { timeAgo } from "../lib/meta.js";
import { ask, toast, toastErr } from "./dialog.jsx";
import { humanErr } from "../lib/human.js";
import { STAFF_FEATURES, PERM_PRESETS, can, permsAll } from "../lib/staffPerms.js";
import { BASE } from "../lib/base.js";

// NHÂN VIÊN DỰ ÁN (người thật, sếp chốt 14/10/2026): mỗi người chỉ thấy thương hiệu được giao — xem chỉ tiêu số lượng, ghi / tick việc, dán link.
// Không thấy chi phí, doanh thu, thương hiệu khác, không giao việc cho AI. Tên + việc từng người hiện trên link báo cáo khách.
// Sếp chỉ thêm email; NV tự tạo tài khoản ở trang đăng nhập (Đăng ký) bằng đúng email đó.
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const EMPTY = { email: "", name: "", phone: "", title: "", brands: [], view_brands: [], perms: permsAll({}) };
const NEXT = { "": "xem", xem: "sua", sua: "" }; // bảng phân quyền: bấm ô = Không → Xem → Sửa → Không
// quyền từng dự án (giống bảng quyền thành viên QWS): Không / Xem (xem tiến độ) / Sửa (tick tiến độ, ghi việc, dán link)
const LEVELS = [["", "Không", "bg-slate-200 text-slate-600"], ["xem", "Xem", "bg-sky-500 text-white"], ["sua", "Sửa", "bg-emerald-500 text-white"]];
const levelOf = (f, id) => (f.brands.includes(id) ? "sua" : f.view_brands.includes(id) ? "xem" : "");
const setLevel = (f, id, lv) => ({ ...f, brands: lv === "sua" ? [...new Set([...f.brands, id])] : f.brands.filter((x) => x !== id), view_brands: lv === "xem" ? [...new Set([...f.view_brands, id])] : f.view_brands.filter((x) => x !== id) });

export default function StaffTab() {
  const brands = useBrandList();
  const [rows, setRows] = useState(null), [f, setF] = useState(null), [busy, setBusy] = useState(false);
  const formRef = useRef(null);
  useEffect(() => { if (f) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [f?.old, !!f]);
  const load = async () => { const { data, error } = await supabase.from("office_staff").select("*").order("active", { ascending: false }).order("name"); if (error) return toastErr(error); setRows(data || []); };
  useEffect(() => { load(); }, []);
  const save = async () => {
    const email = f.email.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(email)) return toast("Email chưa đúng", "err");
    if (!f.name.trim()) return toast("Cần tên nhân viên (hiện trên báo cáo khách)", "err");
    if (!f.brands.length && !f.view_brands.length) return toast("Chọn quyền Xem hoặc Sửa cho ít nhất 1 dự án", "err");
    setBusy(true);
    const row = { name: f.name.trim(), phone: f.phone.trim() || null, title: f.title.trim() || null, brands: f.brands, view_brands: f.view_brands, perms: f.perms };
    const r = f.old ? await supabase.from("office_staff").update(row).eq("email", f.old) : await supabase.from("office_staff").insert({ ...row, owner_id: ACCESS.ownerId, email });
    setBusy(false);
    if (r.error) return toast(/duplicate|unique/i.test(r.error.message) ? "Email này đã có trong danh sách" : humanErr(r.error.message), "err");
    toast(f.old ? "Đã lưu ✓" : "Đã thêm ✓ — gửi hướng dẫn đăng nhập cho nhân viên");
    setF(null); load();
  };
  // đổi quyền 1 dự án ngay trên bảng (không cần mở form)
  const setCell = async (s, id) => {
    const nx = setLevel({ brands: s.brands, view_brands: s.view_brands || [] }, id, NEXT[levelOf({ brands: s.brands, view_brands: s.view_brands || [] }, id)]);
    setRows((r) => r.map((x) => (x.email === s.email ? { ...x, ...nx } : x)));
    const { error } = await supabase.from("office_staff").update(nx).eq("email", s.email);
    if (error) { toastErr(error); load(); }
  };
  // Khoá / mở lại: hỏi lại cả 2 chiều (đổi quyền vào của người thật)
  const toggle = async (s) => {
    const pj = [...s.brands, ...(s.view_brands || [])].map(bname).filter(Boolean).join(", ") || "chưa có dự án nào";
    if (!(await ask(s.active ? `Khoá ${s.name}?\n\nNgười này mất quyền vào ngay cho tới khi anh mở lại; việc đã ghi vẫn giữ trên báo cáo.` : `Mở lại quyền cho ${s.name}?\n\nNgười này vào lại được các dự án đã giao: ${pj}.`, { danger: s.active, ok: s.active ? "Khoá" : "Mở lại" }))) return;
    const { error } = await supabase.from("office_staff").update({ active: !s.active }).eq("email", s.email); if (error) return toastErr(error);
    toast(s.active ? `Đã khoá ${s.name}` : `Đã mở lại quyền cho ${s.name}`); load();
  };
  const del = async (s) => {
    if (!(await ask(`Gỡ ${s.name} khỏi nhân viên dự án? Người này mất quyền vào ngay; việc đã ghi vẫn giữ trên báo cáo.`, { danger: true, ok: "Gỡ" }))) return;
    const { error } = await supabase.from("office_staff").delete().eq("email", s.email); if (error) return toastErr(error); load();
  };
  const guide = (s) => `Chào ${s.name}, anh/chị được giao dự án ${[...s.brands, ...(s.view_brands || [])].map((id) => brands.find((b) => b.id === id)?.name).filter(Boolean).join(", ")} trên Văn phòng AI.\n1. Mở ${location.origin}${BASE}/\n2. Bấm "Tạo tài khoản", nhập đúng email ${s.email} + mật khẩu tự đặt, rồi bấm link xác nhận trong hộp thư.\n3. Đăng nhập → mục "Checklist theo ngày": xong việc nào thì tick ô vuông (dán link bài nếu có). Lọc "Việc của tôi" để xem việc được giao. Tick xong được tính ngay vào tiến độ và hiện trên báo cáo gửi khách.`;
  const bname = (id) => brands.find((b) => b.id === id)?.name;
  if (!rows) return <div className="text-sm text-slate-400">Đang tải…</div>;
  return (
    <div className="space-y-3">
      <div className="card p-4 text-[13px] text-slate-600">
        <b className="text-slate-800">Nhân viên dự án</b> = người thật, phân quyền <b>từng dự án: Không / Xem / Sửa</b>. Quyền Sửa: tick xong việc trong checklist theo ngày, ghi việc, dán link kết quả.
        Không thấy chi phí, doanh thu, thương hiệu khác, không giao việc cho AI. Tên + số việc từng người hiện ở mục <b>Đội ngũ phụ trách</b> trên link báo cáo khách.
        <div className="mt-1 text-[12px] text-slate-500">Mỗi người còn được <b>bật / tắt từng tính năng</b> (tick checklist, ghi thêm việc, giao việc, xem báo cáo khách…) — bấm ✎ ở từng người. Giao việc: mục <b>Checklist</b> → chọn dự án → "Giao cho…" từng việc, hoặc Dự án → thương hiệu → Chỉ tiêu → "Phụ trách" cả kênh.</div>
      </div>
      {f ? (
        <div ref={formRef} className="card scroll-mt-20 space-y-2 border-2 border-indigo-100 p-4">
          <div className="text-sm font-extrabold text-slate-700">{f.old ? `Sửa ${f.old}` : "Thêm nhân viên dự án"}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={f.email} disabled={!!f.old} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Email đăng nhập" className={`${input} disabled:opacity-60`} />
            <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Họ tên (khách thấy)" className={input} />
            <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Chức danh — vd Content, Chạy quảng cáo" className={input} />
            <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="SĐT / Zalo (chỉ sếp thấy)" className={input} />
          </div>
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Quyền từng dự án</div>
          <div className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-100">{brands.map((b) => { const lv = levelOf(f, b.id); return (
            <div key={b.id} className="flex items-center gap-2 px-3 py-1.5">
              <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-slate-700">{b.name}</span>
              <div className="flex shrink-0 rounded-lg bg-slate-100 p-0.5">{LEVELS.map(([k, l, on]) => <button key={k} onClick={() => setF(setLevel(f, b.id, k))} aria-pressed={lv === k}
                className={`min-h-[34px] min-w-[52px] rounded-md px-2 text-[12px] font-bold ${lv === k ? on : "text-slate-500"}`}>{l}</button>)}</div>
            </div>); })}</div>
          <div className="flex flex-wrap gap-3 text-[12px] font-bold">
            <button onClick={() => setF({ ...f, brands: [], view_brands: brands.map((b) => b.id) })} className="text-sky-600">Chỉ xem tất cả</button>
            <button onClick={() => setF({ ...f, brands: brands.map((b) => b.id), view_brands: [] })} className="text-emerald-600">Toàn quyền sửa</button>
            <button onClick={() => setF({ ...f, brands: [], view_brands: [] })} className="text-slate-400">Bỏ hết</button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1"><span className="text-xs font-bold uppercase tracking-wide text-slate-400">Tính năng được dùng</span>
            {PERM_PRESETS.map(([l, v]) => <button key={l} onClick={() => setF({ ...f, perms: { ...v } })} className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-bold text-slate-600 hover:bg-indigo-50 hover:text-indigo-700">{l}</button>)}</div>
          <div className="grid gap-1 sm:grid-cols-2">{STAFF_FEATURES.map(([k, l, , tip]) => (
            <label key={k} className={`flex cursor-pointer items-start gap-2 rounded-xl px-3 py-2 ring-1 ${f.perms[k] ? "bg-indigo-50/60 ring-indigo-100" : "ring-slate-100"}`}>
              <input type="checkbox" checked={!!f.perms[k]} onChange={(e) => setF({ ...f, perms: { ...f.perms, [k]: e.target.checked } })} className="mt-0.5" />
              <span className="min-w-0"><span className="block text-[13px] font-bold text-slate-700">{l}</span><span className="block text-xs leading-snug text-slate-500">{tip}</span></span>
            </label>))}</div>
          <div className="text-xs text-slate-400"><b>Xem</b>: xem checklist & tiến độ dự án. <b>Sửa</b>: thêm tick xong việc, ghi việc, dán link. Không dự án nào: không thấy gì. Không bao giờ thấy chi phí / doanh thu.</div>
          <div className="flex justify-end gap-2 pt-1">
            <button onClick={() => setF(null)} className="flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100"><X size={15} />Huỷ</button>
            <button disabled={busy} onClick={save} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />{busy ? "Đang lưu…" : "Lưu"}</button>
          </div>
        </div>
      ) : <button onClick={() => setF({ ...EMPTY })} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-sm font-bold text-white"><Plus size={16} />Thêm nhân viên dự án</button>}
      {rows.length > 0 && <div className="card overflow-x-auto p-0">
        <div className="flex flex-wrap items-baseline gap-2 border-b border-slate-100 px-3 py-2"><b className="text-[14px] text-slate-800">Bảng phân quyền dự án</b><span className="text-xs text-slate-400">bấm ô để đổi: — Không → 👁 Xem → ✎ Sửa (lưu ngay)</span></div>
        <table className="w-full text-[12.5px]">
          <thead><tr className="text-left text-xs font-bold text-slate-400"><th className="sticky left-0 z-10 bg-white px-3 py-2">Nhân viên</th>{brands.map((b) => <th key={b.id} className="px-1.5 py-2 text-center"><span className="block max-w-[6.5rem] truncate" title={b.name}>{b.name}</span></th>)}</tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((s) => (
            <tr key={s.email} className={s.active ? "" : "opacity-50"}>
              <td className="sticky left-0 z-10 whitespace-nowrap bg-white px-3 py-1.5 font-bold text-slate-700">{s.name}</td>
              {brands.map((b) => { const lv = levelOf({ brands: s.brands, view_brands: s.view_brands || [] }, b.id), L = LEVELS.find((x) => x[0] === lv);
                return <td key={b.id} className="px-1 py-1 text-center"><button onClick={() => setCell(s, b.id)} title={`${s.name} · ${b.name}: ${L[1]} — bấm để đổi`}
                  className={`min-h-[34px] w-full min-w-[52px] rounded-md px-1.5 text-xs font-bold ${lv ? L[2] : "bg-slate-50 text-slate-300 hover:bg-slate-100"}`}>{lv === "sua" ? "✎ Sửa" : lv === "xem" ? "👁 Xem" : "—"}</button></td>; })}
            </tr>))}</tbody>
        </table>
      </div>}
      {rows.map((s) => (
        <div key={s.email} className={`card flex flex-wrap items-center gap-3 p-3 ${s.active ? "" : "opacity-60"}`}>
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-600"><UserRound size={18} /></span>
          <div className="min-w-0 flex-[1_1_220px]">
            <div className="truncate text-sm font-extrabold text-slate-800">{s.name}{s.title && <span className="ml-1.5 text-[12px] font-semibold text-slate-400">· {s.title}</span>}</div>
            <div className="truncate text-[12px] text-slate-500">{s.email}{s.phone && ` · ${s.phone}`} · {s.last_seen_at ? `vào lần cuối ${timeAgo(s.last_seen_at)}` : <span className="font-semibold text-amber-700">chưa đăng nhập</span>}</div>
            <div className="mt-1 flex flex-wrap gap-1">{s.brands.map((id) => bname(id) && <span key={id} className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-xs font-bold text-emerald-700">✎ {bname(id)}</span>)}
              {(s.view_brands || []).map((id) => bname(id) && <span key={id} className="rounded-md bg-sky-50 px-1.5 py-0.5 text-xs font-bold text-sky-700">👁 {bname(id)}</span>)}</div>
            <div className="mt-1 text-xs text-slate-500">Tính năng: {STAFF_FEATURES.filter(([k]) => can(s, k)).map(([, l]) => l).join(" · ") || <span className="text-rose-600">đã tắt hết</span>}</div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <button onClick={() => { navigator.clipboard?.writeText(guide(s)); toast("Đã chép hướng dẫn — dán gửi Zalo cho nhân viên"); }} title="Chép hướng dẫn đăng nhập" className="rounded-lg p-2.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><Copy size={16} /></button>
            <button onClick={() => setF({ ...EMPTY, ...s, phone: s.phone || "", title: s.title || "", view_brands: s.view_brands || [], perms: permsAll(s), old: s.email })} title="Sửa" className="rounded-lg p-2.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><Pencil size={16} /></button>
            <button role="switch" aria-checked={s.active} onClick={() => toggle(s)} title={s.active ? "Đang mở quyền — bấm để khoá" : "Đang khoá — bấm để mở"} className={`relative h-6 w-11 rounded-full transition after:absolute after:-inset-3 ${s.active ? "bg-emerald-500" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${s.active ? "left-[22px]" : "left-0.5"}`} /></button>
            <button onClick={() => del(s)} title="Gỡ" className="rounded-lg p-2.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
          </div>
        </div>))}
      {!rows.length && !f && <div className="card p-6 text-center text-sm text-slate-500">Chưa có nhân viên dự án nào.</div>}
    </div>
  );
}
