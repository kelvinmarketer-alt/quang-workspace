import { useState } from "react";
import { Eye, MousePointerClick, Heart, Target, Wallet, Search, CheckCircle2, AlertTriangle, Lightbulb } from "lucide-react";
import Delta from "./Delta.jsx";
import { pillarScore } from "../lib/kpi.js";
import { LABEL_SEO } from "./ClientDetail.jsx";

// ĐÁNH GIÁ TỔNG THỂ THƯƠNG HIỆU (tab Tổng quan): 6 mảng — nhận diện, traffic, tương tác, chuyển đổi, chi phí, SEO từ khoá.
// Mỗi mảng chấm theo mức tăng / giảm so kỳ trước của các chỉ số chính → điểm 0–100 + nhận xét sơ bộ & việc nên làm (tự sinh từ số, không dùng AI).
// audience "client": ẩn cột Việc nên làm + cảnh báo tài khoản (câu tự sinh từ số, không phải việc đội ngũ đang làm thật); trang sếp giữ nguyên.
// cost: ô "Chi phí / kết quả" đã tính ở BrandDashboard (đúng phần chốt khách) → 2 ô cùng số.
import { fmtN as nf, vnd, div, sum, res } from "../lib/format.js";
const pc = (v, d = 1) => (v == null || !isFinite(v) ? "—" : `${nf(v * 100, d)}%`);
const SHORT = { aw: "Nhận diện", tr: "Traffic", en: "Tương tác", cv: "Chuyển đổi", co: "Chi phí", se: "SEO" }; // tên mảng 1 dòng trên điện thoại (lưới 2 cột)
const chg = (c, p) => (c == null || p == null || !isFinite(c) || !isFinite(p) || !p ? null : (c - p) / Math.abs(p));

// Kỳ trước dưới mức này thì % không có ý nghĩa, không tính vào điểm (vẫn hiện số)
const MIN_BASE = { gImpr: 100, adImpr: 500, pViews: 100, follows: 10, ytViews: 50, igReach: 100, gClicks: 10, sessions: 30, newUsers: 20, adClicks: 20, eng: 20, msgs: 5, webConv: 3, results: 5, phones: 3 };

// noScore: kỳ Hôm nay chưa hết ngày, so với trọn ngày hôm qua thì gần như luôn đỏ nên không chấm
export default function BrandHealth({ views, sc = {}, sp = {}, hasSales, alerts = [], audience = "client", cost, noScore }) {
  const isClient = audience !== "owner";
  const [open, setOpen] = useState(null);
  const of = (...k) => views.filter((v) => k.includes(v.s.kind));
  const T = (kind, key, w = "cur") => of(kind).reduce((s, v) => s + sum(v[w], key), 0);
  const has = (...k) => of(...k).length > 0;
  const W = (w) => {
    const fb = of("fb_ads").flatMap((v) => v[w]), ga = of("gads").flatMap((v) => v[w]), gsc = of("gsc").flatMap((v) => v[w]), ga4 = of("ga4").flatMap((v) => v[w]), pg = of("fb_page").flatMap((v) => v[w]), yt = of("yt").flatMap((v) => v[w]), pk = of("pancake").flatMap((v) => v[w]), ig = of("ig").flatMap((v) => v[w]);
    const spend = sum(fb, "spend") + sum(ga, "cost"), results = fb.reduce((s, m) => s + res(m), 0) + sum(ga, "conversions");
    return {
      gImpr: sum(gsc, "impressions"), adImpr: sum(fb, "impressions") + sum(ga, "impressions"), pViews: sum(pg, "media_views"), pReach: sum(pg, "media_reach"), follows: sum(pg, "new_follows"), ytViews: sum(yt, "views"), igReach: sum(ig, "reach"),
      gClicks: sum(gsc, "clicks"), sessions: sum(ga4, "sessions"), newUsers: sum(ga4, "newUsers"), adClicks: sum(fb, "link_clicks") + sum(ga, "clicks"),
      eng: sum(pg, "engagements"), webEng: div(ga4.reduce((s, x) => s + (+x.engagementRate || 0) * (+x.sessions || 0), 0), sum(ga4, "sessions")), msgs: sum(pk, "new_customers") || sum(fb, "messages"),
      webConv: sum(ga4, "keyEvents"), results, phones: sum(pk, "phones"), spend, cpr: div(spend, results),
      pos: div(gsc.reduce((s, x) => s + (+x.position || 0) * (+x.impressions || 0), 0), sum(gsc, "impressions")), ctr: div(sum(gsc, "clicks"), sum(gsc, "impressions")),
    };
  };
  const c = W("cur"), p = W("prev");
  const dg = (k, lower) => { if (MIN_BASE[k] && !(p[k] >= MIN_BASE[k])) return null; if (k === "cpr" && !(p.results >= MIN_BASE.results)) return null; const x = chg(c[k], p[k]); return x == null ? null : lower ? -x : x; };
  const dgS = (a, b, min) => (b >= min ? chg(a, b) : null); // số bán hàng: cùng quy tắc mức tối thiểu
  const score = (xs) => (noScore ? null : pillarScore(xs));
  const pillars = [
    { k: "aw", l: "Nhận diện thương hiệu", I: Eye, on: has("gsc", "fb_ads", "gads", "fb_page", "yt", "ig"), parts: [has("ig") && dg("igReach"), has("gsc") && dg("gImpr"), has("fb_ads", "gads") && dg("adImpr"), has("fb_page") && dg("pViews"), has("fb_page") && dg("follows"), has("yt") && dg("ytViews")],
      m: [has("gsc") && ["Hiển thị trên Google", nf(c.gImpr), chg(c.gImpr, p.gImpr)], has("fb_ads", "gads") && ["Hiển thị quảng cáo", nf(c.adImpr), chg(c.adImpr, p.adImpr)], has("fb_page") && ["Lượt xem fanpage", nf(c.pViews), chg(c.pViews, p.pViews)], has("fb_page") && ["Theo dõi mới", nf(c.follows), chg(c.follows, p.follows)], has("yt") && ["Lượt xem YouTube", nf(c.ytViews), chg(c.ytViews, p.ytViews)], has("ig") && ["Tiếp cận Instagram", nf(c.igReach), chg(c.igReach, p.igReach)]] },
    { k: "tr", l: "Traffic & lượt truy cập", I: MousePointerClick, on: has("gsc", "ga4", "fb_ads", "gads"), parts: [has("ga4") && dg("sessions"), has("ga4") && dg("newUsers"), has("gsc") && dg("gClicks"), has("fb_ads", "gads") && dg("adClicks")],
      m: [has("ga4") && ["Lượt truy cập web", nf(c.sessions), chg(c.sessions, p.sessions)], has("ga4") && ["Người dùng mới", nf(c.newUsers), chg(c.newUsers, p.newUsers)], has("gsc") && [LABEL_SEO, nf(c.gClicks), chg(c.gClicks, p.gClicks)], has("fb_ads", "gads") && ["Click quảng cáo", nf(c.adClicks), chg(c.adClicks, p.adClicks)]] },
    { k: "en", l: "Tương tác & quan tâm", I: Heart, on: has("fb_page", "ga4", "pancake", "fb_ads"), parts: [has("fb_page") && dg("eng"), has("ga4") && dg("webEng"), has("pancake", "fb_ads") && dg("msgs")],
      m: [has("fb_page") && ["Tương tác fanpage", nf(c.eng), chg(c.eng, p.eng)], has("ga4") && ["Tỉ lệ tương tác web", pc(c.webEng), chg(c.webEng, p.webEng)], has("pancake", "fb_ads") && ["Khách nhắn tin mới", nf(c.msgs), chg(c.msgs, p.msgs)]] },
    { k: "cv", l: "Chuyển đổi", I: Target, on: has("ga4", "fb_ads", "gads", "pancake") || hasSales, parts: [has("ga4") && dg("webConv"), has("fb_ads", "gads") && dg("results"), has("pancake") && dg("phones"), hasSales && dgS(sc.leads, sp.leads, 5), hasSales && dgS(sc.customers, sp.customers, 3)],
      m: [has("ga4") && ["Chuyển đổi web", nf(c.webConv), chg(c.webConv, p.webConv)], has("fb_ads", "gads") && ["Kết quả quảng cáo", nf(c.results), chg(c.results, p.results)], has("pancake") && ["Để lại SĐT (Pancake)", nf(c.phones), chg(c.phones, p.phones)], hasSales && ["Khách mua", nf(sc.customers), chg(sc.customers, sp.customers)]] },
    { k: "co", l: "Chi phí & hiệu quả", I: Wallet, on: has("fb_ads", "gads"), parts: [has("fb_ads", "gads") && dg("cpr", true), hasSales && chg(div(sc.revenue, c.spend), div(sp.revenue, p.spend))],
      m: [["Chi tiêu quảng cáo", vnd(c.spend), chg(c.spend, p.spend), "flat"], cost?.scoped ? ["Chi phí / kết quả chốt khách", vnd(cost.value), null, "lower"] : ["Chi phí / kết quả, cả TK", vnd(c.cpr), chg(c.cpr, p.cpr), "lower"], hasSales && ["Chi phí / khách mua", vnd(div(c.spend, sc.customers)), chg(div(c.spend, sc.customers), div(p.spend, sp.customers)), "lower"], hasSales && ["ROAS", c.spend && sc.revenue ? `${nf(sc.revenue / c.spend, 2)}x` : "—", chg(div(sc.revenue, c.spend), div(sp.revenue, p.spend))]] },
    { k: "se", l: "SEO & từ khoá", I: Search, on: has("gsc"), parts: [dg("gClicks"), dg("gImpr"), c.pos && p.pos ? (p.pos - c.pos) / Math.max(1, p.pos) : null],
      m: [["Vị trí TB Google", nf(c.pos, 1), c.pos && p.pos ? -(c.pos - p.pos) / p.pos : null], ["CTR Google", pc(c.ctr, 2), chg(c.ctr, p.ctr)], [LABEL_SEO, nf(c.gClicks), chg(c.gClicks, p.gClicks)]] },
  ].filter((x) => x.on).map((x) => ({ ...x, s: score(x.parts.filter((v) => v !== false)), m: x.m.filter(Boolean) }));
  if (!pillars.length) return null;
  const scored = pillars.filter((x) => x.s != null);
  const overall = scored.length ? Math.round(scored.reduce((s, x) => s + x.s, 0) / scored.length) : null; // không mảng nào có điểm → không chấm (trước đây ra 0 điểm "đang giảm")

  // Nhận xét sơ bộ & việc nên làm
  const good = [], bad = [], todo = [];
  const pctTxt = (x) => `${x > 0 ? "+" : ""}${nf(x * 100, 0)}%`;
  for (const x of pillars) { if (x.s >= 62) good.push(`${x.l} đang tăng tốt (${x.s}/100).`); else if (x.s != null && x.s <= 40) bad.push(`${x.l} đang giảm (${x.s}/100).`); }
  const g = (k, lower) => chg(c[k], p[k]) * (lower ? -1 : 1);
  if (has("gsc") && c.pos > 10) todo.push(`Vị trí trung bình trên Google là ${nf(c.pos, 1)} (ngoài trang 1) → ưu tiên đẩy các từ khoá vị trí 4–20 lên top (xem tab Website → Cơ hội SEO).`);
  if (has("gsc") && c.ctr != null && c.ctr < 0.02 && c.gImpr > 1000) todo.push(`CTR Google chỉ ${pc(c.ctr, 2)} dù có ${nf(c.gImpr)} lượt hiển thị → viết lại tiêu đề / mô tả các trang nhiều hiển thị.`);
  if (has("fb_ads", "gads") && g("cpr", true) < -0.15) todo.push(`Chi phí / kết quả quảng cáo tăng ${pctTxt(chg(c.cpr, p.cpr))} → thay mẫu quảng cáo mới, tắt nhóm đắt (xem tab Quảng cáo).`);
  if (has("fb_ads", "gads") && g("cpr", true) > 0.1) good.push(`Chi phí / kết quả cả tài khoản giảm ${pctTxt(-chg(c.cpr, p.cpr)).replace("+", "")} — quảng cáo đang hiệu quả hơn kỳ trước.`);
  if (has("ga4") && c.webEng != null && c.webEng < 0.4) todo.push(`Tỉ lệ tương tác web ${pc(c.webEng)} (thấp) → kiểm tra tốc độ trang, nội dung trang đích từ quảng cáo.`);
  if (has("ga4") && c.sessions > 200 && !c.webConv) todo.push("Web có truy cập nhưng chưa đo được chuyển đổi → cài sự kiện bấm gọi / Zalo / gửi form trên GA4.");
  if (has("pancake") && c.msgs > 30) { const r = div(c.phones, c.msgs); if (r != null && r < 0.15) todo.push(`Chỉ ${pc(r, 0)} khách nhắn tin để lại SĐT → cải thiện kịch bản xin số / ưu đãi đổi SĐT.`); else if (r != null && r >= 0.25) good.push(`${pc(r, 0)} khách nhắn tin để lại SĐT — tốt.`); }
  if (has("fb_page") && g("follows") < -0.2) todo.push("Người theo dõi mới trên fanpage giảm mạnh → tăng nội dung giá trị / video ngắn, chạy quảng cáo tương tác nhỏ.");
  if (hasSales && sc.leads > 10) { const r = div(sc.customers, sc.leads); if (r != null && r < 0.1) todo.push(`Tỉ lệ chốt ${pc(r)} còn thấp → rà kịch bản sale, tốc độ gọi lại khách.`); }
  if (alerts.length) todo.unshift(`Có ${alerts.length} cảnh báo tài khoản quảng cáo đang mở — xử lý trước (xem đầu tab Quảng cáo).`);
  if (!todo.length) todo.push("Chưa thấy điểm nghẽn rõ ràng — giữ nhịp nội dung & ngân sách, theo dõi tiếp kỳ sau.");
  const tone = (s) => (s == null ? "text-slate-400" : s >= 62 ? "text-emerald-600" : s >= 45 ? "text-sky-600" : "text-rose-600");
  const ring = (s) => (s == null ? "#cbd5e1" : s >= 62 ? "#10b981" : s >= 45 ? "#0ea5e9" : "#f43f5e");
  return (
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 border-b border-slate-100 p-4">
        {overall != null && <div className="relative grid h-20 w-20 shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(${ring(overall)} ${overall * 3.6}deg, var(--color-slate-100) 0)` }}>
          <div className="grid h-16 w-16 place-items-center rounded-full bg-white"><span className={`text-2xl font-extrabold ${tone(overall)}`}>{overall}</span></div>
        </div>}
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] font-extrabold text-slate-900">Đánh giá tổng thể thương hiệu</h3>
          {overall != null && <div className="hidden text-[12px] text-slate-500 sm:block">Điểm 0–100 theo mức tăng trưởng so với kỳ trước · 50 = giữ nguyên · trên 60 = đang tăng tốt · chỉ số quá nhỏ không tính</div>}
          <div className="mt-1 text-[13px] font-bold text-slate-700">{noScore ? "Hôm nay chưa hết ngày nên chưa chấm điểm. Chọn Hôm qua hoặc 7 ngày để xem so sánh." : overall == null ? "Chưa đủ số kỳ trước để so sánh." : overall >= 62 ? "Thương hiệu đang tăng trưởng tốt so với kỳ trước." : overall >= 45 ? "Thương hiệu ổn định, có mảng cần cải thiện." : isClient ? "Một số mảng đang chững / giảm so với kỳ trước." : "Thương hiệu đang chững / giảm — cần xử lý các điểm bên dưới."}</div>
        </div>
      </div>
      {/* Điện thoại: 6 mảng xếp 2 cột chỉ tên + điểm (trước 1 cột đủ chỉ số dài ~900px), bấm 1 mảng mới mở chỉ số; máy tính / bản in hiện đủ */}
      <div className="grid grid-flow-row-dense grid-cols-2 gap-px bg-slate-100 sm:[grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))]">
        {pillars.map((x, i) => { const on = open === x.k, odd = (pillars.length + (open ? 1 : 0)) % 2 === 1, lastOff = i === (pillars[pillars.length - 1].k === open ? pillars.length - 2 : pillars.length - 1); return (
          <div key={x.k} className={`bg-white ${on || (odd && lastOff) ? "col-span-2 sm:col-span-1" : ""}`}>
            <button onClick={() => setOpen(on ? null : x.k)} aria-expanded={on} className="block w-full p-3 text-left sm:pointer-events-none sm:p-3.5 sm:pb-0">
              <div className="mb-2 flex items-center gap-2"><x.I size={15} className="shrink-0 text-indigo-500" /><span title={x.l} className="min-w-0 truncate text-[13px] font-extrabold leading-tight text-slate-800 sm:whitespace-normal"><span className="sm:hidden">{SHORT[x.k] || x.l}</span><span className="hidden sm:inline">{x.l}</span></span><span className={`ml-auto shrink-0 text-lg font-extrabold tabular-nums ${tone(x.s)}`}>{x.s ?? "—"}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${x.s || 0}%`, background: ring(x.s) }} /></div>
            </button>
            <div className={`space-y-1 px-3 pb-3 sm:block sm:px-3.5 sm:pb-3.5 sm:pt-2 ${on ? "block" : "hidden"}`}>{x.m.map(([l, v, d, mode]) => <div key={l} className="flex items-baseline justify-between gap-2 text-[12px]"><span className="truncate text-slate-500">{l}</span><span className="flex shrink-0 items-baseline gap-1.5"><b className="tabular-nums text-slate-800">{v}</b><Delta x={noScore ? null : d ?? null} lower={mode === "lower"} flat={mode === "flat"} /></span></div>)}</div>
          </div>); })}
      </div>
      <div className="px-4 pt-2 text-xs text-slate-400 sm:hidden">Bấm 1 mảng để xem chỉ số.</div>
      {!noScore && <div className="grid gap-4 p-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr))]">
        <div><div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-emerald-600"><CheckCircle2 size={14} />Điểm mạnh</div>
          {good.length ? good.map((t) => <div key={t} className="mb-1 text-[13px] text-slate-700">• {t}</div>) : <div className="text-[13px] text-slate-400">{overall == null ? "Chưa đủ số để so sánh." : "Chưa có mảng tăng nổi bật trong kỳ."}</div>}</div>
        <div><div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-rose-600"><AlertTriangle size={14} />Cần chú ý</div>
          {bad.length ? bad.map((t) => <div key={t} className="mb-1 text-[13px] text-slate-700">• {t}</div>) : <div className="text-[13px] text-slate-400">{overall == null ? "Chưa đủ số để so sánh." : "Không có mảng giảm mạnh."}</div>}</div>
        {!isClient && <div><div className="mb-1.5 flex items-center gap-1.5 text-[12px] font-extrabold uppercase tracking-wide text-indigo-600"><Lightbulb size={14} />Việc nên làm</div>
          {todo.slice(0, 6).map((t) => <div key={t} className="mb-1 text-[13px] text-slate-700">• {t}</div>)}</div>}
      </div>}
    </section>
  );
}
