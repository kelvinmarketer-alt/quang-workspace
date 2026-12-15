import { useState } from "react";
import { Save, Building2, Package, UserRound, Briefcase, Wand2 } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { toast } from "./dialog.jsx";
import { chOf } from "../lib/kpi.js";

// THÔNG TIN KHÁCH HÀNG trên link báo cáo (sếp chốt 14/10/2026): doanh nghiệp + gói dịch vụ & thời hạn + người phụ trách bên mình + hồ sơ kinh doanh.
// Lưu ở office_brands.client_info; hàm office_brand_share chỉ trả đúng các khoá dưới đây. KHÔNG có ô phí dịch vụ (khách không thấy tiền dịch vụ).
export const CLIENT_GROUPS = [
  ["biz", "Thông tin doanh nghiệp", Building2, [["company", "Tên công ty / hộ kinh doanh"], ["tax_id", "Mã số thuế"], ["address", "Địa chỉ"], ["hotline", "Hotline"], ["website", "Website"], ["fanpage", "Fanpage"],
    ["contact_name", "Người liên hệ bên khách"], ["contact_role", "Chức vụ người liên hệ"], ["contact_phone", "SĐT người liên hệ"]]],
  ["pkg", "Gói dịch vụ & thời hạn", Package, [["package", "Gói dịch vụ"], ["scope", "Phạm vi công việc (kênh, đầu việc)"], ["start", "Ngày bắt đầu", "date"], ["end", "Ngày kết thúc", "date"],
    ["kpi", "KPI cam kết"], ["ad_budget", "Ngân sách quảng cáo / tháng (khách chi cho nền tảng)"]]],
  ["pm", "Người phụ trách bên 2BKIN", UserRound, [["pm_name", "Họ tên quản lý dự án"], ["pm_phone", "SĐT"], ["pm_zalo", "Zalo"], ["pm_email", "Email"]]],
];
// Nhãn ngắn khi XEM trên điện thoại (cột nhãn hẹp 38%), máy tính và ô nhập giữ nhãn đủ
const VIEW_SHORT = { company: "Tên công ty", contact_name: "Người liên hệ", contact_role: "Chức vụ", contact_phone: "SĐT liên hệ", scope: "Phạm vi", ad_budget: "Ngân sách QC", pm_name: "Quản lý dự án" };
const PROFILE_SHOW = [["san_pham", "Sản phẩm / dịch vụ chính"], ["khach", "Khách mục tiêu"], ["khac_biet", "Điểm khác biệt"], ["doi_thu", "Đối thủ chính"], ["muc_tieu", "Mục tiêu"], ["kenh", "Kênh bán & chốt đơn"]];
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const dmy = (s) => (/^\d{4}-\d\d-\d\d$/.test(s || "") ? `${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s);
const href = (k, v) => (k === "website" || k === "fanpage" ? (/^https?:\/\//.test(v) ? v : `https://${v}`) : /phone|hotline|zalo/.test(k) ? `tel:${String(v).replace(/[^\d+]/g, "")}` : k === "pm_email" ? `mailto:${v}` : null);

// Sếp nhập (Dự án → thương hiệu → Hồ sơ KD)
export function ClientInfoEditor({ brand, onSaved }) {
  const [f, setF] = useState(() => ({ ...(brand.client_info || {}) })), [busy, setBusy] = useState(false);
  // Điền nhanh từ ô liên hệ có sẵn (hotline / website / địa chỉ) — chỉ điền ô đang trống
  const prefill = () => {
    const c = String(brand.contact || ""), n = { ...f }, put = (k, v) => { if (v && !String(n[k] || "").trim()) n[k] = v.trim(); };
    put("hotline", c.match(/(?:hotline|sđt|điện thoại)[^\d]*([\d .]{9,14})/i)?.[1]);
    put("website", c.match(/(?:website|web)[:\s]*([a-z0-9.-]+\.[a-z]{2,}[^\s]*)/i)?.[1] || (/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(c.trim()) ? c.trim() : ""));
    put("address", c.match(/địa chỉ[:\s]*([^\n]+)/i)?.[1]);
    put("company", brand.name);
    setF(n);
  };
  const save = async () => {
    setBusy(true);
    const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => v));
    const { error } = await supabase.from("office_brands").update({ client_info: clean, updated_at: new Date().toISOString() }).eq("id", brand.id);
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("Đã lưu ✓ — hiện ở tab Thông tin trên link khách"); onSaved?.(clean);
  };
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="text-[15px] font-extrabold text-slate-800">Thông tin khách hàng</h3>
        <span className="text-[12px] text-slate-400">hiện ở tab "Thông tin" trên link báo cáo khách · không ghi phí dịch vụ</span>
        {brand.contact && <button onClick={prefill} className="ml-auto flex min-h-[44px] md:min-h-[40px] items-center gap-1 rounded-lg bg-violet-50 px-2.5 text-xs font-bold text-violet-700"><Wand2 size={13} />Điền từ dữ liệu có sẵn</button>}</div>
      {CLIENT_GROUPS.map(([g, label, I, fields]) => (
        <div key={g}>
          <div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-slate-400"><I size={14} />{label}</div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{fields.map(([k, l, type]) => (
            <label key={k} className="text-xs font-bold text-slate-500">{l}
              <input type={type || "text"} value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} className={`${input} mt-0.5`} /></label>))}</div>
        </div>))}
      <div className="flex justify-end"><button disabled={busy} onClick={save} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />{busy ? "Đang lưu…" : "Lưu thông tin khách"}</button></div>
    </section>
  );
}

// Khách xem (link /t/ → tab Thông tin)
export function ClientInfoView({ info, brandName }) {
  const c = info?.client || {}, p = info?.profile || {}, team = info?.team || [];
  const groups = CLIENT_GROUPS.map(([g, label, I, fields]) => [g, label, I, fields.filter(([k]) => c[k])]).filter((x) => x[3].length);
  const prof = PROFILE_SHOW.filter(([k]) => p[k]);
  if (!groups.length && !prof.length && !team.length) return <div className="card p-6 text-center text-sm text-slate-500">Chưa có thông tin dự án.</div>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4 [&>*]:min-w-0 [&>*]:flex-[1_1_320px]">
        {groups.map(([g, label, I, fields]) => (
          <section key={g} className="card p-4">
            <h3 className="mb-2 flex items-center gap-2 text-[15px] font-extrabold text-slate-800"><span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50"><I size={16} className="text-indigo-600" /></span>{label}</h3>
            <dl className="space-y-1.5">{fields.map(([k, l]) => { const v = /^(start|end)$/.test(k) ? dmy(c[k]) : c[k], h = href(k, c[k]);
              return <div key={k} className="grid grid-cols-[minmax(0,38%)_1fr] gap-2 text-[13px]"><dt className="text-slate-500">{VIEW_SHORT[k] ? <><span className="sm:hidden">{VIEW_SHORT[k]}</span><span className="hidden sm:inline">{l.replace(/ \(.*\)$/, "")}</span></> : l.replace(/ \(.*\)$/, "")}</dt><dd className="min-w-0 break-words font-semibold text-slate-800">{h ? <a href={h} target={h.startsWith("http") ? "_blank" : undefined} rel="noreferrer" className="text-indigo-600 hover:underline">{v}</a> : v}</dd></div>; })}</dl>
          </section>))}
      </div>
      {team.length > 0 && <section className="card p-4">
        <h3 className="mb-2 text-[15px] font-extrabold text-slate-800">Đội ngũ phụ trách {brandName}</h3>
        <div className="flex flex-wrap gap-2">{team.map((t) => <div key={t.name} className="flex min-w-[200px] flex-1 items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2"><span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-indigo-100 text-sm font-extrabold text-indigo-700">{t.name.trim().split(/\s+/).at(-1)?.[0] || "?"}</span>
          <div className="min-w-0"><div className="truncate text-[13px] font-bold text-slate-800">{t.name}</div><div className="truncate text-xs text-slate-500">{[t.title, ...(t.channels || []).map(chName)].filter(Boolean).join(" · ")}</div></div></div>)}</div>
        <div className="mt-2 text-xs text-slate-400">Số việc từng người làm trong tháng xem ở tab Kế hoạch & chỉ tiêu.</div>
      </section>}
      {prof.length > 0 && <section className="card p-4">
        <h3 className="mb-2 flex items-center gap-2 text-[15px] font-extrabold text-slate-800"><span className="grid h-8 w-8 place-items-center rounded-xl bg-indigo-50"><Briefcase size={16} className="text-indigo-600" /></span>Hồ sơ kinh doanh</h3>
        <dl className="grid gap-3 sm:grid-cols-2">{prof.map(([k, l]) => <div key={k}><dt className="text-xs font-bold uppercase tracking-wide text-slate-400">{l}</dt><dd className="mt-0.5 whitespace-pre-line text-[13px] text-slate-700">{p[k]}</dd></div>)}</dl>
      </section>}
    </div>
  );
}
const chName = (k) => chOf(k).l;
