import { useEffect, useState } from "react";
import { Sparkles, Save, CheckCircle2 } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { createTask, ACCESS } from "../lib/data.jsx";
import { toast, toastErr } from "./dialog.jsx";

// HỒ SƠ KINH DOANH 10 mục / thương hiệu (sếp chốt 10/10/2026): AI soạn nháp từ dữ liệu sẵn có → sếp sửa + bấm Xác nhận.
// NV đọc hồ sơ này mỗi khi làm việc của thương hiệu (runner gắn vào yêu cầu) → đề xuất đúng giá, biên lãi, ngưỡng chi phí.
// Khoá trùng với runner/runner.mjs (PROFILE_KEYS) và lệnh office.mjs brand profile.
export const PROFILE_FIELDS = [
  ["san_pham", "Sản phẩm / dịch vụ chính & giá bán"],
  ["bien_lai", "Biên lãi gộp (%) hoặc lãi mỗi đơn"],
  ["khach", "Khách mục tiêu (ai, ở đâu, vì sao mua)"],
  ["khac_biet", "Điểm khác biệt so với đối thủ"],
  ["doi_thu", "Đối thủ chính"],
  ["muc_tieu", "Mục tiêu tháng (doanh thu / số khách / số đơn)"],
  ["nguong_cpa", "Chi phí tối đa cho 1 khách / 1 đơn"],
  ["ngan_sach", "Ngân sách quảng cáo tháng (trần)"],
  ["kenh", "Kênh bán & chốt đơn chính"],
  ["luu_y", "Điều cấm / lưu ý (giọng văn, không ghi giá, chính sách…)"],
];
// Các mục hiện trên link khách khi hồ sơ đã xác nhận (khớp hàm office_brand_share + BrandReport); biên lãi, ngưỡng chi phí, ngân sách, lưu ý là nội bộ
const CLIENT_KEYS = new Set(["san_pham", "khach", "khac_biet", "doi_thu", "muc_tieu", "kenh"]);
export const profileTaskText = (name) => `Soạn hồ sơ kinh doanh 10 mục cho ${name}
Dùng dữ liệu có sẵn: \`node ../../runner/office.mjs brand report "${name}"\`, số quảng cáo / web / fanpage / Pancake, Dữ liệu chốt, bộ nhớ chung, website + fanpage của thương hiệu.
10 khoá JSON: ${PROFILE_FIELDS.map(([k, l]) => `${k} (${l})`).join("; ")}.
Mỗi mục ≤ 2 câu, có số khi có. Mục không có số thật → ghi "chưa có — cần sếp điền", KHÔNG bịa.
Lưu: \`node ../../runner/office.mjs brand profile "${name}" --json-file ho-so.json\` (sếp xem ở Dự án → ${name} → Hồ sơ kinh doanh).

Kết quả muốn nhận: trả lời ngắn — bao nhiêu mục đã điền, ≤ 3 mục cần sếp bổ sung.`;
export const profileFilled = (p) => PROFILE_FIELDS.filter(([k]) => String(p?.[k] || "").trim() && !/^chưa có/i.test(String(p[k]).trim())).length;

export default function BusinessProfile({ brand }) {
  const [row, setRow] = useState(null), [f, setF] = useState({}), [busy, setBusy] = useState(false), [loadErr, setLoadErr] = useState("");
  const load = () => supabase.from("office_brands").select("profile,profile_by,profile_ok_at").eq("id", brand.id).single().then(({ data, error }) => {
    if (error) { setLoadErr(error.message); return toastErr(error); }
    setLoadErr(""); setRow(data); setF(data.profile || {});
  });
  useEffect(() => { load(); }, [brand.id]);
  if (!row) return loadErr ? <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Chưa tải được (mạng chập): {loadErr} <button onClick={load} className="ml-1 font-bold underline">Thử lại</button></div> : <div className="text-sm text-slate-400">Đang tải…</div>;
  const n = profileFilled(f), dirty = JSON.stringify(f) !== JSON.stringify(row.profile || {});
  const save = async (confirm) => {
    setBusy(true);
    // Lưu nháp hồ sơ đã xác nhận = gỡ dấu xác nhận: link khách chỉ trả hồ sơ đã xác nhận nên khách không thấy nội dung nháp
    const unconfirm = !confirm && dirty && !!row.profile_ok_at;
    const patch = { profile: f, updated_at: new Date().toISOString(), ...(confirm ? { profile_by: "sep", profile_ok_at: new Date().toISOString() } : dirty ? { profile_by: "sep", profile_ok_at: null } : {}) };
    const { error } = await supabase.from("office_brands").update(patch).eq("id", brand.id);
    setBusy(false);
    if (error) return toastErr(error);
    toast(confirm ? "Đã xác nhận hồ sơ ✓ — nhân viên AI dùng từ việc tiếp theo" : unconfirm ? "Đã lưu nháp ✓ — khách tạm không thấy hồ sơ cho tới khi bạn bấm Xác nhận" : "Đã lưu ✓");
    load();
  };
  const draft = async () => {
    setBusy(true);
    try {
      await createTask({ assignee: "10-chien-luoc", priority: "thuong", text: profileTaskText(brand.name) });
      toast("Đã giao NV Chiến lược KD soạn hồ sơ ✓");
    } catch (e) { toastErr(e); }
    setBusy(false);
  };
  const st = row.profile_ok_at ? ["bg-emerald-100 text-emerald-700", `Sếp đã xác nhận ${new Date(row.profile_ok_at).toLocaleDateString("vi-VN")}`]
    : n ? ["bg-amber-100 text-amber-800", row.profile_by === "ai" ? "AI soạn nháp — chờ sếp xác nhận" : "Bản nháp, chưa xác nhận"] : ["bg-slate-100 text-slate-500", "Chưa có hồ sơ"];
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[15px] font-extrabold text-slate-800">Hồ sơ kinh doanh · {n}/10</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${st[0]}`}>{st[1]}</span>
        {ACCESS.role === "owner" && <button disabled={busy} onClick={draft} className="ml-auto flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-700 disabled:opacity-40 md:min-h-[36px]"><Sparkles size={14} />{n ? "Nhờ AI soạn lại" : "Nhờ AI soạn nháp"}</button>}
      </div>
      <div className="text-xs text-slate-500">Nhân viên AI đọc hồ sơ này mỗi khi làm việc của {brand.name}: đề xuất đúng giá, biên lãi, ngưỡng chi phí. Sửa trực tiếp rồi bấm Xác nhận. Mục có nhãn "Khách thấy" hiện trên link báo cáo khi hồ sơ đã xác nhận.</div>
      {dirty && row.profile_ok_at && <div className="rounded-xl bg-amber-50 px-3 py-2 text-[12px] text-amber-900">Bạn đang sửa hồ sơ đã xác nhận. Bấm <b>Xác nhận đúng</b> để khách thấy bản mới. Bấm <b>Lưu nháp</b> thì dấu xác nhận bị gỡ, khách tạm không thấy hồ sơ.</div>}
      <div className="grid gap-3 sm:grid-cols-2">
        {PROFILE_FIELDS.map(([k, l], i) => (
          <label key={k} className="block">
            <span className="mb-1 block text-[12px] font-bold text-slate-600">{i + 1}. {l}{CLIENT_KEYS.has(k) && <span className="ml-1.5 whitespace-nowrap rounded bg-sky-50 px-1 py-0.5 text-xs font-bold text-sky-700">Khách thấy</span>}</span>
            <textarea value={f[k] || ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} rows={2}
              className={`w-full resize-y rounded-xl border px-3 py-2 text-sm outline-none focus:border-indigo-400 ${/^chưa có/i.test(f[k] || "") ? "border-amber-300 bg-amber-50/50" : "border-slate-200"}`} />
          </label>
        ))}
      </div>
      {ACCESS.role === "owner" && <div className="flex flex-wrap justify-end gap-2">
        <button disabled={busy || !dirty} onClick={() => save(false)} className="flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-sm font-bold text-slate-700 ring-1 ring-slate-200 disabled:opacity-40"><Save size={15} />Lưu nháp</button>
        <button disabled={busy || n < 6} title={n < 6 ? "Cần điền ít nhất 6/10 mục" : ""} onClick={() => save(true)} className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-40"><CheckCircle2 size={15} />Xác nhận đúng</button>
      </div>}
    </section>
  );
}
