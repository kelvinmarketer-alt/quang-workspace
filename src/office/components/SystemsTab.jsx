import { useEffect, useState } from "react";
import { Plus, Trash2, ExternalLink, Github, RefreshCw, ChevronRight } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { useBrandList } from "../lib/brands.js";
import { timeAgo } from "../lib/meta.js";
import { ask, toast, toastErr } from "./dialog.jsx";

// HỆ THỐNG từng dự án (13/10/2026): app, web, bot tự động, worker. Máy văn phòng kiểm 30 phút / lần (web mở được không, bot GitHub chạy lỗi / bị tắt),
// hỏng thì báo sếp. Nhân viên AI tra bằng `office.mjs systems`.
const KIND = { app: ["App", "bg-indigo-50 text-indigo-700"], web: ["Web", "bg-sky-50 text-sky-700"], bot: ["Bot", "bg-amber-50 text-amber-800"], worker: ["Worker", "bg-slate-100 text-slate-600"] };
const input = "rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";

export default function SystemsTab() {
  const brands = useBrandList().map((b) => b.name);
  // Đợt 3 rà UX: 34 mục làm trang dài 6.000px trên đt → mặc định thu gọn, nhóm có lỗi tự mở; lọc "Chỉ mục lỗi"
  const [open, setOpen] = useState({}), [onlyBad, setOnlyBad] = useState(false);
  const [rows, setRows] = useState(null), [f, setF] = useState({ brand: "", kind: "web", name: "", url: "", repo: "", host: "", note: "" }), [sum, setSum] = useState(null);
  const load = async () => {
    const [r, h] = await Promise.all([supabase.from("office_systems").select("*").order("brand").order("kind").order("name"), supabase.from("office_health").select("detail,updated_at").eq("key", "systems").maybeSingle()]);
    if (r.error) return toastErr(r.error);
    setRows(r.data); setSum(h.data);
  };
  useEffect(() => { load(); }, []);
  if (!rows) return <div className="text-sm text-slate-400">Đang tải…</div>;
  const add = async () => {
    if (!f.name.trim() || (!f.url.trim() && !f.repo.trim())) return toast("Cần tên + link (web / app) hoặc repo GitHub (bot)", "err");
    if (f.url && !/^https?:\/\//.test(f.url.trim())) return toast("Link phải bắt đầu bằng https://", "err");
    const repo = f.repo.trim().replace(/^https?:\/\/github\.com\//, "").replace(/\/+$/, "") || null;
    const { error } = await supabase.from("office_systems").insert({ owner_id: ACCESS.ownerId, brand: f.brand || null, kind: f.kind, name: f.name.trim(), url: f.url.trim() || null, repo, host: f.host.trim() || null, note: f.note.trim() || null });
    if (error) return toastErr(error);
    setF({ ...f, name: "", url: "", repo: "", host: "", note: "" }); toast("Đã thêm ✓ — máy văn phòng kiểm trong ≤ 30 phút"); load();
  };
  const toggle = async (s) => { const { error } = await supabase.from("office_systems").update({ active: !s.active, updated_at: new Date().toISOString() }).eq("id", s.id); error ? toastErr(error) : load(); };
  const del = async (s) => { if (!(await ask(`Bỏ "${s.name}" khỏi danh sách theo dõi? (không đụng tới app / web thật)`, { danger: true, ok: "Bỏ" }))) return; const { error } = await supabase.from("office_systems").delete().eq("id", s.id); error ? toastErr(error) : load(); };
  const recheck = async () => { await supabase.from("office_health").update({ detail: { ...(sum?.detail || {}), at: "2000-01-01T00:00:00Z" } }).eq("key", "systems"); toast("Đã yêu cầu kiểm lại — kết quả trong ~5 phút"); };
  const isBad = (r) => r.active && r.last_ok === false;
  const shown = onlyBad ? rows.filter(isBad) : rows;
  const groups = [...new Set(shown.map((r) => r.brand || "Chung"))];
  const bad = rows.filter(isBad).length;
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center gap-3 p-4 text-sm text-slate-600">
        <div className="min-w-0 flex-[1_1_300px]">App, web, bot tự động và worker của các dự án. Máy văn phòng kiểm <b>30 phút / lần</b>: web có mở được không, bot GitHub có chạy lỗi / bị GitHub tự tắt không. Hỏng → báo anh ngay.
          <div className="mt-1 text-[12px] text-slate-400">{sum?.detail?.at && !sum.detail.at.startsWith("2000") ? `Kiểm gần nhất ${timeAgo(sum.detail.at)} · ` : ""}{rows.filter((r) => r.active).length} mục đang theo dõi · <b className={bad ? "text-rose-600" : "text-emerald-600"}>{bad} lỗi</b>{sum?.detail && sum.detail.github === false ? " · máy kiểm chưa có quyền GitHub (repo riêng tư chưa xem được)" : ""}</div></div>
        <button onClick={() => setOnlyBad(!onlyBad)} aria-pressed={onlyBad} className={`min-h-[44px] md:min-h-[38px] rounded-xl px-3 py-2.5 text-xs font-bold ring-1 ${onlyBad ? "bg-rose-600 text-white ring-rose-600" : "bg-white text-slate-700 ring-slate-200"}`}>Chỉ mục lỗi ({bad})</button>
        <button onClick={recheck} className="flex items-center gap-1.5 rounded-xl bg-white px-3 py-2.5 text-xs font-bold text-slate-700 ring-1 ring-slate-200"><RefreshCw size={13} />Kiểm lại ngay</button>
      </div>
      {onlyBad && !bad && <div className="card p-4 text-sm text-emerald-700">Không có mục nào lỗi ✓</div>}
      {groups.map((g) => { const items = shown.filter((r) => (r.brand || "Chung") === g), nBad = items.filter(isBad).length, isOpen = onlyBad || (open[g] ?? nBad > 0); return (
        <section key={g} className="card overflow-hidden">
          <button onClick={() => setOpen({ ...open, [g]: !isOpen })} aria-expanded={isOpen} className={`flex min-h-[44px] w-full items-center gap-2 bg-slate-50/60 px-4 py-2 text-left text-[13px] font-extrabold text-slate-700 ${isOpen ? "border-b border-slate-100" : ""}`}>
            <ChevronRight size={16} className={`shrink-0 text-slate-400 transition ${isOpen ? "rotate-90" : ""}`} /><span className="min-w-0 flex-1 truncate">{g}</span>
            <span className="shrink-0 text-[12px] font-bold text-slate-400">{items.length} mục</span>{nBad > 0 && <span className="shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[12px] font-bold text-rose-700">{nBad} lỗi</span>}</button>
          {isOpen && <div className="divide-y divide-slate-100">{items.map((s) => (
            <div key={s.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 ${s.active ? "" : "opacity-50"}`}>
              <span title={s.last_status || "chưa kiểm"} className={`h-2.5 w-2.5 shrink-0 rounded-full ${s.last_ok === false ? "bg-rose-500" : s.last_ok ? "bg-emerald-500" : "bg-slate-300"}`} />
              <span className={`w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-bold ${KIND[s.kind][1]}`}>{KIND[s.kind][0]}</span>
              <div className="min-w-0 flex-[1_1_260px]">
                <div className="flex flex-wrap items-center gap-x-2 text-[13.5px] font-bold text-slate-800">{s.name}
                  {s.url && <a href={s.url} target="_blank" rel="noreferrer" className="flex md:min-h-9 items-center gap-0.5 text-xs font-semibold text-indigo-600">{s.url.replace(/^https?:\/\//, "").replace(/\/$/, "")}<ExternalLink size={11} /></a>}
                  {s.repo && <a href={`https://github.com/${s.repo}/actions`} target="_blank" rel="noreferrer" className="flex md:min-h-9 items-center gap-0.5 text-xs font-semibold text-slate-500"><Github size={11} />{s.repo.split("/")[1]}</a>}</div>
                <div className={`text-xs ${s.last_ok === false ? "font-semibold text-rose-600" : "text-slate-400"}`}>{s.last_status || "chưa kiểm"}{s.last_run_at ? ` · bot chạy ${timeAgo(s.last_run_at)}` : ""}{s.host ? ` · ${s.host}` : ""}{s.note ? ` · ${s.note}` : ""}</div>
              </div>
              <button onClick={() => toggle(s)} title={s.active ? "Bấm để tạm ngừng theo dõi" : "Bấm để theo dõi lại"} className="min-h-[44px] md:min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-500 ring-1 ring-slate-200">{s.active ? "Đang theo dõi" : "Đã tắt"}</button>
              <button onClick={() => del(s)} title="Bỏ khỏi danh sách" className="rounded-lg p-2.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
            </div>))}</div>}
        </section>
      ); })}
      <section className="card space-y-2 p-4">
        <div className="text-[13px] font-extrabold text-slate-800">Thêm app / web / bot</div>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Thương hiệu" value={f.brand} onChange={(e) => setF({ ...f, brand: e.target.value })} className={`${input} flex-[1_1_200px]`}><option value="">— Thương hiệu —</option>{brands.map((b) => <option key={b}>{b}</option>)}</select>
          <select aria-label="Loại" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={input}>{Object.entries(KIND).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <input aria-label="Tên app / web / bot" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Tên — vd App vận hành, Bot báo cáo sáng" className={`${input} flex-[1_1_200px]`} />
          <input aria-label="Link web / app" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="Link https://… (web / app)" className={`${input} flex-[1_1_220px]`} />
          <input aria-label="Repo GitHub" value={f.repo} onChange={(e) => setF({ ...f, repo: e.target.value })} placeholder="Repo GitHub chủ/tên (bot)" className={`${input} flex-[1_1_200px]`} />
          <input aria-label="Chạy ở đâu" value={f.host} onChange={(e) => setF({ ...f, host: e.target.value })} placeholder="Chạy ở đâu (Cloudflare, AZDIGI…)" className={`${input} flex-[1_1_180px]`} />
          <button onClick={add} className="flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white"><Plus size={15} />Thêm</button>
        </div>
      </section>
    </div>
  );
}
