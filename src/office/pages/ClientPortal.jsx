import { useState } from "react";
import { Megaphone, Search, Facebook, Globe, Youtube, Inbox, ExternalLink, Instagram, BarChart3 } from "lucide-react";
import { LABEL_SEO, GscDetail, Ga4Detail, AdsDetail, GadsDetail, FanpageDetail, PancakeDetail } from "../components/ClientDetail.jsx";
import Delta from "../components/Delta.jsx";
import { accountClose } from "../lib/adsGoals.js";
import { trimToData, lastDataDate, nDays, todayVN, vnDay } from "../lib/dates.js";

// CỔNG KHÁCH HÀNG: khách chỉ XEM số của thương hiệu mình (bảng office_client_*, khoá theo email đăng nhập).
// Sếp xem trước ở /khach/<id>. Không có chat / giao việc / số nội bộ.
import { sum, div, fmtN, money } from "../lib/format.js";
export { money };
export const FMT = { num: (v) => fmtN(v), money, pct: (v) => (v == null ? "—" : `${fmtN(v * 100, 2)}%`), pos: (v) => fmtN(v, 1), hours: (v) => fmtN(v, 1), x: (v) => (v == null || !v ? "—" : `${fmtN(v, 2)}x`) };
const results = (r) => (+r.messages || 0) + (+r.leads || 0) + (+r.purchases || 0);

// Chỉ số từng nguồn: val(rows) tính trên các ngày trong kỳ; better = chiều tốt; main = vẽ biểu đồ
export const METRICS = {
  fb_ads: [
    { k: "spend", l: "Chi tiêu", f: "money", val: (r) => sum(r, "spend"), day: (m) => +m.spend || 0, main: true },
    { k: "results", l: "Tin nhắn + khách để lại thông tin + đơn", f: "num", val: (r) => r.reduce((s, x) => s + results(x), 0), day: results, better: "up" },
    { k: "cpr", l: "Chi phí / (tin nhắn + lead + đơn) — cả TK", f: "money", val: (r) => div(sum(r, "spend"), r.reduce((s, x) => s + results(x), 0)), better: "down" },
    { k: "messages", l: "Tin nhắn mới", f: "num", val: (r) => sum(r, "messages"), better: "up" },
    { k: "impressions", l: "Lượt hiển thị", f: "num", val: (r) => sum(r, "impressions"), better: "up" },
    { k: "link_clicks", l: "Click vào liên kết", f: "num", val: (r) => sum(r, "link_clicks"), better: "up" },
    { k: "ctr", l: "Tỉ lệ click (CTR)", f: "pct", val: (r) => div(sum(r, "link_clicks"), sum(r, "impressions")), better: "up" },
    { k: "cpm", l: "Giá 1.000 hiển thị", f: "money", val: (r) => div(sum(r, "spend") * 1000, sum(r, "impressions")), better: "down" },
    { k: "cpc", l: "Giá 1 click liên kết", f: "money", val: (r) => div(sum(r, "spend"), sum(r, "link_clicks")), better: "down" },
    { k: "leads", l: "Khách để lại thông tin", f: "num", val: (r) => sum(r, "leads"), better: "up" },
    { k: "purchases", l: "Đơn mua (pixel)", f: "num", val: (r) => sum(r, "purchases"), better: "up" },
    { k: "roas", l: "Doanh thu / chi tiêu (ROAS)", f: "x", val: (r) => div(sum(r, "purchase_value"), sum(r, "spend")), better: "up" },
  ],
  gads: [
    { k: "cost", l: "Chi phí Google Ads", f: "money", val: (r) => sum(r, "cost"), day: (m) => +m.cost || 0, main: true },
    { k: "clicks", l: "Click", f: "num", val: (r) => sum(r, "clicks"), better: "up" },
    { k: "conversions", l: "Chuyển đổi", f: "num", val: (r) => sum(r, "conversions"), better: "up" },
    { k: "cpa", l: "Chi phí / chuyển đổi", f: "money", val: (r) => div(sum(r, "cost"), sum(r, "conversions")), better: "down" },
    { k: "impressions", l: "Lượt hiển thị", f: "num", val: (r) => sum(r, "impressions"), better: "up" },
    { k: "ctr", l: "Tỉ lệ click", f: "pct", val: (r) => div(sum(r, "clicks"), sum(r, "impressions")), better: "up" },
  ],
  fb_page: [
    { k: "media_views", l: "Lượt xem nội dung", f: "num", val: (r) => sum(r, "media_views"), day: (m) => +m.media_views || 0, main: true, better: "up" },
    { k: "engagements", l: "Tương tác bài viết", f: "num", val: (r) => sum(r, "engagements"), day: (m) => +m.engagements || 0, better: "up" },
    { k: "new_follows", l: "Người theo dõi mới", f: "num", val: (r) => sum(r, "new_follows"), better: "up" },
    { k: "followers", l: "Tổng người theo dõi", f: "num", val: (r) => [...r].reverse().map((x) => x.followers_total || x.followers).find((v) => v) ?? null, better: "up" },
    { k: "page_views", l: "Lượt xem trang", f: "num", val: (r) => sum(r, "page_views"), better: "up" },
    { k: "media_reach", l: "Tiếp cận (cộng theo ngày)", f: "num", val: (r) => sum(r, "media_reach"), better: "up" },
    { k: "er", l: "Tỉ lệ tương tác", f: "pct", val: (r) => div(sum(r, "engagements"), sum(r, "media_reach")), better: "up" },
    { k: "net_follows", l: "Theo dõi ròng (mới − bỏ)", f: "num", val: (r) => sum(r, "new_follows") - sum(r, "unfollows"), better: "up" },
    { k: "new_messages", l: "Tin nhắn mới tới page", f: "num", val: (r) => sum(r, "new_messages"), better: "up" },
    { k: "video_views", l: "Lượt xem video", f: "num", val: (r) => sum(r, "video_views"), better: "up" },
    { k: "reactions", l: "Cảm xúc", f: "num", val: (r) => sum(r, "reactions"), better: "up" },
  ],
  gsc: [
    { k: "clicks", l: LABEL_SEO, f: "num", val: (r) => sum(r, "clicks"), day: (m) => +m.clicks || 0, main: true, better: "up" },
    { k: "impressions", l: "Hiển thị trên Google", f: "num", val: (r) => sum(r, "impressions"), better: "up" },
    { k: "ctr", l: "Tỉ lệ click", f: "pct", val: (r) => div(sum(r, "clicks"), sum(r, "impressions")), better: "up" },
    { k: "position", l: "Vị trí trung bình", f: "pos", val: (r) => div(r.reduce((s, x) => s + (+x.position || 0) * (+x.impressions || 0), 0), sum(r, "impressions")), better: "down" },
  ],
  ga4: [
    { k: "sessions", l: "Lượt truy cập web", f: "num", val: (r) => sum(r, "sessions"), day: (m) => +m.sessions || 0, main: true, better: "up" },
    { k: "newUsers", l: "Người dùng mới", f: "num", val: (r) => sum(r, "newUsers"), better: "up" },
    { k: "keyEvents", l: "Chuyển đổi (liên hệ, đơn…)", f: "num", val: (r) => sum(r, "keyEvents"), better: "up" },
    { k: "engagementRate", l: "Tỉ lệ tương tác", f: "pct", val: (r) => div(r.reduce((s, x) => s + (+x.engagementRate || 0) * (+x.sessions || 0), 0), sum(r, "sessions")), better: "up" },
  ],
  yt: [
    { k: "views", l: "Lượt xem", f: "num", val: (r) => sum(r, "views"), day: (m) => +m.views || 0, main: true, better: "up" },
    { k: "hours", l: "Giờ xem", f: "hours", val: (r) => sum(r, "estimatedMinutesWatched") / 60, better: "up" },
    { k: "subs", l: "Người đăng ký ròng", f: "num", val: (r) => sum(r, "subscribersGained") - sum(r, "subscribersLost"), better: "up" },
    { k: "likes", l: "Lượt thích", f: "num", val: (r) => sum(r, "likes"), better: "up" },
  ],
  ig: [
    { k: "reach", l: "Tiếp cận (cộng theo ngày)", f: "num", val: (r) => sum(r, "reach"), day: (m) => +m.reach || 0, main: true, better: "up" },
    { k: "new_followers", l: "Người theo dõi mới (30 ngày gần nhất)", f: "num", val: (r) => sum(r, "new_followers"), better: "up" },
    { k: "followers", l: "Tổng người theo dõi", f: "num", val: (r) => [...r].reverse().map((x) => x.followers_total).find((v) => v) ?? null, better: "up" },
  ],
  pancake: [
    { k: "new_customers", l: "Khách nhắn mới", f: "num", val: (r) => sum(r, "new_customers"), day: (m) => +m.new_customers || 0, main: true, better: "up" },
    { k: "inbox", l: "Tin nhắn của khách", f: "num", val: (r) => sum(r, "inbox"), better: "up" },
    { k: "phones", l: "Khách để lại SĐT", f: "num", val: (r) => sum(r, "phones"), better: "up" },
    { k: "comments", l: "Bình luận", f: "num", val: (r) => sum(r, "comments"), better: "up" },
  ],
};
export const KIND = {
  fb_ads: { label: "Quảng cáo Facebook", icon: Megaphone }, gads: { label: "Google Ads", icon: Megaphone }, fb_page: { label: "Fanpage", icon: Facebook },
  gsc: { label: "Google tìm kiếm", icon: Search }, ig: { label: "Instagram", icon: Instagram }, ga4: { label: "Website", icon: Globe }, yt: { label: "YouTube", icon: Youtube }, pancake: { label: "Tin nhắn khách", icon: Inbox },
};
export { vnDay };
const dd = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

// Ô "chi phí / kết quả" của 1 TK Facebook: có bảng theo chiến dịch thì tính đúng phần chốt khách (khớp khối "Cả tài khoản" trong tab Quảng cáo).
// Runner chưa lưu chiến dịch kỳ trước nên ô này không có mũi tên so sánh. Không có bảng → giữ nhãn "cả TK" nói rõ phạm vi.
export function metricsOf(kind, rows, det) {
  const defs = METRICS[kind] || [];
  if (kind !== "fb_ads" || !det?.campaigns?.length) return defs;
  const c = accountClose(det);
  return defs.map((m) => (m.k === "cpr" ? { ...m, l: "Chi phí / tin nhắn + lead", hint: "Chỉ tính chiến dịch tin nhắn / lead, khớp khối Cả tài khoản bên dưới; tiền chạy tiếp cận, video không chia vào đây", val: (r) => (r === rows ? c.cost : null) } : m));
}

export function Chart({ series, fmt }) {
  const [hover, setHover] = useState(null);
  const W = 640, H = 170, P = { l: 8, r: 8, t: 14, b: 22 };
  const max = Math.max(1, ...series.map((s) => s.v)) * 1.12;
  const x = (i) => P.l + (i * (W - P.l - P.r)) / Math.max(1, series.length - 1);
  const y = (v) => H - P.b - (v / max) * (H - P.t - P.b);
  const line = series.map((s, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(s.v).toFixed(1)}`).join("");
  const h = hover != null ? series[hover] : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-44 w-full touch-pan-y" preserveAspectRatio="none"
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setHover(Math.max(0, Math.min(series.length - 1, Math.round(((e.clientX - b.left) / b.width) * (series.length - 1))))); }}
        onPointerLeave={() => setHover(null)}>
        {[0.25, 0.5, 0.75].map((f) => <line key={f} x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="#e2e8f0" strokeWidth="1" vectorEffect="non-scaling-stroke" />)}
        {series.length > 1 && <path d={`${line}L${x(series.length - 1)},${H - P.b}L${x(0)},${H - P.b}Z`} fill="#6366f1" fillOpacity="0.1" />}
        <path d={line} fill="none" stroke="#0e8aa0" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {h && <line x1={x(hover)} x2={x(hover)} y1={P.t} y2={H - P.b} stroke="#94a3b8" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="flex justify-between px-1 text-xs font-semibold text-slate-400"><span>{series[0] && dd(series[0].d)}</span><span>{series.at(-1) && dd(series.at(-1).d)}</span></div>
      {h && <div className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 rounded-lg bg-slate-900 px-2 py-1 text-xs font-bold text-white">{dd(h.d)} · {fmt(h.v)}</div>}
    </div>
  );
}

function Tile({ label, value, delta, strong }) {
  return (
    <div className={`rounded-2xl border p-3 ${strong ? "border-indigo-100 bg-indigo-50/60" : "border-slate-100 bg-white"}`}>
      <div className="text-xs font-bold leading-tight text-slate-500">{label}</div>
      <div className="mt-1 text-lg font-extrabold tabular-nums text-slate-900">{value}</div>
      <div className="h-4">{delta}</div>
    </div>
  );
}

function Table({ cols, rows }) {
  if (!rows?.length) return null;
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[480px] text-sm tabular-nums">
      <thead><tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{cols.map((c) => <th key={c[0]} className={`px-2 py-1.5 font-bold ${c[2] ? "text-right" : ""}`}>{c[0]}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={i} className="border-b border-slate-50">{cols.map((c) => <td key={c[0]} className={`px-2 py-1.5 ${c[2] ? "text-right" : "max-w-[280px] truncate"}`}>{c[1](r)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}

export function SourceBlock({ s, cur, prev, series, extra, days, dkey, range }) {
  const det = extra[`detail_${dkey ?? days}`];
  const defs = metricsOf(s.kind, cur, det); // loại nguồn mới chưa có bộ chỉ số → không vỡ trang
  const K = KIND[s.kind] || { icon: BarChart3, label: s.kind };
  const info = extra.info || {};
  const cur$ = info.currency;
  const f = (m) => (m.f === "money" ? (v) => money(v, cur$) : FMT[m.f]);
  const main = defs.find((m) => m.main);
  const pickRows = (key, n = 10) => (extra[key] || []).slice(0, n);
  const rich = det && (s.kind === "gsc" || s.kind === "ga4");
  const domain = (s.name || s.ref_id || "").replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center gap-2">
        {info.picture ? <img src={info.picture} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full" /> : (() => { const I = K.icon; return <I size={18} className="text-indigo-500" />; })()}
        <div className="min-w-0"><div className="truncate font-extrabold text-slate-800">{s.name || info.name || s.ref_id}</div><div className="text-xs font-bold text-slate-400">{K.label}</div></div>
        {info.link && <a href={info.link} target="_blank" rel="noreferrer" aria-label="Mở trang gốc" className="-my-1 ml-auto grid h-10 w-10 shrink-0 place-items-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-indigo-600"><ExternalLink size={16} /></a>}
      </div>
      {!rich && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {defs.map((m) => <Tile key={m.k} label={m.l} strong={m.main} value={f(m)(m.val(cur))} delta={<Delta cur={m.val(cur)} prev={m.val(prev)} lower={m.better === "down"} flat={!m.better} />} />)}
      </div>}
      {(() => {
        const chart = main && series.length > 1 && <div><div className="mb-1 text-xs font-bold text-slate-500">{main.l} theo ngày</div><Chart series={series.map((d) => ({ d: d.date, v: main.day(d.m) }))} fmt={f(main)} /></div>;
        return rich ? (s.kind === "gsc" ? <GscDetail d={det} chart={chart} /> : <Ga4Detail d={det} domain={domain} chart={chart} />) : chart;
      })()}
      {s.kind === "fb_ads" && det && <AdsDetail d={det} money={(v) => money(v, cur$)} />}
      {s.kind === "fb_ads" && !det && <Table rows={pickRows("campaigns")} cols={[["Chiến dịch (28 ngày)", (r) => r.name], ["Chi tiêu", (r) => money(r.spend, cur$), 1], ["Kết quả", (r) => fmtN(results(r)), 1], ["Chi phí/KQ", (r) => money(div(r.spend, results(r)), cur$), 1]]} />}
      {s.kind === "gads" && det && <GadsDetail d={det} money={(v) => money(v, cur$)} />}
      {s.kind === "pancake" && <PancakeDetail ex={extra} />}
      {s.kind === "gads" && !det && <Table rows={pickRows("campaigns")} cols={[["Chiến dịch (28 ngày)", (r) => r.name], ["Chi phí", (r) => money(r.cost, cur$), 1], ["Click", (r) => fmtN(r.clicks), 1], ["Chuyển đổi", (r) => fmtN(r.conversions, 1), 1]]} />}
      {s.kind === "gsc" && !rich && <><Table rows={pickRows("queries")} cols={[["Từ khoá khách tìm (28 ngày)", (r) => r.key], ["Click", (r) => fmtN(r.clicks), 1], ["Hiển thị", (r) => fmtN(r.impressions), 1], ["Vị trí", (r) => fmtN(r.position, 1), 1]]} />
        <Table rows={pickRows("pages", 8)} cols={[["Trang được click nhiều", (r) => r.key.replace(/^https?:\/\/[^/]+/, "") || "/"], ["Click", (r) => fmtN(r.clicks), 1], ["Vị trí", (r) => fmtN(r.position, 1), 1]]} /></>}
      {s.kind === "ga4" && !rich && <><Table rows={pickRows("channels")} cols={[["Nguồn khách vào web (28 ngày)", (r) => r.key], ["Lượt truy cập", (r) => fmtN(r.sessions), 1], ["Chuyển đổi", (r) => fmtN(r.keyEvents), 1]]} />
        <Table rows={pickRows("pages", 8)} cols={[["Trang vào đầu tiên", (r) => r.key], ["Lượt truy cập", (r) => fmtN(r.sessions), 1]]} /></>}
      {s.kind === "yt" && <Table rows={pickRows("videos")} cols={[["Video nổi bật (30 ngày)", (r) => r.title || r.video], ["Lượt xem", (r) => fmtN(r.views), 1], ["% xem", (r) => `${fmtN(r.averageViewPercentage, 0)}%`, 1]]} />}
      {s.kind === "fb_page" && extra.posts_all && <FanpageDetail posts={extra.posts_all} range={range || { from: vnDay((days || 28) - 1), to: vnDay(0) }} />}
      {s.kind === "fb_page" && !extra.posts_all && (extra.posts || []).length > 0 && (
        <div><div className="mb-2 text-xs font-bold text-slate-500">Bài đăng gần đây</div>
          <div className="grid gap-2 sm:grid-cols-2">{extra.posts.slice(0, 8).map((p, i) => (
            <a key={i} href={p.link} target="_blank" rel="noreferrer" className="flex gap-3 rounded-xl border border-slate-100 p-2 hover:border-indigo-200">
              {p.picture && <img src={p.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
              <div className="min-w-0 text-xs"><div className="line-clamp-2 font-semibold text-slate-700">{p.message || "(bài không có chữ)"}</div>
                <div className="mt-1 text-slate-400">{new Date(p.at).toLocaleDateString("vi-VN")} · ❤ {fmtN(p.reactions)} · 💬 {fmtN(p.comments)} · ↗ {fmtN(p.shares)}</div></div>
            </a>))}</div></div>
      )}
    </section>
  );
}

// Số từng nguồn cho kỳ `days` ngày gần nhất + kỳ liền trước (dùng chung cho Báo cáo thương hiệu)
// sel = số ngày gần nhất, hoặc { from, to, prevFrom, prevTo } (tháng này / tháng trước / tự chọn)
// Nguồn Google trễ số: mỗi nguồn cắt cả 2 kỳ về ngày cuối có số (asOf = "số tới ngày …", win = kỳ thật đã tính); LAG = độ trễ tối đa, quá mức coi là nguồn đã dừng
const LAG = { gsc: 4, ga4: 3, gads: 3, yt: 4 };
// Quá chừng này ngày không có dòng số mới = nguồn đã dừng (token hỏng, mất quyền). Quảng cáo không xét: tạm dừng chiến dịch cũng không có dòng mới, lỗi tài khoản đã có cảnh báo riêng
const STALE = { gsc: 4, ga4: 3, yt: 4, fb_page: 3, ig: 3, pancake: 7 };
export function buildSourceViews(data, sel) {
  if (!data?.sources) return [];
  const R = typeof sel === "number" ? { from: vnDay(sel - 1), to: vnDay(0), prevFrom: vnDay(2 * sel - 1), prevTo: vnDay(sel) } : sel;
  // TK quảng cáo đã gỡ khỏi nguồn số nhưng còn số cũ → vẫn tính vào kỳ dài / kỳ so sánh (QA 20/10: Divi 90 ngày thiếu 4,9 triệu chi tiêu của TK cũ)
  const have = new Set(data.sources.map((s) => `${s.kind}|${s.ref_id}`)), old = new Map();
  for (const r of data.metrics || []) if ((r.kind === "fb_ads" || r.kind === "gads") && !have.has(`${r.kind}|${r.ref_id}`) && (r.date >= R.prevFrom && r.date <= R.to)) old.set(`${r.kind}|${r.ref_id}`, { kind: r.kind, ref_id: r.ref_id });
  const oldSrc = [...old.values()].map((s) => { const nm = (data.extra || []).find((e) => e.kind === s.kind && e.ref_id === s.ref_id && e.key === "info")?.data?.name; return { ...s, name: `${nm || s.ref_id} (TK đã ngừng)`, archived: true }; });
  return [...data.sources, ...oldSrc].map((s) => {
    const rows = (data.metrics || []).filter((r) => r.kind === s.kind && r.ref_id === s.ref_id);
    const ex = Object.fromEntries((data.extra || []).filter((e) => e.kind === s.kind && e.ref_id === s.ref_id).map((e) => [e.key, e.data]));
    const W = LAG[s.kind] && !s.archived ? trimToData(R, lastDataDate(rows), LAG[s.kind]) : R;
    const inR = (r) => r.date >= W.from && r.date <= W.to, inP = (r) => r.date >= W.prevFrom && r.date <= W.prevTo;
    const lastRow = rows.reduce((a, r) => (r.date > a ? r.date : a), "");
    // Nguồn đã dừng: bỏ số kỳ trước để không hiện mũi tên tụt giả, không tính vào điểm thương hiệu
    const stale = !s.archived && STALE[s.kind] && lastRow && nDays(lastRow, todayVN()) - 1 > STALE[s.kind] ? lastRow : null;
    return { s, cur: rows.filter(inR).map((r) => r.m), prev: stale ? [] : rows.filter(inP).map((r) => r.m), series: rows.filter(inR), extra: ex, asOf: W.asOf || null, win: W, stale };
  });
}

// Trang cổng khách (đăng nhập + xem trước /khach) đã bỏ 10/11/2026 — file này chỉ còn các hàm / khối dùng chung cho Báo cáo thương hiệu (BrandDashboard).
