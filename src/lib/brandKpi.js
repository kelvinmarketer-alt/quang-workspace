// 24/12: 1 THƯỚC CHẤM QUẢNG CÁO cho mọi trang (Quảng cáo · Báo cáo · Tổng quan · Thương hiệu).
// Mốc chi phí/kết quả của 1 tài khoản, theo thứ tự: KPI anh đặt cho tài khoản → chỉ tiêu anh đã DUYỆT ở trang Thương hiệu → mốc chung (adsGoals).
import { supabase } from "./supabase.js";
import { enrichGoals, goalBaselines } from "./adsGoals.js";

const TTL = 30 * 60000;
let MEM = null; // { at, v } — { [mã khách]: chi phí/KQ tối đa đã duyệt }

export function brandKpiMap(brands, projects, cats) {
  const cust = Object.fromEntries((brands || []).filter((b) => b.qws_customer_id).map((b) => [b.name, b.qws_customer_id]));
  const proj = Object.fromEntries((projects || []).map((p) => [p.id, p.brand]));
  const out = {};
  for (const c of cats || []) {
    const id = cust[proj[c.project_id]], t = Number(c.target);
    if (id && c.approved && c.metric === "ads.cpr" && t > 0) out[id] = t;
  }
  return out;
}

// Lỗi mạng / không có quyền → {} (vẫn chấm được theo mốc chung), KHÔNG nhớ lỗi
export async function loadBrandKpis() {
  if (MEM && Date.now() - MEM.at < TTL) return MEM.v;
  try {
    const [b, p, c] = await Promise.all([
      supabase.from("office_brands").select("name,qws_customer_id"),
      supabase.from("office_projects").select("id,brand"),
      supabase.from("office_project_cats").select("project_id,metric,target,approved").eq("metric", "ads.cpr").eq("approved", true),
    ]);
    if (b.error || p.error || c.error) return MEM?.v || {};
    MEM = { at: Date.now(), v: brandKpiMap(b.data, p.data, c.data) };
    return MEM.v;
  } catch { return MEM?.v || {}; }
}
export const dropBrandKpis = () => { MEM = null; };

// KPI từng tài khoản: ô anh tự đặt được giữ nguyên, chỗ trống thì lấy chỉ tiêu đã duyệt của thương hiệu
export function withBrandTargets(targets, accounts, brandKpis, custOf) {
  const out = { ...(targets || {}) };
  for (const a of accounts || []) {
    if (Number(out[a.id]?.cpr) > 0) continue;
    const t = brandKpis?.[custOf(a)];
    if (t > 0) out[a.id] = { ...(out[a.id] || {}), cpr: t, fromBrand: true };
  }
  return out;
}

// Gắn mục tiêu chiến dịch + tính mốc chung — trang Quảng cáo và Trung tâm báo cáo dùng CÙNG hàm này
export function withGoalBase(accounts, goalsById) {
  const list = (accounts || []).map((a) => enrichGoals(a, goalsById?.[a.id]));
  return { list, goalBase: goalBaselines(list.flatMap((a) => (a.platform === "google" || !a.goalsLoaded ? [] : a.campaigns || []))) };
}
