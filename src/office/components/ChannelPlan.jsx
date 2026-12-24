import { useEffect, useMemo, useRef, useState } from "react";
import { Globe, Megaphone, Facebook, Youtube, Inbox, ShoppingBag, ListChecks, ChevronLeft, ChevronRight, Plus, Pencil, Trash2, ExternalLink, Sparkles, X, Save, Check } from "lucide-react";
import { CHANNELS, KPIS, rowsIn, hasSource, fmtKpi, fmtTarget, monthInfo, cycleYm, planYm, catsOfCycle, evalMetric, templateCats, proposeTarget, UPLIFT, cycleWork, isLate } from "../lib/kpi.js";
import { STATUS, todayVN } from "./ProjectView.jsx";
import { ask } from "./dialog.jsx";
import { at } from "../lib/base.js";

// CHECKLIST TỔNG THEO KÊNH của thương hiệu: mỗi kênh = chỉ tiêu số lượng (việc / tháng, đếm việc Hoàn thành) + chỉ tiêu hiệu quả (số thật từ nguồn).
// editable: trang thương hiệu (sếp sửa chỉ tiêu, thêm việc, đổi trạng thái). Không editable: link khách.
// audience "client" (mặc định khi không editable): không hiện chỉ số chưa nối nguồn, không hiện ghi chú "AI đề xuất"; "owner": trang sếp giữ nguyên.
const ICON = { web: Globe, ads: Megaphone, page: Facebook, video: Youtube, msg: Inbox, sale: ShoppingBag, other: ListChecks };
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const ymAdd = (ym, n) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 7); };

// Nguồn của từng việc: NV AI · máy tự đếm (bài fanpage / web / mẫu QC) · dòng Google Sheet nhật ký · nhân viên dự án tự ghi
const SRC_ICON = { agent: "🤖 ", auto: "⚙️ ", sheet: "📄 ", staff: "👤 " };
const whoOf = (i) => i.assignee_name || (i.assignee_kind === "auto" ? "Máy tự đếm" : i.assignee_kind === "member" ? String(i.assignee || "").split("@")[0] : i.assignee_kind === "name" ? i.assignee : "") || "";
const vnDate = (iso) => (iso ? new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10) : "");

export default function ChannelPlan({ cats: catsIn = [], items = [], client, sales = [], editable, onItem, onCats, Editor, compact, staff, planAI, cycleDay = 1, audience }) {
  const today = todayVN();
  const isClient = (audience || (editable ? "owner" : "client")) !== "owner";
  const allCats = isClient ? catsIn.filter((c) => c.kind !== "metric" || !KPIS[c.metric] || hasSource(client, sales, KPIS[c.metric].need)) : catsIn; // để sửa: luôn là mức hiện tại
  const [ym, setYm] = useState(() => cycleYm(today, cycleDay));
  const [open, setOpen] = useState({}), [edit, setEdit] = useState(null), [adding, setAdding] = useState(null), [editItem, setEditItem] = useState(null);
  const [ai, setAi] = useState(null), [busy, setBusy] = useState(false), [aiMenu, setAiMenu] = useState(false); // ai: null | "new" | "redo"
  const aiRef = useRef(null); // bấm ra ngoài / Esc → đóng menu AI đề xuất
  useEffect(() => { if (!aiMenu) return; const out = (e) => { if (!aiRef.current?.contains(e.target)) setAiMenu(false); }, esc = (e) => e.key === "Escape" && setAiMenu(false); document.addEventListener("mousedown", out); document.addEventListener("keydown", esc); return () => { document.removeEventListener("mousedown", out); document.removeEventListener("keydown", esc); }; }, [aiMenu]); // — khung gửi kế hoạch cho AI
  const run = async (x) => { if (busy) return; setBusy(true); try { await onCats(x); } finally { setBusy(false); } }; // chặn bấm 2 lần (trước đây Divi bị nhân đôi 15 chỉ tiêu)
  // Nút duyệt / bỏ 1 chỉ tiêu AI đề xuất + "AI đề xuất đổi mức" trên chỉ tiêu đã duyệt (từ kế hoạch sếp gửi)
  const Pend = ({ c }) => editable && (c.approved === false
    ? <span className="flex shrink-0 items-center gap-0.5"><button disabled={busy} onClick={() => run({ approveOne: c.id })} title="Duyệt chỉ tiêu này" aria-label="Duyệt" className="grid h-11 w-11 place-items-center rounded-lg text-emerald-600 md:h-9 md:w-9 hover:bg-emerald-50"><Check size={15} /></button>
        <button disabled={busy} onClick={() => run({ rejectOne: c.id })} title="Bỏ đề xuất này" aria-label="Bỏ" className="grid h-11 w-11 place-items-center rounded-lg text-slate-400 md:h-9 md:w-9 hover:bg-rose-50 hover:text-rose-600"><X size={15} /></button></span>
    : c.proposed_target != null && <span className="flex shrink-0 items-center gap-1 rounded-lg bg-violet-50 px-1.5 py-0.5 text-xs font-bold text-violet-700" title={c.proposed_note || ""}>AI đề xuất: {fmtTarget(c.metric, c.proposed_target)}
        <button disabled={busy} onClick={() => run({ applyProposal: c })} className="rounded bg-violet-600 px-1.5 py-0.5 text-white">Áp dụng</button><button disabled={busy} onClick={() => run({ dropProposal: c.id })} aria-label="Bỏ đề xuất" className="text-violet-400 hover:text-rose-600"><X size={12} /></button></span>);
  const M = monthInfo(ym, today, cycleDay);
  const cats = useMemo(() => catsOfCycle(allCats, M), [allCats, M.ym, M.end]); // để xem: mức của đúng chu kỳ đang chọn
  const R = useMemo(() => rowsIn(client, sales, M.from, M.to), [client, sales, M.from, M.to]);
  const W = cycleWork(items, M, today), mItems = W.items; // cùng 1 hàm với Dự án, Checklist, Tổng quan báo cáo
  const used = CHANNELS.filter((ch) => cats.some((c) => (c.channel || "other") === ch.k));
  const qtyEval = (c) => { const l = mItems.filter((i) => i.cat_id === c.id), done = l.filter((i) => i.status === "hoan_thanh").length, late = l.filter((i) => isLate(i, today)).length, t = +c.target || 0;
    return { l, done, late, planned: l.length, t, ratio: t ? Math.min(1, done / t) : 0, ok: t ? done >= t : null }; };
  const qCats = cats.filter((c) => c.kind !== "metric"), mCats = cats.filter((c) => c.kind === "metric");
  const qOk = qCats.filter((c) => qtyEval(c).ok).length, mE = mCats.map((c) => evalMetric(c, R, M)), mOk = mE.filter((e) => e.ok).length;
  const doneAll = W.done.length, lateAll = W.late.length;
  // Người phụ trách từng hạng mục: trang sếp tra theo email trong danh sách NV dự án; link khách nhận sẵn staff_name / staff_title
  const staffOf = (c) => (c.staff_email && staff?.find((x) => x.email.toLowerCase() === c.staff_email.toLowerCase())) || null;
  const nameOf = (c) => c.staff_name || staffOf(c)?.name || "";
  const titles = Object.fromEntries([...(staff || []).map((x) => [x.name, x.title]), ...cats.filter((c) => c.staff_name).map((c) => [c.staff_name, c.staff_title])].filter(([n, t]) => n && t));

  if (!allCats.length) return (
    <div className="card space-y-3 p-6 text-center">
      <div className="text-sm text-slate-500">{editable ? "Chưa có chỉ tiêu theo kênh cho thương hiệu này." : "Chưa có kế hoạch & chỉ tiêu."}</div>
      {editable && <div className="flex flex-wrap justify-center gap-2">
        <button disabled={busy} onClick={() => run({ add: templateCats(client, sales, today) })} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Sparkles size={15} />{busy ? "Đang tạo…" : "AI đề xuất theo số 3 tháng"}</button>
        {planAI && <button onClick={() => setAi("new")} className="flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-sm font-bold text-white"><Sparkles size={15} />AI lập từ kế hoạch của anh (ảnh / Sheet / mô tả)</button>}
        <button onClick={() => setEdit("other")} className="rounded-xl bg-white px-3.5 py-2 text-sm font-bold text-slate-700 ring-1 ring-slate-200">Tự thêm từng chỉ tiêu</button>
      </div>}
      {editable && <div className="text-xs text-slate-400">{`AI đề xuất: số việc chuẩn mỗi tháng + chỉ số hiệu quả = trung bình 3 tháng gần nhất +${UPLIFT * 100}% (chi phí −5%). Sếp sửa rồi bấm Duyệt.`}</div>}
      {edit && <CatEditor ch={edit} cats={[]} onCats={onCats} onClose={() => setEdit(null)} client={client} sales={sales} />}
      {ai && planAI?.(ai, () => setAi(null))}
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center rounded-xl bg-white p-0.5 ring-1 ring-slate-100">
          <button onClick={() => setYm(ymAdd(ym, -1))} aria-label="Tháng trước" className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 md:h-10 md:w-10 hover:bg-slate-100"><ChevronLeft size={16} /></button>
          <span className="px-2 text-sm font-extrabold text-slate-800">{M.label}</span>
          <button disabled={ym >= planYm(today, cycleDay)} onClick={() => setYm(ymAdd(ym, 1))} aria-label="Tháng sau" className="grid h-11 w-11 place-items-center rounded-lg text-slate-500 md:h-10 md:w-10 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={16} /></button>
        </div>
        {M.cur && <span className="text-xs text-slate-400">đã qua {M.elapsed}/{M.days} ngày · chỉ số cộng dồn có dự báo cuối tháng</span>}
        {/* 1 nút "AI đề xuất" có 2 cách (gộp 09/11/2026: trước "AI lập từ kế hoạch" + "Đề xuất lại" là 2 nút ở 2 chỗ) */}
        {editable && planAI && <details ref={aiRef} className="relative ml-auto" open={aiMenu} onToggle={(e) => setAiMenu(e.currentTarget.open)}>
          <summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-1 rounded-xl bg-violet-50 px-3 py-1.5 text-xs font-bold text-violet-700 ring-1 ring-violet-200 md:min-h-[36px]"><Sparkles size={13} />AI đề xuất chỉ tiêu ▾</summary>
          <div className="absolute left-0 z-20 mt-1 w-64 max-w-[calc(100vw-2rem)] rounded-xl border sm:left-auto sm:right-0 border-slate-200 bg-white p-1 shadow-xl">
            {[["redo", "Tính lại theo số thật 3 tháng", "Nhanh, không cần gửi gì"], ["new", "Lập từ kế hoạch của anh", "Gửi ảnh, Google Sheet hoặc mô tả"]].map(([k, l, sub]) => <button key={k} onClick={() => { setAi(k); setAiMenu(false); }} className="block min-h-[44px] w-full rounded-lg px-2.5 py-1.5 text-left hover:bg-violet-50"><span className="block text-[13px] font-bold text-slate-800">{l}</span><span className="block text-xs text-slate-500">{sub}</span></button>)}
          </div>
        </details>}
        {editable && <button onClick={() => setEdit("other")} className={`${planAI ? "" : "ml-auto "}flex min-h-[44px] md:min-h-[36px] items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-slate-600 ring-1 ring-slate-200`}><Plus size={13} />Thêm chỉ tiêu</button>}
      </div>
      {ai && planAI?.(ai, () => setAi(null))}
      {!cats.length && <div className="card p-4 text-sm text-slate-500">Chu kỳ này chưa đặt chỉ tiêu nào.</div>}
      {editable && allCats.some((c) => c.approved === false || c.proposed_target != null) && <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 p-3">
        <Sparkles size={16} className="text-violet-600" />
        <span className="min-w-0 flex-[1_1_260px] text-[13px] text-violet-900"><b>{allCats.filter((c) => c.approved === false).length} chỉ tiêu AI đề xuất đang chờ duyệt</b>{cats.some((c) => c.proposed_target != null) ? ` · ${cats.filter((c) => c.proposed_target != null).length} đề xuất đổi mức` : ""}. Duyệt / bỏ từng cái bằng ✓ ✕ trên mỗi dòng, sửa số bằng bút chì. Chưa duyệt thì khách chưa thấy.</span>
        <div className="flex flex-wrap gap-1.5">
          <button disabled={busy} onClick={async () => { if (await ask("Bỏ HẾT chỉ tiêu AI đề xuất chưa duyệt (và các đề xuất đổi mức)? Chỉ tiêu đã duyệt giữ nguyên.", { danger: true, ok: "Bỏ hết" })) run({ rejectAll: true }); }} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1 rounded-xl bg-white px-3 text-sm font-bold text-rose-600 ring-1 ring-rose-200 hover:bg-rose-50"><X size={14} />Bỏ đề xuất</button>
          <button disabled={busy} onClick={() => run({ approveAll: true })} className="min-h-[44px] md:min-h-[40px] rounded-xl bg-violet-600 px-3.5 text-sm font-bold text-white disabled:opacity-50">Duyệt tất cả</button>
        </div>
      </div>}
      {/* Điện thoại: lưới 2 cột, nhãn ngắn 1 dòng → 4 ô thẳng hàng (rà 10/11/2026) */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:[&>*]:flex-[1_1_150px]">
        {[["Việc hoàn thành", `${doneAll}/${mItems.length}`, "Việc xong"], ["Chỉ tiêu số lượng đạt", `${qOk}/${qCats.length}`, "Số lượng đạt"], ["Chỉ tiêu hiệu quả đạt / đúng tiến độ", `${mOk}/${mCats.length}`, "Hiệu quả đạt"], ["Việc trễ hạn", lateAll, "Trễ hạn"]].map(([l, v, s]) => (
          <div key={l} className="min-w-0 rounded-2xl bg-white p-3 ring-1 ring-slate-100"><div title={l} className="truncate text-xs font-semibold text-slate-500 sm:whitespace-normal"><span className="sm:hidden">{s}</span><span className="hidden sm:inline">{l}</span></div><div className={`text-lg font-extrabold tabular-nums ${l === "Việc trễ hạn" && v ? "text-rose-600" : "text-slate-900"}`}>{v}</div></div>))}
      </div>
      <TeamBox items={mItems} today={today} titles={titles} label={M.label} hint={editable && staff && !staff.length} isClient={isClient} />
      {edit === "other" && <CatEditor ch={edit} cats={allCats} onCats={onCats} onClose={() => setEdit(null)} client={client} sales={sales} />}
      <div className="flex flex-wrap gap-4 [&>*]:min-w-0 [&>*]:flex-[1_1_440px]">
        {used.map((ch) => {
          const I = ICON[ch.k] || ListChecks, qc = qCats.filter((c) => (c.channel || "other") === ch.k), mc = mCats.filter((c) => (c.channel || "other") === ch.k);
          const parts = [...qc.map((c) => qtyEval(c).ratio), ...mc.map((c) => evalMetric(c, R, M).ratio || 0)], score = parts.length ? parts.reduce((s, x) => s + x, 0) / parts.length : 0;
          const chCats = [...qc, ...mc], owners = [...new Set(chCats.map(nameOf).filter(Boolean))], emails = [...new Set(chCats.map((c) => (c.staff_email || "").toLowerCase()))];
          return (
            <section key={ch.k} className="card p-4">
              <div className="mb-3 flex items-center gap-2">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-indigo-50"><I size={16} className="text-indigo-600" /></span>
                <h3 className="min-w-0 truncate text-[15px] font-extrabold text-slate-800">{ch.l}</h3>
                {[...qc, ...mc].some((c) => c.approved === false) && <span title="Chỉ tiêu AI đề xuất, sếp chưa duyệt" className="ml-auto flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-violet-50 px-2 py-0.5 text-xs font-bold text-violet-700"><span className="h-2 w-2 rounded-full bg-violet-500" />{[...qc, ...mc].filter((c) => c.approved === false).length}<span className="sm:hidden"> chờ</span><span className="hidden sm:inline"> chờ duyệt</span></span>}
                <span className={`${[...qc, ...mc].some((c) => c.approved === false) ? "" : "ml-auto "}shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ${score >= 0.9 ? "bg-emerald-100 text-emerald-700" : score >= 0.6 ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-800"}`}>{Math.round(score * 100)}%</span>
                {editable && <button onClick={() => setEdit(ch.k)} title="Sửa chỉ tiêu kênh này" className="shrink-0 rounded-lg p-2.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><Pencil size={16} /></button>}
              </div>
              {editable && staff?.length > 0 ? <label className="-mt-1 mb-3 flex items-center gap-2 text-[12px] text-slate-500">Phụ trách:
                  <select value={emails.length === 1 ? emails[0] : ""} onChange={(e) => onCats({ staffChannel: { channel: ch.k, email: e.target.value || null } })} aria-label="Người làm kênh này" className="min-w-0 max-w-[14rem] flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-700">
                    <option value="">{emails.length > 1 ? "Nhiều người" : "— Chưa giao —"}</option>{staff.filter((x) => x.active !== false).map((x) => <option key={x.email} value={x.email.toLowerCase()}>{x.name}{x.title ? ` · ${x.title}` : ""}</option>)}</select></label>
                : owners.length > 0 && <div className="-mt-1 mb-3 text-[12px] text-slate-500">Phụ trách: <b className="text-slate-700">{owners.join(", ")}</b></div>}
              {/* Khung sửa mở NGAY trong thẻ kênh (trước đây mở ở đầu trang, ngoài tầm nhìn → tưởng bút chì không chạy) */}
              {edit === ch.k && <div className="mb-3"><CatEditor ch={edit} cats={allCats} onCats={onCats} onClose={() => setEdit(null)} client={client} sales={sales} /></div>}
              {qc.length > 0 && <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Số lượng công việc / tháng</div>
                {qc.map((c) => { const e = qtyEval(c), isOpen = open[c.id];
                  return (
                    <div key={c.id}>
                      <div className="flex items-center gap-1"><button onClick={() => setOpen({ ...open, [c.id]: !isOpen })} className="min-h-[44px] min-w-0 flex-1 text-left md:min-h-[36px]">
                        <div className="flex items-baseline justify-between gap-2 text-[13px]"><span title={c.name} className="min-w-0 truncate font-bold text-slate-700">{isOpen ? "▾" : "▸"} {c.name}{c.approved === false && <span title="Chờ sếp duyệt" className="ml-1.5 inline-block h-2 w-2 shrink-0 rounded-full bg-violet-500 align-middle" />}</span>
                          <span className="shrink-0 whitespace-nowrap tabular-nums text-slate-500"><b className="text-slate-800">{e.done}</b>/{e.t || "—"}{e.planned > e.done ? <span className="hidden text-slate-400 sm:inline"> · lên lịch {e.planned}</span> : ""}{e.late ? <b className="ml-1 text-rose-600">· trễ {e.late}</b> : ""}</span></div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${e.ok ? "bg-emerald-500" : e.late ? "bg-amber-500" : "bg-indigo-600"}`} style={{ width: `${e.ratio * 100}%` }} /></div>
                      </button><Pend c={c} /></div>
                      {isOpen && <div className="mt-1.5 rounded-xl bg-slate-50/70 p-2">
                        {e.l.length ? <div className="divide-y divide-slate-100">{e.l.map((i) => { const late = i.date < today && i.status !== "hoan_thanh"; return (
                          <div key={i.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-[12.5px]">
                            <span className={`w-11 shrink-0 tabular-nums ${late ? "font-bold text-rose-600" : "text-slate-500"}`}>{i.date.slice(8)}/{i.date.slice(5, 7)}</span>
                            <span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={i.title}>{i.title || c.name}</span>
                            {!(isClient && ["auto", "agent"].includes(i.assignee_kind)) && <span className="truncate text-xs text-slate-400">{isClient ? "" : SRC_ICON[i.assignee_kind] || ""}{whoOf(i)}</span>}
                            {i.link && <a href={i.link} target="_blank" rel="noreferrer" className="text-indigo-600"><ExternalLink size={12} /></a>}
                            {editable ? <select value={i.status} onChange={(ev) => onItem(i, { status: ev.target.value })} aria-label="Trạng thái việc" className={`rounded-lg px-1.5 py-0.5 text-xs font-bold ${STATUS[i.status]?.[1]}`}>{Object.entries(STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
                              : <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${STATUS[i.status]?.[1]}`}>{STATUS[i.status]?.[0]}</span>}
                            {editable && Editor && <button onClick={() => setEditItem(i)} aria-label="Sửa việc" className="-m-1.5 p-2.5 text-slate-400 hover:text-indigo-600"><Pencil size={12} /></button>}
                          </div>); })}</div> : <div className="py-1 text-xs text-slate-400">Chưa có việc nào trong {M.label.toLowerCase()}.</div>}
                        {editable && Editor && editItem && e.l.some((i) => i.id === editItem.id) && <div className="mt-2"><Editor init={editItem} cats={cats} onDone={() => { setEditItem(null); onItem(null); }} /></div>}
                        {editable && Editor && (adding === c.id ? <div className="mt-2"><Editor init={{ cat_id: c.id, date: M.cur ? today : M.from }} cats={cats} onDone={() => { setAdding(null); onItem(null); }} /></div>
                          : <button onClick={() => setAdding(c.id)} className="mt-1 flex items-center gap-1 text-xs font-bold text-indigo-600"><Plus size={12} />Thêm việc</button>)}
                      </div>}
                    </div>); })}
              </div>}
              {mc.length > 0 && <div className={`space-y-2 ${qc.length ? "mt-4 border-t border-slate-100 pt-3" : ""}`}>
                <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Hiệu quả (đo tự động)</div>
                {mc.map((c) => { const e = evalMetric(c, R, M), k = KPIS[c.metric], need = k && !hasSource(client, sales, k.need);
                  return (
                    // Điện thoại: tên 1 dòng (cắt …), số + mức + trạng thái 1 dòng dưới, nút duyệt ✓✕ bên phải cả khối (trước số tràn, ✓✕ rơi xuống dòng riêng)
                    <div key={c.id} className="flex items-center gap-1">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-col gap-0.5 text-[13px] sm:flex-row sm:items-baseline sm:justify-between sm:gap-2"><span className="min-w-0 truncate font-bold text-slate-700" title={isClient ? c.name || k?.l : c.note || c.name}>{c.name || k?.l}</span>
                          <span className="flex shrink-0 flex-wrap items-center gap-1.5 tabular-nums"><b className="whitespace-nowrap text-slate-900">{fmtKpi(c.metric, e.actual)}</b><span className="whitespace-nowrap text-slate-400">{(c.dir || k?.dir) === "lte" ? "≤" : "≥"} {fmtTarget(c.metric, c.target)}</span><span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${e.st[1]}`}>{need ? "Chưa nối nguồn" : e.st[0]}</span>{c.approved === false && <span title={`Chờ sếp duyệt${c.note ? " · " + c.note : ""}`} className="inline-block h-2 w-2 shrink-0 rounded-full bg-violet-500" />}</span></div>
                        <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${e.ok ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${(e.ratio || 0) * 100}%` }} /></div>
                        {e.pace != null && <div className="mt-0.5 text-xs text-slate-400">Dự báo cuối tháng: <b className="text-slate-600">{fmtKpi(c.metric, e.pace)}</b></div>}
                      </div>
                      <Pend c={c} />
                    </div>); })}
              </div>}
            </section>);
        })}
      </div>
      {!compact && <div className="text-xs text-slate-400">Số lượng = việc Hoàn thành trong tháng / chỉ tiêu tháng. Hiệu quả lấy số thật từ web, quảng cáo, fanpage, YouTube, Pancake, sheet sale; chỉ số cộng dồn được dự báo cuối tháng theo tốc độ hiện tại.</div>}
    </div>
  );
}

// Sửa chỉ tiêu của 1 kênh (hoặc thêm mới): tên, loại (số lượng / hiệu quả), chỉ số đo, mức chỉ tiêu
function CatEditor({ ch, cats, onCats, onClose, client, sales }) {
  const [channel, setChannel] = useState(ch);
  const list = cats.filter((c) => (c.channel || "other") === channel);
  const [rows, setRows] = useState(() => list.map((c) => ({ ...c })));
  const [nw, setNw] = useState({ kind: "qty", name: "", target: "", metric: "" });
  const mets = Object.entries(KPIS).filter(([, k]) => k.ch === channel || channel === "other");
  const switchCh = (k) => { setChannel(k); setRows(cats.filter((c) => (c.channel || "other") === k).map((c) => ({ ...c }))); };
  const add = () => {
    if (nw.kind === "metric" && !nw.metric) return;
    if (nw.kind === "qty" && !nw.name.trim()) return;
    const k = KPIS[nw.metric];
    onCats({ add: [{ channel, kind: nw.kind, name: nw.kind === "metric" ? nw.name.trim() || k.l : nw.name.trim(), metric: nw.kind === "metric" ? nw.metric : null, dir: nw.kind === "metric" ? k.dir : "gte", target: +nw.target || 0, sort: cats.length }] });
    setNw({ kind: nw.kind, name: "", target: "", metric: "" }); onClose();
  };
  return (
    <div ref={(el) => el && !el.dataset.seen && (el.dataset.seen = "1", el.scrollIntoView({ block: "nearest", behavior: "smooth" }))} className="card space-y-3 border-2 border-indigo-100 p-4">
      <div className="flex flex-wrap items-center gap-1.5"><span className="text-sm font-extrabold text-slate-700">Chỉ tiêu kênh</span>
        {CHANNELS.map((c) => <button key={c.k} onClick={() => switchCh(c.k)} className={`min-h-[44px] rounded-lg px-2.5 py-1 text-xs font-bold md:min-h-0 ${channel === c.k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>{c.l}</button>)}
        <button onClick={onClose} aria-label="Đóng" className="ml-auto grid h-10 w-10 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={18} /></button></div>
      {rows.map((c, i) => (
        // Điện thoại (rà popup 10/11/2026): mỗi chỉ tiêu 1 khung — hàng 1 loại + tên, hàng 2 mức + nút, ghi chú dưới cùng
        <div key={c.id} className="flex flex-wrap items-center gap-2 max-sm:rounded-xl max-sm:border max-sm:border-slate-100 max-sm:p-2">
          <span className={`w-20 shrink-0 rounded-md px-1.5 py-0.5 text-center text-xs font-bold ${c.kind === "metric" ? "bg-sky-50 text-sky-700" : "bg-indigo-50 text-indigo-700"}`}>{c.kind === "metric" ? "Hiệu quả" : "Số lượng"}</span>
          <input value={c.name} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={`${input} min-w-0 flex-[2_1_200px]`} />
          <label className="flex min-w-0 flex-1 basis-[50%] items-center gap-1 whitespace-nowrap text-xs text-slate-500 sm:flex-[0_1_200px]">{c.kind === "metric" ? ((c.dir || KPIS[c.metric]?.dir) === "lte" ? "≤" : "≥") : "/ tháng"}
            <input type="number" value={c.target} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, target: e.target.value } : x)))} className={input} />{KPIS[c.metric]?.pct ? "%" : KPIS[c.metric]?.f === "money" ? "đ" : ""}</label>
          {c.kind === "metric" && KPIS[c.metric] && <button title="AI đề xuất lại: TB 3 tháng +12%" onClick={() => { const p = proposeTarget(c.metric, client, sales, new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)); setRows(rows.map((x, j) => (j === i ? { ...x, target: p.target, note: p.note } : x))); }} className="rounded-lg bg-violet-50 px-2 py-1.5 text-violet-700"><Sparkles size={13} /></button>}
          <button title="Lưu (lưu = sếp duyệt chỉ tiêu này)" onClick={() => onCats({ update: { id: c.id, name: c.name, target: +c.target || 0, note: c.note || null } })} className="rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-700"><Save size={13} /></button>
          {c.note && <span className="order-last basis-full text-xs text-slate-400 sm:order-none sm:pl-[5.5rem]">{c.note}{c.approved === false ? " · chờ duyệt" : ""}</span>}
          <button onClick={async () => { if ((await ask(`Xoá chỉ tiêu "${c.name}"? Việc đã giao vẫn giữ.`, { danger: true, ok: "Xoá" }))) { onCats({ remove: c.id }); setRows(rows.filter((x) => x.id !== c.id)); } }} className="rounded-lg p-2.5 text-slate-400 hover:text-rose-600"><Trash2 size={14} /></button>
        </div>))}
      {rows.length > 0 && <div className="flex justify-end"><button onClick={() => { onCats({ updates: rows.map((c) => ({ id: c.id, name: c.name, target: +c.target || 0, note: c.note || null })) }); onClose(); }} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-sm font-bold text-white"><Save size={14} />Lưu & duyệt cả kênh</button></div>}
      <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
        <select value={nw.kind} onChange={(e) => setNw({ ...nw, kind: e.target.value })} aria-label="Loại chỉ tiêu" className={`${input} basis-full sm:w-auto sm:basis-auto`}><option value="qty">＋ Số lượng việc / tháng</option><option value="metric">＋ Chỉ tiêu hiệu quả (đo tự động)</option></select>
        {nw.kind === "metric" ? <select value={nw.metric} onChange={(e) => setNw({ ...nw, metric: e.target.value })} aria-label="Chỉ số" className={`${input} min-w-0 flex-[2_1_240px] max-sm:basis-full`}><option value="">— Chọn chỉ số đo —</option>{mets.map(([key, k]) => <option key={key} value={key}>{k.l}{hasSource(client, sales, k.need) ? "" : " (chưa nối nguồn)"}</option>)}</select>
          : <input value={nw.name} onChange={(e) => setNw({ ...nw, name: e.target.value })} placeholder="Tên việc — vd Bài SEO" title="Tên việc — vd Bài viết chuẩn SEO, Video TikTok" className={`${input} min-w-0 flex-[2_1_240px] max-sm:basis-full`} />}
        <input type="number" value={nw.target} onChange={(e) => setNw({ ...nw, target: e.target.value })} placeholder={nw.kind === "metric" ? (KPIS[nw.metric]?.pct ? "Mức (%)" : KPIS[nw.metric]?.f === "money" ? "Mức (đ)" : "Mức / tháng") : "Số / tháng"} className={`${input} min-w-0 flex-1 sm:w-36 sm:flex-none`} />
        <button onClick={add} className="flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-bold text-white"><Plus size={15} />Thêm</button>
      </div>
      {nw.kind === "metric" && nw.metric && <div className="text-xs text-slate-400">{KPIS[nw.metric].dir === "lte" ? "Càng thấp càng tốt — đạt khi số thật ≤ mức này." : "Càng cao càng tốt — đạt khi số thật ≥ mức này trong tháng."}</div>}
    </div>
  );
}

// ĐỘI NGŨ PHỤ TRÁCH (link khách + trang sếp): mỗi người — việc xong / tổng việc tháng, đúng hạn, trễ. Đúng hạn = xong không muộn hơn ngày của việc.
// Link khách (sếp chốt 14/10/2026: hiện tên + số việc xong, đúng hạn): chỉ người thật, không có dòng máy tự đếm, NV AI, "Chưa giao người làm", không ghi trễ của từng người
function TeamBox({ items, today, titles, label, hint, isClient }) {
  const by = {};
  for (const i of items) {
    const k = whoOf(i) || "Chưa giao người làm", o = (by[k] ||= { name: k, kind: i.assignee_kind, n: 0, done: 0, late: 0, ontime: 0 });
    o.n++;
    if (i.status === "hoan_thanh") { o.done++; const dd = vnDate(i.done_at); if (!dd || dd <= i.date) o.ontime++; } else if (i.date < today) o.late++;
  }
  const rows = Object.values(by).filter((r) => !isClient || !(r.kind === "auto" || r.kind === "agent" || r.name === "Chưa giao người làm")).sort((a, b) => (a.kind === "auto") - (b.kind === "auto") || b.done - a.done || a.name.localeCompare(b.name, "vi"));
  if (!rows.length) return hint ? <div className="rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-500">Chưa có nhân viên dự án — thêm ở <a href={at("/tien-do?tab=quyen")} className="font-bold text-indigo-600">Tiến độ &amp; đội ngũ → Phân quyền</a>, rồi chọn người phụ trách từng kênh bên dưới.</div> : null;
  return (
    <section className="card p-4">
      <h3 className="mb-2 text-[15px] font-extrabold text-slate-800">Đội ngũ phụ trách · {label.toLowerCase()}</h3>
      <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(min(100%,230px),1fr))]">{rows.map((r) => (
        <div key={r.name} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-3 py-2">
          <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-extrabold ${r.kind === "auto" ? "bg-slate-200 text-slate-600" : r.kind === "agent" ? "bg-violet-100 text-violet-700" : "bg-indigo-100 text-indigo-700"}`}>{r.kind === "auto" ? "⚙️" : r.kind === "agent" ? "🤖" : r.name.trim().split(/\s+/).at(-1)?.[0] || "?"}</span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[13px] font-bold text-slate-800">{r.name}{titles[r.name] && <span className="font-semibold text-slate-400"> · {titles[r.name]}</span>}</div>
            <div className="text-xs tabular-nums text-slate-500">Xong <b className="text-slate-800">{r.done}</b>/{r.n}{r.done > 0 && <> · đúng hạn <b className={r.ontime / r.done >= 0.8 ? "text-emerald-700" : "text-amber-700"}>{Math.round((r.ontime / r.done) * 100)}%</b></>}{r.late > 0 && !isClient && <b className="text-rose-600"> · trễ {r.late}</b>}</div>
          </div>
        </div>))}</div>
    </section>
  );
}
