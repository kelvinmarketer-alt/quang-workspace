import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";
import { ACCESS } from "./data.jsx";

// Danh sách thương hiệu / dự án GỐC = Kho thương hiệu (office_brands) + từ khoá nhận diện (sếp tự thêm/sửa ở Kiến thức → Kho thương hiệu).
// off = khách đã off bên Quang Workspace (máy chạy tự đồng bộ): vẫn nằm trong danh sách để gom đúng page / nhóm Zalo, nhưng các màn làm việc thì ẩn.
// Dùng để tự gom nhóm Zalo, page, TK quảng cáo, web, khách hàng, dữ liệu chốt theo thương hiệu — dự án mới chỉ cần thêm thương hiệu, không sửa code.
import { foldVi as normVi } from "./text.js";
export { normVi };
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const toRx = (b) => {
  const ks = [b.name, ...String(b.keywords || "").split(/[,;\n]/)].map((k) => normVi(k).trim()).filter((k) => k.length >= 2);
  // từ khoá ngắn (≤ 5 ký tự, vd "trang", "bic") chỉ khớp NGUYÊN TỪ để không gom nhầm "Thu Trang", "bicycle"…
  return ks.length ? new RegExp(ks.map((k) => (k.length <= 5 ? `(?:^|[^a-z0-9])${esc(k)}(?:[^a-z0-9]|$)` : esc(k))).join("|")) : /$^/;
};
let cache = null, pending = null;
export function loadBrands(force) {
  if (force) pending = null;
  return (pending ||= supabase.from("office_brands").select("id,name,keywords,sort,report_opts").order("sort").order("name")
    .then(({ data, error }) => {
      if (error) { pending = null; return cache || []; } // lỗi mạng: lần sau tải lại, không giữ danh sách rỗng tới khi F5
      return (cache = (data || []).map((b) => ({ ...b, off: !!b.report_opts?.qws_off, rx: toRx(b) })));
    }));
}
export function useBrandList() {
  const [list, setList] = useState(cache || []);
  useEffect(() => { let on = true; loadBrands().then((l) => on && setList(l)); return () => { on = false; }; }, []);
  return list;
}
export const brandOfList = (list, text) => list.find((b) => b.rx.test(normVi(text)))?.name || "Khác";
export const brandOrder = (list) => [...list.map((b) => b.name), "Khác"];

// Mỗi thương hiệu 1 kế hoạch tổng (office_projects.brand_plan_id) chứa chỉ tiêu theo kênh + checklist việc — tạo tự động lần đầu mở
export async function ensurePlan(b) {
  const { data: p } = await supabase.from("office_projects").select("*").eq("brand_plan_id", b.id).maybeSingle();
  if (p || ACCESS.role !== "owner") return p;
  const { data } = await supabase.from("office_projects").insert({ owner_id: ACCESS.ownerId, brand_plan_id: b.id, name: `Kế hoạch ${b.name}`, brand: b.name, code: `KH_${Date.now().toString(36).slice(-5).toUpperCase()}`, status: "dang_trien_khai", start_date: new Date().toISOString().slice(0, 8) + "01" }).select("*").single();
  return data;
}

// ---------- Bộ lọc thương hiệu chung (sếp duyệt 09/11/2026) ----------
// Chọn 1 thương hiệu ở thanh trên → Văn phòng, Bảng việc, Thương hiệu, Tiến độ, Dữ liệu chốt chỉ hiện của thương hiệu đó. Nhớ theo máy.
const FOCUS_KEY = "office.brandFocus";
let focusId = (() => { try { return localStorage.getItem(FOCUS_KEY) || ""; } catch { return ""; } })();
const focusSubs = new Set();
export function setBrandFocus(id) {
  focusId = id || "";
  try { focusId ? localStorage.setItem(FOCUS_KEY, focusId) : localStorage.removeItem(FOCUS_KEY); } catch {}
  focusSubs.forEach((f) => f(focusId));
}
// → thương hiệu đang lọc ({id,name,rx,…}) hoặc null. Thương hiệu đã bị xoá / đã off thì coi như không lọc
export function useBrandFocus() {
  const list = useBrandList();
  const [id, setId] = useState(focusId);
  useEffect(() => { focusSubs.add(setId); return () => focusSubs.delete(setId); }, []);
  return list.find((b) => b.id === id && !b.off) || null;
}
// Việc thuộc thương hiệu nào: tên việc (hoặc việc cha, tối đa 5 tầng) có từ khoá của thương hiệu
export function taskInBrand(t, brand, byId) {
  if (!brand) return true;
  for (let x = t, i = 0; x && i < 5; x = byId?.get(x.parent_id), i++) if (brand.rx.test(normVi(x.title))) return true;
  return false;
}
