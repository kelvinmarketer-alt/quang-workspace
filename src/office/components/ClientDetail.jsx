import { Fragment, useState } from "react";
import ScrollRow from "./ScrollRow.jsx";
import { TrendingUp, TrendingDown, Info, Star, ExternalLink, LayoutGrid, List } from "lucide-react";
import { HBars, Donut, Bars, COLORS } from "./Charts.jsx";
import { GOALS, guessGoal, withGoal, goalBaselines, judgeGoal, goalResultText, benchBase, accountClose } from "../lib/adsGoals.js";
import Delta from "./Delta.jsx";

// Phần CHI TIẾT trên cổng khách (bám module "Hiệu quả Website" của Quang Workspace): số runner lấy sẵn theo kỳ 7/28/90 ngày
// (office_client_extra key detail_<n>), mỗi kỳ có số kỳ trước để so. Khách chỉ xem, không gọi API trực tiếp.
import { fmtN, pct, div } from "../lib/format.js";
import { LABEL_SEO } from "../lib/kpi.js";
const dur = (s) => (s == null ? "—" : `${Math.floor(s / 60)}p${String(Math.round(s % 60)).padStart(2, "0")}`);
const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "");
const short = (u) => String(u || "").replace(/^https?:\/\/[^/]+/, "") || "/";

const Chg = (p) => <Delta {...p} className="ml-1" />; // mũi tên dùng chung, cách số 1 chút

function Kpis({ items }) {
  return (
    <div className="flex flex-wrap gap-2 [&>*]:flex-[1_1_150px]">
      {items.map(([label, val, chg, hint], i) => (
        <div key={i} className={`rounded-2xl border p-3 ${i === 0 ? "border-indigo-100 bg-indigo-50/60" : "border-slate-100 bg-white"}`} title={hint}>
          <div title={typeof label === "string" ? label : undefined} className="truncate text-xs font-bold leading-tight text-slate-500 sm:whitespace-normal">{label}</div>
          <div className="mt-1 flex items-baseline text-lg font-extrabold tabular-nums text-slate-900">{val}{chg}</div>
        </div>
      ))}
    </div>
  );
}

// Giá trị để sắp xếp: lấy chữ / số hiển thị trong ô (vd "3.251", "79,9%", "2.992.361 đ") → số; chữ thì so theo ABC
const textOf = (n) => (n == null || n === false || n === true ? "" : typeof n === "string" || typeof n === "number" ? String(n) : Array.isArray(n) ? n.map(textOf).join("") : n.props ? (n.props.t != null ? String(n.props.t) : textOf(n.props.children)) : "");
// Tên chung cho click: SEO (Search Console) và Google Ads là 2 nguồn khác nhau, không dùng chữ "Click Google" trơn
export { LABEL_SEO, LABEL_ADS } from "../lib/kpi.js";

export function sortVal(x) {
  const t = textOf(x).trim();
  if (!t || t === "—") return null;
  const m = t.match(/^[+−-]?[\d.]+(,\d+)?/);
  if (m) return +m[0].replace("−", "-").replace(/\./g, "").replace(",", ".");
  return t.toLowerCase();
}
export function useSort() {
  const [sort, setSort] = useState(null); // { i, dir: -1 giảm dần | 1 tăng dần }
  const click = (i) => setSort((s) => (s?.i === i ? (s.dir === -1 ? { i, dir: 1 } : null) : { i, dir: -1 }));
  const apply = (rows, get) => {
    if (!sort || !rows) return rows;
    return [...rows].sort((a, b) => { const x = get(a, sort.i), y = get(b, sort.i); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "vi")) * sort.dir; });
  };
  const mark = (i) => (sort?.i === i ? (sort.dir === -1 ? " ▼" : " ▲") : "");
  return { sort, click, apply, mark };
}
export const thSort = "cursor-pointer select-none hover:text-indigo-600";

function T({ rows, cols, empty = "Chưa có dữ liệu trong kỳ", max = 100 }) {
  const S = useSort();
  if (!rows?.length) return <div className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">{empty}</div>;
  const list = S.apply(rows, (r, i) => (cols[i].s ? cols[i].s(r) : sortVal(cols[i].v(r))));
  return (
    <div className="overflow-x-auto"><table className="w-full min-w-[520px] text-[12.5px] tabular-nums">
      <thead><tr className="whitespace-nowrap border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{cols.map((c, i) => <th key={c.h} onClick={() => S.click(i)} title="Bấm để sắp xếp" className={`px-2 py-1.5 font-bold ${thSort} ${c.r ? "text-right" : ""} ${i ? "" : "sticky left-0 z-[1] bg-white"} ${S.sort?.i === i ? "text-indigo-600" : ""}`}>{c.h}{S.mark(i)}</th>)}</tr></thead>
      <tbody>{list.slice(0, max).map((r, i) => <tr key={i} className="border-b border-slate-50 hover:bg-slate-50/60">{cols.map((c, j) => <td key={c.h} className={`px-2 py-1.5 ${c.r ? "whitespace-nowrap text-right" : "max-w-[200px] truncate sm:max-w-[320px]"} ${j ? "" : "sticky left-0 z-[1] bg-white"}`}>{c.v(r)}</td>)}</tr>)}</tbody>
    </table></div>
  );
}
const Name = ({ t, href }) => <span className="flex min-w-0 items-center gap-1"><span className="truncate font-semibold text-slate-700" title={t}>{t}</span>{href && <a href={href} target="_blank" rel="noreferrer" className="shrink-0 text-slate-300 hover:text-indigo-600"><ExternalLink size={11} /></a>}</span>;

function Tabs({ tabs, tab, setTab }) {
  return (
    <div className="mb-2"><ScrollRow active={tab} className="gap-1">
      {tabs.map(([k, l]) => <button key={k} data-active={tab === k} onClick={() => setTab(k)} className={`min-h-[44px] md:min-h-[40px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[12px] font-bold ${tab === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
    </ScrollRow></div>
  );
}
const H = ({ icon: I, tone, children }) => <div className="mb-1 mt-3 flex flex-wrap items-center gap-1 text-[12px] font-extrabold text-slate-700 first:mt-0">{I && <I size={14} className={tone} />}{children}</div>;

// ================= WEBSITE = Google tìm kiếm (Search Console) + GA4 GỘP 1 MỤC (bố cục như "Hiệu quả Website" của Quang Workspace) =================
const EXP_CTR = [0, 0.28, 0.15, 0.1, 0.07, 0.055, 0.045, 0.035, 0.03, 0.025, 0.022];
const expCtr = (p) => (p <= 1 ? EXP_CTR[1] : p >= 10.5 ? 0.012 : EXP_CTR[Math.round(p)] || 0.015);

const GROUPS = [
  ["google", "Google tìm kiếm", "#4285F4"], ["gads", "Google Ads", "#34A853"], ["ai", "AI (ChatGPT, Gemini…)", "#8b5cf6"], ["facebook", "Facebook", "#1877F2"],
  ["fbads", "Quảng cáo Facebook/Instagram", "#0ea5e9"], ["instagram", "Instagram", "#E1306C"], ["tiktok", "TikTok", "#111827"], ["zalo", "Zalo", "#0068FF"],
  ["youtube", "YouTube", "#FF0000"], ["social", "Mạng xã hội khác", "#f97316"], ["search", "Tìm kiếm khác (Bing, Cốc Cốc…)", "#14b8a6"], ["direct", "Truy cập thẳng", "#94a3b8"],
  ["email", "Email", "#eab308"], ["referral", "Web khác giới thiệu", "#a3a3a3"], ["unknown", "Không rõ", "#cbd5e1"],
];
const AI_RE = /chatgpt|openai|gemini\.google|bard\.google|perplexity|copilot|claude\.ai|anthropic|deepseek|you\.com|poe\.com|meta\.ai|grok|x\.ai|phind|mistral|felo|kimi|doubao|qwen|character\.ai|huggingface/;
function classify(src = "", med = "") {
  const s = String(src).toLowerCase(), m = String(med).toLowerCase(), paid = /cpc|ppc|paid|ads?$|cpm|display/.test(m);
  if (m === "ai-assistant" || AI_RE.test(s)) return "ai";
  if (/^(google|adwords)$/.test(s) && paid) return "gads";
  if (/(^|\.)(facebook|fb|instagram|ig|messenger)(\.|$)/.test(s) && paid) return "fbads";
  if (/instagram|^ig$/.test(s)) return "instagram";
  if (/facebook|^fb$|messenger|fb\.me/.test(s)) return "facebook";
  if (/tiktok/.test(s)) return "tiktok";
  if (/zalo/.test(s)) return "zalo";
  if (/youtube|youtu\.be/.test(s)) return "youtube";
  if (/^google$|google\./.test(s) && (m === "organic" || m === "referral")) return "google";
  if (/^t\.co$|twitter|^x\.com|threads|linkedin|pinterest|reddit|telegram|t\.me|discord|lemon8/.test(s) || m === "social") return "social";
  if (m === "organic" || /bing|yahoo|coccoc|duckduckgo|ecosia|yandex|naver|baidu/.test(s)) return "search";
  if (s === "(direct)") return "direct";
  if (/e-?mail|newsletter/.test(m)) return "email";
  if (m === "referral") return "referral";
  return "unknown";
}
function groupSources(rows = []) {
  const g = new Map();
  for (const r of rows) {
    const k = classify(r.src, r.med), [, label, color] = GROUPS.find((x) => x[0] === k);
    const o = g.get(k) || g.set(k, { k, label, color, cur: { sessions: 0, activeUsers: 0, keyEvents: 0, eng: 0 }, prev: { sessions: 0, keyEvents: 0 }, items: [] }).get(k);
    o.cur.sessions += r.cur.sessions || 0; o.cur.activeUsers += r.cur.activeUsers || 0; o.cur.keyEvents += r.cur.keyEvents || 0; o.cur.eng += (r.cur.engagementRate || 0) * (r.cur.sessions || 0);
    o.prev.sessions += r.prev.sessions || 0; o.prev.keyEvents += r.prev.keyEvents || 0; o.items.push(r);
  }
  const list = [...g.values()], total = list.reduce((s, o) => s + o.cur.sessions, 0);
  return list.map((o) => ({ ...o, rate: o.cur.sessions ? o.cur.eng / o.cur.sessions : null, share: total ? o.cur.sessions / total : 0, items: o.items.sort((a, b) => (b.cur.sessions || 0) - (a.cur.sessions || 0)) })).sort((a, b) => b.cur.sessions - a.cur.sessions);
}
const EVENT_VI = {
  page_view: "Xem trang", session_start: "Bắt đầu phiên", first_visit: "Lần đầu vào web", user_engagement: "Có tương tác", scroll: "Cuộn hết trang",
  click: "Bấm link ra ngoài", file_download: "Tải file", video_start: "Xem video", video_progress: "Xem video (tiếp)", video_complete: "Xem hết video",
  view_search_results: "Tìm kiếm trên web", form_start: "Bắt đầu điền form", form_submit: "Gửi form", generate_lead: "Gửi thông tin liên hệ",
  add_to_cart: "Thêm giỏ hàng", view_cart: "Xem giỏ", begin_checkout: "Bắt đầu thanh toán", purchase: "Mua hàng", view_item: "Xem sản phẩm",
  phone_click: "Bấm gọi điện", zalo_click: "Bấm Zalo", contact_link_click: "Bấm liên hệ", outbound_link_click: "Bấm link ra ngoài",
};
const AUTO = new Set(["page_view", "session_start", "first_visit", "user_engagement", "scroll"]);
function evLabel(n) {
  if (EVENT_VI[n]) return EVENT_VI[n];
  const s = n.toLowerCase();
  if (/zalo/.test(s)) return "Bấm Zalo";
  if (/call|phone|tel|hotline/.test(s)) return "Bấm gọi điện";
  if (/booking|dat_ban|reserve/.test(s)) return /success|submit/.test(s) ? "Đặt bàn / đặt lịch thành công" : "Bấm đặt bàn / đặt lịch";
  if (/map|direction/.test(s)) return "Mở bản đồ chỉ đường";
  if (/messenger|facebook|fb_/.test(s)) return "Bấm Facebook / Messenger";
  if (/form|lead|contact/.test(s)) return "Liên hệ / gửi form";
  return "";
}
const CH_VI = { "Organic Search": "Tìm kiếm tự nhiên", Direct: "Truy cập thẳng", "Organic Social": "Mạng xã hội", "Paid Social": "Quảng cáo MXH", "Paid Search": "Quảng cáo tìm kiếm", Referral: "Web khác giới thiệu", Unassigned: "Chưa phân loại", Email: "Email", Display: "Quảng cáo hiển thị", "Cross-network": "Quảng cáo đa mạng", "Organic Video": "Video", "Organic Shopping": "Mua sắm" };
const DEV_VI = { mobile: "Điện thoại", desktop: "Máy tính", tablet: "Máy tính bảng", "smart tv": "TV thông minh" };
const devVi = (k) => DEV_VI[String(k || "").toLowerCase()] || k;
const pos1 = (v) => fmtN(v, 1);

// Đánh giá nhanh web (giống nhãn bên Quang Workspace)
function webVerdict(g, a) {
  const ch = (c, p) => (c != null && p ? (c - p) / p : null);
  const x = [ch(g?.cur?.c, g?.prev?.c), ch(a?.cur?.activeUsers, a?.prev?.activeUsers)].filter((v) => v != null);
  if (!x.length) return null;
  const avg = x.reduce((s, v) => s + v, 0) / x.length;
  return avg >= 0.1 ? ["Đang tăng", "bg-emerald-100 text-emerald-700"] : avg <= -0.15 ? ["Đang giảm", "bg-rose-100 text-rose-700"] : ["Ổn định", "bg-slate-100 text-slate-600"];
}

// gsc / ga = bảng chi tiết kỳ đang xem (có thể thiếu 1 trong 2). chart = biểu đồ theo ngày (click Google + người dùng + chuyển đổi)
// audience "client" (mặc định an toàn): khách không thấy Cơ hội SEO, Trang đang tụt click (đó là việc đội ngũ chưa làm, không phải báo cáo)
export function WebsiteDetail({ gsc, ga, domain, chart, gscName, gaName, note, audience = "client" }) {
  const isClient = audience !== "owner";
  const g = gsc, c = ga?.cur || {}, p = ga?.prev || {};
  const groups = ga ? groupSources(ga.sources) : [];
  const evs = (ga?.events || []).map((e) => ({ ...e, label: evLabel(e.k), auto: AUTO.has(e.k), key: (e.cur.keyEvents || 0) > 0 || (e.prev.keyEvents || 0) > 0 }))
    .sort((x, y) => (x.auto - y.auto) || (y.key - x.key) || (y.cur.eventCount || 0) - (x.cur.eventCount || 0));
  const actions = evs.filter((e) => !e.auto);
  const qs = g?.queries || [];
  const near = qs.filter((q) => q.p > 3.5 && q.p <= 20 && q.i >= 20).map((q) => ({ ...q, gain: Math.max(0, Math.round(q.i * expCtr(3) - q.c)) })).sort((a, b) => b.gain - a.gain).slice(0, 15);
  const low = qs.filter((q) => q.p <= 3.5 && q.i >= 30 && q.ctr < expCtr(q.p) * 0.5).map((q) => ({ ...q, gain: Math.max(0, Math.round(q.i * expCtr(q.p) - q.c)) })).sort((a, b) => b.gain - a.gain).slice(0, 10);
  const losing = (g?.pages || []).filter((x) => x.pc >= 5 && x.c < x.pc * 0.7).sort((a, b) => (b.pc - b.c) - (a.pc - a.c)).slice(0, 15);
  const top3 = qs.filter((q) => q.p <= 3).length, top10 = qs.filter((q) => q.p <= 10).length, fresh = qs.filter((q) => q.pc == null && q.c > 0).length;
  const [tab, setTab] = useState(ga ? "src" : isClient ? "q" : "opp");
  const [open, setOpen] = useState(null), [auto, setAuto] = useState(false);
  const SS = useSort(), SRC_GET = [(x) => x.label.toLowerCase(), (x) => x.cur.sessions, (x) => x.share, (x) => x.cur.activeUsers, (x) => x.rate, (x) => x.cur.keyEvents];
  const site = domain ? `https://${domain}` : "";
  const v = webVerdict(g, ga);
  const qCols = [
    { h: "Từ khoá", v: (q) => <Name t={q.k} /> },
    { h: "Click", r: 1, v: (q) => <>{fmtN(q.c)}{q.pc == null ? <Chg cur={q.c} prev={0} /> : <Chg cur={q.c} prev={q.pc} />}</> },
    { h: "Hiển thị", r: 1, v: (q) => fmtN(q.i) },
    { h: "CTR", r: 1, v: (q) => pct(q.ctr) },
    { h: "Vị trí", r: 1, v: (q) => <>{pos1(q.p)}{q.pp != null && <Chg cur={q.p} prev={q.pp} lower abs />}</> },
  ];
  const TABS = [ga && ["src", "Nguồn truy cập"], ga && ["ev", `Sự kiện${actions.length ? ` · ${actions.length}` : ""}`], !isClient && g && ["opp", "Cơ hội SEO"], g && ["q", `Từ khoá · ${fmtN(g.n_queries ?? qs.length)}`], g && ["p", "Trang (Google)"],
    ga?.content?.length > 0 && ["content", `Từng trang / bài viết · ${ga.content.length}`], ga && ["ch", "Nhóm kênh GA4"], ga && ["land", "Trang đích"], ga?.newVsReturning?.length > 0 && ["nvr", "Khách mới / quay lại"], ["dev", "Thiết bị & khu vực"]].filter(Boolean);
  const KPI = ({ l, val, chg, hint, icon }) => <div title={hint} className="min-w-0 bg-white px-3 py-2"><div className="truncate text-xs font-bold uppercase tracking-wide text-slate-400">{icon}{l}</div><div className="flex items-baseline text-lg font-extrabold tabular-nums text-slate-900">{val}{chg}</div>{hint && <div className="line-clamp-2 text-xs leading-snug text-slate-400 sm:hidden">{hint}</div>}</div>;
  const range = (d, l) => d?.range && `${l} ${dm(d.range.cur[0])}→${dm(d.range.cur[1])}`;
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-x-2 gap-y-1 p-3">
        {domain ? <a href={site} target="_blank" rel="noreferrer" className="flex min-h-[44px] md:min-h-[36px] items-center gap-1 text-lg font-extrabold text-slate-900 hover:text-indigo-600">{domain}<ExternalLink size={14} className="text-slate-300" /></a> : <span className="text-lg font-extrabold text-slate-900">{gscName || gaName}</span>}
        {v && <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${v[1]}`}>{v[0]}</span>}
        <span className="flex gap-2 text-xs font-bold"><span className={g ? "text-emerald-600" : "text-slate-300"}>● Search Console</span><span className={ga ? "text-emerald-600" : "text-slate-300"}>● GA4</span></span>
        <div className="w-full text-xs text-slate-400">{note || [range(g, "Search Console") && `${range(g, "Search Console")} (Google trễ ~3 ngày)`, range(ga, "GA4")].filter(Boolean).join(" · ") + " · so với kỳ liền trước cùng số ngày"}</div>
      </div>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-slate-100 ring-1 ring-slate-100 sm:grid-cols-4 xl:grid-cols-8">
        <KPI l={LABEL_SEO} val={fmtN(g?.cur?.c)} chg={<Chg cur={g?.cur?.c} prev={g?.prev?.c} />} hint="Số lần khách bấm vào web từ kết quả tìm kiếm tự nhiên (Search Console), không gồm quảng cáo" />
        <KPI l="Hiển thị" val={fmtN(g?.cur?.i)} chg={<Chg cur={g?.cur?.i} prev={g?.prev?.i} />} hint="Số lần web xuất hiện trên Google" />
        <KPI l="CTR" val={pct(g?.cur?.ctr)} chg={<Chg cur={g?.cur?.ctr} prev={g?.prev?.ctr} />} />
        <KPI l="Vị trí TB" val={pos1(g?.cur?.p)} chg={<Chg cur={g?.cur?.p} prev={g?.prev?.p} lower abs />} hint="Càng nhỏ càng tốt (1 = đứng đầu)" />
        <KPI l="Người dùng" val={fmtN(c.activeUsers)} chg={<Chg cur={c.activeUsers} prev={p.activeUsers} />} />
        <KPI l="Phiên" val={fmtN(c.sessions)} chg={<Chg cur={c.sessions} prev={p.sessions} />} />
        <KPI l="Tỉ lệ tương tác" val={pct(c.engagementRate)} chg={<Chg cur={c.engagementRate} prev={p.engagementRate} />} hint="Ở lại >10 giây, xem ≥2 trang hoặc có chuyển đổi" />
        <KPI l="Chuyển đổi" val={fmtN(c.keyEvents)} chg={<Chg cur={c.keyEvents} prev={p.keyEvents} />} hint="Hành động quan trọng: gọi, Zalo, gửi form, đặt hàng…" />
      </div>
      {ga && <div className="flex flex-wrap gap-2 text-xs text-slate-500 [&>*]:flex-[1_1_140px]">
        {[["Người dùng mới", fmtN(c.newUsers), c.newUsers, p.newUsers], ["Lượt xem trang", fmtN(c.screenPageViews), c.screenPageViews, p.screenPageViews], ["Phiên có tương tác", fmtN(c.engagedSessions), c.engagedSessions, p.engagedSessions], ["Thời gian TB / phiên", dur(c.averageSessionDuration), c.averageSessionDuration, p.averageSessionDuration],
          g && ["Từ khoá top 3", fmtN(top3)], g && ["Từ khoá top 10", fmtN(top10)], g && ["Từ khoá mới có click", fmtN(fresh)]].filter(Boolean).map(([l, val, cu, pr]) => <div key={l} className="rounded-xl bg-white px-3 py-1.5 ring-1 ring-slate-100">{l} <b className="text-slate-800">{val}</b>{cu != null && <Chg cur={cu} prev={pr} />}</div>)}
      </div>}

      {groups.length > 0 && (
        <div className="card p-3">
          <div className="mb-1.5 flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-400">Khách đến từ đâu <span className="hidden font-semibold normal-case tracking-normal sm:inline">· theo phiên truy cập GA4</span>
            <button onClick={() => setTab("src")} className="relative ml-auto font-bold normal-case tracking-normal text-indigo-600 before:absolute before:-inset-y-2.5 before:content-['']">Xem chi tiết →</button></div>
          <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">{groups.filter((x) => x.share >= 0.005).map((x) => <div key={x.k} title={`${x.label}: ${fmtN(x.cur.sessions)} phiên (${pct(x.share)})`} style={{ width: `${x.share * 100}%`, background: x.color }} />)}</div>
          <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{groups.slice(0, 10).map((x) => <span key={x.k} className="flex items-center gap-1 text-xs text-slate-600"><span className="h-2 w-2 rounded-full" style={{ background: x.color }} />{x.label.replace(/ \(.*\)/, "")} <b>{pct(x.share)}</b></span>)}</div>
        </div>
      )}

      <div className="flex flex-wrap gap-3 [&>*]:min-w-0">
        <div className="flex-[2_1_480px]">{chart}</div>
        {!isClient && g && <div className="card flex-[1_1_260px] p-4">
          <div className="mb-2 text-[14px] font-extrabold text-slate-800">Cơ hội SEO</div>
          <div className="space-y-1.5 text-[12.5px]">
            <div className="flex justify-between"><span className="text-slate-500">Từ khoá vị trí 4–20 đáng đẩy</span><b>{near.length}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Top 3 nhưng CTR thấp</span><b>{low.length}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Trang mất click so kỳ trước</span><b className={losing.length ? "text-rose-600" : ""}>{losing.length}</b></div>
            <div className="flex justify-between"><span className="text-slate-500">Click có thể thêm nếu lên top 3</span><b className="text-emerald-600">+{fmtN(near.reduce((s, q) => s + q.gain, 0))}</b></div>
          </div>
          <button onClick={() => setTab("opp")} className="relative mt-3 text-xs font-bold text-indigo-600 before:absolute before:-inset-y-2.5 before:content-['']">Xem từ khoá cần đẩy →</button>
        </div>}
      </div>

      <div className="card p-3">
        <Tabs tab={tab} setTab={setTab} tabs={TABS} />
        {tab === "src" && ga && (
          <div>
            <div className="mb-1 text-xs text-slate-400">Bấm 1 dòng để xem nguồn gốc chi tiết (nguồn / phương tiện GA4). Tương tác thấp (&lt;40%) = khách vào rồi thoát nhanh.</div>
            <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-[12.5px] tabular-nums">
              <thead><tr className="whitespace-nowrap border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{["Nguồn", "Phiên", "Tỉ trọng", "Người dùng", "Tương tác", "Chuyển đổi"].map((h, i) => <th key={h} onClick={() => SS.click(i)} className={`px-2 py-1.5 ${thSort} ${i ? "text-right" : ""} ${SS.sort?.i === i ? "text-indigo-600" : ""}`}>{h}{SS.mark(i)}</th>)}</tr></thead>
              <tbody>{SS.apply(groups, (x, i) => SRC_GET[i](x)).map((x) => <Fragment key={x.k}>
                <tr onClick={() => setOpen(open === x.k ? null : x.k)} className="cursor-pointer border-b border-slate-50 hover:bg-slate-50">
                  <td className="px-2 py-1.5"><span className="flex items-center gap-1.5 font-bold text-slate-700"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: x.color }} />{x.label}<span className="shrink-0 whitespace-nowrap text-xs font-semibold text-slate-400">{open === x.k ? "▾" : "▸"} {x.items.length}</span></span></td>
                  <td className="px-2 py-1.5 text-right">{fmtN(x.cur.sessions)}<Chg cur={x.cur.sessions} prev={x.prev.sessions} /></td>
                  <td className="px-2 py-1.5 text-right">{pct(x.share)}</td>
                  <td className="px-2 py-1.5 text-right">{fmtN(x.cur.activeUsers)}</td>
                  <td className={`px-2 py-1.5 text-right ${x.rate != null && x.rate < 0.4 ? "font-bold text-rose-600" : ""}`}>{pct(x.rate)}</td>
                  <td className="px-2 py-1.5 text-right">{fmtN(x.cur.keyEvents)}<Chg cur={x.cur.keyEvents} prev={x.prev.keyEvents} /></td>
                </tr>
                {open === x.k && x.items.slice(0, 30).map((it) => <tr key={it.k} className="border-b border-slate-50 bg-slate-50/60 text-slate-500">
                  <td className="break-all py-1 pl-7 pr-2">{it.src} <span className="text-slate-400">/ {it.med}</span></td>
                  <td className="px-2 py-1 text-right">{fmtN(it.cur.sessions)}<Chg cur={it.cur.sessions} prev={it.prev.sessions} /></td><td />
                  <td className="px-2 py-1 text-right">{fmtN(it.cur.activeUsers)}</td>
                  <td className="px-2 py-1 text-right">{pct(it.cur.engagementRate)}</td>
                  <td className="px-2 py-1 text-right">{fmtN(it.cur.keyEvents)}</td>
                </tr>)}
              </Fragment>)}</tbody>
            </table></div>
          </div>
        )}
        {tab === "ev" && ga && (
          <div>
            <div className="mb-1 flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span><Star size={11} className="inline fill-amber-400 text-amber-500" /> = sự kiện chính (GA4 tính là chuyển đổi)</span>
              <label className="ml-auto flex items-center gap-1 font-semibold text-slate-500"><input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} /> Hiện cả sự kiện tự động (xem trang, cuộn…)</label>
            </div>
            <T rows={evs.filter((e) => auto || !e.auto)} empty="Chưa đo hành động nào ngoài xem trang (nên đo: bấm gọi, bấm Zalo, gửi form, đặt hàng…)." cols={[
              { h: "Sự kiện", v: (e) => <div className="min-w-0"><div className="flex items-center gap-1 font-bold text-slate-700">{e.key && <Star size={12} className="shrink-0 fill-amber-400 text-amber-500" />}{e.label || e.k}{e.auto && <span className="text-xs font-semibold text-slate-400">tự động</span>}</div>{e.label && <div className="text-xs text-slate-400">{e.k}</div>}</div> },
              { h: "Số lần", r: 1, v: (e) => <>{fmtN(e.cur.eventCount)}<Chg cur={e.cur.eventCount} prev={e.prev.eventCount} /></> },
              { h: "Số người", r: 1, v: (e) => fmtN(e.cur.totalUsers) },
              { h: "Lần / người", r: 1, v: (e) => (e.cur.totalUsers ? fmtN(e.cur.eventCount / e.cur.totalUsers, 1) : "—") },
              { h: "Kỳ trước", r: 1, v: (e) => fmtN(e.prev.eventCount) },
            ]} />
          </div>
        )}
        {tab === "opp" && g && <>
          <H icon={TrendingUp} tone="text-emerald-500">Đẩy lên top 3 (đang vị trí 4–20, nhiều người tìm)</H>
          <T rows={near} empty="Chưa có từ khoá vị trí 4–20 đủ lượt hiển thị." cols={[qCols[0], { h: "Hiển thị", r: 1, v: (q) => fmtN(q.i) }, { h: "Vị trí", r: 1, v: (q) => pos1(q.p) }, { h: "CTR", r: 1, v: (q) => pct(q.ctr) }, { h: "Thêm nếu top 3", r: 1, v: (q) => <b className="text-emerald-600">+{fmtN(q.gain)} click</b> }]} />
          <H icon={Info} tone="text-amber-500">Top 3 nhưng ít người bấm → sửa tiêu đề / mô tả</H>
          <T rows={low} empty="Không có từ khoá top 3 bị CTR thấp." cols={[qCols[0], { h: "Vị trí", r: 1, v: (q) => pos1(q.p) }, { h: "CTR", r: 1, v: (q) => <span className="text-rose-600">{pct(q.ctr)}</span> }, { h: "CTR thường gặp", r: 1, v: (q) => pct(expCtr(q.p)) }, { h: "Thêm nếu đạt", r: 1, v: (q) => <b className="text-emerald-600">+{fmtN(q.gain)} click</b> }]} />
          {losing.length > 0 && <><H icon={TrendingDown} tone="text-rose-500">Trang đang tụt click</H>
            <T rows={losing} cols={[{ h: "Trang", v: (x) => <Name t={short(x.k)} href={x.k} /> }, { h: "Click", r: 1, v: (x) => <>{fmtN(x.c)} <span className="text-slate-400">/ trước {fmtN(x.pc)}</span></> }, { h: "Vị trí", r: 1, v: (x) => <>{pos1(x.p)}<Chg cur={x.p} prev={x.pp} lower abs /></> }]} /></>}
        </>}
        {tab === "q" && g && <T rows={qs} cols={qCols} />}
        {tab === "p" && g && <T rows={g.pages} cols={[{ h: "Trang", v: (x) => <Name t={short(x.k)} href={x.k} /> }, ...qCols.slice(1)]} />}
        {tab === "content" && ga && (() => {
          const gp = Object.fromEntries((g?.pages || []).map((x) => [short(x.k).replace(/\/$/, "") || "/", x]));
          const rows = (ga.content || []).map((r) => ({ ...r, g: gp[(r.k || "").replace(/\?.*$/, "").replace(/\/$/, "") || "/"] }));
          return <>
            <div className="mb-2 grid gap-3 lg:grid-cols-2"><div><H>Xem nhiều nhất</H><HBars data={rows} label={(r) => r.title || r.k} value={(r) => r.cur.screenPageViews} /></div><div><H>Mang về chuyển đổi</H><HBars data={[...rows].sort((a, b) => (b.cur.keyEvents || 0) - (a.cur.keyEvents || 0))} label={(r) => r.title || r.k} value={(r) => r.cur.keyEvents} color={COLORS[1]} /></div></div>
            <T max={200} rows={rows} cols={[{ h: "Trang / bài viết", v: (r) => <div className="min-w-0"><Name t={r.title || r.k} href={site && r.k?.startsWith("/") ? site + r.k : null} /><div className="truncate text-xs text-slate-400">{r.k}</div></div> },
              { h: "Lượt xem", r: 1, v: (r) => <>{fmtN(r.cur.screenPageViews)}<Chg cur={r.cur.screenPageViews} prev={r.prev.screenPageViews || 0} /></> },
              { h: "Người xem", r: 1, v: (r) => fmtN(r.cur.activeUsers) },
              { h: "TG đọc TB", r: 1, v: (r) => dur(div(r.cur.userEngagementDuration, r.cur.activeUsers)) },
              { h: "Thoát", r: 1, v: (r) => pct(r.cur.bounceRate, 0) },
              { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.cur.keyEvents) },
              { h: "Click SEO", r: 1, v: (r) => (r.g ? fmtN(r.g.c) : "—") },
              { h: "Vị trí Google", r: 1, v: (r) => (r.g ? pos1(r.g.p) : "—") }]} />
          </>;
        })()}
        {tab === "ch" && ga && <><div className="mb-3"><Donut data={ga.channels} label={(r) => CH_VI[r.k] || r.k} value={(r) => r.cur.sessions || 0} /></div>
          <T rows={ga.channels} cols={[{ h: "Nhóm kênh", v: (r) => <b className="text-slate-700">{CH_VI[r.k] || r.k}</b> }, { h: "Phiên", r: 1, v: (r) => <>{fmtN(r.cur.sessions)}<Chg cur={r.cur.sessions} prev={r.prev.sessions} /></> }, { h: "Người dùng", r: 1, v: (r) => fmtN(r.cur.activeUsers) }, { h: "Tương tác", r: 1, v: (r) => pct(r.cur.engagementRate) }, { h: "Chuyển đổi", r: 1, v: (r) => <>{fmtN(r.cur.keyEvents)}<Chg cur={r.cur.keyEvents} prev={r.prev.keyEvents} /></> }]} /></>}
        {tab === "land" && ga && <T rows={ga.landing} cols={[{ h: "Trang đích", v: (r) => <Name t={r.k} href={site && r.k?.startsWith("/") ? site + r.k : null} /> }, { h: "Phiên", r: 1, v: (r) => fmtN(r.sessions) }, { h: "Tương tác", r: 1, v: (r) => <span className={r.engagementRate < 0.4 ? "font-bold text-rose-600" : ""}>{pct(r.engagementRate)}</span> }, { h: "TG TB", r: 1, v: (r) => dur(r.averageSessionDuration) }, { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.keyEvents) }]} />}
        {tab === "nvr" && ga && <T rows={ga.newVsReturning} cols={[{ h: "Loại khách", v: (r) => ({ new: "Khách mới", returning: "Khách quay lại" })[r.k] || "Không rõ" }, { h: "Người dùng", r: 1, v: (r) => fmtN(r.activeUsers) }, { h: "Phiên", r: 1, v: (r) => fmtN(r.sessions) }, { h: "Tương tác", r: 1, v: (r) => pct(r.engagementRate) }, { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.keyEvents) }]} />}
        {tab === "dev" && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,280px),1fr))]">
          {g?.devices?.length > 0 && <Bl title="Google tìm kiếm theo thiết bị" unit="Click" color="#4285F4" rows={g.devices.map((r) => ({ label: devVi(r.k), value: r.c, sub: `vị trí ${pos1(r.p)} · CTR ${pct(r.ctr)}` }))} />}
          {ga?.devices?.length > 0 && <Bl title="Người vào web theo thiết bị" unit="Phiên" color="#10b981" rows={ga.devices.map((r) => ({ label: devVi(r.k), value: r.sessions, sub: `tương tác ${pct(r.engagementRate, 0)}${r.keyEvents ? ` · ${fmtN(r.keyEvents)} CĐ` : ""}` }))} />}
          {ga?.cities?.length > 0 && <Bl title="Khu vực (thành phố)" unit="Người dùng" color="#f59e0b" rows={ga.cities.map((r) => ({ label: r.k === "(not set)" ? "Không rõ" : r.k, value: r.activeUsers, sub: r.keyEvents ? `${fmtN(r.keyEvents)} CĐ` : "" }))} />}
          {g?.countries?.length > 0 && <Bl title="Google tìm kiếm theo quốc gia" unit="Click" color="#6366f1" rows={g.countries.map((r) => ({ label: String(r.k).toUpperCase(), value: r.c, sub: `${fmtN(r.i)} hiển thị` }))} />}
        </div>}
      </div>
    </div>
  );
}
// Danh sách thanh ngang có tỉ trọng (như BarList bên Quang Workspace)
function Bl({ title, unit, rows, color }) {
  const total = rows.reduce((t, r) => t + (r.value || 0), 0), max = Math.max(1, ...rows.map((r) => r.value || 0));
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2"><span className="text-[12px] font-extrabold text-slate-700">{title}</span><span className="text-xs font-semibold uppercase tracking-wide text-slate-400">{unit}</span></div>
      <div className="space-y-1">{rows.map((r) => (
        <div key={r.label} className="relative overflow-hidden rounded-md px-2 py-1.5">
          <div className="absolute inset-y-0 left-0 rounded-md" style={{ width: `${((r.value || 0) / max) * 100}%`, background: color, opacity: 0.12 }} />
          <div className="relative flex items-center gap-2 text-[12.5px]"><span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={r.label}>{r.label}{r.sub && <span className="block truncate text-xs font-normal text-slate-400 sm:hidden">{r.sub}</span>}</span>{r.sub && <span className="hidden shrink-0 text-xs text-slate-400 sm:inline">{r.sub}</span>}<span className="shrink-0 font-extrabold tabular-nums text-slate-800">{fmtN(r.value)}</span><span className="w-11 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-400">{total ? pct(r.value / total) : ""}</span></div>
        </div>))}</div>
    </div>
  );
}
// Cổng khách cũ (/khach) vẫn dùng 2 tên này → gộp chung giao diện Website
export const GscDetail = ({ d, chart }) => <WebsiteDetail gsc={d} chart={chart} />;
export const Ga4Detail = ({ d, domain, chart }) => <WebsiteDetail ga={d} domain={domain} chart={chart} />;

// ================= Quảng cáo Facebook =================
const res = (r) => (+r.messages || 0) + (+r.leads || 0) + (+r.purchases || 0);
const PLAT = { facebook: "Facebook", instagram: "Instagram", messenger: "Messenger", audience_network: "Audience Network", threads: "Threads" };
const TONE = { emerald: "bg-emerald-100 text-emerald-700", sky: "bg-sky-100 text-sky-700", amber: "bg-amber-100 text-amber-800", rose: "bg-rose-100 text-rose-700", slate: "bg-slate-100 text-slate-500" };
// Đánh giá có lý do: rê chuột (máy tính) hoặc chạm (điện thoại) để xem
function Verdict({ v }) {
  const [show, setShow] = useState(false);
  if (!v) return null;
  if (Array.isArray(v)) return <span className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${v[1]}`}>{v[0]}</span>;
  const tag = <span title={v.reason || ""} className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-xs font-bold ${TONE[v.tone] || TONE.slate}`}>{v.label}{v.reason && <Info size={10} className="ml-0.5 inline align-[-1px] opacity-60" />}</span>;
  if (!v.reason) return tag;
  return <span className="inline-flex flex-col items-end"><button type="button" onClick={(e) => { e.stopPropagation(); setShow(!show); }} className="relative before:absolute before:-inset-y-2.5 before:content-[''] py-1">{tag}</button>
    {show && <span className="mt-0.5 block max-w-[220px] whitespace-normal text-left text-xs font-normal leading-snug text-slate-500">{v.reason}</span>}</span>;
}
// Đơn vị chi phí / kết quả theo mục tiêu (cột "Chi phí/KQ")
const COST_UNIT = { msg: "/tin nhắn", lead: "/lead", reach: "/1.000 người", video: "/ThruPlay", engage: "/tương tác", like: "/lượt thích", traffic: "/click", sales: "/đơn" };
const RANK = { ABOVE_AVERAGE: ["Trên TB", "text-emerald-600"], AVERAGE: ["Trung bình", "text-slate-500"], BELOW_AVERAGE_10: ["Dưới TB (thấp nhất 10%)", "text-rose-600"], BELOW_AVERAGE_20: ["Dưới TB (thấp nhất 20%)", "text-rose-600"], BELOW_AVERAGE_35: ["Dưới TB (thấp nhất 35%)", "text-amber-600"] };

// audience "client" (mặc định, an toàn): nhãn trung tính cho khách; "owner": trang sếp giữ nhãn cũ
export function AdsDetail({ d, money, audience = "client" }) {
  const [tab, setTab] = useState("plat"), [view, setView] = useState("cards"), [open, setOpen] = useState({}), [more, setMore] = useState(false), [chartGoal, setChartGoal] = useState(null);
  const a = d.acct, p = d.acct_prev;
  // Mỗi chiến dịch / nhóm / quảng cáo chấm theo ĐÚNG mục tiêu nó tối ưu (tiếp cận, video, tin nhắn…) — không chia mọi chiến dịch cho tin nhắn
  const objOf = Object.fromEntries((d.campaigns || []).map((c) => [c.name, c.objective]));
  const goalCampOf = Object.fromEntries((d.campaigns || []).map((c) => [c.name, guessGoal(c, c.objective)]));
  const G = (r) => (r.goalResults !== undefined ? r : withGoal(r, r.goal || (r.campaign && goalCampOf[r.campaign]) || guessGoal(r, r.objective || objOf[r.campaign])));
  const camps = (d.campaigns || []).map(G), sets = (d.adsets || []).map(G), ads = (d.ads || []).map(G);
  const base = goalBaselines(camps);
  const V = (r) => { const g = G(r); return judgeGoal(g, base[g.goal], audience); };
  const goalTag = (r) => `🎯 ${GOALS[G(r).goal]?.label || "Tin nhắn"}`;
  const cpr = (r) => { const g = G(r); return g.goalCost ? <>{money(g.goalCost)}<span className="text-xs font-normal text-slate-400">{COST_UNIT[g.goal]}</span></> : "—"; };
  const cols = [
    { h: "Chi tiêu", r: 1, v: (r) => money(r.spend) },
    { h: "Tiếp cận", r: 1, v: (r) => fmtN(r.reach) },
    { h: "Hiển thị", r: 1, v: (r) => fmtN(r.impressions) },
    { h: "CPM", r: 1, v: (r) => money(div(r.spend * 1000, r.impressions)) },
    { h: "Click LK", r: 1, v: (r) => fmtN(r.link_clicks) },
    { h: "CTR", r: 1, v: (r) => pct(div(r.link_clicks, r.impressions), 2) },
    { h: "Tin nhắn", r: 1, v: (r) => fmtN(r.messages) },
    { h: "Chi phí/tin nhắn", r: 1, v: (r) => money(div(r.spend, r.messages)) },
    { h: "Tần suất", r: 1, v: (r) => fmtN(r.frequency, 2) },
  ];
  const adCols = [ // bảng Bài quảng cáo: kết quả + chi phí theo mục tiêu
    { h: "Chi tiêu", r: 1, v: (r) => money(r.spend) },
    { h: "Kết quả", r: 1, v: (r) => goalResultText(G(r), fmtN) },
    { h: "Chi phí/KQ", r: 1, v: cpr },
    { h: "Chi phí/tin nhắn", r: 1, v: (r) => money(G(r).costMsg) },
    { h: "Tin nhắn", r: 1, v: (r) => fmtN(r.messages) },
    { h: "Tiếp cận", r: 1, v: (r) => fmtN(r.reach) },
    { h: "CTR", r: 1, v: (r) => pct(div(r.link_clicks, r.impressions), 2) },
    { h: "CPM", r: 1, v: (r) => money(div(r.spend * 1000, r.impressions)) },
    { h: "Tần suất", r: 1, v: (r) => fmtN(r.frequency, 2) },
    { h: "Đánh giá", r: 1, v: (r) => <Verdict v={V(r)} /> },
  ];
  const ages = Object.values((d.demo || []).reduce((m, x) => { const o = (m[x.age] ||= { age: x.age, spend: 0, female: 0, male: 0, results: 0, link_clicks: 0, impressions: 0, reach: 0 }); o.spend += x.spend; o.results += res(x); o.link_clicks += x.link_clicks; o.impressions += x.impressions; o.reach += x.reach || 0; if (x.gender === "female") o.female += x.spend; else if (x.gender === "male") o.male += x.spend; return m; }, {})).sort((a, b) => a.age.localeCompare(b.age));
  const gsum = (g) => (d.demo || []).filter((x) => x.gender === g).reduce((s, x) => s + x.spend, 0), tot = (d.demo || []).reduce((s, x) => s + x.spend, 0);
  const setsOf = (c) => sets.filter((x) => x.campaign === c.name);
  const adsOf = (c, st) => ads.filter((x) => x.campaign === c.name && (st ? x.adset === st.name : !sets.some((y) => y.campaign === c.name && y.name === x.adset)));
  const tg = (k) => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const tcols = [["Chi tiêu", (r) => money(r.spend)], ["Kết quả", (r) => goalResultText(G(r), fmtN)], ["Chi phí/KQ", cpr], ["Chi phí/tin nhắn", (r) => money(G(r).costMsg)], ["Tin nhắn", (r) => fmtN(r.messages)], ["Tiếp cận", (r) => fmtN(r.reach)], ["CTR", (r) => pct(div(r.link_clicks, r.impressions), 2)], ["CPM", (r) => money(div(r.spend * 1000, r.impressions))], ["Tần suất", (r) => fmtN(r.frequency, 2)]];
  // Biểu đồ kết quả: mỗi mục tiêu 1 biểu đồ riêng (không cộng ThruPlay với tin nhắn) — mặc định mục tiêu tiêu nhiều tiền nhất
  const goalsHere = Object.entries(camps.reduce((m, c) => ((m[c.goal] = (m[c.goal] || 0) + (+c.spend || 0)), m), {})).sort((x, y) => y[1] - x[1]).map(([k]) => k);
  const cg = goalsHere.includes(chartGoal) ? chartGoal : goalsHere[0];
  const Row = ({ r, lvl, k, kids, thumb, sub }) => (
    <tr onClick={kids ? () => tg(k) : undefined} className={`border-b border-slate-50 ${kids ? "cursor-pointer hover:bg-slate-50" : ""} ${lvl === 0 ? "" : lvl === 1 ? "bg-slate-50/50" : "bg-slate-50/80"}`}>
      <td className={`sticky left-0 z-[1] max-w-[220px] px-2 py-1.5 sm:max-w-[360px] ${lvl ? "bg-slate-50" : "bg-white"}`} style={{ paddingLeft: 8 + lvl * 18 }}><div className="flex min-w-0 items-center gap-1.5">
        <span className="w-3 shrink-0 text-xs text-slate-400">{kids ? (open[k] ? "▾" : "▸") : ""}</span>
        {thumb !== undefined && (thumb ? <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded object-cover" /> : <span className="h-8 w-8 shrink-0 rounded bg-slate-100" />)}
        <div className="min-w-0"><div className={`truncate ${lvl === 0 ? "font-extrabold text-slate-800" : "font-semibold text-slate-700"}`} title={r.name}>{r.name}</div>{sub && <div className="truncate text-xs text-slate-400">{sub}</div>}</div>
      </div></td>
      {tcols.map(([h, f]) => <td key={h} className="whitespace-nowrap px-2 py-1.5 text-right tabular-nums">{f(r)}</td>)}
      <td className="px-2 py-1.5 text-right"><Verdict v={V(r)} /></td>
    </tr>
  );
  const OBJ = { OUTCOME_ENGAGEMENT: "Tương tác / tin nhắn", OUTCOME_LEADS: "Khách tiềm năng", OUTCOME_SALES: "Bán hàng", OUTCOME_TRAFFIC: "Lưu lượng", OUTCOME_AWARENESS: "Nhận diện", MESSAGES: "Tin nhắn", LINK_CLICKS: "Lưu lượng", POST_ENGAGEMENT: "Tương tác", VIDEO_VIEWS: "Xem video", CONVERSIONS: "Chuyển đổi", REACH: "Tiếp cận" };
  const shownAds = more ? ads : ads.slice(0, 12);
  const TS = useSort(), tget = (r, i) => (i === 0 ? String(r.name || "").toLowerCase() : sortVal(tcols[i - 1][1](r)));
  return (
    <div className="space-y-4">
      {goalsHere.length > 0 && <div>
        <H>Kết quả theo mục tiêu chiến dịch <span className="font-semibold text-slate-400">· mỗi mục tiêu chấm riêng (tiếp cận / video / tin nhắn… không cộng lẫn)</span></H>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,220px),1fr))] gap-2">{goalsHere.map((k) => {
          const rows = camps.filter((c) => c.goal === k), sp = rows.reduce((t, c) => t + (+c.spend || 0), 0);
          const g = withGoal(rows.reduce((m, c) => { for (const f of ["spend", "messages", "leads", "reach", "thruplay", "video3s", "engagement", "follows", "link_clicks", "purchases"]) m[f] = (m[f] || 0) + (+c[f] || 0); return m; }, {}), k);
          return <div key={k} className="rounded-xl border border-slate-100 p-3">
            <div className="flex items-center gap-2"><span className="text-[12px] font-extrabold text-slate-800">🎯 {GOALS[k].label}</span><span className="ml-auto"><Verdict v={judgeGoal(g, benchBase(k), audience)} /></span></div>
            <div className="mt-1 text-xs text-slate-400">{rows.length} chiến dịch · chi {money(sp)}</div>
            <div className="mt-1.5 text-[18px] font-extrabold tabular-nums text-slate-800">{goalResultText(g, fmtN)}</div>
            <div className="text-[12px] tabular-nums text-slate-600">{g.goalCost ? <>{money(g.goalCost)}<span className="text-slate-400">{COST_UNIT[k]}</span></> : "chưa có kết quả"}</div>
          </div>; })}</div>
        {(() => { // Điểm cả tài khoản (như QWS): chỉ tính phần chạy tin nhắn / lead; tiền chạy mục tiêu khác ghi riêng
          const { n: mlN, spend: sp, results: rs } = accountClose(d); // cùng hàm với ô tổng ở Tổng quan
          const other = goalsHere.filter((k) => k !== "msg" && k !== "lead").map((k) => `${GOALS[k].label} ${money(camps.filter((c) => c.goal === k).reduce((t, c) => t + (+c.spend || 0), 0))}`);
          const v = rs ? judgeGoal({ spend: sp, goalResults: rs, goalCost: sp / rs, goal: "msg" }, base.msg || benchBase("msg"), audience) : null;
          return <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-slate-50 px-3 py-2 text-[12px] text-slate-600">
            <b className="text-slate-800">Cả tài khoản · chốt khách:</b>
            {mlN ? <><span>{money(sp)} → {fmtN(rs)} tin nhắn / lead = <span className="whitespace-nowrap"><b>{rs ? money(sp / rs) : "—"}</b>/kết quả</span></span>{v && <Verdict v={v} />}</> : <span>không có chiến dịch tin nhắn / lead trong kỳ</span>}
            {other.length > 0 && <span className="text-slate-400">· tiền chạy mục tiêu khác (không tính vào đây): {other.join(" · ")}</span>}
          </div>; })()}
      </div>}
      <div className="grid gap-3 lg:grid-cols-2"><div><H>Chi tiêu theo chiến dịch</H><HBars data={camps} label={(r) => r.name} value={(r) => r.spend} fmt={money} /></div><div><H><span className="min-w-0">Kết quả theo chiến dịch{cg && <span className="font-semibold text-slate-400"> · {GOALS[cg]?.label} ({GOALS[cg]?.unit})</span>}</span>
        {/* Điện thoại: chip mục tiêu xuống hàng riêng, lưới 3 cột đều (trước chen cạnh tiêu đề, tiêu đề bẻ 3 dòng) */}
        {goalsHere.length > 1 && <span className="grid w-full grid-cols-3 gap-1 sm:ml-auto sm:flex sm:w-auto sm:flex-wrap">{goalsHere.map((k) => <button key={k} onClick={() => setChartGoal(k)} className={`min-h-[44px] truncate rounded-md px-1.5 py-0.5 text-xs font-bold md:min-h-[36px] ${k === cg ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{GOALS[k]?.label}</button>)}</span>}</H>
        <HBars data={camps.filter((c) => c.goal === cg).sort((x, y) => (cg === "reach" ? y.reach - x.reach : y.goalResults - x.goalResults))} label={(r) => r.name} value={(r) => (cg === "reach" ? +r.reach || 0 : r.goalResults)} fmt={(v) => `${fmtN(v)} ${GOALS[cg]?.unit || ""}`} color={COLORS[1]} /></div></div>
      <div>
        <H><span className="min-w-0 flex-1"><span className="sm:hidden">Chiến dịch → nhóm → quảng cáo</span><span className="hidden sm:inline">Chiến dịch → nhóm quảng cáo → quảng cáo </span><span className="block font-semibold text-slate-400 sm:inline"><span className="hidden sm:inline">· </span>{camps.length} chiến dịch · {sets.length} nhóm · {ads.length}<span className="sm:hidden"> QC</span><span className="hidden sm:inline"> quảng cáo · bấm dòng để mở</span></span></span>
          <span className="ml-auto flex shrink-0 gap-1"><button onClick={() => setOpen(Object.fromEntries([...camps.map((c) => [`c:${c.name}`, true]), ...sets.map((x) => [`s:${x.campaign}:${x.name}`, true])]))} className="min-h-[44px] whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500 md:min-h-[36px]">Mở hết</button><button onClick={() => setOpen({})} className="min-h-[44px] whitespace-nowrap rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500 md:min-h-[36px]">Thu gọn</button></span></H>
        {!camps.length ? <div className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-400">Không có chiến dịch chạy trong kỳ.</div> :
        <div className="overflow-x-auto"><table className="w-full min-w-[860px] text-[12.5px]">
          <thead><tr className="whitespace-nowrap border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-400">{["Tên", ...tcols.map(([h]) => h)].map((h, i) => <th key={h} onClick={() => TS.click(i)} title="Bấm để sắp xếp" className={`px-2 py-1.5 ${thSort} ${i ? "text-right" : "sticky left-0 z-[1] bg-white"} ${TS.sort?.i === i ? "text-indigo-600" : ""}`}>{h}{TS.mark(i)}</th>)}<th className="px-2 py-1.5 text-right">Đánh giá</th></tr></thead>
          <tbody>{TS.apply(camps, tget).map((c, ci) => { const ck = `c:${c.name}`, ss = TS.apply(setsOf(c), tget), loose = adsOf(c, null); return <Fragment key={`${ck}#${ci}`}>
            <Row r={c} lvl={0} k={ck} kids={ss.length + loose.length > 0} sub={[goalTag(c), OBJ[c.objective] || c.objective, c.status && c.status !== "ACTIVE" ? "đã dừng" : null, ss.length && `${ss.length} nhóm`].filter(Boolean).join(" · ")} />
            {open[ck] && ss.map((st) => { const sk = `s:${c.name}:${st.name}`, aa = adsOf(c, st); return <Fragment key={sk}>
              <Row r={st} lvl={1} k={sk} kids={aa.length > 0} sub={`${goalTag(st)} · ${aa.length} quảng cáo`} />
              {open[sk] && TS.apply(aa, tget).map((x, i) => <Row key={i} r={x} lvl={2} thumb={x.creative?.thumb || null} sub={x.creative?.body} />)}
            </Fragment>; })}
            {open[ck] && loose.map((x, i) => <Row key={`l${i}`} r={x} lvl={2} thumb={x.creative?.thumb || null} sub={x.adset} />)}
          </Fragment>; })}</tbody>
        </table></div>}
      </div>
      <div>
        <H>Bài quảng cáo · {ads.length}<span className="ml-auto flex gap-1">{[["cards", "Thẻ", LayoutGrid], ["table", "Bảng", List]].map(([k, l, I]) => <button key={k} onClick={() => setView(k)} className={`flex min-h-[44px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold md:min-h-[36px] ${view === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}><I size={12} />{l}</button>)}</span></H>
        {view === "table" && <T rows={ads} cols={[{ h: "Quảng cáo", v: (r) => <div className="flex min-w-0 items-center gap-2">{r.creative?.thumb && <img src={r.creative.thumb} alt="" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded object-cover" />}<div className="min-w-0"><div className="truncate font-semibold text-slate-700" title={r.name}>{r.name}</div><div className="truncate text-xs text-slate-400">{goalTag(r)} · {r.campaign} › {r.adset}</div></div></div> }, ...adCols]} />}
        {view === "cards" && <><div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,340px),1fr))] gap-2">{shownAds.map((r, i) => { const c = r.creative || {}; return (
          <div key={i} className="flex gap-3 rounded-xl border border-slate-100 p-2.5">
            {c.thumb ? <img src={c.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-20 w-20 shrink-0 rounded-lg bg-slate-100 object-cover" /> : <div className="grid h-20 w-20 shrink-0 place-items-center rounded-lg bg-slate-100 text-xs text-slate-400">không ảnh</div>}
            <div className="min-w-0 flex-1 text-[12px]">
              <div className="flex items-start gap-1.5"><div className="min-w-0 flex-1 truncate font-bold text-slate-800" title={r.name}>{r.name}</div><Verdict v={V(r)} /></div>
              <div className="truncate text-xs text-slate-400">{goalTag(r)} · {r.campaign} › {r.adset}{c.status ? ` · ${c.status === "ACTIVE" ? "đang chạy" : "đã dừng"}` : ""}</div>
              {c.body && <div className="mt-0.5 line-clamp-2 text-xs text-slate-500">{c.body}</div>}
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums text-slate-600"><span>Chi <b>{money(r.spend)}</b></span><span>KQ <b>{goalResultText(G(r), fmtN)}</b></span><span>CP/KQ <b>{cpr(r)}</b></span><span>CP/tin nhắn <b>{money(G(r).costMsg)}</b></span><span>Tiếp cận <b>{fmtN(r.reach)}</b></span><span>CTR <b>{pct(div(r.link_clicks, r.impressions), 2)}</b></span></div>
              {(r.quality && r.quality !== "UNKNOWN") && <div className="mt-0.5 text-xs text-slate-400"><span className="whitespace-nowrap">Chất lượng: <span className={RANK[r.quality]?.[1]}>{RANK[r.quality]?.[0] || r.quality}</span></span>{r.engage_rank && r.engage_rank !== "UNKNOWN" && <> · <span className="whitespace-nowrap">Tương tác: <span className={RANK[r.engage_rank]?.[1]}>{RANK[r.engage_rank]?.[0]}</span></span></>}{r.conv_rank && r.conv_rank !== "UNKNOWN" && <> · <span className="whitespace-nowrap">Chuyển đổi: <span className={RANK[r.conv_rank]?.[1]}>{RANK[r.conv_rank]?.[0]}</span></span></>}</div>}
              {c.link && <a href={c.link} target="_blank" rel="noreferrer" className="relative before:absolute before:-inset-y-2.5 before:content-[''] mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-indigo-600"><ExternalLink size={10} />Xem bài quảng cáo</a>}
            </div>
          </div>); })}{!ads.length && <div className="text-sm text-slate-400">Không có quảng cáo chạy trong kỳ.</div>}</div>
          {ads.length > 12 && <button onClick={() => setMore(!more)} className="mt-2 min-h-[44px] text-xs font-bold text-indigo-600 md:min-h-[36px]">{more ? "Thu gọn" : `Xem cả ${ads.length} quảng cáo`}</button>}</>}
      </div>
      <Tabs tab={tab} setTab={setTab} tabs={[["plat", "Vị trí hiển thị"], ["demo", "Độ tuổi & giới tính"], ["acct", "Chỉ số khác của tài khoản"]]} />
      {tab === "acct" && (a ? <Kpis items={[
        ["Chi tiêu", money(a.spend), p && <Chg cur={a.spend} prev={p.spend} flat />],
        ["Tiếp cận (người)", fmtN(a.reach), p && <Chg cur={a.reach} prev={p.reach} />],
        ["Hiển thị", fmtN(a.impressions), p && <Chg cur={a.impressions} prev={p.impressions} />],
        ["Tần suất", fmtN(a.frequency, 2), p && <Chg cur={a.frequency} prev={p.frequency} lower />],
        ["CPM (giá 1.000 hiển thị)", money(div(a.spend * 1000, a.impressions)), p && <Chg cur={div(a.spend * 1000, a.impressions)} prev={div(p.spend * 1000, p.impressions)} lower />],
        ["Click liên kết", fmtN(a.link_clicks), p && <Chg cur={a.link_clicks} prev={p.link_clicks} />],
        ["CTR liên kết", pct(div(a.link_clicks, a.impressions), 2), p && <Chg cur={div(a.link_clicks, a.impressions)} prev={div(p.link_clicks, p.impressions)} />],
        ["Giá 1 click", money(div(a.spend, a.link_clicks)), p && <Chg cur={div(a.spend, a.link_clicks)} prev={div(p.spend, p.link_clicks)} lower />],
        ["Tin nhắn mới", fmtN(a.messages), p && <Chg cur={a.messages} prev={p.messages} />],
        ["Tỉ lệ trả lời tin nhắn", pct(div(a.replies, a.messages), 0), null, "Tin được page trả lời / tin nhắn mới từ quảng cáo"],
        ["Khách để lại thông tin", fmtN(a.leads), p && <Chg cur={a.leads} prev={p.leads} />],
        ["Chi phí / tin nhắn", money(div(a.spend, a.messages)), p && <Chg cur={div(a.spend, a.messages)} prev={div(p.spend, p.messages)} lower />, "Cả tài khoản (kể cả tiền chạy tiếp cận / video) chia cho tin nhắn — xem chi phí theo mục tiêu ở bảng chiến dịch"],
        ["Đơn mua (pixel)", fmtN(a.purchases), p && <Chg cur={a.purchases} prev={p.purchases} />],
        ["Doanh thu pixel / ROAS", a.purchase_value ? `${money(a.purchase_value)} · ${fmtN(a.purchase_value / a.spend, 2)}x` : "—", null],
        ["Lượt xem trang đích", fmtN(a.lpv), p && <Chg cur={a.lpv} prev={p.lpv} />],
        ["Tương tác bài viết", fmtN(a.engagement), p && <Chg cur={a.engagement} prev={p.engagement} />],
        ["Xem video 3 giây", fmtN(a.video3s), p && <Chg cur={a.video3s} prev={p.video3s} />],
        ["ThruPlay (xem ≥15s / hết)", fmtN(a.thruplay), p && <Chg cur={a.thruplay} prev={p.thruplay} />],
      ]} /> : <div className="text-sm text-slate-400">Chưa có số kỳ này.</div>)}
      {tab === "plat" && <div className="mb-2 grid gap-3 lg:grid-cols-2"><div><H>Chi tiêu theo vị trí</H><Donut data={d.platforms} label={(r) => String(r.k).split(" · ").map((x) => PLAT[x] || PLACE[x] || x).join(" · ")} value={(r) => r.spend} fmt={money} /></div><div><H>Tin nhắn + lead + đơn theo vị trí</H><HBars data={[...(d.platforms || [])].sort((a, b) => res(b) - res(a))} label={(r) => String(r.k).split(" · ").map((x) => PLAT[x] || PLACE[x] || x).join(" · ")} value={res} color={COLORS[1]} /></div></div>}
      {tab === "plat" && <T rows={d.platforms} cols={[{ h: "Vị trí", v: (r) => <b className="text-slate-700">{String(r.k).split(" · ").map((x) => PLAT[x] || PLACE[x] || x).join(" · ")}</b> }, ...cols.filter((c) => c.h !== "Đánh giá")]} />}
      {tab === "demo" && <>
        {tot > 0 && <div className="flex flex-wrap gap-3 text-[12px] text-slate-600"><span>Nữ <b>{pct(gsum("female") / tot, 0)}</b> chi tiêu</span><span>Nam <b>{pct(gsum("male") / tot, 0)}</b></span><span>Không rõ <b>{pct(gsum("unknown") / tot, 0)}</b></span></div>}
        <Bars data={ages.map((r) => ({ k: r.age === "Unknown" ? "?" : r.age, female: r.female, male: r.male }))} xKey="k" series={[{ key: "female", label: "Nữ", stack: "g", color: "#ec4899", fmt: money }, { key: "male", label: "Nam", stack: "g", color: "#0ea5e9", fmt: money }]} />
        <T rows={ages} cols={[{ h: "Độ tuổi", v: (r) => <b className="text-slate-700">{r.age === "Unknown" ? "Không rõ" : r.age}</b> }, { h: "Chi tiêu", r: 1, v: (r) => money(r.spend) }, { h: "Tiếp cận", r: 1, v: (r) => fmtN(r.reach) }, { h: "Nữ / Nam", r: 1, v: (r) => `${pct(div(r.female, r.spend), 0)} / ${pct(div(r.male, r.spend), 0)}` }, { h: "Click", r: 1, v: (r) => fmtN(r.link_clicks) }, { h: "Kết quả", r: 1, v: (r) => fmtN(r.results) }, { h: "Chi phí/KQ", r: 1, v: (r) => money(div(r.spend, r.results)) }]} />
      </>}
    </div>
  );
}
const PLACE = { feed: "Bảng tin", facebook_reels: "Reels", instagram_reels: "Reels", facebook_stories: "Tin (Stories)", instagram_stories: "Tin (Stories)", instream_video: "Video trong luồng", marketplace: "Marketplace", search: "Tìm kiếm", instagram_explore: "Khám phá", instagram_explore_grid_home: "Khám phá", facebook_profile_feed: "Bảng tin trang cá nhân", rewarded_video: "Video có thưởng", an_classic: "Mạng đối tác", messenger_inbox: "Hộp thư Messenger" };

// ================= Google Ads =================
export function GadsDetail({ d, money, audience = "client" }) {
  const isClient = audience !== "owner"; // khách: nhãn trung tính, không "tốn tiền"
  const [tab, setTab] = useState("kw"), [kwf, setKwf] = useState("all"), [q, setQ] = useState("");
  const camps = d.campaigns || [], kws = d.keywords || [];
  const t = camps.reduce((a, c) => { for (const k of ["cost", "impressions", "clicks", "conversions", "conv_value"]) a[k] += c[k] || 0; return a; }, { cost: 0, impressions: 0, clicks: 0, conversions: 0, conv_value: 0 });
  const isw = camps.filter((c) => c.search_is != null), avg = (k) => (isw.length ? isw.reduce((s, c) => s + (c[k] || 0) * (c.cost || 0), 0) / (isw.reduce((s, c) => s + (c.cost || 0), 0) || 1) : null);
  const cpa = div(t.cost, t.conversions);
  const MATCH = { EXACT: "Chính xác", PHRASE: "Cụm từ", BROAD: "Rộng" };
  const wasted = kws.filter((k) => !k.conversions && k.cost > 0 && (!cpa || k.cost >= cpa * 0.5)).sort((a, b) => b.cost - a.cost);
  const good = kws.filter((k) => k.conversions > 0).sort((a, b) => div(a.cost, a.conversions) - div(b.cost, b.conversions));
  const kwRows = (kwf === "good" ? good : kwf === "waste" ? wasted : kws).filter((k) => !q || k.name.toLowerCase().includes(q.toLowerCase()));
  const byMatch = Object.values(kws.reduce((m, k) => { const o = (m[k.match] ||= { k: MATCH[k.match] || k.match, cost: 0, conversions: 0, clicks: 0 }); o.cost += k.cost; o.conversions += k.conversions; o.clicks += k.clicks; return m; }, {}));
  const byChannel = Object.values(camps.reduce((m, c) => { const o = (m[c.channel || "?"] ||= { k: ({ SEARCH: "Tìm kiếm", PERFORMANCE_MAX: "Performance Max", DISPLAY: "Hiển thị", VIDEO: "Video YouTube", SHOPPING: "Mua sắm", DEMAND_GEN: "Demand Gen" })[c.channel] || c.channel || "Khác", cost: 0, conversions: 0 }); o.cost += c.cost; o.conversions += c.conversions; return m; }, {}));
  const kwCols = [{ h: "Từ khoá", v: (r) => <div className="min-w-0"><div className="truncate font-semibold text-slate-700">{r.name}</div><div className="truncate text-xs text-slate-400">{MATCH[r.match] || r.match} · {r.campaign}</div></div> },
    { h: "Chi phí", r: 1, v: (r) => money(r.cost) }, { h: "Hiển thị", r: 1, v: (r) => fmtN(r.impressions) }, { h: "Click", r: 1, v: (r) => fmtN(r.clicks) }, { h: "CTR", r: 1, v: (r) => pct(div(r.clicks, r.impressions), 2) }, { h: "CPC", r: 1, v: (r) => money(div(r.cost, r.clicks)) },
    { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.conversions, 1) }, { h: "Tỉ lệ CĐ", r: 1, v: (r) => pct(div(r.conversions, r.clicks)) }, { h: "CPA", r: 1, v: (r) => (r.conversions ? <span className={cpa && r.cost / r.conversions <= cpa * 0.8 ? "font-bold text-emerald-600" : cpa && r.cost / r.conversions > cpa * 1.5 ? "font-bold text-rose-600" : ""}>{money(r.cost / r.conversions)}</span> : r.cost > 0 ? <span className={isClient ? "text-slate-400" : "text-rose-500"}>chưa có</span> : "—") }];
  const names = camps.slice(0, 6).map((c) => c.name);
  return (
    <div className="space-y-4">
      <Kpis items={[
        ["Chi phí", money(t.cost)], ["Click", fmtN(t.clicks)], ["CTR", pct(div(t.clicks, t.impressions), 2)], ["CPC trung bình", money(div(t.cost, t.clicks))],
        ["Chuyển đổi", fmtN(t.conversions, 1)], ["Chi phí / chuyển đổi", money(cpa)], ["Tỉ lệ chuyển đổi", pct(div(t.conversions, t.clicks))], ["Giá trị chuyển đổi", t.conv_value ? `${money(t.conv_value)} · ${fmtN(t.conv_value / (t.cost || 1), 2)}x` : "—"],
        ["Tỉ lệ hiển thị tìm kiếm", pct(avg("search_is"), 0), null, "Quảng cáo xuất hiện bao nhiêu % số lần đủ điều kiện"], ["Mất hiển thị do ngân sách", pct(avg("budget_lost_is"), 0), null, "Cao = thiếu ngân sách, đang bỏ lỡ khách"],
        ["Từ khoá có số", fmtN(d.n_keywords ?? kws.length)], isClient ? ["Từ khoá chưa ghi nhận chuyển đổi", fmtN(wasted.length), null, "Từ khoá đã chạy đủ lâu nhưng chưa ghi nhận chuyển đổi trong kỳ"] : ["Từ khoá tốn tiền chưa ra CĐ", fmtN(wasted.length), null, "Tiêu ≥ 1/2 chi phí / chuyển đổi trung bình mà chưa có chuyển đổi"],
      ]} />
      {d.camp_daily?.length > 1 && <div><H>Chi phí theo ngày từng chiến dịch</H><Bars data={d.camp_daily.map((r) => ({ ...r, k: dm(r.date) }))} xKey="k" height={220} interval="preserveStartEnd" series={names.map((n, i) => ({ key: n, label: n, stack: "c", color: COLORS[i], fmt: money }))} /></div>}
      <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        <div><H>Chi phí theo chiến dịch</H><HBars data={camps} label={(r) => r.name} value={(r) => r.cost} fmt={money} /></div>
        <div><H>Chuyển đổi theo chiến dịch</H><HBars data={[...camps].sort((a, b) => b.conversions - a.conversions)} label={(r) => `${r.name} · CPA ${money(div(r.cost, r.conversions))}`} value={(r) => r.conversions} color={COLORS[1]} fmt={(v) => fmtN(v, 1)} /></div>
        {byChannel.length > 1 && <div><H>Chi phí theo loại chiến dịch</H><Donut data={byChannel} label={(r) => r.k} value={(r) => r.cost} fmt={money} height={140} /></div>}
        {byMatch.length > 0 && <div><H>Chi phí theo kiểu khớp từ khoá</H><Donut data={byMatch} label={(r) => `${r.k} · ${fmtN(r.conversions, 1)} CĐ`} value={(r) => r.cost} fmt={money} height={140} /></div>}
      </div>
      <div><H>Chiến dịch · {camps.length}</H>
        <T rows={camps} cols={[{ h: "Chiến dịch", v: (r) => <div className="min-w-0"><div className="truncate font-semibold text-slate-700" title={r.name}>{r.name}</div><div className="text-xs text-slate-400">{[r.channel, r.status === "ENABLED" ? "đang chạy" : r.status === "PAUSED" ? "tạm dừng" : r.status].filter(Boolean).join(" · ")}</div></div> },
          { h: "Chi phí", r: 1, v: (r) => money(r.cost) }, { h: "Tỉ trọng", r: 1, v: (r) => pct(div(r.cost, t.cost), 0) }, { h: "Hiển thị", r: 1, v: (r) => fmtN(r.impressions) }, { h: "Click", r: 1, v: (r) => fmtN(r.clicks) }, { h: "CTR", r: 1, v: (r) => pct(div(r.clicks, r.impressions), 2) }, { h: "CPC", r: 1, v: (r) => money(div(r.cost, r.clicks)) },
          { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.conversions, 1) }, { h: "CPA", r: 1, v: (r) => money(div(r.cost, r.conversions)) }, { h: "Giá trị CĐ", r: 1, v: (r) => money(r.conv_value) },
          { h: "Tỉ lệ hiển thị", r: 1, v: (r) => pct(r.search_is, 0) }, { h: "Mất do ngân sách", r: 1, v: (r) => (r.budget_lost_is > 0.2 ? <b className="text-rose-600">{pct(r.budget_lost_is, 0)}</b> : pct(r.budget_lost_is, 0)) }]} /></div>
      <Tabs tab={tab} setTab={setTab} tabs={[["kw", `Từ khoá · ${kws.length}`], ["conv", `Hành động chuyển đổi · ${d.conversions?.length || 0}`], d.conv_by_campaign?.length > 0 && ["cc", "Chuyển đổi theo chiến dịch"]].filter(Boolean)} />
      {tab === "kw" && <>
        <div className="flex flex-wrap items-center gap-1.5">{[["all", `Tất cả · ${kws.length}`], ["good", `Ra chuyển đổi · ${good.length}`], ["waste", `${isClient ? "Chưa ghi nhận chuyển đổi" : "Tốn tiền chưa ra CĐ"} · ${wasted.length}`]].map(([k, l]) => <button key={k} onClick={() => setKwf(k)} className={`min-h-[44px] rounded-lg px-2.5 py-1 text-xs font-bold md:min-h-[36px] ${kwf === k ? (k === "waste" && !isClient ? "bg-rose-600 text-white" : "bg-slate-900 text-white") : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm từ khoá…" aria-label="Tìm từ khoá" className="ml-auto min-h-[44px] w-full rounded-lg md:min-h-[36px] border border-slate-200 px-2.5 py-1 text-[12px] sm:w-48" /></div>
        <div className="grid gap-3 lg:grid-cols-2"><div><H>Từ khoá tốn nhiều nhất</H><HBars data={kwRows} label={(r) => r.name} value={(r) => r.cost} fmt={money} /></div><div><H>Từ khoá ra nhiều chuyển đổi</H><HBars data={[...kwRows].sort((a, b) => b.conversions - a.conversions)} label={(r) => r.name} value={(r) => r.conversions} color={COLORS[1]} fmt={(v) => fmtN(v, 1)} /></div></div>
        <T max={400} rows={kwRows} cols={kwCols} />
      </>}
      {tab === "conv" && <><div className="mb-2"><Donut data={d.conversions} label={(r) => r.name} value={(r) => r.conversions} fmt={(v) => fmtN(v, 1)} /></div>
        <T rows={d.conversions} cols={[{ h: "Hành động", v: (r) => <div className="min-w-0"><div className="truncate font-semibold text-slate-700">{r.name}</div><div className="text-xs text-slate-400">{r.category}</div></div> }, { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.conversions, 1) }, { h: "Tất cả CĐ", r: 1, v: (r) => fmtN(r.all_conversions, 1) }, { h: "Chi phí / CĐ", r: 1, v: (r) => money(div(t.cost, r.conversions)) }, { h: "Giá trị", r: 1, v: (r) => money(r.conv_value) }]} /></>}
      {tab === "cc" && <T rows={d.conv_by_campaign} cols={[{ h: "Chiến dịch", v: (r) => <Name t={r.campaign} /> }, { h: "Hành động", v: (r) => <span className="text-slate-600">{r.action}</span> }, { h: "Chuyển đổi", r: 1, v: (r) => fmtN(r.conversions, 1) }, { h: "Giá trị", r: 1, v: (r) => money(r.conv_value) }]} />}
    </div>
  );
}

// ================= Fanpage: bài đăng + phân tích loại bài / khung giờ / thứ =================
const SLOT = [[0, 6, "0–6h"], [6, 9, "6–9h"], [9, 12, "9–12h"], [12, 15, "12–15h"], [15, 18, "15–18h"], [18, 21, "18–21h"], [21, 24, "21–24h"]];
const DOWV = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
const PTYPE = { added_photos: "Ảnh", added_video: "Video", shared_story: "Chia sẻ", mobile_status_update: "Trạng thái", created_note: "Ghi chú", published_story: "Bài viết", added_reel: "Reels" };
export function FanpageDetail({ posts = [], range }) {
  const [sort, setSort] = useState("reach");
  const [tab, setTab] = useState("posts"), [view, setView] = useState("table");
  const vn = (t) => new Date(new Date(t).getTime() + 7 * 3600_000);
  const list = posts.filter((x) => { const d = vn(x.at).toISOString().slice(0, 10); return !range || (d >= range.from && d <= range.to); })
    .map((x) => ({ ...x, eng: (x.reactions || 0) + (x.comments || 0) + (x.shares || 0) + (x.clicks || 0), er: x.reach ? ((x.reactions || 0) + (x.comments || 0) + (x.shares || 0) + (x.clicks || 0)) / x.reach : null }));
  const avgReach = list.length ? list.reduce((s, x) => s + (x.reach || 0), 0) / list.length : 0;
  const sorted = [...list].sort((a, b) => sort === "new" ? b.at.localeCompare(a.at) : (b[sort] || 0) - (a[sort] || 0));
  const grp = (f) => Object.values(list.reduce((m, x) => { const k = f(x); const o = (m[k] ||= { k, n: 0, reach: 0, eng: 0 }); o.n++; o.reach += x.reach || 0; o.eng += x.eng; return m; }, {}));
  const byType = grp((x) => PTYPE[x.type] || x.type || "Khác"), bySlot = grp((x) => SLOT.find(([a, b]) => vn(x.at).getUTCHours() >= a && vn(x.at).getUTCHours() < b)?.[2]).sort((a, b) => a.k.localeCompare(b.k, undefined, { numeric: true })), byDay = grp((x) => DOWV[vn(x.at).getUTCDay()]);
  const gcols = (h) => [{ h, v: (r) => <b className="text-slate-700">{r.k}</b> }, { h: "Số bài", r: 1, v: (r) => fmtN(r.n) }, { h: "Tiếp cận TB / bài", r: 1, v: (r) => fmtN(r.reach / r.n) }, { h: "Tương tác TB / bài", r: 1, v: (r) => fmtN(r.eng / r.n, 1) }];
  if (!posts.length) return null;
  return (
    <div className="space-y-2">
      <div className="text-[12px] text-slate-500"><b>{list.length}</b> bài trong kỳ · {fmtN(list.length / Math.max(1, ((Date.parse(range?.to || Date.now()) - Date.parse(range?.from || Date.now())) / 86400_000 + 1) / 7), 1)} bài/tuần · tiếp cận TB <b>{fmtN(avgReach)}</b> / bài</div>
      <Tabs tab={tab} setTab={setTab} tabs={[["posts", `Bài đăng · ${list.length}`], ["type", "Theo loại bài"], ["slot", "Theo khung giờ"], ["day", "Theo thứ"]]} />
      {tab === "posts" && <>
        <div className="grid gap-3 lg:grid-cols-2"><div><H>Bài tiếp cận nhiều nhất</H><HBars data={[...list].sort((a, b) => (b.reach || 0) - (a.reach || 0))} label={(x) => x.message || "(không chữ)"} value={(x) => x.reach} max={8} /></div><div><H>Bài tương tác nhiều nhất</H><HBars data={[...list].sort((a, b) => b.eng - a.eng)} label={(x) => x.message || "(không chữ)"} value={(x) => x.eng} color={COLORS[1]} max={8} /></div></div>
        <div className="flex flex-wrap items-center gap-1 text-xs">Sắp xếp: {[["reach", "Tiếp cận"], ["eng", "Tương tác"], ["clicks", "Click"], ["er", "Tỉ lệ tương tác"], ["new", "Mới nhất"]].map(([k, l]) => <button key={k} onClick={() => setSort(k)} className={`rounded-lg px-2 py-1 font-bold ${sort === k ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
          <span className="ml-auto flex gap-1">{[["table", "Bảng", List], ["cards", "Thẻ", LayoutGrid]].map(([k, l, I]) => <button key={k} onClick={() => setView(k)} className={`flex min-h-[44px] items-center gap-1 rounded-lg px-2 py-1 font-bold md:min-h-[36px] ${view === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}><I size={12} />{l}</button>)}</span></div>
        {view === "cards" && <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-2">{sorted.slice(0, 60).map((x) => (
          <a key={x.id} href={x.link} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-slate-100 hover:border-indigo-200">
            {x.picture ? <img src={x.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-video w-full bg-slate-100 object-cover" /> : <div className="aspect-video bg-slate-50" />}
            <div className="space-y-1 p-2.5 text-[12px]"><div className="line-clamp-3 text-slate-700">{x.message || "(không có chữ)"}</div><div className="text-xs text-slate-400">{PTYPE[x.type] || x.type || ""} · {vn(x.at).toISOString().slice(0, 16).replace("T", " ")}</div>
              <div className="grid grid-cols-4 gap-1 text-center tabular-nums">{[["Tiếp cận", x.reach], ["Xem", x.views], ["Click", x.clicks], ["Tương tác", x.eng]].map(([l, v]) => <div key={l} className="rounded-lg bg-slate-50 py-1"><div className="text-xs text-slate-400">{l}</div><b>{fmtN(v)}</b></div>)}</div></div>
          </a>))}</div>}
        {view === "table" && <T max={60} rows={sorted} empty="Không có bài đăng trong kỳ." cols={[
          { h: "Bài viết", v: (x) => <a href={x.link} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2">{x.picture ? <img src={x.picture} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-md object-cover" /> : <span className="h-10 w-10 shrink-0 rounded-md bg-slate-100" />}<span className="min-w-0"><span className="block truncate font-semibold text-slate-700">{x.message || "(không có chữ)"}</span><span className="block text-xs text-slate-400">{PTYPE[x.type] || x.type || ""} · {vn(x.at).toISOString().slice(0, 16).replace("T", " ")}</span></span></a> },
          { h: "Tiếp cận", r: 1, v: (x) => <span className={x.reach >= avgReach * 1.5 ? "font-bold text-emerald-600" : ""}>{fmtN(x.reach)}</span> }, { h: "Lượt xem", r: 1, v: (x) => fmtN(x.views) }, { h: "Click", r: 1, v: (x) => fmtN(x.clicks) },
          { h: "Cảm xúc", r: 1, v: (x) => fmtN(x.reactions) }, { h: "Bình luận", r: 1, v: (x) => fmtN(x.comments) }, { h: "Chia sẻ", r: 1, v: (x) => fmtN(x.shares) }, { h: "Tỉ lệ TT", r: 1, v: (x) => pct(x.er) }]} />}
      </>}
      {(tab === "type" || tab === "slot" || tab === "day") && <Bars data={(tab === "type" ? byType : tab === "slot" ? bySlot : DOWV.map((d) => byDay.find((x) => x.k === d)).filter(Boolean)).map((r) => ({ k: r.k, reach: Math.round(r.reach / r.n), eng: +(r.eng / r.n).toFixed(1) }))} xKey="k" series={[{ key: "reach", label: "Tiếp cận TB / bài" }, { key: "eng", label: "Tương tác TB / bài", color: COLORS[1] }]} />}
      {tab === "type" && <T rows={byType.sort((a, b) => b.reach / b.n - a.reach / a.n)} cols={gcols("Loại bài")} />}
      {tab === "slot" && <T rows={bySlot} cols={gcols("Khung giờ đăng")} />}
      {tab === "day" && <T rows={DOWV.map((d) => byDay.find((x) => x.k === d)).filter(Boolean)} cols={gcols("Thứ")} />}
    </div>
  );
}

// ================= Tin nhắn Pancake: khách nhắn theo giờ / thứ (28 ngày) =================
export function PancakeDetail({ ex, range }) {
  const [tab, setTab] = useState("hour"), [f, setF] = useState("all");
  if (!ex?.by_hour && !ex?.conv_daily) return null;
  const cd = ex.conv_daily || {}, tags = ex.tags || [];
  const inR = Object.entries(cd).filter(([d]) => !range || (d >= range.from && d <= range.to)).sort(([a], [b]) => a.localeCompare(b));
  const pick = (o) => (f === "all" ? [o.n, o.p, o.a] : f === "phone" ? [o.p, o.p, 0] : o.tg?.[f] || [0, 0, 0]);
  const tot = inR.reduce((t, [, o]) => { const [n, ph, ad] = pick(o); return [t[0] + n, t[1] + ph, t[2] + ad]; }, [0, 0, 0]);
  const all = inR.reduce((t, [, o]) => t + o.n, 0), allP = inR.reduce((t, [, o]) => t + o.p, 0);
  const tagStats = tags.map((t) => { const x = inR.reduce((s, [, o]) => { const v = o.tg?.[t.id]; return v ? [s[0] + v[0], s[1] + v[1], s[2] + v[2]] : s; }, [0, 0, 0]); return { ...t, n: x[0], p: x[1], a: x[2] }; }).filter((t) => t.n > 0).sort((a, b) => b.n - a.n);
  const label = f === "all" ? "Tất cả hội thoại" : f === "phone" ? "Khách để lại SĐT" : `Thẻ “${tags.find((t) => t.id === f)?.text || f}”`;
  const series = inR.map(([d, o]) => { const [n, ph] = pick(o); return { date: d, n, p: ph }; });
  const rows = tab === "hour" ? (ex.by_hour || []).map((x) => ({ k: `${x.h}h`, ...x })) : [1, 2, 3, 4, 5, 6, 0].map((d) => ({ k: DOWV[d].replace("Thứ ", "T").replace("Chủ nhật", "CN"), ...(ex.by_weekday || [])[d] }));
  const chip = (on) => `rounded-full px-2.5 py-1 text-xs font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`;
  return (
    <div className="space-y-4">
      {ex.conv_daily ? <>
        {/* Pancake không ghi nhận SĐT nào (khách để số qua gọi / Zalo, hoặc page tắt nhận diện SĐT) → nói rõ, tránh hiểu nhầm "có BOOKED mà 0 SĐT" là lỗi báo cáo */}
        {all >= 30 && !allP && <div className="rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800">ℹ️ Pancake chưa ghi nhận số điện thoại nào trên page này trong kỳ (kể cả hội thoại gắn thẻ chốt). Số SĐT chỉ có khi khách gõ số trong tin nhắn hoặc nhân viên lưu SĐT vào thông tin khách trên Pancake.</div>}
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setF("all")} className={chip(f === "all")}>Tất cả · {fmtN(all)}</button>
          <button onClick={() => setF("phone")} className={chip(f === "phone")}>📞 Để lại SĐT · {fmtN(allP)}</button>
          {tagStats.map((t) => <button key={t.id} onClick={() => setF(t.id)} className={chip(f === t.id)}><span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: t.color || "#94a3b8" }} />{t.text} · {fmtN(t.n)}</button>)}
        </div>
        <Kpis items={[
          [label, fmtN(tot[0]), null, "Hội thoại có lần nhắn đầu tiên trong kỳ"],
          ["Có để lại SĐT", fmtN(tot[1])],
          ["Tỉ lệ để lại SĐT", pct(div(tot[1], tot[0]))],
          ["Đến từ quảng cáo", f === "phone" ? "—" : `${fmtN(tot[2])} · ${pct(div(tot[2], tot[0]), 0)}`],
          ["Tỉ trọng / tổng hội thoại", pct(div(tot[0], all), 0)],
        ]} />
        <div><H>{label} theo ngày</H><Bars data={series.map((r) => ({ ...r, k: dm(r.date) }))} xKey="k" interval="preserveStartEnd" height={200} series={[{ key: "n", label: "Hội thoại mới", color: COLORS[0] }, ...(f !== "phone" ? [{ key: "p", label: "Có SĐT", color: COLORS[1] }] : [])]} /></div>
        {tagStats.length > 0 && <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))]">
          <div><H>Hội thoại theo thẻ</H><HBars data={tagStats} label={(t) => t.text} value={(t) => t.n} color={(t) => t.color || COLORS[0]} max={15} /></div>
          <div><H>Hiệu quả từng thẻ (tỉ lệ để lại SĐT)</H><HBars scale={100} data={tagStats.map((t) => ({ ...t, r: div(t.p, t.n) || 0 }))} label={(t) => `${t.text} · ${t.p}/${t.n}`} value={(t) => t.r * 100 || 0.0001} fmt={(v) => `${fmtN(v, 0)}%`} color={COLORS[1]} max={15} /></div>
        </div>}
        {tagStats.length > 0 && <T rows={tagStats} cols={[{ h: "Thẻ", v: (t) => <button onClick={() => setF(t.id)} className="flex items-center gap-1.5 font-bold text-slate-700 hover:text-indigo-600"><span className="h-2.5 w-2.5 rounded-full" style={{ background: t.color || "#94a3b8" }} />{t.text}</button> },
          { h: "Hội thoại", r: 1, v: (t) => fmtN(t.n) }, { h: "Tỉ trọng", r: 1, v: (t) => pct(div(t.n, all), 0) }, { h: "Có SĐT", r: 1, v: (t) => fmtN(t.p) }, { h: "Tỉ lệ SĐT", r: 1, v: (t) => pct(div(t.p, t.n)) }, { h: "Từ quảng cáo", r: 1, v: (t) => `${fmtN(t.a)} · ${pct(div(t.a, t.n), 0)}` }]} />}
        {!tags.length && <div className="text-xs text-slate-400">Page chưa có thẻ nào trên Pancake (hoặc chưa gắn thẻ cho hội thoại).</div>}
        <div className="text-xs text-slate-400">Tính theo ngày khách nhắn lần đầu · 90 ngày gần nhất · chỉ đếm số, không hiện tên / SĐT khách.</div>
      </> : <div className="text-xs text-slate-400">Thống kê theo thẻ / SĐT có sau lần cập nhật tới.</div>}
      {ex.by_hour && <div>
        <H>Khách nhắn mới theo {tab === "hour" ? "giờ" : "thứ"}<span className="hidden sm:inline">{tab === "hour" ? " trong ngày" : ""} (28 ngày gần nhất)</span><span className="font-semibold text-slate-400 sm:hidden">· 28 ngày</span><span className="ml-auto flex gap-1">{[["hour", "Theo giờ"], ["day", "Theo thứ"]].map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`rounded-lg px-2 py-0.5 text-xs font-bold ${tab === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}</span></H>
        <Bars data={rows} xKey="k" height={170} interval={tab === "hour" ? 1 : 0} series={[{ key: "new_customers", label: "Khách nhắn mới", color: COLORS[0] }, { key: "phones", label: "Để lại SĐT", color: COLORS[1] }]} />
      </div>}
    </div>
  );
}

// ================= Instagram: tổng từng kỳ (so kỳ trước) + từng bài đăng =================
const IG_MET = [["views", "Lượt xem nội dung"], ["reach", "Tài khoản tiếp cận"], ["accounts_engaged", "Tài khoản tương tác"], ["total_interactions", "Tổng tương tác"], ["profile_views", "Xem trang cá nhân"], ["website_clicks", "Bấm link web"], ["likes", "Thích"], ["comments", "Bình luận"], ["shares", "Chia sẻ"], ["saves", "Lưu bài"]];
export function IgDetail({ d, posts = [], info = {}, range }) {
  const [view, setView] = useState("cards");
  const vn = (t) => new Date(new Date(t).getTime() + 7 * 3600_000).toISOString().slice(0, 10);
  const list = posts.filter((p) => !range || (vn(p.at) >= range.from && vn(p.at) <= range.to)).map((p) => ({ ...p, er: p.reach ? p.interactions / p.reach : null }));
  const c = d?.cur || {}, p = d?.prev || {};
  return (
    <div className="space-y-4">
      {d && <Kpis items={[["Người theo dõi", fmtN(info.followers), null, `${fmtN(info.media)} bài đăng`], ...IG_MET.map(([k, l]) => [l, fmtN(c[k]), <Chg cur={c[k]} prev={p[k] ?? 0} />])]} />}
      {d?.range && <div className="text-xs text-slate-400">Instagram {dm(d.range.cur[0])} → {dm(d.range.cur[1])} · so với {dm(d.range.prev[0])} → {dm(d.range.prev[1])} · tỉ lệ tương tác / tiếp cận {pct(div(c.total_interactions, c.reach))}</div>}
      <div>
        <H>Bài đăng trong kỳ · {list.length}<span className="ml-auto flex gap-1">{[["cards", "Thẻ", LayoutGrid], ["table", "Bảng", List]].map(([k, l, I]) => <button key={k} onClick={() => setView(k)} className={`flex min-h-[44px] items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold md:min-h-[36px] ${view === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}><I size={12} />{l}</button>)}</span></H>
        {list.length > 1 && <div className="mb-3 grid gap-3 lg:grid-cols-2"><div><H>Tiếp cận nhiều nhất</H><HBars data={[...list].sort((a, b) => b.reach - a.reach)} label={(r) => `${r.type} · ${r.caption.slice(0, 50) || dm(vn(r.at))}`} value={(r) => r.reach} /></div><div><H>Tương tác nhiều nhất</H><HBars data={[...list].sort((a, b) => b.interactions - a.interactions)} label={(r) => `${r.type} · ${r.caption.slice(0, 50) || dm(vn(r.at))}`} value={(r) => r.interactions} color={COLORS[1]} /></div></div>}
        {view === "table" ? <T max={100} rows={list} cols={[{ h: "Bài đăng", v: (r) => <div className="flex min-w-0 items-center gap-2">{r.thumb && <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-9 w-9 shrink-0 rounded object-cover" />}<div className="min-w-0"><Name t={r.caption || r.type} href={r.link} /><div className="text-xs text-slate-400">{r.type} · {dm(vn(r.at))}</div></div></div> },
          { h: "Tiếp cận", r: 1, v: (r) => fmtN(r.reach) }, { h: "Lượt xem", r: 1, v: (r) => fmtN(r.views) }, { h: "Thích", r: 1, v: (r) => fmtN(r.likes) }, { h: "Bình luận", r: 1, v: (r) => fmtN(r.comments) }, { h: "Chia sẻ", r: 1, v: (r) => fmtN(r.shares) }, { h: "Lưu", r: 1, v: (r) => fmtN(r.saved) }, { h: "Tương tác / tiếp cận", r: 1, v: (r) => pct(r.er) }]} />
          : <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,230px),1fr))] gap-3">{list.map((r) => (
            <a key={r.id} href={r.link} target="_blank" rel="noreferrer" className="overflow-hidden rounded-xl border border-slate-100 hover:border-indigo-200">
              {r.thumb ? <img src={r.thumb} alt="" loading="lazy" referrerPolicy="no-referrer" className="aspect-square w-full bg-slate-100 object-cover" /> : <div className="grid aspect-square place-items-center bg-slate-100 text-xs text-slate-400">{r.type}</div>}
              <div className="p-2.5 text-[12px]"><div className="mb-1 flex items-center gap-1 text-xs text-slate-400"><span className="rounded bg-pink-50 px-1.5 font-bold text-pink-600">{r.type}</span>{dm(vn(r.at))}</div>
                <div className="line-clamp-2 text-slate-600">{r.caption || "—"}</div>
                <div className="mt-1.5 flex flex-wrap gap-x-2.5 gap-y-0.5 tabular-nums text-slate-600"><span>Tiếp cận <b>{fmtN(r.reach)}</b></span><span>Xem <b>{fmtN(r.views)}</b></span><span>❤ <b>{fmtN(r.likes)}</b></span><span>💬 <b>{fmtN(r.comments)}</b></span><span>Lưu <b>{fmtN(r.saved)}</b></span></div></div>
            </a>))}{!list.length && <div className="text-sm text-slate-400">Không có bài đăng trong kỳ.</div>}</div>}
      </div>
    </div>
  );
}

