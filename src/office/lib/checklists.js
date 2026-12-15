// CHECKLIST MỌI DỰ ÁN (trang Checklist + Nhân sự của sếp): mỗi thương hiệu 1 kế hoạch (office_projects.brand_plan_id) → chỉ tiêu + việc theo ngày.
import { supabase, pageAll } from "./supabase.js";
import { monthInfo, cycleYm, cycleDayOf, cycleWork } from "./kpi.js";
import { todayVN } from "./dates.js";

export async function loadChecklists() {
  const since = new Date(Date.now() - 75 * 86400_000).toISOString().slice(0, 10);
  const [b, p, st] = await Promise.all([
    supabase.from("office_brands").select("id,name,sort,report_opts,work_sheet,share_on,share_token").order("sort").order("name"),
    supabase.from("office_projects").select("id,brand_plan_id").not("brand_plan_id", "is", null),
    supabase.from("office_staff").select("*").order("name"),
  ]);
  const err = b.error || p.error || st.error;
  if (err) throw err;
  const brands = (b.data || []).filter((x) => !x.report_opts?.qws_off); // khách off bên Quang Workspace không hiện ở checklist
  const plans = (p.data || []).filter((x) => brands.some((y) => y.id === x.brand_plan_id));
  const pids = plans.map((x) => x.id);
  const [c, i] = pids.length ? await Promise.all([
    supabase.from("office_project_cats").select("*").in("project_id", pids).order("sort").order("name"),
    pageAll(() => supabase.from("office_project_items").select("id,project_id,cat_id,date,title,status,link,note,assignee_kind,assignee,assignee_name,done_at,updated_by").in("project_id", pids).gte("date", since).neq("status", "huy").order("date").order("id")),
  ]) : [{ data: [] }, { data: [] }];
  if (c.error || i.error) throw c.error || i.error;
  const planOf = Object.fromEntries(plans.map((x) => [x.brand_plan_id, x.id]));
  return { brands: brands.map((x) => ({ ...x, plan: planOf[x.id] || null })), cats: c.data || [], items: i.data || [], staff: st.data || [] };
}

// tháng (chu kỳ) đang chạy của 1 thương hiệu + số việc
export function brandStats(brand, items, today = todayVN()) {
  const cd = cycleDayOf(brand), M = monthInfo(cycleYm(today, cd), today, cd);
  const W = cycleWork(items, M, today), l = W.items;
  const done = W.done.length;
  const due = l.filter((i) => i.date <= today);
  return { M, total: l.length, done, late: W.late.length, today: l.filter((i) => i.date === today).length,
    todayDone: l.filter((i) => i.date === today && i.status === "hoan_thanh").length, dueDone: due.filter((i) => i.status === "hoan_thanh").length, due: due.length };
}

// việc của 1 nhân viên: giao đích danh, hoặc chưa giao ai nhưng hạng mục do người đó phụ trách
const lc = (x) => String(x || "").toLowerCase();
export const isMine = (i, email, catBy) => lc(i.assignee) === lc(email) || (!i.assignee && i.assignee_kind !== "auto" && lc(catBy[i.cat_id]?.staff_email) === lc(email));
