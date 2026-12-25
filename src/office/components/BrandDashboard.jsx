import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, Globe, Search, Megaphone, Facebook, Youtube, Inbox, ShoppingBag, ListChecks, FileText, ExternalLink, Sparkles, Instagram, Info } from "lucide-react";
import AiPanel from "./AiReport.jsx";
import { ACCESS } from "../lib/data.jsx";
import Md from "./Md.jsx";
import { buildSourceViews, SourceBlock, metricsOf, KIND, FMT, money as moneyCur } from "../pages/ClientPortal.jsx";
import { LABEL_SEO, LABEL_ADS, WebsiteDetail, AdsDetail, GadsDetail, FanpageDetail, PancakeDetail, IgDetail, useSort, sortVal, thSort } from "./ClientDetail.jsx";
import { STATUS, fmtN, dmy, todayVN } from "./ProjectView.jsx";
import { Trend, HBars, Donut, ChartCard, COLORS } from "./Charts.jsx";
import Delta from "./Delta.jsx";
import { accountClose } from "../lib/adsGoals.js";
import BrandHealth from "./BrandHealth.jsx";
import ChannelPlan from "./ChannelPlan.jsx";
import DailyChecklist from "./DailyChecklist.jsx";
import { ClientInfoView } from "./ClientInfo.jsx";
import { chOf, cycleDayOf, cycleYm, monthInfo, cycleWork, approvedOnly, isLate } from "../lib/kpi.js";
import { humanErr } from "../lib/human.js";
import { pancakePlat } from "../lib/platform.js";
import PeriodPicker from "./PeriodPicker.jsx";
import ScrollRow from "./ScrollRow.jsx";
import { useHashView } from "../lib/viewNav.js";
import { PRESETS, rangeOf, addD } from "../lib/dates.js";
import { salesLive, ordersKnown } from "../lib/salesLive.js";
import { savePdf } from "../lib/reportPrint.js";
import { toast } from "./dialog.jsx";
import AdsPhones from "./AdsPhones.jsx";

// BÁO CÁO THƯƠNG HIỆU (link khách /t/<mã> + trang sếp /bao-cao/<thương hiệu>).
// Bố cục lưới tự giãn (auto-fit): bật / tắt nguồn hay mục nào thì các ô tự chia lại đủ chiều ngang, máy tính lẫn điện thoại.
const sumK = (rows, k) => rows.reduce((s, r) => s + (+r[k] || 0), 0);
import { div, vnd, pct, res } from "../lib/format.js";
import { at } from "../lib/base.js";
const KPI_GRID = "flex flex-wrap gap-2 [&>*]:flex-[1_1_150px]"; // hàng lẻ tự giãn đủ chiều ngang
const CARD_GRID = "flex flex-wrap gap-4 [&>*]:flex-[1_1_380px]";

// Nhãn ngắn trên điện thoại (ô số Tổng quan + ô kênh), máy tính giữ nhãn đủ
const KPI_SHORT = { [LABEL_SEO]: "Click Google (SEO)" };
const CHAN_SHORT = { [LABEL_SEO]: "Click Google", "Hiển thị Google": "Hiển thị GG" };
function Tile({ label, value, cur, prev, lower, flat, hint, accent, onClick }) {
  const C = onClick ? "button" : "div";
  return (
    <C onClick={onClick} title={hint} className={`min-w-0 rounded-2xl p-3 text-left ${accent || "bg-white ring-1 ring-slate-100"} ${onClick ? "hover:ring-2 hover:ring-indigo-200" : ""}`}>
      <div title={typeof label === "string" ? label : undefined} className="truncate text-xs font-semibold leading-snug text-slate-500 sm:line-clamp-2 sm:whitespace-normal">{label}</div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5"><span className="text-base font-extrabold tabular-nums text-slate-900 [overflow-wrap:anywhere] sm:text-lg">{value}</span><Delta cur={cur} prev={prev} lower={lower} flat={flat} /></div>
    </C>
  );
}
function Rows({ cols, rows, empty = "Chưa có dữ liệu" }) {
  const S = useSort();
  if (!rows?.length) return <div className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">{empty}</div>;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[420px] text-[12.5px] tabular-nums">
      <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{cols.map((c, i) => <th key={c[0]} onClick={() => S.click(i)} className={`whitespace-nowrap px-2 py-1.5 font-bold ${thSort} ${c[2] ? "text-right" : ""} ${S.sort?.i === i ? "text-indigo-600" : ""}`}>{c[0]}{S.mark(i)}</th>)}</tr></thead>
      <tbody>{S.apply(rows, (r, i) => sortVal(cols[i][1](r))).map((r, i) => <tr key={i} className="border-b border-slate-50">{cols.map((c) => <td key={c[0]} className={`px-2 py-1.5 ${c[2] ? "whitespace-nowrap text-right" : "max-w-[260px] truncate font-semibold text-slate-700"}`}>{c[1](r)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}
// Gộp số theo ngày của nhiều nguồn (để vẽ biểu đồ)
function daily(views, R, pick) {
  const m = new Map();
  for (let d = R.from; d <= R.to; d = addD(d, 1)) m.set(d, { date: d });
  for (const v of views) for (const r of v.series) { const o = m.get(r.date); if (o) pick(o, r.m, v.s.kind); }
  return [...m.values()];
}
// Biểu đồ riêng từng loại nguồn
const TREND = {
  fb_ads: [{ key: "spend", label: "Chi tiêu", type: "bar", right: true, fmt: vnd }, { key: "results", label: "Kết quả" }, { key: "messages", label: "Tin nhắn" }, { key: "link_clicks", label: "Click liên kết" }],
  gads: [{ key: "cost", label: "Chi phí", type: "bar", right: true, fmt: vnd }, { key: "clicks", label: LABEL_ADS }, { key: "conversions", label: "Chuyển đổi" }],
  ga4: [{ key: "sessions", label: "Lượt truy cập", type: "bar" }, { key: "activeUsers", label: "Người dùng" }, { key: "newUsers", label: "Người dùng mới" }, { key: "keyEvents", label: "Chuyển đổi", right: true }],
  gsc: [{ key: "clicks", label: LABEL_SEO, type: "bar" }, { key: "impressions", label: "Hiển thị", right: true }],
  fb_page: [{ key: "media_views", label: "Lượt xem nội dung", type: "bar" }, { key: "media_reach", label: "Tiếp cận" }, { key: "engagements", label: "Tương tác", right: true }, { key: "new_follows", label: "Theo dõi mới", right: true }],
  pancake: [{ key: "new_customers", label: "Khách nhắn mới", type: "bar" }, { key: "phones", label: "Để lại SĐT" }, { key: "inbox", label: "Tin nhắn khách" }],
  yt: [{ key: "views", label: "Lượt xem", type: "bar" }, { key: "subscribersGained", label: "Sub mới", right: true }],
  ig: [{ key: "reach", label: "Tiếp cận", type: "bar" }, { key: "new_followers", label: "Theo dõi mới", right: true }],
};
const ICON = { fb_ads: Megaphone, gads: Megaphone, ga4: Globe, gsc: Search, fb_page: Facebook, ig: Instagram, pancake: Inbox, yt: Youtube };

function ChannelSection({ v, R, audience }) {
  const { s, cur, prev, series, extra, asOf } = v;
  const info = extra.info || {}, det = extra[`detail_${R.dkey}`], cur$ = info.currency;
  const money = (x) => moneyCur(x, cur$);
  const f = (m) => (m.f === "money" ? money : FMT[m.f]);
  const I = ICON[s.kind] || Globe;
  const data = series.map((r) => ({ date: r.date, ...r.m, ...(s.kind === "fb_ads" ? { results: res(r.m) } : {}) }));
  const staleNow = !!v.stale;
  const trend = <ChartCard title="Diễn biến theo ngày" sub={`${dmy(R.from)} → ${dmy(R.to)}`}><Trend data={data} series={TREND[s.kind] || []} /></ChartCard>;
  return (
    <section className="space-y-3">
      <div className="flex items-center gap-2 px-1">
        {info.picture ? <img src={info.picture} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-indigo-50"><I size={16} className="text-indigo-600" /></span>}
        <div className="min-w-0"><div className="truncate text-[15px] font-extrabold text-slate-800">{s.name || info.name || s.ref_id}</div><div className="text-xs font-semibold text-slate-400">{KIND[s.kind]?.label}{s.kind === "pancake" && ` · ${pancakePlat(s.ref_id).emoji} ${pancakePlat(s.ref_id).name}`}{asOf && ` · số tới ngày ${dmy(asOf)}`}{staleNow && <b className="font-bold text-amber-700"> · số dừng từ {dmy(v.stale)}</b>}</div></div>
        {info.link && <a href={info.link} target="_blank" rel="noreferrer" aria-label="Mở trang gốc" className="-my-1 ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><ExternalLink size={16} /></a>}
      </div>
      {info.warn && ACCESS.role === "owner" && <div className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">⚠️ {info.warn} <span className="text-amber-600">(chỉ anh thấy dòng này, khách không thấy)</span></div>}
      {<div className={KPI_GRID}>{metricsOf(s.kind, cur, R.approx ? null : det).map((m) => <Tile key={m.k} label={m.l} value={f(m)(m.val(cur))} cur={m.val(cur)} prev={staleNow ? null : m.val(prev)} lower={m.better === "down"} flat={!m.better} hint={m.hint} accent={m.main ? "bg-indigo-50/70 ring-1 ring-indigo-100" : undefined} />)}</div>}
      {<>
          {trend}
          {s.kind === "fb_ads" && det && <section className="card p-4"><AdsDetail d={det} money={money} audience={audience} /></section>}
          {s.kind === "gads" && det && <section className="card p-4"><GadsDetail d={det} money={money} audience={audience} /></section>}
          {s.kind === "fb_page" && extra.posts_all && <section className="card p-4"><FanpageDetail posts={extra.posts_all} range={R} /></section>}
          {s.kind === "ig" && <section className="card p-4"><IgDetail d={det} posts={extra.posts_all} info={info} range={R} /></section>}
          {s.kind === "pancake" && (extra.by_hour || extra.conv_daily) && <section className="card p-4"><PancakeDetail ex={extra} range={R} /></section>}
          {s.kind === "yt" && <SourceBlock {...v} days={R.len} dkey={R.dkey} range={R} />}
          {(s.kind === "fb_ads" || s.kind === "gads") && !det && (s.archived ? <div className="px-1 text-xs text-slate-400">Tài khoản đã ngừng gắn với báo cáo — chỉ còn số tổng của những ngày đã chạy.</div> : <div className="px-1 text-xs text-slate-400">Đang tải bảng chi tiết kỳ này…</div>)}
        </>}
    </section>
  );
}

// TIN NHẮN THEO KÊNH (sếp hỏi 15/10/2026): mỗi page Pancake = 1 kênh (Facebook / Zalo / Instagram…) → tách số khách nhắn, SĐT, hội thoại từng kênh
function PancakeSplit({ views, R }) {
  const rows = views.map((v) => {
    const cd = v.extra?.conv_daily || {}, inR = Object.entries(cd).filter(([d]) => d >= R.from && d <= R.to);
    const sum = (k) => v.cur.reduce((a, m) => a + (+m[k] || 0), 0);
    return { key: v.s.ref_id, plat: pancakePlat(v.s.ref_id), name: v.s.name || v.extra?.info?.name || v.s.ref_id, nc: sum("new_customers"), ph: sum("phones"), conv: inR.reduce((a, [, o]) => a + (o.n || 0), 0), cph: inR.reduce((a, [, o]) => a + (o.p || 0), 0), ads: inR.reduce((a, [, o]) => a + (o.a || 0), 0) };
  });
  const T = rows.reduce((a, r) => a + r.nc, 0) || 1;
  return (
    <ChartCard title="Tin nhắn theo kênh" sub={`${dmy(R.from)} → ${dmy(R.to)}`}>
      <div className="grid gap-4 md:grid-cols-[220px_1fr] md:items-center">
        <Donut data={rows} label={(r) => r.plat.name} value={(r) => r.nc} height={160} />
        <div className="overflow-x-auto"><table className="w-full text-[13px] [&_td]:pl-4 [&_th]:pl-4 [&_td:first-child]:pl-0 [&_th:first-child]:pl-0"><thead><tr className="whitespace-nowrap text-left text-xs font-bold uppercase text-slate-400">
          <th className="py-1.5">Kênh</th><th className="text-right">Khách nhắn mới</th><th className="text-right">Tỉ trọng</th><th className="text-right">Để lại SĐT</th><th className="text-right">Hội thoại</th><th className="text-right">Từ quảng cáo</th></tr></thead>
          <tbody className="divide-y divide-slate-100">{rows.map((r) => <tr key={r.key}><td className="whitespace-nowrap py-2 font-bold text-slate-700">{r.plat.emoji} {r.plat.name}<div className="text-xs font-semibold text-slate-400">{r.name}</div></td>
            <td className="text-right font-extrabold">{fmtN(r.nc)}</td><td className="text-right">{Math.round((r.nc / T) * 100)}%</td><td className="text-right">{fmtN(r.ph)}</td>
            <td className="whitespace-nowrap text-right">{r.conv ? `${fmtN(r.conv)} · ${fmtN(r.cph)} SĐT` : "—"}</td><td className="text-right">{r.conv ? fmtN(r.ads) : "—"}</td></tr>)}</tbody></table></div>
      </div>
    </ChartCard>
  );
}

// WEBSITE: ghép Search Console + GA4 cùng 1 tên miền thành 1 khối (như "Hiệu quả Website" của Quang Workspace)
const domOf = (s) => (s.kind === "gsc" ? String(s.ref_id).replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/.*$/, "") : (String(s.name || "").match(/[a-z0-9-]+(\.[a-z0-9-]+)+/i) || [""])[0]).replace(/^www\./, "").toLowerCase();
function webSites(views) {
  const m = new Map();
  for (const v of views.filter((x) => x.s.kind === "gsc" || x.s.kind === "ga4")) { const d = domOf(v.s) || v.s.ref_id; const o = m.get(d) || m.set(d, { domain: d }).get(d); if (!o[v.s.kind]) o[v.s.kind] = v; }
  return [...m.values()];
}
function WebsiteSection({ site, R, audience }) {
  const g = site.gsc, a = site.ga4, dk = `detail_${R.dkey}`;
  const mp = new Map();
  for (let d = R.from; d <= R.to; d = addD(d, 1)) mp.set(d, { date: d });
  for (const r of g?.series || []) { const o = mp.get(r.date); if (o) Object.assign(o, { clicks: +r.m.clicks || 0, impressions: +r.m.impressions || 0 }); }
  for (const r of a?.series || []) { const o = mp.get(r.date); if (o) Object.assign(o, { users: +r.m.activeUsers || 0, sessions: +r.m.sessions || 0, keyEvents: +r.m.keyEvents || 0 }); }
  const series = [g && { key: "clicks", label: LABEL_SEO, type: "bar" }, a && { key: "users", label: "Người dùng (GA4)", right: true }, a && { key: "sessions", label: "Phiên", right: true }, a && { key: "keyEvents", label: "Chuyển đổi" }, g && { key: "impressions", label: "Hiển thị Google", right: true }].filter(Boolean);
  const chart = <ChartCard title="Theo ngày" sub={`${dmy(R.from)} → ${dmy(R.to)} · bấm chú thích để ẩn / hiện`}><Trend data={[...mp.values()]} series={series} height={250} /></ChartCard>;
  const gd = g?.extra?.[dk], ad = a?.extra?.[dk];
  // Ô số Website = cộng đúng các ngày như tab Tổng quan (cùng kỳ đã cắt về ngày cuối có số) → 2 màn cùng số. Bảng từ khoá / trang vẫn theo kỳ máy lấy sẵn.
  // Người dùng, lượt xem trang… không cộng được theo ngày (1 người vào nhiều ngày) nên giữ số của bảng chi tiết GA4.
  const gT = (rows) => { if (!rows?.length) return null; const c = sumK(rows, "clicks"), i = sumK(rows, "impressions"); return { c, i, ctr: div(c, i), p: div(rows.reduce((t, x) => t + (+x.position || 0) * (+x.impressions || 0), 0), i) }; };
  const aT = (rows, base) => { if (!rows?.length) return {}; const n = sumK(rows, "sessions"); return { ...base, sessions: n, newUsers: sumK(rows, "newUsers"), keyEvents: sumK(rows, "keyEvents"), engagementRate: div(rows.reduce((t, x) => t + (+x.engagementRate || 0) * (+x.sessions || 0), 0), n) }; };
  const winTxt = (l, v, d) => v && `${l} ${v.win.to < v.win.from ? "chưa có số kỳ này" : `${dmy(v.win.from)} → ${dmy(v.win.to)}`}${v.asOf ? ` (số tới ngày ${dmy(v.asOf)})` : ""}${d?.range ? `, bảng chi tiết ${dmy(d.range.cur[0])} → ${dmy(d.range.cur[1])}` : ""}`;
  const note = `Ô số: ${[winTxt("Search Console", g, gd), winTxt("GA4", a, ad)].filter(Boolean).join(" · ")} · so với kỳ trước cùng số ngày.${a ? " Người dùng, lượt xem trang, phiên có tương tác theo bảng chi tiết GA4." : ""}`;
  if ((g && !gd) || (a && !ad)) return <div className="space-y-3"><div className="px-1 text-sm font-extrabold">{site.domain}</div>{chart}<div className="px-1 text-xs text-slate-400">Đang tải bảng chi tiết kỳ này…</div></div>;
  return <WebsiteDetail gsc={gd && { ...gd, cur: gT(g.cur), prev: gT(g.prev) }} ga={ad && { ...ad, cur: aT(a.cur, ad.cur), prev: aT(a.prev, ad.prev) }} note={note} domain={site.domain.includes(".") ? site.domain : ""} chart={chart} gscName={g?.s.name} gaName={a?.s.name} audience={audience} />;
}

function TaskList({ list, projName, catName, hideWho }) {
  if (!list.length) return <div className="text-sm text-slate-400">Không có.</div>;
  return (
    <div className="divide-y divide-slate-50">{list.map((i) => (
      <div key={i.id} className="flex items-start gap-2 py-1.5 text-[12.5px]">
        <span className="w-11 shrink-0 tabular-nums text-slate-500">{i.date ? `${i.date.slice(8)}/${i.date.slice(5, 7)}` : "—"}</span>
        <div className="min-w-0 flex-1"><div className="truncate font-semibold text-slate-700">{i.title || catName[i.cat_id] || "—"}</div><div className="truncate text-xs text-slate-400">{[catName[i.cat_id], projName[i.project_id], !hideWho && i.assignee_name].filter(Boolean).join(" · ")}</div></div>
        <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold ${STATUS[i.status]?.[1]}`}>{STATUS[i.status]?.[0]}</span>
      </div>))}</div>
  );
}

// Nhận xét của người phụ trách: sếp viết ở trang báo cáo, khách đọc đầu tab Tổng quan. Khách không thấy gì nếu chưa có nhận xét
function PmNote({ note, who, onSave }) {
  const [draft, setDraft] = useState(null), [busy, setBusy] = useState(false);
  if (!note?.text && !onSave) return null;
  const save = async (text) => { setBusy(true); try { await onSave(text); setDraft(null); } catch (e) { toast(`Chưa lưu được: ${humanErr(e.message)}`, "err"); } setBusy(false); };
  if (draft !== null) return (
    <section className="card space-y-2 p-4 print:hidden">
      <label htmlFor="pm-note" className="text-sm font-bold text-slate-800">Nhận xét gửi khách</label>
      <textarea id="pm-note" value={draft} onChange={(e) => setDraft(e.target.value)} rows={4} maxLength={1500} placeholder="Kỳ này tốt ở đâu, chưa tốt ở đâu, kỳ tới bên em làm gì" className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-auto text-xs text-slate-500">Lưu là khách thấy ngay ở đầu tab Tổng quan.</span>
        {note?.text && <button disabled={busy} onClick={() => save("")} className="min-h-[44px] md:min-h-[40px] rounded-lg px-3 text-xs font-semibold text-rose-600 hover:bg-rose-50">Gỡ nhận xét</button>}
        <button disabled={busy} onClick={() => setDraft(null)} className="min-h-[44px] md:min-h-[40px] rounded-lg px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100">Huỷ</button>
        <button disabled={busy || !draft.trim()} onClick={() => save(draft.trim())} className="min-h-[44px] md:min-h-[40px] rounded-lg bg-indigo-600 px-3 text-xs font-bold text-white disabled:opacity-40">{busy ? "Đang lưu…" : "Lưu nhận xét"}</button>
      </div>
    </section>
  );
  if (!note?.text) return <button onClick={() => setDraft("")} className="min-h-[44px] md:min-h-[40px] rounded-lg px-1 text-[13px] font-semibold text-indigo-600 print:hidden">+ Viết nhận xét gửi khách</button>;
  return (
    <section className="card p-4">
      <div className="mb-1 flex flex-wrap items-center gap-x-2 text-xs text-slate-500"><span className="font-bold text-slate-700">Nhận xét của {who || "người phụ trách"}</span><span>{new Date(note.at).toLocaleDateString("vi-VN")}</span>{onSave && <button onClick={() => setDraft(note.text)} className="ml-auto min-h-[32px] font-semibold text-indigo-600 print:hidden">Sửa</button>}</div>
      <p className="whitespace-pre-line text-sm leading-relaxed text-slate-800">{note.text}</p>
    </section>
  );
}

// audience: "client" (link khách, mặc định an toàn) | "owner" (trang sếp /bao-cao: thêm cảnh báo tài khoản QC, việc nên làm, nhãn nội bộ)
export default function BrandDashboard({ data, top, stickyTop = 57, bleed = "-mx-4 px-4", onDkey, ai, audience = "client", onNote }) {
  const { brand, projects = [], sales = [], sales_extra: sx = {}, client, info } = data;
  const isClient = audience !== "owner";
  const alerts = isClient ? [] : data.alerts || []; // khách không thấy cảnh báo tài khoản QC (máy chủ đời cũ còn trả về thì bỏ ở đây)
  const { cats, items } = useMemo(() => approvedOnly(data.cats, data.items), [data.cats, data.items]); // việc của chỉ tiêu chưa duyệt không lên báo cáo
  const opts = brand.report_opts || {};
  const showWork = opts.work !== false, showSalesOpt = opts.sales !== false;
  // Kỳ đang xem nằm trên link (?ky=7, ?ky=custom&tu=…&den=…): tải lại trang hoặc gửi link vẫn đúng kỳ đó
  const [per, setPerRaw] = useState(() => {
    const q = new URLSearchParams(location.search), key = q.get("ky");
    if (key === "custom") { const from = q.get("tu"), to = q.get("den"), ok = /^\d{4}-\d{2}-\d{2}$/; return ok.test(from || "") && ok.test(to || "") && from <= to ? { key, from, to } : { key: "28" }; }
    return PRESETS.some((p) => p[0] === key) ? { key } : { key: "28" };
  });
  const setPer = (p) => {
    setPerRaw(p);
    const q = new URLSearchParams(location.search);
    q.delete("ky"); q.delete("tu"); q.delete("den");
    if (p.key !== "28") { q.set("ky", p.key); if (p.key === "custom") { q.set("tu", p.from); q.set("den", p.to); } }
    history.replaceState(history.state, "", `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`);
  };
  const R = useMemo(() => rangeOf(per), [per]);
  // In cả báo cáo: dựng đủ mọi tab cho biểu đồ vẽ xong rồi mới mở hộp in
  const [whole, setWhole] = useState(false);
  useEffect(() => {
    const on = () => setWhole(true), off = () => setWhole(false);
    window.addEventListener("report-print-all", on); window.addEventListener("report-print-done", off);
    if (import.meta.env.DEV && new URLSearchParams(location.search).get("in") === "ca") on(); // thử PDF không qua nút
    return () => { window.removeEventListener("report-print-all", on); window.removeEventListener("report-print-done", off); };
  }, []);
  useEffect(() => { if (!whole) return; const t = setTimeout(savePdf, 2200); return () => clearTimeout(t); }, [whole]);
  useEffect(() => { onDkey?.(R.dkey); }, [R.dkey]); // tải bảng chi tiết của kỳ mới (chỉ kỳ đang xem → trang nhẹ, nhanh)
  const [tabRaw, setTab] = useHashView((h) => /^[a-z-]+$/.test(h), "tong-quan"); // đổi tab = 1 bước lịch sử → nút Back / ← Quay lại về tab trước
  const [wview, setWview] = useState("plan"); // tab Kế hoạch: tổng theo chỉ tiêu kênh | tiến độ từng ngày × nền tảng (khách xem việc nào xong, link bài)
  const views = useMemo(() => buildSourceViews(client, R), [client, R]);
  const of = (...kinds) => views.filter((v) => kinds.includes(v.s.kind));
  const has = (...k) => of(...k).length > 0;
  const tot = (kind, k, w = "cur") => { const vs = of(kind); if (w === "prev" && vs.length && vs.every((v) => v.stale)) return null; return vs.reduce((s, v) => s + sumK(v[w], k), 0); };
  const today = todayVN();
  const inCur = (d) => d >= R.from && d <= R.to, inPrev = (d) => d >= R.prevFrom && d <= R.prevTo;
  const S = (rows) => rows.reduce((a, r) => { for (const [k, v] of Object.entries(r.m)) a[k] = (a[k] || 0) + (+v || 0); return a; }, {});
  const sc = S(sales.filter((r) => inCur(r.date))), sp = S(sales.filter((r) => inPrev(r.date)));
  const hasSales = showSalesOpt && salesLive(sales, R) && brand.share_revenue !== false; // 25/12: phễu đứng số → ẩn, không để khách thấy cả trang dấu "—"
  const hasOrders = hasSales && ordersKnown(sales); // 25/12: chỉ nối tin nhắn, chưa nối bảng đơn → không ghi "0 khách mua · 0 đ"
  const ad = (w) => ({ spend: tot("fb_ads", "spend", w) + tot("gads", "cost", w), impr: tot("fb_ads", "impressions", w) + tot("gads", "impressions", w), clicks: tot("fb_ads", "link_clicks", w) + tot("gads", "clicks", w),
    results: of("fb_ads").reduce((s, v) => s + v[w].reduce((a, m) => a + res(m), 0), 0) + tot("gads", "conversions", w) });
  const ac = ad("cur"), ap = ad("prev");
  // Ô "Chi phí / kết quả": có bảng chiến dịch của đúng kỳ thì chỉ tính phần chốt khách (tin nhắn / lead Facebook + Google Ads), khớp khối "Cả tài khoản" tab Quảng cáo.
  // Không có (kỳ tự chọn, TK đã ngừng, đang tải) → tổng chi / tổng kết quả, nhãn ghi rõ "cả TK". Runner chưa lưu chiến dịch kỳ trước nên bản chốt khách không có mũi tên.
  const cost = useMemo(() => {
    const fb = of("fb_ads").filter((v) => sumK(v.cur, "spend") > 0).map((v) => v.extra[`detail_${R.dkey}`]);
    if (R.approx || !fb.length || fb.some((d) => !d?.campaigns?.length)) return { scoped: false, value: div(ac.spend, ac.results), prev: div(ap.spend, ap.results) };
    const c = fb.map(accountClose), sp = c.reduce((t, x) => t + x.spend, 0) + tot("gads", "cost"), rs = c.reduce((t, x) => t + x.results, 0) + tot("gads", "conversions");
    return { scoped: true, value: div(sp, rs), prev: null, other: c.reduce((t, x) => t + x.other, 0) };
  }, [views, R, ac.spend, ac.results, ap.spend, ap.results]);
  const costTile = cost.scoped ? { l: "Chi phí / kết quả chốt khách", s: "Chi phí / KQ chốt", h: `Chỉ tính chiến dịch tin nhắn / lead (Facebook) + Google Ads, khớp khối "Cả tài khoản" ở tab Quảng cáo. Tiền chạy tiếp cận, video… (${vnd(cost.other)}) không chia vào đây.` }
    : { l: "Chi phí / kết quả, cả TK", s: "Chi phí / KQ", h: "Tổng chi cả tài khoản (kể cả tiền chạy tiếp cận, video) chia cho tin nhắn + lead + đơn + chuyển đổi, vì kỳ này không có bảng theo chiến dịch." };
  // Tiến độ việc tính theo CHU KỲ THÁNG của thương hiệu, cùng 1 hàm với tab Kế hoạch
  const M = monthInfo(cycleYm(today, cycleDayOf(brand)), today, cycleDayOf(brand)), W = cycleWork(items, M, today);
  const live = W.items, done = W.done, late = [...W.late].sort((a, b) => b.date.localeCompare(a.date)); // trễ hạn: mới nhất trước
  const next = items.filter((i) => i.status !== "huy" && i.date >= today && i.date <= addD(today, 6) && i.status !== "hoan_thanh").sort((a, b) => a.date.localeCompare(b.date));
  const cycleTxt = `${dmy(M.from)} → ${dmy(M.end)}`;
  const work = showWork && cats.length > 0;
  const catAgg = Object.values(cats.filter((c) => c.kind !== "metric").reduce((m, c) => { const k = `${chOf(c.channel).l} · ${c.name.trim()}`; const o = (m[k] ||= { name: k, target: 0, n: 0, done: 0, late: 0 }); o.target += c.target || 0; const l = live.filter((i) => i.cat_id === c.id); o.n += l.length; o.done += l.filter((i) => i.status === "hoan_thanh").length; o.late += l.filter((i) => isLate(i, today)).length; return m; }, {}));
  const projName = Object.fromEntries(projects.map((p) => [p.id, p.name])), catName = Object.fromEntries(cats.map((c) => [c.id, c.name]));

  const SOC = [["fanpage", "Fanpage", Facebook, "fb_page"], ["instagram", "Instagram", Instagram, "ig"], ["youtube", "YouTube", Youtube, "yt"]];
  const socOn = SOC.filter(([, , , k]) => has(k));
  const hasInfo = opts.info !== false && !!info && (Object.keys(info.client || {}).length > 0 || Object.keys(info.profile || {}).length > 0 || info.team?.length > 0);
  const TABS = [["tong-quan", "Tổng quan", LayoutGrid, true], ["thong-tin", "Thông tin", Info, hasInfo], ["website", "Website", Globe, has("ga4", "gsc")], ["quang-cao", "Quảng cáo", Megaphone, has("fb_ads", "gads")], ["mxh", "Mạng xã hội", Facebook, has("fb_page", "ig", "yt")],
    ["tin-nhan", "Tin nhắn", Inbox, has("pancake")], ["ban-hang", "Bán hàng", ShoppingBag, hasSales], ["tien-do", "Kế hoạch & chỉ tiêu", ListChecks, work],
    ["bao-cao", "Báo cáo", FileText, client?.reports?.length > 0 || (!!ai && !isClient)]].filter((t) => t[3]); // "Đánh giá AI" gộp vào tab Báo cáo (rà UX 10/11/2026: cả app mới dùng 4 lần, không cần tab riêng)
  const tabK = tabRaw === "danh-gia-ai" ? "bao-cao" : tabRaw; // link cũ #danh-gia-ai
  const tab = TABS.some((t) => t[0] === tabK) || socOn.some(([k]) => k === tabK) ? tabK : "tong-quan"; // #hash lạ / tab đã tắt → Tổng quan
  const KCH = { gsc: "web", ga4: "web", fb_ads: "ads", gads: "ads", fb_page: "page", ig: "page", yt: "video", pancake: "msg" };
  const aiChannels = [...new Set([...(client?.sources || []).map((s) => KCH[s.kind]), ...(hasSales ? ["sale"] : [])])];
  const go = (k) => { setTab(k === "mxh" ? socOn[0]?.[0] || "fanpage" : k); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const shown = SOC.some(([k]) => k === tab) ? "mxh" : tab; // Fanpage / Instagram / YouTube cùng sáng tab "Mạng xã hội"
  const sections = (...kinds) => of(...kinds).map((v) => <ChannelSection key={`${v.s.kind}:${v.s.ref_id}`} v={v} R={R} audience={audience} />);
  const range = `${dmy(R.from)} → ${dmy(R.to)}`;
  // "số tới ngày …": nguồn trễ đã cắt về ngày cuối có số (cả kỳ này và kỳ trước)
  // Thật sự cập nhật lúc nào: khách và sếp đều phải biết khi số đứng yên, không để tưởng là số tụt
  const sync = client?.client, syncAt = sync?.last_sync_at ? new Date(sync.last_sync_at) : null, syncOld = !!syncAt && Date.now() - syncAt.getTime() > 26 * 3600_000;
  const atTxt = (d) => { const v = new Date(d.getTime() + 7 * 3600_000).toISOString(); return `${v.slice(11, 16)} ngày ${v.slice(8, 10)}/${v.slice(5, 7)}`; };
  const staleList = [...new Map(views.filter((v) => v.stale).map((v) => [KIND[v.s.kind]?.label || v.s.kind, v.stale])).entries()];
  const lagTxt = (() => { const m = {}; for (const v of views) if (v.asOf) (m[v.asOf] ||= new Set()).add(KIND[v.s.kind]?.label || v.s.kind); return Object.entries(m).sort().map(([d, l]) => `${[...l].join(", ")}: số tới ngày ${dmy(d)}`).join(" · "); })();

  const alertsBox = () => !isClient && alerts.length > 0 && (
    <section className="card border border-rose-100 p-4">
      <h3 className="mb-2 text-[15px] font-extrabold text-rose-700">🚨 Cảnh báo tài khoản quảng cáo · {alerts.length}</h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-1.5">{alerts.map((a, i) => (
        <div key={i} className={`rounded-xl px-3 py-2 text-[12.5px] ${a.level === "do" ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-900"}`}>
          <div className="font-bold">{a.level === "do" ? "🔴" : "🟠"} {a.account_name} <span className="text-xs font-semibold opacity-60">· {a.kind === "gads" ? "Google Ads" : "Facebook"} · từ {new Date(a.first_at).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })}</span></div>
          <div>{a.msg}</div>
        </div>))}</div>
    </section>
  );
  const adsCard = () => has("fb_ads", "gads") && (
    <ChartCard title="Hiệu quả quảng cáo" sub={range} action={tab !== "quang-cao" && <button onClick={() => go("quang-cao")} className="min-h-[44px] md:min-h-[36px] text-xs font-bold text-indigo-600">Chi tiết →</button>}>
      <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_140px]">
        <Tile label="Chi tiêu" value={vnd(ac.spend)} cur={ac.spend} prev={ap.spend} flat accent="bg-indigo-50/70" />
        <Tile label="Kết quả" value={fmtN(ac.results)} cur={ac.results} prev={ap.results} hint="Tin nhắn + khách để lại thông tin + đơn (Facebook) + chuyển đổi (Google)" accent="bg-indigo-50/70" />
        <Tile label={<><span className="sm:hidden">{costTile.s}</span><span className="hidden sm:inline">{costTile.l}</span></>} hint={costTile.h} value={vnd(cost.value)} cur={cost.value} prev={cost.prev} lower />
        <Tile label="Tỉ lệ click (CTR)" value={pct(div(ac.clicks, ac.impr), 2)} cur={div(ac.clicks, ac.impr)} prev={div(ap.clicks, ap.impr)} />
        <Tile label="Hiển thị" value={fmtN(ac.impr)} cur={ac.impr} prev={ap.impr} />
        <Tile label="Click quảng cáo" value={fmtN(ac.clicks)} cur={ac.clicks} prev={ap.clicks} />
        {hasOrders && <><Tile label="Chi phí / khách mua" value={vnd(div(ac.spend, sc.customers))} cur={div(ac.spend, sc.customers)} prev={div(ap.spend, sp.customers)} lower />
          <Tile label="ROAS (doanh thu / chi QC)" value={sc.revenue && ac.spend ? `${fmtN(sc.revenue / ac.spend, 2)}x` : "—"} cur={div(sc.revenue, ac.spend)} prev={div(sp.revenue, ap.spend)} /></>}
      </div>
      {of("fb_ads", "gads").length > 1 && <div className="mt-3"><div className="mb-1 text-xs font-bold text-slate-500">Chi tiêu theo tài khoản</div><Donut data={of("fb_ads", "gads").map((v) => ({ n: v.s.name || v.s.ref_id, x: sumK(v.cur, v.s.kind === "gads" ? "cost" : "spend") }))} label={(r) => r.n} value={(r) => r.x} fmt={vnd} height={140} /></div>}
    </ChartCard>
  );
  const saleCard = () => hasSales && (
    <ChartCard title="Hiệu quả bán hàng" sub={range} action={<button onClick={() => go("ban-hang")} className="min-h-[44px] md:min-h-[36px] text-xs font-bold text-indigo-600">Chi tiết →</button>}>
      <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_140px]">
        <Tile label="Khách tiềm năng (SĐT)" value={fmtN(sc.leads)} cur={sc.leads} prev={sp.leads} accent="bg-emerald-50/70" hint="1 số điện thoại = 1 khách; trùng giữa Pancake và sheet sale chỉ tính 1" />
        {hasOrders && <><Tile label="Khách mua" value={fmtN(sc.customers)} cur={sc.customers} prev={sp.customers} accent="bg-emerald-50/70" />
        <Tile label="Tỉ lệ chốt" value={pct(div(sc.customers, sc.leads))} cur={div(sc.customers, sc.leads)} prev={div(sp.customers, sp.leads)} />
        <Tile label="Doanh thu" value={vnd(sc.revenue)} cur={sc.revenue} prev={sp.revenue} />
        <Tile label="Số đơn" value={fmtN(sc.orders)} cur={sc.orders} prev={sp.orders} />
        <Tile label="Giá trị TB / đơn" value={vnd(div(sc.revenue, sc.orders))} cur={div(sc.revenue, sc.orders)} prev={div(sp.revenue, sp.orders)} /></>}
      </div>
    </ChartCard>
  );
  const catBars = (max) => <HBars scale={100} data={catAgg.map((c) => ({ ...c, p: div(c.done, c.target || c.n) || 0 }))} label={(c) => `${c.name} · ${c.done}/${c.target || c.n}${c.late ? ` · trễ ${c.late}` : ""}`} value={(c) => c.p * 100 || 0.0001} fmt={(v) => `${Math.round(v)}%`} color={(c) => (c.late ? COLORS[2] : COLORS[0])} max={max} />;
  const workCard = () => work && live.length > 0 && (
    <ChartCard title="Tiến độ công việc marketing" sub={cycleTxt} action={<button onClick={() => go("tien-do")} className="min-h-[44px] md:min-h-[36px] text-xs font-bold text-indigo-600">Chi tiết →</button>}>
      <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_120px]">
        <Tile label="Hoàn thành" value={`${fmtN(done.length)}/${fmtN(live.length)}`} accent="bg-amber-50/70" />
        <Tile label="Tỉ lệ hoàn thành" value={pct(div(done.length, live.length), 0)} accent="bg-amber-50/70" />
        <Tile label="Việc trễ hạn" value={<span className={late.length ? "text-rose-600" : ""}>{fmtN(late.length)}</span>} />
        <Tile label="7 ngày tới" value={fmtN(next.length)} />
      </div>
      <div className="mt-3">{catBars(6)}</div>
    </ChartCard>
  );

  // ---------- Tổng quan ----------
  const overview = () => {
    const kpis = [
      has("fb_ads", "gads") && ["Chi tiêu quảng cáo", vnd(ac.spend), ac.spend, ap.spend, false, "quang-cao", true],
      has("fb_ads", "gads") && ["Kết quả quảng cáo", fmtN(ac.results), ac.results, ap.results, false, "quang-cao"],
      has("fb_ads", "gads") && [costTile.l, vnd(cost.value), cost.value, cost.prev, true, "quang-cao", false, costTile.h],
      has("ga4") && ["Truy cập website", fmtN(tot("ga4", "sessions")), tot("ga4", "sessions"), tot("ga4", "sessions", "prev"), false, "website"],
      has("ga4") && ["Chuyển đổi website", fmtN(tot("ga4", "keyEvents")), tot("ga4", "keyEvents"), tot("ga4", "keyEvents", "prev"), false, "website"],
      has("gsc") && [LABEL_SEO, fmtN(tot("gsc", "clicks")), tot("gsc", "clicks"), tot("gsc", "clicks", "prev"), false, "website"],
      has("fb_page") && ["Lượt xem fanpage", fmtN(tot("fb_page", "media_views")), tot("fb_page", "media_views"), tot("fb_page", "media_views", "prev"), false, "fanpage"],
      has("fb_page") && ["Tương tác fanpage", fmtN(tot("fb_page", "engagements")), tot("fb_page", "engagements"), tot("fb_page", "engagements", "prev"), false, "fanpage"],
      has("yt") && ["Lượt xem YouTube", fmtN(tot("yt", "views")), tot("yt", "views"), tot("yt", "views", "prev"), false, "youtube"],
      has("pancake") && ["Khách nhắn mới", fmtN(tot("pancake", "new_customers")), tot("pancake", "new_customers"), tot("pancake", "new_customers", "prev"), false, "tin-nhan"],
      hasSales && !hasOrders && ["Khách tiềm năng (SĐT)", fmtN(sc.leads), sc.leads, sp.leads, false, "ban-hang"],
      hasOrders && ["Khách mua", fmtN(sc.customers), sc.customers, sp.customers, false, "ban-hang"],
      hasOrders && ["Doanh thu", vnd(sc.revenue), sc.revenue, sp.revenue, false, "ban-hang"],
      work && live.length > 0 && [`Tiến độ việc ${dmy(M.from).slice(0, 5)}–${dmy(M.end).slice(0, 5)}`, pct(div(done.length, live.length), 0), null, null, false, "tien-do"],
    ].filter(Boolean);
    const series = [
      has("fb_ads", "gads") && { key: "spend", label: "Chi tiêu QC", type: "bar", right: true, fmt: vnd },
      has("fb_ads", "gads") && { key: "results", label: "Kết quả QC" },
      has("ga4") && { key: "sessions", label: "Truy cập web" },
      has("gsc") && { key: "gclicks", label: LABEL_SEO },
      has("fb_page") && { key: "pviews", label: "Lượt xem page", right: !has("fb_ads", "gads") },
      has("pancake") && { key: "msgs", label: "Khách nhắn mới" },
    ].filter(Boolean);
    const dd = daily(views, R, (o, m, k) => {
      if (k === "fb_ads") { o.spend = (o.spend || 0) + (+m.spend || 0); o.results = (o.results || 0) + res(m); }
      if (k === "gads") { o.spend = (o.spend || 0) + (+m.cost || 0); o.results = (o.results || 0) + (+m.conversions || 0); }
      if (k === "ga4") o.sessions = (o.sessions || 0) + (+m.sessions || 0);
      if (k === "gsc") o.gclicks = (o.gclicks || 0) + (+m.clicks || 0);
      if (k === "fb_page") o.pviews = (o.pviews || 0) + (+m.media_views || 0);
      if (k === "pancake") o.msgs = (o.msgs || 0) + (+m.new_customers || 0);
    });
    if (hasSales) { series.push({ key: "leads", label: "Khách tiềm năng" }, ...(hasOrders ? [{ key: "customers", label: "Khách mua" }] : [])); for (const r of sales) { const o = dd.find((x) => x.date === r.date); if (o) { o.leads = r.m.leads; o.customers = r.m.customers; } } }
    const chan = [
      has("ga4", "gsc") && ["website", Globe, "Website", [has("gsc") && [LABEL_SEO, "gsc", "clicks"], has("gsc") && ["Hiển thị Google", "gsc", "impressions"], has("ga4") && ["Truy cập", "ga4", "sessions"], has("ga4") && ["Chuyển đổi", "ga4", "keyEvents"]].filter(Boolean)],
      has("fb_page") && ["fanpage", Facebook, "Fanpage", [["Lượt xem", "fb_page", "media_views"], ["Tương tác", "fb_page", "engagements"], ["Theo dõi mới", "fb_page", "new_follows"]]],
      has("ig") && ["instagram", Instagram, "Instagram", [["Tiếp cận", "ig", "reach"], ["Theo dõi mới", "ig", "new_followers"]]],
      has("yt") && ["youtube", Youtube, "YouTube", [["Lượt xem", "yt", "views"], ["Sub mới", "yt", "subscribersGained"]]],
      has("pancake") && ["tin-nhan", Inbox, "Tin nhắn", [["Khách nhắn mới", "pancake", "new_customers"], ["Để lại SĐT", "pancake", "phones"]]],
    ].filter(Boolean);
    return (
      <div className="space-y-4">
        {alertsBox()}
        <PmNote note={opts.pm_note} who={info?.client?.pm_name} onSave={onNote} />
        <BrandHealth views={views} sc={sc} sp={sp} hasSales={hasSales} hasOrders={hasOrders} alerts={alerts} audience={audience} cost={cost} noScore={R.len === 1 && R.to === today} />
        {/* Điện thoại (rà link khách 10/11/2026): ô hẹp → nhãn ngắn, máy tính giữ nhãn đủ */}
        {kpis.length > 0 && <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_165px]">{kpis.map(([l, v, c, p, lower, t, flat, hint]) => <Tile key={l} label={KPI_SHORT[l] || (l === costTile.l && costTile.s) ? <><span className="sm:hidden">{KPI_SHORT[l] || costTile.s}</span><span className="hidden sm:inline">{l}</span></> : l} value={v} cur={c} prev={p} lower={lower} flat={flat} hint={hint} onClick={() => go(t)} accent="bg-white ring-1 ring-slate-100 shadow-sm" />)}</div>}
        {series.length > 0 && <ChartCard title="Diễn biến theo ngày" sub={`${range} · bấm chú thích để ẩn / hiện`}><Trend data={dd} series={series} height={typeof window !== "undefined" && window.innerWidth < 640 ? 230 : 300} /></ChartCard>}
        {/* 3 thẻ quảng cáo / bán hàng / tiến độ lặp lại số ở dải ô trên → điện thoại ẩn (bấm ô số để vào tab chi tiết), máy tính vẫn hiện */}
        <div className="hidden flex-wrap gap-4 md:flex [&>*]:flex-[1_1_380px]">{adsCard()}{saleCard()}{workCard()}</div>
        {chan.length > 0 && <div className="flex flex-wrap gap-3 [&>*]:flex-[1_1_230px]">{chan.map(([k, I, l, st]) => (
          <button key={l} onClick={() => go(k)} className="card p-3 text-left hover:ring-2 hover:ring-indigo-100">
            <div className="mb-2 flex items-center gap-1.5 text-sm font-extrabold text-slate-700"><I size={15} className="text-indigo-500" />{l}<span className="ml-auto text-xs font-bold text-indigo-500">Xem →</span></div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(90px,1fr))] gap-2">{st.map(([sl, kd, key]) => <div key={sl}><div title={sl} className="truncate text-xs font-semibold text-slate-400">{CHAN_SHORT[sl] ? <><span className="sm:hidden">{CHAN_SHORT[sl]}</span><span className="hidden sm:inline">{sl}</span></> : sl}</div><div className="flex items-baseline gap-1"><b className="tabular-nums text-slate-900">{fmtN(tot(kd, key))}</b><Delta cur={tot(kd, key)} prev={tot(kd, key, "prev")} /></div></div>)}</div>
          </button>))}</div>}
        {/* Rà UX 16/11/2026: link khách bật mà thương hiệu chưa có nguồn số → trước đây trang trống trơn, khách tưởng hỏng */}
        {!kpis.length && !series.length && !chan.length && <div className="card p-6 text-center text-sm text-slate-500">{isClient ? "Báo cáo đang được chuẩn bị — số liệu quảng cáo, website, fanpage sẽ tự hiện ở đây khi đơn vị phụ trách kết nối xong." : <>Thương hiệu chưa có nguồn số nào nên khách đang thấy trang trống. <a href="/ket-noi" className="font-bold text-indigo-600 underline">Mở Kết nối</a></>}</div>}
        {work && (late.length > 0 || next.length > 0) && <div className={CARD_GRID}>
          {late.length > 0 && <ChartCard title={`Việc trễ hạn · ${late.length}`} sub={`${dmy(M.from)} → ${dmy(addD(today, -1))} · mới nhất trước`}><TaskList list={late.slice(0, 8)} projName={projName} catName={catName} hideWho={isClient} /></ChartCard>}
          {next.length > 0 && <ChartCard title={`7 ngày tới · ${next.length}`} sub={`${dmy(today)} → ${dmy(addD(today, 6))}`}><TaskList list={next.slice(0, 8)} projName={projName} catName={catName} /></ChartCard>}
        </div>}
      </div>
    );
  };

  // ---------- Bán hàng ----------
  const salesTab = () => {
    const dd = sales.filter((r) => inCur(r.date)).map((r) => ({ date: r.date, ...r.m }));
    const sxRange = sx.overlap?.since ? `từ ${dmy(sx.overlap.since)} đến nay, không theo kỳ đang chọn` : "không theo kỳ đang chọn"; // 4 bảng này máy tính sẵn trên cả sheet
    return (
      <div className="space-y-4">
        <div className={KPI_GRID}>
          {[["Khách tiềm năng (SĐT)", fmtN(sc.leads), sc.leads, sp.leads],
            ...(hasOrders ? [["Khách mua", fmtN(sc.customers), sc.customers, sp.customers], ["Tỉ lệ chốt", pct(div(sc.customers, sc.leads)), div(sc.customers, sc.leads), div(sp.customers, sp.leads)],
              ["Doanh thu", vnd(sc.revenue), sc.revenue, sp.revenue], ["Số đơn", fmtN(sc.orders), sc.orders, sp.orders], ["Giá trị TB / đơn", vnd(div(sc.revenue, sc.orders)), div(sc.revenue, sc.orders), div(sp.revenue, sp.orders)]] : []),
            ["Hội thoại mới (Pancake)", fmtN(sc.conversations), sc.conversations, sp.conversations], ["Khách từ quảng cáo", fmtN(sc.leads_ads), sc.leads_ads, sp.leads_ads],
            has("fb_ads", "gads") && ["Chi phí / khách tiềm năng", vnd(div(ac.spend, sc.leads)), div(ac.spend, sc.leads), div(ap.spend, sp.leads), true],
            hasOrders && has("fb_ads", "gads") && ["Chi phí / khách mua", vnd(div(ac.spend, sc.customers)), div(ac.spend, sc.customers), div(ap.spend, sp.customers), true],
          ].filter(Boolean).map(([l, v, c, p, lower]) => <Tile key={l} label={l} value={v} cur={c} prev={p} lower={lower} />)}
        </div>
        <ChartCard title={hasOrders ? "Khách tiềm năng · khách mua · doanh thu theo ngày" : "Khách tiềm năng theo ngày"} sub={range}><Trend data={dd} height={280} series={[{ key: "leads", label: "Khách tiềm năng", type: "bar" }, ...(hasOrders ? [{ key: "customers", label: "Khách mua" }, { key: "revenue", label: "Doanh thu", right: true, fmt: vnd }] : [])]} /></ChartCard>
        <div className={CARD_GRID}>
          {sx.by_staff?.length > 0 && <ChartCard title="Hiệu quả từng nhân viên sale" sub={sxRange}><HBars data={sx.by_staff} label={(r) => `${r.k} · chốt ${r.customers}/${r.leads}`} value={(r) => r.revenue} fmt={vnd} />
            <div className="mt-3"><Rows rows={sx.by_staff} cols={[["Sale", (r) => r.k], ["Khách phụ trách", (r) => fmtN(r.leads), 1], ["Chốt", (r) => fmtN(r.customers), 1], ["Tỉ lệ", (r) => pct(div(r.customers, r.leads)), 1], ["Doanh thu", (r) => vnd(r.revenue), 1]]} /></div></ChartCard>}
          {sx.by_source?.length > 0 && <ChartCard title="Doanh thu theo nguồn khách" sub={sxRange}><Donut data={sx.by_source} label={(r) => r.k} value={(r) => r.revenue} fmt={vnd} />
            <div className="mt-3"><Rows rows={sx.by_source} cols={[["Nguồn", (r) => r.k], ["Khách", (r) => fmtN(r.customers), 1], ["Đơn", (r) => fmtN(r.orders), 1], ["Doanh thu", (r) => vnd(r.revenue), 1]]} /></div></ChartCard>}
          {sx.by_product?.length > 0 && <ChartCard title="Doanh thu theo sản phẩm / dịch vụ" sub={sxRange}><HBars data={sx.by_product} label={(r) => `${r.k} · ${r.orders} đơn`} value={(r) => r.revenue} fmt={vnd} max={12} /></ChartCard>}
          {sx.overlap && <ChartCard title="Nguồn số khách tiềm năng" sub={sxRange}><Donut data={[{ n: "Chỉ Pancake", x: sx.overlap.pancake_only }, { n: "Chỉ sheet sale", x: sx.overlap.sheet_only }, { n: "Cả hai (tính 1)", x: sx.overlap.both }]} label={(r) => r.n} value={(r) => r.x} height={140} /></ChartCard>}
        </div>
        {sx.overlap?.since && <div className="px-1 text-xs text-slate-400">Bảng theo sale / nguồn / sản phẩm tính từ {dmy(sx.overlap.since)}; ô số và biểu đồ trên theo kỳ đang chọn. Cập nhật 6 tiếng/lần.</div>}
      </div>
    );
  };

  // ---------- Kế hoạch & chỉ tiêu theo kênh ----------
  // Nội dung 1 tab: màn hình hiện 1 tab, in cả báo cáo hiện lần lượt
  const body = (k) => {
    if (k === "tong-quan") return overview();
    if (k === "thong-tin") return <ClientInfoView info={info} brandName={brand.name} />;
    if (k === "website") return <div className="space-y-10">{webSites(views).map((w) => <WebsiteSection key={w.domain} site={w} R={R} audience={audience} />)}</div>;
    if (k === "quang-cao") return <div className="space-y-8">{alertsBox()}{adsCard()}{has("fb_ads") && <AdsPhones views={views} dk={R.dkey} R={R} />}{sections("fb_ads", "gads")}</div>;
    if (k === "fanpage") return <div className="space-y-8">{sections("fb_page")}</div>;
    if (k === "instagram") return <div className="space-y-8">{sections("ig")}</div>;
    if (k === "youtube") return <div className="space-y-8">{sections("yt")}</div>;
    if (k === "tin-nhan") return <div className="space-y-8">{of("pancake").length > 1 && <PancakeSplit views={of("pancake")} R={R} />}{sections("pancake")}</div>;
    if (k === "ban-hang") return salesTab();
    if (k === "tien-do") return workTab();
    // Tab Báo cáo: (chủ) khung gập "Đánh giá AI" ở trên — chỉ bạn thấy; dưới là các bài đã công bố cho khách
    if (k === "bao-cao") return [ai && !isClient && !whole && <details key="ai" className="card group p-0" open={!(client?.reports || []).length}><summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-extrabold text-slate-800"><Sparkles size={16} className="shrink-0 text-violet-500" /><span className="min-w-0 flex-1 truncate">Đánh giá AI<span className="ml-1.5 text-[12px] font-semibold text-slate-400">· chỉ anh thấy</span></span><span className="shrink-0 text-xs font-bold text-indigo-600 group-open:hidden">Mở ▼</span><span className="hidden shrink-0 text-xs font-bold text-indigo-600 group-open:inline">Thu gọn ▲</span></summary><div className="border-t border-slate-100 p-3"><AiPanel ai={ai} channels={aiChannels} brandName={brand.name} /></div></details>, ...(client?.reports || []).map((r) => <article key={r.id} className="card p-5"><div className="mb-1 text-xs font-bold text-slate-400">{new Date(r.created_at).toLocaleDateString("vi-VN")}</div><h2 className="mb-2 text-lg font-extrabold">{r.title}</h2><Md text={r.body} /></article>)].filter(Boolean);
    return null;
  };
  const workTab = () => (
    <div className="space-y-3">
      <div className="flex w-fit gap-1 rounded-xl bg-slate-100 p-1 print:hidden">{[["plan", "Chỉ tiêu theo kênh"], ["daily", "Tiến độ từng ngày"]].map(([k, l]) =>
        <button key={k} onClick={() => setWview(k)} aria-pressed={wview === k} className={`min-h-[44px] md:min-h-[40px] rounded-lg px-3.5 text-[13px] font-bold ${wview === k ? "bg-white text-indigo-600 shadow-sm" : "text-slate-500"}`}>{l}</button>)}</div>
      {wview === "daily" ? <DailyChecklist items={items} cats={cats} mode="view" cycleDay={cycleDayOf(brand)} /> : <ChannelPlan cats={cats} items={items} client={client} sales={sales} cycleDay={cycleDayOf(brand)} audience={audience} />}
    </div>
  );

  return (
    <div className="space-y-4">
      {top}
      <div style={{ top: stickyTop }} className={`sticky z-20 print:hidden ${bleed} border-b border-white/60 bg-white py-2 sm:mx-0 sm:rounded-2xl sm:border sm:shadow-sm`}>
        <ScrollRow active={shown} className="gap-1">{TABS.map(([k, l, I]) => <button key={k} data-active={shown === k} onClick={() => go(k)} className={`flex min-h-[44px] md:min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-[13px] font-bold ${shown === k ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-100"}`}><I size={14} />{l}</button>)}</ScrollRow>
        {tab !== "tien-do" && tab !== "bao-cao" && tab !== "thong-tin" && <div className="mt-1.5 border-t border-slate-100 pt-1.5"><PeriodPicker per={per} setPer={setPer} /></div>}
      </div>
      {tab !== "tien-do" && tab !== "bao-cao" && tab !== "thong-tin" && <p className="px-1 text-xs text-slate-400">Kỳ {range} ({R.label}), so với {dmy(R.prevFrom)} → {dmy(R.prevTo)} (▲▼).{syncAt ? ` Cập nhật lần cuối ${atTxt(syncAt)}.` : ""} Số Google thường trễ 1–3 ngày.{lagTxt ? ` ${lagTxt}, kỳ trước cắt cùng số ngày.` : ""}{R.approx ? ` Bảng chi tiết (từ khoá, chiến dịch, bài viết…) lấy theo ${R.dkey} ngày gần nhất.` : ""}{data.dkey && data.dkey !== R.dkey ? " · Đang tải bảng chi tiết kỳ này…" : ""}</p>}
      {(syncOld || staleList.length > 0 || (!isClient && sync?.sync_error)) && tab !== "tien-do" && tab !== "bao-cao" && tab !== "thong-tin" && (
        <div className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-900">
          {syncOld && <div>Số liệu chưa cập nhật từ {atTxt(syncAt)}.</div>}
          {staleList.length > 0 && <div>{staleList.map(([l, d]) => `${l}: số dừng từ ${dmy(d)}`).join(" · ")}. Mũi tên so kỳ trước của các nguồn này tạm ẩn.</div>}
          {!isClient && sync?.sync_error && <div className="font-bold">Đồng bộ lỗi: {humanErr(sync.sync_error)} <a href={at("/ket-noi")} className="underline">Mở Kết nối</a></div>}
        </div>)}
      {whole && <div role="status" className="fixed inset-x-0 top-20 z-50 mx-auto w-fit rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white shadow-xl print:hidden">Đang chuẩn bị PDF cả báo cáo…</div>}
      {whole ? TABS.map(([k, l]) => <section key={k} className="print-part space-y-4"><h2 className="font-display text-xl font-bold text-slate-900">{l}</h2>{k === "mxh" ? socOn.map(([s, sl]) => <div key={s} className="space-y-4"><h3 className="text-base font-bold text-slate-700">{sl}</h3>{body(s)}</div>) : body(k)}</section>) : <>
      {shown === "mxh" && socOn.length > 1 && <div className="flex flex-wrap gap-1">{socOn.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} className={`flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold ${tab === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}><I size={14} />{l}</button>)}</div>}
      {body(tab)}
      </>}
    </div>
  );
}
