import { Fragment, useState } from "react";
import { Info } from "lucide-react";
import { adsPhones } from "../lib/adsPhones.js";

// Bảng SĐT theo chiến dịch (tab Quảng cáo của báo cáo thương hiệu + cổng khách). Chỉ số đếm, không hiện SĐT / tên khách.
import { fmtN, money, div } from "../lib/format.js";
const TONE = { emerald: "bg-emerald-100 text-emerald-700", amber: "bg-amber-100 text-amber-800", rose: "bg-rose-100 text-rose-700", slate: "bg-slate-100 text-slate-500" };

function Tag({ v }) {
  const [show, setShow] = useState(false);
  const tag = <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${TONE[v.tone] || TONE.slate}`}>{v.label}{v.reason && <Info size={10} className="ml-0.5 inline align-[-1px] opacity-60" />}</span>;
  if (!v.reason) return tag;
  return <span className="inline-flex flex-col items-end"><button type="button" title={v.reason} aria-label={`${v.label}: ${v.reason}`} onClick={() => setShow(!show)} className="relative before:absolute before:-inset-y-2.5 before:content-[''] py-1">{tag}</button>
    {show && <span className="mt-0.5 block max-w-[200px] whitespace-normal text-left text-xs leading-snug text-slate-500">{v.reason}</span>}</span>;
}

// 6 chỉ số của 1 dòng (thẻ điện thoại)
function Nums({ r, a, ph }) {
  const cells = [["Chi", money(r.spend, a.currency)], ["Tin nhắn", fmtN(r.messages)], ["Giá/tin", money(div(r.spend, r.messages), a.currency)],
    ["SĐT", r.phones == null ? "—" : ph ? ph(r.phones) : fmtN(r.phones)], ["Giá/SĐT", money(r.phones >= (ph ? 0.5 : 1) ? r.spend / r.phones : null, a.currency)], ["SĐT/tin", r.phones != null && r.messages ? `${fmtN((r.phones / r.messages) * 100)}%` : "—"]];
  return <div className="mt-1.5 grid grid-cols-3 gap-x-2 gap-y-1 text-[12px] tabular-nums">{cells.map(([l, v]) => <div key={l} className="min-w-0"><div className="text-xs font-normal text-slate-400">{l}</div><div className={`break-words ${l === "SĐT" ? "font-extrabold text-slate-800" : "text-slate-700"}`}>{v}</div></div>)}</div>;
}
// Ảnh + tên mẫu + nhóm QC + trạng thái
function AdHead({ m }) {
  return <div className="flex min-w-0 items-center gap-2">
    {m.thumb && <img src={m.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.style.display = "none"; }} className="h-9 w-9 shrink-0 rounded-md bg-slate-200 object-cover" />}
    <div className="min-w-0"><div className="break-words font-semibold text-slate-700 sm:truncate" title={m.name}>{m.name}</div>
      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-slate-400">
        {m.status && <span className={`font-bold ${m.status === "on" ? "text-emerald-600" : "text-slate-400"}`}>{m.status === "on" ? "● Đang chạy" : "○ Tắt"}</span>}
        {m.adset && <span className="min-w-0 break-words sm:max-w-[200px] sm:truncate" title={m.adset}>{m.adset}</span>}
        {m.copies > 1 && <span>{m.copies} bản</span>}</div></div></div>;
}
function AdCard({ m, a }) {
  const bad = m.phones === 0 && m.spend > 0;
  return <div className={`rounded-lg border p-2 ${bad ? "border-rose-100 bg-rose-50" : "border-slate-100 bg-white"}`}>
    <div className="flex items-start gap-2"><div className="min-w-0 flex-1 text-[12.5px]"><AdHead m={m} /></div><Tag v={m.verdict} /></div>
    <Nums r={m} a={a} />{m.phones == null && <div className="mt-1 text-xs text-slate-400">SĐT từng mẫu: Meta không cho biết (chỉ ước tính ở chiến dịch)</div>}</div>;
}

export default function AdsPhones({ views, dk, R }) {
  const P = adsPhones(views, dk, R);
  const [open, setOpen] = useState(() => new Set()); // dòng chiến dịch đang mở — mặc định đóng
  const toggle = (k) => setOpen((o) => { const n = new Set(o); n.has(k) ? n.delete(k) : n.add(k); return n; });
  if (!P.accounts.length && !P.why) return null;
  const src = P.mode === "pancake" ? (P.scan ? "Pancake (dò SĐT trong tin nhắn)" : "Pancake (hội thoại gắn đúng quảng cáo)") : P.mode === "meta" ? "Hộp thư Meta · ước tính" : null;
  const ph = (n) => (P.estimate ? fmtN(n, 0) : fmtN(n));
  return (
    <section className="card min-w-0 p-4">
      <div className="mb-1 flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-[14px] font-extrabold text-slate-800">Số điện thoại theo chiến dịch</h3>
        {src && <span className={`rounded-md px-1.5 py-0.5 text-xs font-bold ${P.estimate ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>Nguồn SĐT: {src}</span>}
        {R && <span className="text-xs text-slate-400">{R.from?.slice(8, 10)}/{R.from?.slice(5, 7)} → {R.to?.slice(8, 10)}/{R.to?.slice(5, 7)}</span>}
      </div>
      {P.estimate && <p className="mb-2 text-xs text-amber-800">Meta không cho biết hội thoại đến từ quảng cáo nào → SĐT mỗi chiến dịch = tin nhắn của chiến dịch × tỉ lệ khách để lại SĐT của hộp thư ({fmtN(P.inboxP)}/{fmtN(P.inboxN)} hội thoại = {fmtN((P.rate || 0) * 100, 1)}%). Số này là ước tính.</p>}
      {P.why && <p className="text-[12.5px] text-slate-500">{P.why}</p>}
      <div className="space-y-4">{P.accounts.map((a) => {
        const exp = a.rows.filter((r) => r.ads?.length), allOpen = exp.length > 0 && exp.every((r) => open.has(`${a.key}|${r.name}`));
        const toggleAll = () => setOpen((o) => { const n = new Set(o); for (const r of exp) allOpen ? n.delete(`${a.key}|${r.name}`) : n.add(`${a.key}|${r.name}`); return n; });
        return <div key={a.key}>
          <div className="mb-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            {P.accounts.length > 1 && <div className="min-w-0 break-words text-[12px] font-extrabold text-slate-600">{a.name}</div>}
            {exp.length > 0 && <button type="button" onClick={toggleAll} className="ml-auto min-h-[44px] rounded-lg px-2 text-[12px] font-bold text-indigo-600 hover:bg-slate-50 md:min-h-[36px]">{allOpen ? "Thu gọn" : "Mở tất cả"}</button>}
          </div>
          {a.reason && <p className="mb-1 text-xs text-slate-500">{a.reason}</p>}
          {a.rows.length > 0 && <>
          {/* Điện thoại: thẻ gọn, không cuộn ngang */}
          <div className="space-y-2 sm:hidden">{a.rows.map((r) => { const k = `${a.key}|${r.name}`, on = open.has(k), can = r.ads?.length > 0;
            return <div key={r.name} className="rounded-xl border border-slate-100">
              <div role={can ? "button" : undefined} tabIndex={can ? 0 : undefined} aria-expanded={can ? on : undefined} onClick={can ? () => toggle(k) : undefined}
                onKeyDown={can ? (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(k); } } : undefined} className={`block w-full p-2.5 text-left ${can ? "cursor-pointer" : ""}`}>
                <div className="flex items-start gap-1.5">{can && <span aria-hidden className="mt-px w-3 shrink-0 text-[12px] text-slate-400">{on ? "▾" : "▸"}</span>}
                  <div className="min-w-0 flex-1"><div className="break-words text-[13px] font-semibold text-slate-700">{r.name}</div>
                    <div className="text-xs text-slate-400">{[r.copies > 1 && `${r.copies} bản`, can && `${r.ads.length} mẫu`].filter(Boolean).join(" · ")}</div></div>
                  <span onClick={(e) => e.stopPropagation()}><Tag v={r.verdict} /></span></div>
                <Nums r={r} a={a} ph={ph} /></div>
              {on && <div className="space-y-1.5 border-t border-slate-100 bg-slate-50/60 p-2">{r.ads.map((m) => <AdCard key={m.name} m={m} a={a} />)}</div>}
            </div>; })}
            <div className="rounded-xl bg-slate-50 p-2.5 font-extrabold"><div className="text-[13px] text-slate-800">Tổng</div><Nums r={a.total} a={a} ph={ph} /></div>
          </div>
          <div className="hidden overflow-x-auto sm:block"><table className="w-full min-w-[640px] text-[12.5px] tabular-nums">
            <thead><tr className="whitespace-nowrap border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">
              {["Chiến dịch (gộp bản sao)", "Chi", "Tin nhắn", "Giá/tin", P.estimate ? "SĐT (ước tính)" : "SĐT", "Giá/SĐT", "SĐT/tin", "Đánh giá"].map((h, i) => <th key={h} className={`px-2 py-1.5 font-bold ${i ? "text-right" : "sticky left-0 z-[1] bg-white"}`}>{h}</th>)}</tr></thead>
            <tbody>{a.rows.map((r) => { const k = `${a.key}|${r.name}`, on = open.has(k), can = r.ads?.length > 0;
              return <Fragment key={r.name}><tr className={`border-b border-slate-50 ${can ? "cursor-pointer hover:bg-slate-50/70" : ""}`} onClick={can ? () => toggle(k) : undefined}>
              <td className="sticky left-0 z-[1] max-w-[340px] bg-white px-2 py-1.5">
                <div className="flex items-start gap-1.5">{can && <button type="button" aria-expanded={on} aria-label={`${on ? "Thu gọn" : "Xem"} ${r.ads.length} mẫu của ${r.name}`} onClick={(e) => { e.stopPropagation(); toggle(k); }} className="relative mt-px w-3 shrink-0 text-[12px] text-slate-400 before:absolute before:-inset-3 before:content-['']">{on ? "▾" : "▸"}</button>}
                  <div className="min-w-0"><div className="truncate font-semibold text-slate-700" title={r.name}>{r.name}</div>
                    <div className="text-xs text-slate-400">{[r.copies > 1 && `${r.copies} bản`, can && `${r.ads.length} mẫu`].filter(Boolean).join(" · ")}</div></div></div></td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(r.spend, a.currency)}</td>
              <td className="px-2 py-1.5 text-right">{fmtN(r.messages)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(div(r.spend, r.messages), a.currency)}</td>
              <td className="px-2 py-1.5 text-right font-extrabold text-slate-800">{ph(r.phones)}</td>
              <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(r.phones >= 0.5 ? r.spend / r.phones : null, a.currency)}</td>
              <td className="px-2 py-1.5 text-right">{r.messages ? `${fmtN((r.phones / r.messages) * 100)}%` : "—"}</td>
              <td className="px-2 py-1.5 text-right" onClick={(e) => e.stopPropagation()}><Tag v={r.verdict} /></td>
            </tr>
            {on && r.ads.map((m) => { const bad = m.phones === 0 && m.spend > 0, bg = bad ? "bg-rose-50/70" : "bg-slate-50/60";
              return <tr key={m.name} className={`border-b border-white text-[12px] ${bg}`}>
                <td className={`sticky left-0 z-[1] max-w-[340px] py-1.5 pl-7 pr-2 ${bg}`}><AdHead m={m} /></td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(m.spend, a.currency)}</td>
                <td className="px-2 py-1.5 text-right">{fmtN(m.messages)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(div(m.spend, m.messages), a.currency)}</td>
                <td className="px-2 py-1.5 text-right font-bold text-slate-800">{m.phones == null ? <span className="text-xs font-normal text-slate-400">ước tính ở chiến dịch</span> : fmtN(m.phones)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(m.phones >= 1 ? m.spend / m.phones : null, a.currency)}</td>
                <td className="px-2 py-1.5 text-right">{m.phones != null && m.messages ? `${fmtN((m.phones / m.messages) * 100)}%` : "—"}</td>
                <td className="px-2 py-1.5 text-right"><Tag v={m.verdict} /></td>
              </tr>; })}</Fragment>; })}
              <tr className="bg-slate-50 font-extrabold text-slate-800"><td className="sticky left-0 z-[1] bg-slate-50 px-2 py-1.5">Tổng</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(a.total.spend, a.currency)}</td><td className="px-2 py-1.5 text-right">{fmtN(a.total.messages)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(div(a.total.spend, a.total.messages), a.currency)}</td><td className="px-2 py-1.5 text-right">{ph(a.total.phones)}</td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">{money(a.total.phones >= 0.5 ? a.total.spend / a.total.phones : null, a.currency)}</td>
                <td className="px-2 py-1.5 text-right">{a.total.messages ? `${fmtN((a.total.phones / a.total.messages) * 100)}%` : "—"}</td><td /></tr>
            </tbody></table></div></>}
        </div>; })}</div>
      {P.accounts.some((a) => a.rows.length) && <p className="mt-2 text-xs text-slate-400">Đánh giá so với giá / {P.accounts.some((a) => a.by === "phone") ? "SĐT" : "tin nhắn"} trung bình của chính tài khoản: Tốt ≤ 80% trung bình · Kém ≥ 130% · chi ít chưa đủ số thì chưa chấm. Tin nhắn = cuộc trò chuyện mới từ quảng cáo (Meta).</p>}
    </section>
  );
}
