import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, Link2, Check } from "lucide-react";
import { monthInfo, cycleYm, planYm, cycleWork, isLate } from "../lib/kpi.js";
import { PLATFORMS, platformOf, platEmoji, cleanTitle } from "../lib/platform.js";
import { todayVN } from "./ProjectView.jsx";

// CHECKLIST THEO NGÀY × NỀN TẢNG (sếp chốt 14/10/2026): mọi việc của tháng (lịch Sheet kế hoạch, lịch AI, chỉ tiêu, NV tự ghi, máy tự đếm)
// gom theo ngày, lọc theo từng nền tảng (Facebook / Instagram / TikTok / YouTube / Sản xuất…). Sếp & nhân viên TICK xong (+ dán link)
// → tự tick lên tab "✅ Checklist tiến độ" trong Google Sheet + hiện trên link báo cáo khách (khách chỉ xem).
// mode: "owner" (sếp tick mọi việc) | "staff" (NV tick qua hàm office_staff_item_tick) | "view" (link khách)
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const ymAdd = (ym, n) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };
const SRC = { auto: "⚙️ máy tự đếm", sheet: "📄 Sheet", agent: "🤖 NV AI", staff: "👤" };

// staff + onAssign: sếp giao người làm từng việc; me: email NV → lọc "Việc của tôi" (việc giao cho mình + việc kênh mình phụ trách chưa giao ai)
export default function DailyChecklist({ items = [], cats = [], mode = "view", onToggle, staff = [], onAssign, me, cycleDay = 1 }) {
  const today = todayVN();
  const [ym, setYm] = useState(() => cycleYm(today, cycleDay)), [plat, setPlat] = useState("all"), [scope, setScope] = useState("all"), [hideDone, setHideDone] = useState(false), [mine, setMine] = useState(!!me);
  const [linkFor, setLinkFor] = useState(null), [full, setFull] = useState(null), [link, setLink] = useState(""), [busy, setBusy] = useState(null);
  const M = monthInfo(ym, today, cycleDay);
  const catBy = useMemo(() => Object.fromEntries(cats.map((c) => [c.id, c])), [cats]);
  const all = useMemo(() => cycleWork(items, M, today).items.map((i) => ({ ...i, plat: platformOf(i, catBy[i.cat_id]) })), [items, catBy, M.from, M.end, today]);
  const stats = PLATFORMS.map(([p, emo]) => { const l = all.filter((i) => i.plat === p); return { p, emo, n: l.length, done: l.filter((i) => i.status === "hoan_thanh").length }; }).filter((x) => x.n);
  const wkEnd = new Date(Date.parse(`${today}T00:00:00Z`) + 6 * 86400_000).toISOString().slice(0, 10);
  const lc = (x) => String(x || "").toLowerCase();
  const isMine = (i) => me && (lc(i.assignee) === lc(me) || (!i.assignee && lc(catBy[i.cat_id]?.staff_email) === lc(me)));
  const shown = all.filter((i) => (plat === "all" || i.plat === plat) && (!hideDone || i.status !== "hoan_thanh") && (!me || !mine || isMine(i))
    && (scope === "all" || (scope === "today" ? i.date === today : scope === "week" ? i.date >= today && i.date <= wkEnd : isLate(i, today))));
  const days = [...new Set(shown.map((i) => i.date))].sort();
  const doneAll = all.filter((i) => i.status === "hoan_thanh").length, lateAll = all.filter((i) => isLate(i, today)).length;
  const canTick = (i) => mode !== "view" && i.assignee_kind !== "auto";
  const tick = async (i, done, l) => { if (!onToggle || busy) return; setBusy(i.id); try { await onToggle(i, done, l); } finally { setBusy(null); setLinkFor(null); setLink(""); } };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl bg-white p-0.5 ring-1 ring-slate-100">
          <button onClick={() => setYm(ymAdd(ym, -1))} aria-label="Tháng trước" className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 md:h-10 md:w-10 hover:bg-slate-100"><ChevronLeft size={16} /></button>
          <span className="px-2 text-sm font-extrabold text-slate-800">{M.label}</span>
          <button onClick={() => setYm(ymAdd(ym, 1))} aria-label="Tháng sau" className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 md:h-10 md:w-10 hover:bg-slate-100"><ChevronRight size={16} /></button>
        </div>
        <span className="text-[13px] text-slate-600"><b className="text-slate-900">{doneAll}/{all.length}</b> việc xong{lateAll > 0 && <b className="ml-1 text-rose-600">· {lateAll} trễ</b>}</span>
        {mode !== "view" && ym === cycleYm(today, cycleDay) && planYm(today, cycleDay) > ym && <button onClick={() => setYm(planYm(today, cycleDay))} className="min-h-[44px] text-[12px] font-bold text-indigo-600 md:min-h-[36px]">Xem trước chu kỳ mới</button>}
        <div className="ml-auto flex flex-wrap gap-1">{[["all", "Cả tháng"], ["today", "Hôm nay"], ["week", "7 ngày tới"], ["late", "Trễ hạn"]].map(([k, l]) =>
          <button key={k} onClick={() => setScope(k)} aria-pressed={scope === k} className={`min-h-[44px] md:min-h-[36px] rounded-lg px-2.5 text-[12px] font-bold ${scope === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{l}</button>)}</div>
      </div>
      {/* chip từng nền tảng: số xong / tổng — bấm để chỉ xem nhóm đó */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
        <button onClick={() => setPlat("all")} className={`min-h-[44px] md:min-h-[40px] shrink-0 rounded-full px-3.5 text-[13px] font-bold ${plat === "all" ? "bg-indigo-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>Tất cả · {doneAll}/{all.length}</button>
        {stats.map((x) => <button key={x.p} onClick={() => setPlat(x.p)} className={`flex min-h-[44px] md:min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold ${plat === x.p ? "bg-indigo-600 text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>
          {x.emo} {x.p} <span className={plat === x.p ? "text-indigo-100" : x.done === x.n ? "text-emerald-600" : "text-slate-400"}>{x.done}/{x.n}</span></button>)}
      </div>
      <div className="flex flex-wrap gap-4">
        {me && <label className="flex min-h-[44px] w-fit items-center gap-2 text-[12px] font-bold text-indigo-700 md:min-h-[36px]"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} />Chỉ việc của tôi ({all.filter(isMine).length})</label>}
        <label className="flex min-h-[44px] w-fit items-center gap-2 text-[12px] text-slate-500 md:min-h-[36px]"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} />Ẩn việc đã xong</label>
      </div>
      {!shown.length && <div className="card p-6 text-center text-sm text-slate-400">{all.length ? "Không có việc nào khớp bộ lọc." : `Chưa có việc nào trong ${M.label.toLowerCase()}.`}</div>}
      {days.map((d) => { const l = shown.filter((i) => i.date === d), dn = l.filter((i) => i.status === "hoan_thanh").length, wd = DOW[new Date(`${d}T00:00:00Z`).getUTCDay()];
        return (
          <section key={d} className={`card overflow-hidden p-0 ${d === today ? "ring-2 ring-indigo-200" : ""}`}>
            <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-2">
              <span className="text-[13px] font-extrabold text-slate-800">{wd} · {d.slice(8)}/{d.slice(5, 7)}{d === today && <span className="ml-1.5 rounded-md bg-indigo-600 px-1.5 py-0.5 text-xs font-bold text-white">Hôm nay</span>}</span>
              <span className={`ml-auto text-[12px] font-bold ${dn === l.length ? "text-emerald-600" : d < today ? "text-rose-600" : "text-slate-500"}`}>{dn}/{l.length} xong</span>
            </div>
            <div className="divide-y divide-slate-100">{l.map((i) => { const done = i.status === "hoan_thanh", late = !done && d < today, c = catBy[i.cat_id];
              return (
                <div key={i.id} className={`px-3 py-2 ${done ? "bg-emerald-50/40" : ""}`}>
                  <div className="flex items-start gap-2.5">
                    {canTick(i) ? <button disabled={busy === i.id} onClick={() => tick(i, !done)} aria-label={done ? "Bỏ tick" : "Tick xong"}
                        className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg border-2 ${done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white hover:border-indigo-400"} disabled:opacity-50`}>{done && <Check size={16} strokeWidth={3} />}</button>
                      : <span className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-lg ${done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-300"}`}>{done ? <Check size={16} strokeWidth={3} /> : ""}</span>}
                    <div className="min-w-0 flex-1">
                      {/* tiêu đề lấy nguyên nội dung bài (có khi 6–8 dòng trên đt) → gọn 3 dòng, chạm để xem đủ */}
                      <div onClick={() => setFull(full === i.id ? null : i.id)} className={`cursor-pointer text-[13px] font-semibold leading-snug ${full === i.id ? "" : "line-clamp-3"} ${done ? "text-slate-500" : "text-slate-800"}`}><span className="mr-1">{platEmoji(i.plat)}</span>{cleanTitle(i.title, i.plat) || c?.name}</div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-slate-400"><span>{[i.plat, c?.name].filter(Boolean).join(" · ")}</span>
                        {onAssign && mode !== "view" && staff.length > 0 && i.assignee_kind !== "auto"
                          ? <select value={i.assignee_kind === "staff" ? lc(i.assignee) : ""} onChange={(e) => onAssign?.(i, staff.find((x) => lc(x.email) === e.target.value) || null)} aria-label="Giao người làm" className="max-w-[11rem] rounded-md border border-slate-200 bg-white px-1 py-0.5 text-xs font-bold text-slate-600">
                              <option value="">{i.assignee_name ? `${i.assignee_name}` : "Giao cho…"}</option>{staff.map((x) => <option key={x.email} value={lc(x.email)}>👤 {x.name}</option>)}</select>
                          : mode === "view" ? (i.assignee_name && !["auto", "agent"].includes(i.assignee_kind) && <span>{i.assignee_name}</span>) /* khách không cần biết việc do máy đếm hay NV AI */
                          : (i.assignee_name || (SRC[i.assignee_kind] && i.assignee_kind !== "staff")) && <span>{[i.assignee_kind !== "staff" && SRC[i.assignee_kind], i.assignee_name].filter(Boolean).join(" · ")}</span>}
                        {late && <b className="text-rose-600">trễ hạn</b>}</div>
                    </div>
                    {i.link && <a href={i.link} target="_blank" rel="noreferrer" aria-label="Mở link kết quả" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg md:h-9 md:w-9 text-indigo-600 hover:bg-indigo-50"><ExternalLink size={15} /></a>}
                    {canTick(i) && !i.link && <button onClick={() => { setLinkFor(linkFor === i.id ? null : i.id); setLink(""); }} aria-label="Dán link kết quả" className="grid h-11 w-11 shrink-0 place-items-center rounded-lg md:h-9 md:w-9 text-slate-400 hover:bg-slate-100"><Link2 size={15} /></button>}
                  </div>
                  {linkFor === i.id && <div className="mt-2 flex gap-2 pl-9">
                    <input value={link} onChange={(e) => setLink(e.target.value)} inputMode="url" placeholder="Dán link bài / kết quả" autoFocus className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
                    <button disabled={!/^https?:\/\//.test(link.trim()) || busy} onClick={() => tick(i, true, link.trim())} className="min-h-[44px] md:min-h-[40px] rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white disabled:opacity-40">Lưu & tick xong</button>
                  </div>}
                </div>); })}</div>
          </section>); })}
      {mode !== "view" && <p className="px-1 text-xs text-slate-400">Tick ở đây = tick trên tab "✅ Checklist tiến độ" của Google Sheet (máy đồng bộ 1 giờ / lần) và hiện ngay trên link báo cáo khách. Việc ⚙️ máy tự đếm không cần tick.</p>}
    </div>
  );
}
