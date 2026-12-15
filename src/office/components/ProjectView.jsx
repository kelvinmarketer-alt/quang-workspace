import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";

// Phần HIỂN THỊ dự án (trang thương hiệu → tab Dự án).
// Dữ liệu: { project, cats, items, sales:[{date,m}], sales_extra, adSpend? }. Sửa việc: truyền onItem (chỉ trang nội bộ).
export const STATUS = {
  chua_lam: ["Chưa làm", "bg-slate-100 text-slate-600"], dang_lam: ["Đang làm", "bg-sky-100 text-sky-700"], cho_duyet: ["Chờ duyệt", "bg-amber-100 text-amber-800"],
  hoan_thanh: ["Hoàn thành", "bg-emerald-100 text-emerald-700"], huy: ["Huỷ", "bg-rose-50 text-rose-500"],
};
export const PSTATUS = { chuan_bi: ["Chuẩn bị", "bg-slate-100 text-slate-600"], dang_trien_khai: ["Đang triển khai", "bg-indigo-100 text-indigo-700"], tam_dung: ["Tạm dừng", "bg-amber-100 text-amber-800"], hoan_thanh: ["Hoàn thành", "bg-emerald-100 text-emerald-700"] };
const DOW = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
import { fmtN } from "../lib/format.js";
export { fmtN };
export const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
import { todayVN, addD as addDays } from "../lib/dates.js";
export { todayVN }; // dùng chung lib/dates.js
const addMonths = (iso, n) => { const d = new Date(`${iso}T00:00:00Z`); const day = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + n); d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate())); return d.toISOString().slice(0, 10); };

// Kỳ = mỗi tháng tính từ ngày bắt đầu dự án (vd 14/08 → 13/09)
export function periodsOf(project, items) {
  const dates = items.map((i) => i.date).filter(Boolean).sort();
  const start = project.start_date || dates[0];
  if (!start) return [];
  const end = [project.end_date, dates.at(-1)].filter(Boolean).sort().at(-1) || start;
  const out = [];
  for (let i = 0; i < 60; i++) { const a = addMonths(start, i); if (a > end) break; out.push({ n: i + 1, from: a, to: addDays(addMonths(start, i + 1), -1) }); }
  return out;
}

function Bar({ pct, tone = "bg-indigo-600" }) {
  return <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, Math.max(0, pct || 0))}%` }} /></div>;
}

export function ProjectHeader({ project, extra }) {
  const st = PSTATUS[project.status] || PSTATUS.dang_trien_khai;
  const rows = [["Mã dự án", project.code], ["Thời gian", project.start_date || project.end_date ? `${dmy(project.start_date)} → ${dmy(project.end_date)}` : null], ["Thương hiệu", project.brand], ["Doanh nghiệp", project.company],
    ["Người phụ trách", project.manager], ["Website", project.website && <a href={/^https?:/.test(project.website) ? project.website : `https://${project.website}`} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">{project.website}</a>], ["Ghi chú", project.note]].filter(([, v]) => v);
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center gap-2"><h1 className="text-xl font-extrabold text-slate-900">{project.name}</h1><span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${st[1]}`}>{st[0]}</span>{extra}</div>
      <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:gap-x-6 lg:grid-cols-3">{rows.map(([k, v]) => <div key={k} className={`min-w-0 break-words ${k === "Ghi chú" || k === "Website" ? "col-span-2 sm:col-span-1" : ""}`}><div className="text-xs font-bold text-slate-400">{k}</div><div className="whitespace-pre-line text-sm font-semibold text-slate-700">{v}</div></div>)}</div>
    </div>
  );
}

export function CatProgress({ cats, items }) {
  const today = todayVN();
  const [all, setAll] = useState(false);
  if (!cats.length) return null;
  // Đt: nhiều hạng mục chiếm hết màn hình → mặc định chỉ hiện 5 dòng đầu + dòng đang trễ.
  const MOBILE = 5;
  let hidden = 0;
  return (
    <div className="card grid grid-cols-1 gap-x-6 gap-y-2 p-4 sm:grid-cols-2">
      {cats.map((c, k) => {
        const l = items.filter((i) => i.cat_id === c.id && i.status !== "huy"), done = l.filter((i) => i.status === "hoan_thanh").length, late = l.filter((i) => i.date && i.date < today && i.status !== "hoan_thanh").length;
        const target = c.target || l.length, pct = target ? (done / target) * 100 : 0;
        const fold = !all && k >= MOBILE && !late;
        if (fold) hidden++;
        return (
          <div key={c.id} className={`min-w-0 ${fold ? "hidden sm:block" : ""}`}>
            <div className="flex items-baseline justify-between gap-2 text-[12.5px]"><span className="min-w-0 break-words font-bold text-slate-700 md:truncate" title={c.name}>{c.name}</span><span className="shrink-0 tabular-nums text-slate-500">{fmtN(done)}/{fmtN(target)}{late ? <b className="ml-1 text-rose-600">· trễ {late}</b> : ""} · {fmtN(pct, 0)}%</span></div>
            <div className="mt-1"><Bar pct={pct} tone={pct >= 100 ? "bg-emerald-500" : late ? "bg-amber-500" : "bg-indigo-600"} /></div>
          </div>
        );
      })}
      {(hidden > 0 || all) && cats.length > MOBILE && <button onClick={() => setAll(!all)} className="min-h-[44px] rounded-lg text-left text-[12.5px] font-bold text-indigo-600 sm:hidden">{all ? "Thu gọn" : `Xem cả ${cats.length} hạng mục (ẩn ${hidden})`}</button>}
    </div>
  );
}

// ---------- Lịch công việc theo kỳ ----------
export function ItemTable({ project, cats, items, canEdit, onItem, onEdit }) {
  const [catF, setCatF] = useState(""), [stF, setStF] = useState(""), [who, setWho] = useState("");
  const periods = useMemo(() => periodsOf(project, items), [project, items]);
  const today = todayVN();
  const cn = Object.fromEntries(cats.map((c) => [c.id, c.name]));
  const people = [...new Set(items.map((i) => i.assignee_name || i.assignee).filter(Boolean))].sort();
  const shown = items.filter((i) => (!catF || i.cat_id === catF) && (!stF || (stF === "tre" ? i.date && i.date < today && i.status !== "hoan_thanh" && i.status !== "huy" : i.status === stF)) && (!who || (i.assignee_name || i.assignee) === who));
  const groups = [...periods.map((p) => ({ ...p, list: shown.filter((i) => i.date >= p.from && i.date <= p.to) })), { n: 0, list: shown.filter((i) => !i.date || !periods.some((p) => i.date >= p.from && i.date <= p.to)) }].filter((g) => g.list.length);
  // Điện thoại: 2 bộ lọc chia đôi 1 hàng, cái thứ 3 + số việc hàng dưới (rà 10/11/2026); máy tính giữ cỡ theo chữ
  const sel = "min-h-[44px] md:min-h-[36px] min-w-0 max-w-full flex-1 basis-[40%] sm:flex-none sm:basis-auto rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <select value={catF} onChange={(e) => setCatF(e.target.value)} aria-label="Lọc theo hạng mục" className={sel}><option value="">Mọi hạng mục</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select value={stF} onChange={(e) => setStF(e.target.value)} aria-label="Lọc theo trạng thái" className={sel}><option value="">Mọi trạng thái</option><option value="tre">⚠️ Trễ hạn</option>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
        <select value={who} onChange={(e) => setWho(e.target.value)} aria-label="Lọc theo người làm" className={sel}><option value="">Mọi người làm</option>{people.map((p) => <option key={p} value={p}>{p}</option>)}</select>
        <span className="shrink-0 self-center whitespace-nowrap text-xs text-slate-400">{shown.length} việc</span>
      </div>
      {!groups.length && <div className="card p-6 text-center text-sm text-slate-400">Chưa có việc nào.</div>}
      {groups.map((g) => (
        <div key={g.n} className="card overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 bg-slate-50 px-4 py-2 text-[13px] font-extrabold text-slate-700">
            {g.n ? `KỲ ${String(g.n).padStart(2, "0")} · ${dmy(g.from)} → ${dmy(g.to)}` : "Chưa xếp ngày / ngoài thời gian dự án"}
            <span className="text-xs font-bold text-slate-400">· {g.list.filter((i) => i.status === "hoan_thanh").length}/{g.list.length} xong</span>
          </div>
          {/* Điện thoại: mỗi việc 1 thẻ (bảng 720px phải cuộn ngang) */}
          <div className="divide-y divide-slate-100 md:hidden">{g.list.map((i) => {
            const late = i.date && i.date < today && i.status !== "hoan_thanh" && i.status !== "huy";
            const editable = canEdit?.(i);
            return (
              <div key={i.id} className={`space-y-1 px-3 py-2.5 text-[13px] ${late ? "bg-rose-50/40" : ""}`}>
                <div className="flex items-center gap-2 text-xs">
                  <span className={late ? "font-bold text-rose-600" : "font-semibold text-slate-500"}>{i.date ? `${DOW[new Date(`${i.date}T00:00:00Z`).getUTCDay()]} ${dmy(i.date)}` : "Chưa xếp ngày"}</span>
                  <span className="line-clamp-2 min-w-0 flex-1 break-words font-bold text-slate-600">{cn[i.cat_id] || ""}</span>
                  {editable ? <select value={i.status} onChange={(e) => onItem(i, { status: e.target.value })} aria-label="Trạng thái việc" className={`rounded-lg px-1.5 py-1.5 text-xs font-bold ${STATUS[i.status]?.[1] || ""}`}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
                    : <span className={`whitespace-nowrap rounded-lg px-2 py-1 font-bold ${STATUS[i.status]?.[1]}`}>{STATUS[i.status]?.[0]}</span>}
                </div>
                <div className="break-words text-slate-800">{i.title || "—"}</div>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  {(i.assignee_name || i.assignee) && <span>{i.assignee_kind === "agent" && "🤖 "}{i.assignee_name || i.assignee}</span>}
                  {i.platform && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-bold text-slate-600">{i.platform}</span>}
                  {i.content_type && <span className="text-slate-400">{i.content_type}</span>}
                  {i.keyword && <span className="text-indigo-500">#{i.keyword}</span>}
                  {i.link && <a href={i.link} target="_blank" rel="noreferrer" className="flex min-h-[44px] min-w-[44px] items-center gap-1 font-semibold text-indigo-600 md:min-w-0"><ExternalLink size={11} />Xem</a>}
                  {editable && onEdit && <button onClick={() => onEdit(i)} className="min-h-[44px] font-bold text-indigo-600">{i.link || i.note ? "Sửa" : "+ Link / ghi chú"}</button>}
                </div>
                {i.note && <div className="line-clamp-3 whitespace-pre-line text-xs text-slate-500">{i.note}</div>}
              </div>
            );
          })}</div>
          <div className="hidden overflow-x-auto md:block"><table className="w-full min-w-[720px] text-[12.5px]">
            <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{["Ngày", "Hạng mục", "Nội dung", "Người làm", "Trạng thái", "Kết quả"].map((h) => <th key={h} className="px-2 py-1.5 font-bold">{h}</th>)}</tr></thead>
            <tbody>{g.list.map((i) => {
              const late = i.date && i.date < today && i.status !== "hoan_thanh" && i.status !== "huy";
              const editable = canEdit?.(i);
              return (
                <tr key={i.id} className={`border-b border-slate-50 align-top ${late ? "bg-rose-50/40" : ""}`}>
                  <td className={`whitespace-nowrap px-2 py-1.5 ${late ? "font-bold text-rose-600" : "text-slate-600"}`}>{i.date ? <>{DOW[new Date(`${i.date}T00:00:00Z`).getUTCDay()]}<br />{dmy(i.date)}</> : "—"}</td>
                  <td className="w-32 px-2 py-1.5 font-semibold text-slate-700">{cn[i.cat_id] || "—"}</td>
                  <td className="max-w-[320px] px-2 py-1.5">
                    <div className="text-slate-800">{i.title || "—"}</div>
                    {(i.platform || i.content_type || i.keyword) && <div className="mt-0.5 flex flex-wrap gap-1">{i.platform && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs font-bold text-slate-600">{i.platform}</span>}{i.content_type && <span className="text-xs text-slate-400">{i.content_type}</span>}{i.keyword && <span className="text-xs text-indigo-500">#{i.keyword}</span>}</div>}
                  </td>
                  <td className="whitespace-nowrap px-2 py-1.5 text-slate-600">{i.assignee_kind === "agent" && "🤖 "}{i.assignee_name || i.assignee || "—"}</td>
                  <td className="px-2 py-1.5">{editable ? (
                    <select value={i.status} onChange={(e) => onItem(i, { status: e.target.value })} aria-label="Trạng thái việc" className={`min-h-[36px] rounded-lg px-1.5 py-1 text-xs font-bold ${STATUS[i.status]?.[1] || ""}`}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
                  ) : <span className={`whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold ${STATUS[i.status]?.[1]}`}>{STATUS[i.status]?.[0]}</span>}</td>
                  <td className="max-w-[260px] px-2 py-1.5 text-slate-500">
                    {i.link && <a href={i.link} target="_blank" rel="noreferrer" className="relative mb-0.5 flex items-center gap-1 font-semibold text-indigo-600 hover:underline before:absolute before:-inset-y-2.5 before:content-['']"><ExternalLink size={11} />Xem</a>}
                    {i.note && <div className="line-clamp-3 whitespace-pre-line text-xs">{i.note}</div>}
                    {editable && onEdit && <button onClick={() => onEdit(i)} className="relative text-xs font-bold text-indigo-600 before:absolute before:-inset-x-2 before:-inset-y-2.5 before:content-['']">{i.link || i.note ? "Sửa" : "+ Link / ghi chú"}</button>}
                  </td>
                </tr>
              );
            })}</tbody>
          </table></div>
        </div>
      ))}
    </div>
  );
}
