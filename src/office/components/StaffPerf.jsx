import { UserRound } from "lucide-react";
import { brandStats, isMine } from "../lib/checklists.js";
import { todayVN } from "../lib/dates.js";
import { timeAgo } from "../lib/meta.js";

// HIỆU SUẤT NHÂN VIÊN tháng đang chạy (theo chu kỳ từng dự án): việc được giao, đã xong, trễ hạn, tự tick — đo người thật như trên link báo cáo khách
export default function StaffPerf({ data, onOpen }) {
  const today = todayVN();
  const catBy = Object.fromEntries(data.cats.map((c) => [c.id, c]));
  const rows = data.staff.filter((s) => s.active).map((s) => {
    const per = data.brands.filter((b) => b.plan && (s.brands.includes(b.id) || (s.view_brands || []).includes(b.id))).map((b) => {
      const { M } = brandStats(b, [], today);
      const l = data.items.filter((i) => i.project_id === b.plan && i.date >= M.from && i.date <= M.end && isMine(i, s.email, catBy));
      return { b, n: l.length, done: l.filter((i) => i.status === "hoan_thanh").length, late: l.filter((i) => i.date < today && i.status !== "hoan_thanh").length,
        self: data.items.filter((i) => i.project_id === b.plan && i.date >= M.from && i.date <= M.end && i.status === "hoan_thanh" && i.updated_by === `nv:${s.name}`).length };
    });
    const sum = (k) => per.reduce((a, x) => a + x[k], 0);
    return { s, per, n: sum("n"), done: sum("done"), late: sum("late"), self: sum("self") };
  }).sort((a, b) => b.n - a.n || a.s.name.localeCompare(b.s.name));
  if (!rows.length) return <div className="card p-5 text-center text-sm text-slate-500">Chưa có nhân viên dự án nào — thêm ở mục <b>Nhân sự</b>.</div>;
  return (
    <div className="card overflow-x-auto p-0">
      <table className="w-full min-w-[640px] text-[13px]">
        <thead><tr className="border-b border-slate-100 text-left text-xs font-bold uppercase tracking-wide text-slate-400">
          <th className="px-3 py-2">Nhân viên</th><th className="px-2 text-right">Được giao</th><th className="px-2 text-right">Đã xong</th><th className="px-2 text-right">Trễ hạn</th><th className="px-2 text-right">Tự tick</th><th className="px-3">Theo dự án</th></tr></thead>
        <tbody className="divide-y divide-slate-100">{rows.map(({ s, per, n, done, late, self }) => (
          <tr key={s.email} className="align-top">
            <td className="px-3 py-2.5"><div className="flex items-center gap-2"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-indigo-50 text-indigo-600"><UserRound size={15} /></span>
              <div className="min-w-0"><div className="truncate font-bold text-slate-800">{s.name}</div><div className="truncate text-xs text-slate-400">{s.title || s.email} · {s.last_seen_at ? `vào ${timeAgo(s.last_seen_at)}` : "chưa đăng nhập"}</div></div></div></td>
            <td className="px-2 py-2.5 text-right font-bold tabular-nums">{n}</td>
            <td className="px-2 py-2.5 text-right tabular-nums"><b className="text-emerald-700">{done}</b>{n > 0 && <span className="text-slate-400"> · {Math.round((done / n) * 100)}%</span>}</td>
            <td className={`px-2 py-2.5 text-right font-bold tabular-nums ${late ? "text-rose-600" : "text-slate-300"}`}>{late}</td>
            <td className="px-2 py-2.5 text-right tabular-nums text-slate-600">{self}</td>
            <td className="px-3 py-2"><div className="flex flex-wrap gap-1">{per.map((x) => (
              <button key={x.b.id} onClick={() => onOpen?.(x.b.id)} title={`${x.b.name}: ${x.done}/${x.n} xong${x.late ? `, ${x.late} trễ` : ""}`} className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${x.late ? "bg-rose-50 text-rose-700" : x.n && x.done === x.n ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                {x.b.name} {x.done}/{x.n}</button>))}
              {!per.length && <span className="text-xs text-slate-400">chưa giao dự án</span>}</div></td>
          </tr>))}</tbody>
      </table>
      <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-400">Tính trong tháng đang chạy của từng dự án (dự án đặt "tháng tính từ ngày" khác thì theo chu kỳ đó). <b>Được giao</b> = việc giao đích danh + việc của kênh người đó phụ trách chưa giao ai. <b>Tự tick</b> = việc người đó tự bấm xong.</p>
    </div>
  );
}
