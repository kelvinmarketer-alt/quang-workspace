import { useEffect, useRef, useState } from "react";
import { Sparkles, Loader2, Printer, TrendingUp, TrendingDown, Minus, CheckCircle2, AlertTriangle, Lightbulb, ShieldAlert, Target, MessageSquareQuote, CalendarRange, Layers, LayoutGrid, Trash2 } from "lucide-react";
import { todayVN, rangeOf, addD, dmy } from "../lib/dates.js";
import { ask } from "./dialog.jsx";

// ĐÁNH GIÁ AI trên báo cáo thương hiệu: form yêu cầu (tổng thể / từng giai đoạn / từng kênh + yêu cầu riêng) → máy văn phòng phân tích → báo cáo trình bày chuyên nghiệp, in / lưu PDF được.
// ai = { list(), request(p) → {id}|{error}, manage? { remove(id) }; chỉ trang sếp dùng, link khách đã bỏ từ 01/11/2026 }
const MODES = [["overall", "Đánh giá tổng thể", "Cả kỳ: tăng trưởng, điểm mạnh, điểm yếu, việc cần làm", LayoutGrid], ["phases", "Phân tích từng giai đoạn", "So sánh từng tuần / tháng, giai đoạn nào tốt, vì sao", CalendarRange], ["channel", "Đánh giá theo kênh", "Đi sâu từng kênh: web, quảng cáo, fanpage, tin nhắn…", Layers]];
const MODE_L = Object.fromEntries(MODES.map(([k, l]) => [k, l]));
const CH = [["web", "Website & SEO"], ["ads", "Quảng cáo"], ["page", "Fanpage"], ["video", "YouTube"], ["msg", "Tin nhắn"], ["sale", "Bán hàng"]];
const rangeOfPreset = (k) => { const r = rangeOf({ key: k }); return [r.from, r.to]; }; // kỳ dùng chung lib/dates.js

export default function AiPanel({ ai, channels = [], brandName }) {
  const [list, setList] = useState(null), [sel, setSel] = useState(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ mode: "overall", grain: "week", preset: "28", from: addD(todayVN(), -27), to: todayVN(), focus: [], ask: "" });
  const load = async () => { const l = await ai.list(); setList(l || []); return l || []; };
  useEffect(() => { load().then((l) => setSel(l.find((x) => x.status === "xong")?.id || l[0]?.id || null)); }, []);
  const pending = (list || []).some((x) => x.status === "cho" || x.status === "dang");
  useEffect(() => { if (!pending) return; const t = setInterval(async () => { const l = await load(); const done = l.find((x) => x.id === sel); if (done?.status === "xong") setSel(done.id); }, 6000); return () => clearInterval(t); }, [pending, sel]);
  const submit = async () => {
    const [from, to] = f.preset === "custom" ? [f.from, f.to] : rangeOfPreset(f.preset);
    if (!from || !to || from > to) return setErr("Chọn khoảng thời gian hợp lệ");
    setBusy(true); setErr("");
    const r = await ai.request({ mode: f.mode, from, to, grain: f.mode === "phases" ? f.grain : null, focus: f.mode === "channel" ? f.focus : [], ask: f.ask.trim() || null });
    setBusy(false);
    if (r?.error) return setErr(r.error);
    const l = await load(); setSel(r?.id || l[0]?.id);
  };
  const cur = (list || []).find((x) => x.id === sel);
  const chip = (on) => `rounded-xl px-3 py-1.5 text-xs font-bold ${on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;
  return (
    <div className="space-y-4">
      <section className="card space-y-4 p-4 print:hidden">
        <div className="flex items-center gap-2"><span className="grid h-9 w-9 place-items-center rounded-xl bg-indigo-50 text-indigo-600"><Sparkles size={18} /></span>
          <div><h3 className="text-[15px] font-extrabold text-slate-900">Đánh giá AI theo yêu cầu</h3><div className="text-[12px] text-slate-500">AI đọc số thật của mọi kênh trong kỳ anh chọn, so với kỳ trước và viết báo cáo phân tích · thường mất 1–3 phút</div></div></div>
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr))]">{MODES.map(([k, l, d, I]) => (
          <button key={k} onClick={() => setF({ ...f, mode: k })} className={`rounded-2xl border-2 p-3 text-left transition ${f.mode === k ? "border-indigo-500 bg-indigo-50/60" : "border-slate-100 hover:border-slate-200"}`}>
            <div className="flex items-center gap-1.5 text-[13px] font-extrabold text-slate-800"><I size={15} className="text-indigo-500" />{l}</div><div className="mt-0.5 text-xs text-slate-500">{d}</div></button>))}</div>
        <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-400">Thời gian</span>
          {[["today", "Hôm nay"], ["yesterday", "Hôm qua"], ["7", "7 ngày"], ["28", "28 ngày"], ["this_month", "Tháng này"], ["last_month", "Tháng trước"], ["90", "90 ngày"], ["180", "6 tháng"], ["custom", "Tự chọn"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, preset: k })} className={chip(f.preset === k)}>{l}</button>)}
          {f.preset === "custom" && <span className="flex items-center gap-1 text-xs"><input type="date" value={f.from} max={f.to} onChange={(e) => setF({ ...f, from: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1" />→<input type="date" value={f.to} min={f.from} max={todayVN()} onChange={(e) => setF({ ...f, to: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1" /></span>}
        </div>
        {f.mode === "phases" && <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-400">Chia giai đoạn</span>{[["week", "Theo tuần"], ["month", "Theo tháng"]].map(([k, l]) => <button key={k} onClick={() => setF({ ...f, grain: k })} className={chip(f.grain === k)}>{l}</button>)}</div>}
        {f.mode === "channel" && <div className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-xs font-bold uppercase tracking-wide text-slate-400">Kênh</span>{CH.filter(([k]) => channels.includes(k)).map(([k, l]) => { const on = f.focus.includes(k); return <button key={k} onClick={() => setF({ ...f, focus: on ? f.focus.filter((x) => x !== k) : [...f.focus, k] })} className={chip(on)}>{l}</button>; })}<span className="text-xs text-slate-400">{f.focus.length ? "" : "(không chọn = mọi kênh)"}</span></div>}
        <textarea value={f.ask} maxLength={500} onChange={(e) => setF({ ...f, ask: e.target.value })} rows={2} placeholder="Yêu cầu riêng (không bắt buộc) — vd: Kênh nào mang lại khách hiệu quả nhất, nên dồn ngân sách vào đâu? / Vì sao tháng này tin nhắn giảm?" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
        <div className="flex flex-wrap items-center gap-2">
          <button disabled={busy || pending} onClick={submit} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50">{busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}{pending ? "Đang có đánh giá chạy…" : "Tạo đánh giá AI"}</button>
          {err && <span className="text-xs font-semibold text-rose-600">{err}</span>}
        </div>
      </section>

      {list?.length > 0 && <div className="no-scrollbar flex gap-2 overflow-x-auto print:hidden">{list.map((x) => (
        <button key={x.id} onClick={() => setSel(x.id)} className={`shrink-0 rounded-xl px-3 py-2 text-left ring-1 ${sel === x.id ? "bg-white shadow ring-indigo-300" : "bg-white/60 ring-slate-100 hover:bg-white"}`}>
          <div className="flex items-center gap-1.5 text-[12px] font-extrabold text-slate-700">{x.status === "xong" ? <CheckCircle2 size={13} className="text-emerald-500" /> : x.status === "loi" ? <AlertTriangle size={13} className="text-rose-500" /> : <Loader2 size={13} className="animate-spin text-indigo-500" />}{MODE_L[x.mode]}</div>
          <div className="text-xs text-slate-400">{dmy(x.date_from)} → {dmy(x.date_to)} · tạo {new Date(x.created_at).toLocaleDateString("vi-VN")}</div>
        </button>))}</div>}

      {cur && (cur.status === "cho" || cur.status === "dang") && <div className="card flex items-center gap-3 p-6"><Loader2 size={22} className="animate-spin text-indigo-500" /><div><div className="font-extrabold text-slate-800">{cur.status === "cho" ? "Đang xếp hàng…" : "AI đang phân tích số liệu…"}</div><div className="text-sm text-slate-500">{MODE_L[cur.mode]} · {dmy(cur.date_from)} → {dmy(cur.date_to)} · {Date.now() - new Date(cur.created_at) > 5 * 60_000 ? "hệ thống đang bận nên lâu hơn bình thường. Anh có thể quay lại sau, đánh giá sẽ nằm ở đây khi xong." : "trang tự cập nhật khi xong (1–3 phút)"}</div></div></div>}
      {cur?.status === "loi" && <div className="card p-5 text-sm text-rose-700">Chưa phân tích được lần này — hãy thử lại sau ít phút.{ai.manage && cur.error ? <div className="mt-1 text-xs text-slate-400">{cur.error}</div> : null}</div>}
      {cur?.status === "xong" && cur.result && <>
        {ai.manage && <div className="flex flex-wrap gap-2 print:hidden">
          <button onClick={async () => { if ((await ask("Xoá đánh giá này?", { danger: true, ok: "Xoá" }))) { await ai.manage.remove(cur.id); setSel(null); load(); } }} className="flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50"><Trash2 size={13} />Xoá</button></div>}
        <AiReportView r={cur.result} job={cur} brandName={brandName} />
      </>}
      {list && !list.length && <div className="text-center text-sm text-slate-400">Chưa có đánh giá nào — chọn kiểu đánh giá và bấm "Tạo đánh giá AI".</div>}
    </div>
  );
}

const toneOf = (h) => (h.good === false ? "bad" : h.good === true ? "good" : h.tone === "down" ? "bad" : h.tone === "up" ? "good" : "flat");
const TONE = { good: "bg-emerald-50 text-emerald-700", bad: "bg-rose-50 text-rose-700", flat: "bg-slate-100 text-slate-600" };
const PRI = { Cao: "bg-rose-100 text-rose-700", "Trung bình": "bg-amber-100 text-amber-800", Thấp: "bg-slate-100 text-slate-600" };
const vColor = (s) => (s >= 62 ? "#10b981" : s >= 45 ? "#0ea5e9" : "#f43f5e");
function Sec({ icon: I, title, children, className = "" }) {
  return <section className={`card break-inside-avoid p-5 ${className}`}><h3 className="mb-3 flex items-center gap-2 text-[15px] font-extrabold text-slate-900"><I size={17} className="text-indigo-500" />{title}</h3>{children}</section>;
}

export function AiReportView({ r, job, brandName }) {
  const ref = useRef(null);
  const print = () => { document.body.classList.add("ai-printing"); ref.current?.classList.add("ai-print"); setTimeout(() => { window.print(); document.body.classList.remove("ai-printing"); ref.current?.classList.remove("ai-print"); }, 50); };
  const score = Math.max(0, Math.min(100, +r.score || 0));
  return (
    <article ref={ref} className="space-y-4">
      <header className="overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-wrap items-start gap-5">
          <div className="min-w-0 flex-[1_1_320px]">
            <div className="mb-2 flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-100"><Sparkles size={13} />Báo cáo phân tích AI · {MODE_L[job.mode]}{brandName ? ` · ${brandName}` : ""}</div>
            <h2 className="text-xl font-extrabold leading-snug sm:text-2xl">{r.title}</h2>
            <div className="mt-2 text-[12.5px] text-indigo-100">Kỳ phân tích {dmy(job.date_from)} → {dmy(job.date_to)}{job.grain ? ` · chia theo ${job.grain === "month" ? "tháng" : "tuần"}` : ""} · lập lúc {new Date(r.generated_at || job.done_at || job.created_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" })}</div>
          </div>
          <div className="flex items-center gap-3">
            <div className="grid h-24 w-24 place-items-center rounded-full" style={{ background: `conic-gradient(#fff ${score * 3.6}deg, rgba(255,255,255,.2) 0)` }}><div className="grid h-[78px] w-[78px] place-items-center rounded-full bg-indigo-700"><div className="text-center"><div className="text-3xl font-extrabold leading-none">{score}</div><div className="text-xs font-bold uppercase tracking-wide text-indigo-200">/100</div></div></div></div>
            <div><div className="text-xs font-bold uppercase tracking-wide text-indigo-200">Kết luận</div><div className="text-lg font-extrabold">{r.verdict}</div>
              <button onClick={print} className="mt-2 flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1 text-xs font-bold hover:bg-white/25 print:hidden"><Printer size={13} />In / Lưu PDF</button></div>
          </div>
        </div>
        {r.summary && <p className="mt-5 border-t border-white/20 pt-4 text-[14.5px] leading-relaxed text-white/95">{r.summary}</p>}
      </header>

      {r.highlights?.length > 0 && <div className="flex flex-wrap gap-3 [&>*]:flex-[1_1_210px]">{r.highlights.map((h, i) => { const t = toneOf(h), I = h.tone === "down" ? TrendingDown : h.tone === "up" ? TrendingUp : Minus; return (
        <div key={i} className="card break-inside-avoid p-4"><div className="text-xs font-bold text-slate-500">{h.label}</div><div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{h.value}</div>
          {h.change && <span className={`mt-1 inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-bold ${TONE[t]}`}><I size={12} />{h.change}</span>}
          {h.note && <div className="mt-2 text-[12px] leading-snug text-slate-500">{h.note}</div>}</div>); })}</div>}

      {job.ask && r.answer && <Sec icon={MessageSquareQuote} title="Trả lời yêu cầu riêng"><div className="mb-2 rounded-xl bg-slate-50 px-3 py-2 text-[13px] italic text-slate-500">“{job.ask}”</div><p className="whitespace-pre-line text-[14px] leading-relaxed text-slate-700">{r.answer}</p></Sec>}

      {r.phases?.length > 0 && <Sec icon={CalendarRange} title={`Diễn biến theo giai đoạn · ${r.phases.length}`}>
        <ol className="relative space-y-4 border-l-2 border-indigo-100 pl-6">{r.phases.map((p, i) => (
          <li key={i} className="relative break-inside-avoid">
            <span className="absolute -left-[35px] top-0 grid h-7 w-7 place-items-center rounded-full bg-indigo-600 text-xs font-extrabold text-white ring-4 ring-white">{i + 1}</span>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1"><span className="text-[14px] font-extrabold text-slate-800">{p.name}</span><span className="text-[12px] text-slate-400">{p.period}</span>{p.verdict && <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${/giảm|chững|kém|xấu|thấp/i.test(p.verdict) ? TONE.bad : /tăng|tốt|mạnh|đỉnh/i.test(p.verdict) ? TONE.good : TONE.flat}`}>{p.verdict}</span>}</div>
            {p.summary && <p className="mt-1 text-[13.5px] leading-relaxed text-slate-600">{p.summary}</p>}
            {p.metrics?.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{p.metrics.map((m, j) => <span key={j} className="rounded-lg bg-slate-50 px-2 py-1 text-xs ring-1 ring-slate-100"><span className="text-slate-500">{m.label}</span> <b className="text-slate-800">{m.value}</b>{m.change ? <span className="text-slate-400"> · {m.change}</span> : null}</span>)}</div>}
          </li>))}</ol>
      </Sec>}

      {r.channels?.length > 0 && <div><h3 className="mb-2 flex items-center gap-2 px-1 text-[15px] font-extrabold text-slate-900"><Layers size={17} className="text-indigo-500" />Đánh giá từng kênh</h3>
        <div className="flex flex-wrap gap-3 [&>*]:min-w-0 [&>*]:flex-[1_1_340px]">{r.channels.map((c, i) => (
          <section key={i} className="card break-inside-avoid p-4">
            <div className="flex items-center gap-2"><span className="text-[14px] font-extrabold text-slate-800">{c.name}</span>{c.score != null && <span className="ml-auto text-lg font-extrabold tabular-nums" style={{ color: vColor(c.score) }}>{c.score}</span>}</div>
            {c.score != null && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${c.score}%`, background: vColor(c.score) }} /></div>}
            {c.assessment && <p className="mt-2 text-[13px] leading-relaxed text-slate-600">{c.assessment}</p>}
            {c.strengths?.length > 0 && <ul className="mt-2 space-y-1">{c.strengths.map((s, j) => <li key={j} className="flex gap-1.5 text-[12.5px] text-slate-700"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-500" />{s}</li>)}</ul>}
            {c.issues?.length > 0 && <ul className="mt-2 space-y-1">{c.issues.map((s, j) => <li key={j} className="flex gap-1.5 text-[12.5px] text-slate-700"><AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" />{s}</li>)}</ul>}
          </section>))}</div></div>}

      {(r.insights?.length > 0 || r.risks?.length > 0) && <div className="flex flex-wrap gap-3 [&>*]:min-w-0 [&>*]:flex-[1_1_360px]">
        {r.insights?.length > 0 && <Sec icon={Lightbulb} title="Phát hiện quan trọng"><ul className="space-y-2">{r.insights.map((s, i) => <li key={i} className="flex gap-2 text-[13.5px] leading-relaxed text-slate-700"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />{s}</li>)}</ul></Sec>}
        {r.risks?.length > 0 && <Sec icon={ShieldAlert} title="Rủi ro & điểm cần theo dõi"><ul className="space-y-2">{r.risks.map((s, i) => <li key={i} className="flex gap-2 text-[13.5px] leading-relaxed text-slate-700"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />{s}</li>)}</ul></Sec>}
      </div>}

      {r.actions?.length > 0 && <Sec icon={Target} title="Kế hoạch hành động đề xuất">
        <div className="hidden overflow-x-auto md:block"><table className="w-full text-[13px]">
          <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400"><th className="w-8 py-2 pr-2">#</th><th className="w-24 py-2 pr-3">Ưu tiên</th><th className="py-2 pr-3">Việc cần làm</th><th className="py-2 pr-3">Vì sao</th><th className="py-2">Kết quả kỳ vọng</th></tr></thead>
          <tbody>{r.actions.map((a, i) => <tr key={i} className="break-inside-avoid border-b border-slate-50 align-top"><td className="py-2.5 pr-2 font-bold text-slate-400">{i + 1}</td><td className="py-2.5 pr-3"><span className={`whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-bold ${PRI[a.priority] || PRI["Trung bình"]}`}>{a.priority}</span></td><td className="py-2.5 pr-3 font-semibold text-slate-800">{a.action}</td><td className="py-2.5 pr-3 text-slate-600">{a.why}</td><td className="py-2.5 text-slate-600">{a.expected}</td></tr>)}</tbody>
        </table></div>
        <div className="space-y-2 md:hidden">{r.actions.map((a, i) => <div key={i} className="rounded-xl border border-slate-100 p-3"><div className="flex items-center gap-2"><span className="font-bold text-slate-400">{i + 1}.</span><span className={`rounded-md px-2 py-0.5 text-xs font-bold ${PRI[a.priority] || PRI["Trung bình"]}`}>{a.priority}</span></div><div className="mt-1 text-[13.5px] font-semibold text-slate-800">{a.action}</div>{a.why && <div className="mt-1 text-[12.5px] text-slate-600"><b className="text-slate-500">Vì sao: </b>{a.why}</div>}{a.expected && <div className="mt-0.5 text-[12.5px] text-slate-600"><b className="text-slate-500">Kỳ vọng: </b>{a.expected}</div>}</div>)}</div>
      </Sec>}

      {r.conclusion && <section className="card break-inside-avoid border-l-4 border-indigo-500 p-5"><div className="mb-1 text-xs font-bold uppercase tracking-wider text-indigo-500">Kết luận</div><p className="text-[14.5px] leading-relaxed text-slate-800">{r.conclusion}</p></section>}
      <p className="px-1 text-xs text-slate-400">Báo cáo do AI lập tự động từ số liệu thật của các kênh (Google, website, quảng cáo, fanpage, tin nhắn, bán hàng) trong kỳ, so với kỳ liền trước cùng số ngày. Nên đối chiếu thêm với tình hình kinh doanh thực tế.</p>
    </article>
  );
}
