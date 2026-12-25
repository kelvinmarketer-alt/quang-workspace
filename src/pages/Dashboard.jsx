// Tổng quan dạng ô (bento) — 31/10, sếp duyệt bản demo "QWS Bento": gọn 1 màn hình, việc hôm nay lên đầu,
// cột phải = lịch tuần (âm lịch) + sắp tới + thông báo, lưới Sức khoẻ thương hiệu (từ Trung tâm báo cáo).
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
// Biểu đồ doanh thu tải sau (thư viện biểu đồ ~100KB nén) — Tổng quan hiện số ngay, biểu đồ hiện tiếp (01/11)
const RevenueChart = lazy(() => import("../components/RevenueChart.jsx"));
import HealthStripGhost, { hsRemembered } from "../components/health/HealthStripGhost.jsx";
const HealthStrip = lazy(() => import("../components/health/HealthStrip.jsx")); // 20/11: dải Sức khoẻ (chỉ chủ, đã nhập chỉ số mới hiện)
import { Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase.js";
import { ArrowUpRight, ChevronDown, HandCoins, ListChecks, CalendarDays, Activity, Coins, Loader2, SlidersHorizontal, Info } from "lucide-react";
import { Badge, formatVND, formatShort } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { useOwnerUi } from "../lib/ownerUi.js";
import { tasksOn } from "../lib/features.js";
import { projectsMonthly, projectYears, customerProjectSummary, totalDebt, debtToDate, allInstallments, recentReceipts, groupReceivables } from "../lib/selectors.js";
import { MONTHS_VI, fmtDateVI, gioNgay, todayISO, dueText } from "../lib/format.js";
import { generateCalendarEvents } from "../lib/events.js";
import { lunarInfo } from "../lib/lunar.js";
import { useVisibleRefresh } from "../lib/visibleRefresh.js";
import { useReportData, buildBrandRows, missingMeasure, adsSpendSummary, staleAt, atText, reportStatus, peekAlerts, rememberAlerts, alertsFresh, alertsAt } from "../lib/reports.js";
import { vnToday } from "../lib/vnTime.js";
import { peekBankSnap } from "../lib/bank.js";
import { rawToName, renameAlert, withAdsNames } from "../lib/adsNames.js";
import { alertAt, alertText, endedNote, isStopped, moneyAlerts, topPerAccount, moneyNote } from "../lib/adsAlerts.js";
import { EndedTag } from "../components/EndedTag.jsx";
import { missingInstallments, monthBook } from "../lib/tpbank.js";
import { MeasureList } from "../components/MeasureAlerts.jsx";
import TodayPanel, { useToday } from "../components/today/TodayPanel.jsx";
import { BrandAvatar } from "../components/ReportKit.jsx";
import YearProgress from "../components/YearProgress.jsx";
import DashLayoutDialog from "../components/DashLayoutDialog.jsx";
import { DEFAULT_ORDER, PHONE_FIRST, normalizeLayout, isDefaultOrder, visibleBlocks, layoutFor, layoutPatch, withDefaults, LAYOUT_V } from "../lib/dashLayout.js";
import { yearProgress, yearRevenueToDate } from "../lib/yearProgress.js";

const KLBL = { ads: "Quảng cáo", web: "Website", fp: "Fanpage", seo: "SEO" };
const TLBL = { g: "tốt", w: "theo dõi", b: "cần xử lý", n: "không chạy kênh này" };
const DOT = { g: "bg-emerald-500", w: "bg-amber-400", b: "bg-rose-500", n: "bg-slate-200" };
const DOW = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const TYPE_BADGE = { holiday: ["sky", "Lễ DL"], "lunar-holiday": ["amber", "Lễ ÂL"], "lunar-phase": ["indigo", "Âm lịch"], family: ["rose", "Gia đình"], task: ["emerald", "Việc"] };
const pctOf = (c, p) => (p ? ((c - p) / Math.abs(p)) * 100 : null);

function Spark({ data, color = "#6366f1" }) {
  const v = data.filter((x) => x != null);
  if (v.length < 2) return <div className="h-8" />;
  const W = 120, H = 32, mn = Math.min(...v), mx = Math.max(...v);
  const p = v.map((y, i) => [(i * W) / (v.length - 1), H - 3 - ((y - mn) / (mx - mn || 1)) * (H - 8)]);
  const d = "M" + p.map((q) => q.map((n) => n.toFixed(1)).join(",")).join("L");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-8 w-full" aria-hidden>
      <path d={`${d}L${W},${H}L0,${H}Z`} fill={color} fillOpacity=".12" />
      <path d={d} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      <circle cx={p.at(-1)[0] - 2} cy={p.at(-1)[1]} r="2.5" fill={color} />
    </svg>
  );
}

function Kpi({ label, value, delta, deltaGood = true, sub, spark, color, bar, note }) {
  const up = delta != null && delta >= 0, good = delta == null ? null : up === deltaGood;
  return (
    <div className="card flex min-w-0 flex-col gap-1 p-4 lg:col-span-2">
      <div className="text-[11px] font-bold uppercase leading-tight text-slate-400 sm:tracking-wide">{label}</div>
      <div className="truncate text-xl font-extrabold tabular-nums text-slate-900 xl:text-2xl" title={typeof value === "number" ? formatVND(value) : undefined}>{typeof value === "number" ? formatShort(value) : value}</div>
      <div className={`truncate text-[12px] font-bold ${good == null ? "text-slate-400" : good ? "text-emerald-600" : "text-rose-500"}`}>{delta != null ? `${up ? "▲" : "▼"} ${Math.abs(Math.round(delta))}% ` : ""}<span className="font-medium text-slate-400">{sub}</span></div>
      {note && <div className="text-[11px] leading-snug text-slate-400">{note}</div>}
      {spark && <Spark data={spark} color={color} />}
      {bar && <div className="relative mt-2 h-1.5 rounded-full bg-slate-100" role="img" aria-label={`Đạt ${Math.round(bar.pct)}% mục tiêu, năm đã qua ${Math.round(bar.mark)}%`} title={`Năm đã qua ${Math.round(bar.mark)}%`}>
        <i className={`block h-full rounded-full ${bar.pct >= bar.mark ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${Math.min(100, Math.max(0, bar.pct))}%` }} />
        <i className="absolute -top-1 h-3.5 w-0.5 rounded bg-slate-400" style={{ left: `${Math.min(100, Math.max(0, bar.mark))}%` }} />
      </div>}
    </div>
  );
}

const badN = (r) => ["ads", "web", "fp", "seo"].filter((k) => r.cells[k].t === "b").length; // số kênh dưới chỉ tiêu
const NONE = []; // 03/12: tài khoản phụ có thể thiếu khoá dữ liệu (máy chủ lọc) → mảng rỗng cố định, không sập, không phá useMemo
const NOSET = {};
export default function Dashboard() {
  const { tasks = NONE, family = NONE, projects = NONE, customerList = NONE, isOwner, ownerId, perms = NONE, settings = NOSET, members = NONE, myEmail = "", setSettings, setToast } = useData();
  const { ownerUi } = useOwnerUi(); // giữ chỗ giao diện lúc chủ app chưa xác định (xem lib/ownerUi.js)
  const myName = members.find((m) => (m.email || "").toLowerCase() === (myEmail || "").toLowerCase())?.name;
  const nav = useNavigate();
  const can = (f) => perms.includes(f);
  const T = useToday();
  const [more, setMore] = useState(false);
  const [phoneMore, setPhoneMore] = useState(false);
  const [phoneRest, setPhoneRest] = useState(false);
  const [legend, setLegend] = useState(false); // 11/12: chú thích 4 vạch gập sau nút ⓘ (sếp: "ít chữ")
  const today = todayISO(), now = new Date(), curY = now.getFullYear(), curM = now.getMonth() + 1;
  const years = useMemo(() => { const ys = projectYears(projects); return ys.length ? ys : [curY]; }, [projects, curY]);
  // 01/11: mặc định NĂM NAY (trước lấy năm mới nhất có đợt → có đợt ghi trước sang năm sau là mở năm trống)
  const [year, setYear] = useState(() => (years.includes(curY) ? curY : years[0]));
  useEffect(() => { if (!years.includes(year)) setYear(years.includes(curY) ? curY : years[0]); }, [years]); // eslint-disable-line react-hooks/exhaustive-deps
  const monthly = useMemo(() => projectsMonthly(projects, year), [projects, year]);
  const lastYear = useMemo(() => projectsMonthly(projects, year - 1), [projects, year]);
  const upto = year === curY ? curM : 12; // không vẽ / không cộng tháng chưa tới
  const shown = monthly.filter((m) => m.month <= upto);
  const tot = shown.reduce((a, m) => ({ rev: a.rev + m.revenue, gp: a.gp + m.grossProfit }), { rev: 0, gp: 0 });
  const prevTot = lastYear.filter((m) => m.month <= upto).reduce((a, m) => ({ rev: a.rev + m.revenue, gp: a.gp + m.grossProfit }), { rev: 0, gp: 0 });
  // 13/11: 1 đường Thu nhập. 09/12: tháng đang chạy vẽ nét đứt riêng (key "dang") — trước tụt về 0 trông như sập thu nhập
  const chartData = shown.map((m, i) => { const run = year === curY && m.month === curM, nextRun = year === curY && shown[i + 1]?.month === curM;
    return { name: MONTHS_VI[m.month - 1], ln: run ? null : m.grossProfit, dang: run || nextRun ? m.grossProfit : null }; });
  // Công nợ = đợt tới hạn (khớp ô "Cần thu" + Kế toán); đợt ghi ngày tương lai hiện riêng
  const debt = debtToDate(projects, today), notDue = totalDebt(projects) - debt;

  // Trung tâm báo cáo (chỉ chủ): sức khoẻ từng thương hiệu + chi quảng cáo 30 ngày
  const rep = useReportData(30);
  const rows = useMemo(() => (isOwner ? buildBrandRows({ customers: customerList, projects, tasks, data: rep.data, links: settings.reportLinks || {}, reportLog: settings.reportLog || {} }) : []),
    [isOwner, customerList, projects, tasks, rep.data, settings.reportLinks, settings.reportLog]);
  const health = useMemo(() => rows.filter((r) => r.jobs.length || r.ads.length || r.webs.length || r.pages.length).sort((a, b) => b.score - a.score || b.revenue - a.revenue), [rows]);
  const attention = useMemo(() => health.filter((r) => r.state === "b"), [health]);
  const health5 = useMemo(() => [...health].sort((a, b) => badN(b) - badN(a)).slice(0, 6), [health]);
  const adNames = useMemo(() => rawToName(withAdsNames({ accounts: rep.data?.ads }, customerList)?.accounts), [rep.data, customerList]); // 25/12: cảnh báo ghi tên khách, không ghi tên tài khoản
  const miss = useMemo(() => (isOwner ? missingMeasure(rows, rep.data, settings.measureSkip || {}) : NONE), [isOwner, rows, rep.data, settings.measureSkip]);
  // kênh lỗi → hiện số lần trước kèm giờ; chưa từng có số mới hiện "?" (không bao giờ hiện 0)
  const { spend: adsSpend, prev: adsPrev, error: adsErr, staleAt: adsAt } = adsSpendSummary(rep.data);
  const oldAt = staleAt(rep.data), noNum = !!rep.data?.errors?.length && !oldAt;

  const topCust = useMemo(() => customerList.map((c) => ({ c, v: customerProjectSummary(projects, c.id).revenue })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v).slice(0, 6), [customerList, projects]);
  const vToday = vnToday();
  const recent = useMemo(() => recentReceipts(allInstallments(projects), { today: vToday }), [projects, vToday]); // chỉ tiền đã thu, ngày ≤ hôm nay (giờ VN)
  const upcoming = useMemo(() => {
    const to = new Date(now.getTime() + 30 * 86400000);
    const ev = generateCalendarEvents(now, to, family).filter((e) => e.date >= today);
    const tk = tasks.filter((t) => t.date && t.status !== "done" && t.date >= today).map((t) => ({ date: t.date, title: t.title, type: "task" }));
    return [...ev, ...tk].sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  }, [tasks, family, today]); // eslint-disable-line react-hooks/exhaustive-deps
  // 03/12: âm lịch 7 ngày + hôm nay tính 1 lần mỗi ngày (trước tính lại mỗi lần Tổng quan vẽ lại)
  const week = useMemo(() => { const d = new Date(now); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); return Array.from({ length: 7 }, (_, i) => { const x = new Date(d); x.setDate(d.getDate() + i); return { d: x, l: lunarInfo(x) }; }); }, [today]); // eslint-disable-line react-hooks/exhaustive-deps
  const li = useMemo(() => lunarInfo(new Date()), [today]); // eslint-disable-line react-hooks/exhaustive-deps

  const [adsTodo, adsTodoAt] = useMemo(() => {
    try { const o = JSON.parse(localStorage.getItem("qws_ads_todo") || "null"); if (o && o.u === myEmail && Date.now() - o.at < 86400000 && Array.isArray(o.items)) return [o.items, new Date(o.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })]; } catch { /* bỏ qua */ }
    return [[], ""];
  }, [myEmail]);
  const repUnsent = reportStatus(rows, settings.reportLog || {}).unsent; // cùng cách đếm với Trung tâm báo cáo
  const recvN = T.has("customers") ? T.receivables.length : 0, taskN = T.has("tasks") ? T.dueTasks.length : 0;
  // 22/12: job có tiền ngân hàng về trong tháng mà chưa ghi đợt — đọc bản ngân hàng nhớ trên máy (không gọi mạng ở đây)
  const noInst = useMemo(() => {
    const snap = isOwner ? peekBankSnap(ownerId) : null;
    if (!snap?.txs) return 0;
    const m = vToday.slice(0, 7), skip = settings.noInstallment || {};
    return missingInstallments(monthBook(snap.txs, projects, m), projects, m).filter((x) => !skip[`${x.id}:${m}`]).length;
  }, [isOwner, ownerId, projects, settings.noInstallment, vToday]);
  // 25/12: hết / sắp hết tiền quảng cáo đứng ĐẦU (trước nằm trong "Tuần này → Xem thêm", điện thoại không thấy)
  const feed = useAdsAlerts(isOwner, isOwner ? ownerId : null);
  const money = useMemo(() => (isOwner ? moneyAlerts(feed.alerts, (t) => renameAlert(t, adNames)) : null), [isOwner, feed.alerts, adNames]);
  const urgent = [
    ...(money ? [money.out.length
      ? { k: "money", to: "/quang-cao", tone: money.topup ? "bg-amber-400" : "bg-rose-500", title: `Hết tiền quảng cáo: ${money.out.join(", ")}`, sub: [money.soon.length && `Sắp hết: ${money.soon.join(", ")}`, moneyNote(money)].filter(Boolean).join(" · ") || "Nạp thêm để quảng cáo chạy lại" }
      : { k: "money", to: "/quang-cao", tone: "bg-amber-400", title: `Sắp hết tiền quảng cáo: ${money.soon.join(", ")}`, sub: ["Còn chưa tới 2 ngày chạy", moneyNote(money)].filter(Boolean).join(" · ") }] : []),
    ...(noInst > 0 ? [{ k: "noinst", to: "/quy", tone: "bg-sky-500", title: `${noInst} job có tiền về chưa ghi đợt`, sub: "Mở Thu chi → Tạo đợt" }] : []),
    ...(T.has("tasks") ? T.dueTasks.slice(0, 2).map((t) => ({ k: "t" + t.id, to: "/cong-viec", tone: t.date < today ? "bg-rose-500" : "bg-emerald-500", title: t.title, sub: t.date < today ? `Việc ${dueText(t.date, today)}` : "Việc hôm nay" })) : []),
    ...(T.has("customers") ? groupReceivables(T.receivables).slice(0, 2).map((x) => ({ k: "r" + x.projectId + x.id, to: "/khach-hang", tone: "bg-rose-500", title: `Thu ${x.customerName || "khách lẻ"} · ${formatShort(x.debt)}`, sub: `${x.projectName} · ${x.count > 1 ? `${x.count} đợt · ` : ""}${dueText(x.date, today)}` })) : []),
    // 11/11: việc theo chiến dịch quảng cáo — lấy từ lần mở trang Quảng cáo gần nhất (trong 24 giờ), không tải Meta ở đây
    ...(isOwner ? adsTodo.slice(0, 2).map((x, i) => ({ k: "a" + i, to: "/quang-cao", tone: "bg-sky-500", title: x.t, sub: `${x.s} · số lúc ${adsTodoAt}` })) : []),
    // 10/11: từ ngày 25, còn thương hiệu chưa gửi báo cáo tháng → nhắc 1 dòng
    ...(isOwner && repUnsent > 0 && now.getDate() >= 25 ? [{ k: "rep", to: "/bao-cao", tone: "bg-amber-400", title: `Báo cáo tháng ${now.getMonth() + 1}: còn ${repUnsent} thương hiệu chưa gửi`, sub: "Mở Báo cáo → bấm thương hiệu để soạn & đánh dấu" }] : []),
    ...(isOwner ? attention.slice(0, 2).map((r) => ({ k: "b" + r.id, to: `/bao-cao/${r.id}`, tone: "bg-amber-400", title: `${r.name}: ${["ads", "web", "fp", "seo"].filter((k) => r.cells[k].t === "b").map((k) => ({ ads: "quảng cáo", web: "website", fp: "fanpage", seo: "SEO" })[k]).join(", ") || "nhiều việc trễ"} cần xử lý`, sub: "Mở báo cáo thương hiệu" })) : []),
  ].slice(0, 6);
  // 28/11 (đo CLS lần mở mới trên 4G): số kênh chưa về → giữ sẵn chỗ 2 dòng "thương hiệu cần chú ý" bằng dòng chờ mờ,
  // số về thì thay đúng chỗ đó → trang không bị đẩy xuống (lần mở mới trên điện thoại không có bộ nhớ phiên)
  const repWait = ownerUi && (!isOwner || (!rep.data?.at && !rep.data?.errors?.length) || (feed.alerts == null && !feed.alertErr)); // chờ xác nhận chủ app cũng giữ chỗ
  // 28/11: giữ đúng số dòng lần trước (nhớ trên máy) thay vì cố định 2 → số về không đẩy trang thêm
  const urgKey = `qws_dash_urg_${myEmail}`;
  const urgPrev = (() => { try { const v = parseInt(localStorage.getItem(urgKey), 10); return Number.isFinite(v) ? v : null; } catch { return null; } })();
  // 23/12: chưa xác nhận chủ app thì chỉ hiện dòng chờ (dòng "tiền chưa ghi đợt" đứng trên cùng, về trễ sẽ đẩy cả danh sách).
  // Dòng chờ đánh số theo VỊ TRÍ → dòng thật thế đúng chỗ, dòng chờ còn lại không xê dịch.
  const urgShown = ownerUi && !isOwner ? [] : urgent;
  const holdN = repWait ? Math.max(0, Math.min(6, urgPrev ?? urgShown.length + 2) - urgShown.length) : 0;
  useEffect(() => { if (!repWait && ownerId) { try { localStorage.setItem(urgKey, String(urgent.length)); } catch { /* máy chặn bộ nhớ */ } } }, [repWait, ownerId, urgent.length, urgKey]);
  const coinOk = perms.includes("coinDemo") && !!settings.paperBot;
  const yp = useMemo(() => yearProgress({ revenue: yearRevenueToDate(projects, new Date()), target: Number((settings.yearGoal || {})[curY]) || 0, today: new Date() }), [projects, settings.yearGoal, curY]);

  // 11/11: Tuỳ chỉnh ô nào hiện + thứ tự (chủ lưu trong settings theo email; tài khoản phụ giữ ở trình duyệt này)
  const localKey = `qws_dash_layout_${(myEmail || "").toLowerCase()}`;
  const [localLayout, setLocalLayout] = useState(() => { try { return JSON.parse(localStorage.getItem(localKey) || "null"); } catch { return null; } });
  const [customizing, setCustomizing] = useState(false);
  // 22/12: vẽ theo ownerUi (nhớ từ lần trước trên máy) ngay từ khung đầu — trước vẽ giao diện tài khoản phụ ~0,2 giây rồi mới đổi, cả trang giật.
  // Quyền & số liệu vẫn theo isOwner thật; lúc chờ (ownerWait) chỉ hiện ô giữ chỗ.
  const ownerWait = ownerUi && !isOwner;
  const layout = withDefaults(ownerUi ? layoutFor(settings, myEmail) : normalizeLayout(localLayout));
  const avail = DEFAULT_ORDER.filter((id) => !(id === "coin" && !coinOk) && !(id === "year" && !ownerUi));
  const vis = visibleBlocks(layout, avail);
  const dflt = isDefaultOrder(layout); // thứ tự mặc định → giữ nguyên cách xếp riêng cho máy tính bảng
  const saveLayout = (l0) => {
    const l = { ...l0, v: LAYOUT_V };
    if (isOwner) setSettings?.(layoutPatch(settings, myEmail, l));
    else { setLocalLayout(l); try { localStorage.setItem(localKey, JSON.stringify(l)); } catch { /* bỏ qua */ } }
    setCustomizing(false);
    setToast?.({ text: "Đã lưu bố cục Tổng quan", at: Date.now() });
  };
  const coinOn = vis.includes("coin");
  const mdPair = dflt && vis.includes("week") && vis.includes("health"); // máy tính bảng: Tuần này | Sức khoẻ cạnh nhau
  // Điện thoại: ô thứ PHONE_FIRST+1 trở đi gập vào nút "Xem thêm"
  const cls = (id, md) => `${vis.indexOf(id) >= PHONE_FIRST && !phoneRest ? "max-sm:hidden" : ""} ${dflt ? md : ""}`;

  const BLOCKS = {
    // Việc của hôm nay
    today: (c) => (
      <div key="today" className={`qws-answer card relative overflow-hidden p-4 sm:p-5 md:col-span-2 lg:col-span-8 ${c}`}>
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-indigo-50 via-transparent to-transparent" />
        <div className="relative">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* 11/12 (sếp: "gọn, ít chữ"): bỏ câu tóm tắt — trùng 4 ô số + danh sách việc gấp bên dưới */}
            <h2 className="text-[15px] font-extrabold text-slate-800">Việc của hôm nay</h2>
            <button onClick={() => setMore((v) => !v)} aria-expanded={more} aria-label={more ? "Thu gọn chi tiết hôm nay" : "Xem chi tiết hôm nay"} className="inline-flex items-center gap-1 rounded-full bg-slate-900 px-3 py-1.5 text-[12.5px] font-bold text-white hover:bg-slate-700">{more ? "Thu gọn" : "Chi tiết"} <ChevronDown size={14} className={more ? "rotate-180" : ""} /></button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:gap-2.5">
            {/* 03/12: ô chỉ là liên kết khi có quyền vào trang đích (tài khoản phụ bấm vào trang không được cấp → bị đẩy về trang đầu) */}
            <MiniTile to={can("customers") && "/khach-hang"} icon={HandCoins} label="Cần thu" value={recvN ? formatShort(T.receivableTotal) : "0"} sub={recvN > 1 ? `${recvN} khoản` : ""} tone={recvN ? "text-rose-600" : "text-emerald-600"} />
            {tasksOn(settings, tasks)
              ? <MiniTile to={can("tasks") && "/cong-viec"} icon={ListChecks} label="Việc" value={taskN} sub={T.overdueCount ? `${T.overdueCount} quá hạn` : ""} tone={T.overdueCount ? "text-rose-600" : "text-slate-900"} />
              : <MiniTile to={can("tasks") && "/lich"} icon={CalendarDays} label="Sự kiện" value={T.events.length} sub="7 ngày tới" />}
            {ownerUi
              ? <MiniTile to="/bao-cao" icon={Activity} label="Cần chú ý" value={ownerWait || (rep.loading && !rep.data?.at) ? "…" : noNum ? "?" : `${attention.length}/${health.length}`} sub={ownerWait ? "" : noNum ? "chưa có số" : oldAt ? `lúc ${atText(oldAt)}` : "thương hiệu"} tone={ownerWait ? "text-slate-900" : attention.length ? "text-rose-600" : "text-emerald-600"} />
              : <MiniTile to={can("customers") && "/khach-hang"} icon={Activity} label="Khách hàng" value={customerList.length} />}
          </div>
          {!urgShown.length && !holdN && <div className="mt-3 text-[13px] font-semibold text-emerald-600">Hôm nay không có gì gấp</div>}
          {urgShown.length + holdN > 0 && <div className="mt-3 grid gap-1.5 sm:grid-cols-2">{urgShown.map((u) => (
            <Link key={u.k} to={u.to} className="flex items-center gap-2.5 rounded-xl bg-white/70 px-3 py-2 ring-1 ring-slate-100 hover:ring-indigo-200">
              <span className={`h-2 w-2 shrink-0 rounded-full ${u.tone}`} /><div className="min-w-0"><div className="break-words text-[13px] font-semibold leading-snug text-slate-800">{u.title}</div><div className="break-words text-[11.5px] leading-snug text-slate-400">{u.sub}</div></div>
            </Link>))}{Array.from({ length: holdN }, (_, i) => (
            <div key={"hold" + (urgShown.length + i)} aria-hidden="true" className="flex items-center gap-2.5 rounded-xl bg-white/50 px-3 py-2 ring-1 ring-slate-100">
              <span className="h-2 w-2 shrink-0 rounded-full bg-slate-200" /><div className="min-w-0 flex-1"><div className="h-[19.5px] py-1"><div className="h-full w-2/3 animate-pulse rounded bg-slate-100" /></div><div className="h-[17px] py-1"><div className="h-full w-1/2 animate-pulse rounded bg-slate-100" /></div></div>
            </div>))}</div>}
        </div>
      </div>
    ),
    // Cột phải: lịch tuần + sắp tới + thông báo (máy tính luôn nằm cột phải, cao 3 hàng)
    week: (c) => (
      <div key="week" className={`card p-4 ${mdPair ? "" : "md:col-span-2"} lg:col-span-4 lg:col-start-9 lg:row-span-3 ${c}`}>
        <div className="mb-3 flex items-center justify-between"><h3 className="text-[15px] font-extrabold text-slate-800">Tuần này</h3><Link to="/lich" className="-my-1.5 px-1 py-1.5 text-[12px] font-bold text-indigo-600">Lịch →</Link></div>
        <div className="mb-4 grid grid-cols-7 gap-1 text-center">{week.map(({ d, l }) => { const on = d.toDateString() === now.toDateString(); return (
          <div key={d.toISOString()} className={`rounded-xl py-1.5 ${on ? "bg-slate-900 text-white" : "text-slate-500"}`}>
            <div className="text-[10.5px] font-semibold">{DOW[d.getDay()]}</div>
            <div className={`text-base font-extrabold tabular-nums ${on ? "text-white" : "text-slate-800"}`}>{d.getDate()}</div>
            <div className={`text-[10px] ${l.special ? "font-bold text-amber-500" : on ? "text-slate-300" : "text-slate-400"}`}>{l.day}/{l.month}</div>
          </div>); })}</div>
        <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Sắp tới</div>
        <div className="space-y-1.5">{upcoming.map((e, i) => { const [tone, label] = TYPE_BADGE[e.type] || ["slate", ""]; const d = new Date(e.date + "T00:00:00"); return (
          <div key={i} className={`${i > 1 && !phoneMore ? "hidden sm:flex" : "flex"} items-center gap-2.5 rounded-xl bg-slate-50 px-2.5 py-2`}>
            <div className="w-9 shrink-0 text-center leading-none"><div className="text-[10px] font-bold text-slate-400">{MONTHS_VI[d.getMonth()]}</div><div className="text-[15px] font-extrabold text-slate-700">{d.getDate()}</div></div>
            <div className="min-w-0 flex-1 truncate text-[13px] font-semibold text-slate-800">{e.title}</div>
            {label && <Badge tone={tone}>{label}</Badge>}
          </div>); })}
          {!upcoming.length && <div className="text-[13px] text-slate-400">Không có sự kiện 30 ngày tới.</div>}</div>
        {/* 01/11: điện thoại thu gọn — chỉ 2 sự kiện gần nhất, cảnh báo / thu tiền bấm mới mở (Tổng quan trước dài ~4 màn) */}
        <button type="button" onClick={() => setPhoneMore((v) => !v)} aria-expanded={phoneMore} className="mt-3 flex w-full items-center justify-center gap-1 rounded-xl bg-slate-50 py-2 text-[12.5px] font-bold text-slate-600 sm:hidden">
          {phoneMore ? "Thu gọn" : "Xem thêm"} <ChevronDown size={14} className={`transition ${phoneMore ? "rotate-180" : ""}`} />
        </button>
        <div className={phoneMore ? "" : "hidden sm:block"}><Feed feed={feed} names={adNames} rows={health} recent={recent} isOwner={ownerUi} miss={miss} /></div>
      </div>
    ),
    // 4 số chính — điện thoại 2 ô/hàng; máy tính wrapper "contents" để 4 ô vẫn nằm thẳng trong lưới 12 cột
    kpi: (c) => (
      <div key="kpi" className={`grid grid-cols-2 gap-3 sm:gap-4 md:col-span-2 md:grid-cols-4 lg:contents ${c}`}>
        {/* 13/11: dự án đã thành Lương → doanh thu = LN gộp; gộp thành Thu nhập năm + Thu nhập tháng gần nhất (so tháng trước) */}
        <Kpi label={`Thu nhập ${year === curY ? `T1–T${curM}` : year}`} value={tot.gp} delta={pctOf(tot.gp, prevTot.gp)} sub={prevTot.gp > 0 ? `so ${year - 1}` : `chưa có số ${year - 1}`} spark={shown.filter((m) => !(year === curY && m.month === curM)).map((m) => m.grossProfit)} /* 09/12: bỏ tháng đang chạy khỏi đường nhỏ (trước tụt về 0) */ color="#10b981" />
        {(() => { const last = shown[shown.length - 1], before = shown[shown.length - 2]; const running = year === curY && last?.month === curM; // tháng đang chạy dở → không so % với cả tháng trước (dễ hiểu nhầm là giảm)
          return <Kpi label={last ? `Thu nhập ${MONTHS_VI[last.month - 1]}` : "Thu nhập tháng"} value={last?.grossProfit || 0} delta={before && !running ? pctOf(last.grossProfit, before.grossProfit) : null} sub={before ? (running ? `${MONTHS_VI[before.month - 1]}: ${formatShort(before.grossProfit)}` : `so ${MONTHS_VI[before.month - 1]}`) : ""} color="#6366f1" note="Theo đợt job, kể cả chưa thu" />; })()}
        {/* 09/12: "Công nợ tới hạn" trùng ô "Cần thu" ở Việc hôm nay → chủ đã đặt mục tiêu năm thì ô này là TIẾN ĐỘ NĂM (gộp khối Tiến độ năm) */}
        {ownerUi && yp.hasTarget
          ? <Kpi label={`Tiến độ năm ${curY}`} value={`${Math.round(yp.revenuePct)}%`} sub={`mục tiêu ${formatShort(yp.target)}`} delta={null} bar={{ pct: yp.revenuePct, mark: yp.timePct }} />
          : <Kpi label="Công nợ tới hạn" value={debt} sub={notDue > 0 ? `+ ${formatShort(notDue)} chưa tới hạn` : ""} />}
        {ownerUi
          ? <Kpi label="Quảng cáo 30 ngày" value={adsSpend != null ? adsSpend : adsErr ? "?" : "…"} delta={adsSpend != null ? pctOf(adsSpend, adsPrev) : null} deltaGood={false} sub={adsErr ? (adsAt ? `số lúc ${atText(adsAt)}` : "chưa lấy được số") : "so kỳ trước"} />
          : <Kpi label="Khách hàng" value={String(customerList.length)} />}
      </div>
    ),
    // Sức khoẻ thương hiệu (chủ) / Top khách (tài khoản phụ)
    health: (c) => (
      <div key="health" className={`card p-4 ${mdPair ? "" : "md:col-span-2"} lg:col-span-8 ${c}`}>
        {ownerUi ? <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="flex items-center gap-1.5 text-[15px] font-extrabold text-slate-800">Sức khoẻ thương hiệu{health.length > 6 ? <span className="text-[12px] font-semibold text-slate-400">· 6/{health.length}</span> : null}
            <button type="button" onClick={() => setLegend((v) => !v)} aria-expanded={legend} aria-label="Cách đọc 4 vạch" title="Cách đọc 4 vạch" className="-m-1 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><Info size={14} /></button></h3>
            <Link to="/bao-cao" className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1.5 text-[12.5px] font-bold text-slate-700 hover:bg-slate-200">Trung tâm báo cáo <ArrowUpRight size={14} /></Link></div>
          {/* 03/12: kênh lỗi lấy số → nói rõ + Thử lại ngay tại đây (trước chỉ có chữ "?" ở ô Cần chú ý) */}
          {rep.data?.errors?.length > 0 && !rep.loading && <div role="alert" className="mb-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12.5px] text-amber-800"><span className="min-w-0 flex-1">Chưa lấy được số mới: {rep.data.errors.map((e) => String(e).split(":")[0]).join(", ")}{oldAt ? ` — đang hiện số lúc ${atText(oldAt)}.` : " — kênh lỗi đang để xám, đừng đọc là “tốt”."}</span><button type="button" onClick={rep.reload} className="shrink-0 rounded-lg px-2 py-1 font-bold text-indigo-600 hover:bg-white">Thử lại</button></div>}
          <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 ${health5.length === 5 ? "xl:grid-cols-5" : ""} max-sm:[&>button:last-child:nth-child(odd)]:col-span-2 md:max-lg:[&>button:last-child:nth-child(odd)]:col-span-2`}>{health5.map((r) => (
            <button key={r.id} onClick={() => nav(`/bao-cao/${r.id}`)} className="grid gap-2 rounded-2xl bg-slate-50 p-2.5 text-left ring-1 ring-transparent hover:ring-indigo-200">
              <span className="flex min-w-0 items-center gap-2"><BrandAvatar r={r} size={24} /><span className="min-w-0 break-words text-[13px] font-bold leading-tight text-slate-800">{r.name}</span></span>
              <span className="flex gap-1">{["ads", "web", "fp", "seo"].map((k) => { const lb = `${KLBL[k]}: ${rep.loading && !rep.data?.at ? "đang tải" : TLBL[r.cells[k].t] || "không chạy"}${r.cells[k].v ? ` · ${r.cells[k].v}` : ""}`; return <i key={k} title={lb} aria-label={lb} role="img" className={`bar-x h-1.5 flex-1 rounded-full ${rep.loading && !rep.data?.at ? "animate-pulse bg-slate-200" : DOT[r.cells[k].t]}`} />; })}</span>
              {/* 01/11: chữ thay màu — ai khó phân biệt xanh / đỏ vẫn đọc được kênh nào đang dưới chỉ tiêu */}
              {!(rep.loading && !rep.data?.at) && (() => { const bad = ["ads", "web", "fp", "seo"].filter((k) => r.cells[k].t === "b").map((k) => KLBL[k]); return bad.length ? <span className="text-[11px] font-semibold leading-snug text-rose-600">Cần xử lý: {bad.join(", ")}</span> : null; })()}
            </button>))}
            {/* 22/12: chưa có số → 5 ô chờ đúng chiều cao ô thật, số về không đẩy phần dưới */}
            {!health.length && (ownerWait || rep.loading
              ? <><span className="sr-only">Đang lấy số các kênh…</span>{Array.from({ length: 6 }, (_, i) => <div key={i} aria-hidden="true" className="h-[68px] animate-pulse rounded-2xl bg-slate-50" />)}</>
              : <div className="col-span-full text-[13px] text-slate-400">Chưa có thương hiệu đang chạy.</div>)}</div>
          {legend && <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-400"><span>4 vạch = Quảng cáo · Website · Fanpage · SEO</span><span><i className="mr-1 inline-block h-1.5 w-2.5 rounded-full bg-emerald-500" />tốt</span><span><i className="mr-1 inline-block h-1.5 w-2.5 rounded-full bg-amber-400" />theo dõi</span><span><i className="mr-1 inline-block h-1.5 w-2.5 rounded-full bg-rose-500" />cần xử lý</span><span><i className="mr-1 inline-block h-1.5 w-2.5 rounded-full bg-slate-200" />không chạy kênh này</span><span>· xếp kênh xấu nhất trước</span></div>}
        </> : <>
          <h3 className="mb-3 text-[15px] font-extrabold text-slate-800">Top khách hàng</h3>
          <div className="space-y-2">{topCust.map(({ c: cu, v }) => (
            <div key={cu.id} className="flex items-center gap-2.5"><span className="w-32 shrink-0 truncate text-[13px] font-semibold text-slate-700">{cu.name}</span>
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><i className="block h-full rounded-full bg-indigo-500" style={{ width: `${(v / topCust[0].v) * 100}%` }} /></div>
              <b className="w-16 shrink-0 text-right text-[12.5px] tabular-nums text-slate-700">{formatShort(v)}</b></div>))}
            {!topCust.length && <div className="text-[13px] text-slate-400">Chưa có khách nào có thu nhập.</div>}</div>
        </>}
      </div>
    ),
    year: (c) => <div key="year" className={`min-w-0 md:col-span-2 lg:col-span-12 ${c}`}><YearProgress /></div>,
    chart: (c) => (
      <div key="chart" className={`card p-4 md:col-span-2 ${coinOn ? "lg:col-span-5" : "lg:col-span-8"} ${c}`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-[15px] font-extrabold text-slate-800">Thu nhập theo tháng {year}</h3>
          <div className="flex gap-1">{years.slice(0, 3).map((y) => <button key={y} onClick={() => setYear(y)} className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${y === year ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100"}`}>{y}</button>)}</div></div>
        <div className="h-56"><Suspense fallback={<div className="h-full animate-pulse rounded-xl bg-slate-50" />}><RevenueChart data={chartData} /></Suspense></div>
        {year === curY && <div className="text-[11px] text-slate-400">Nét đứt = tháng {curM} đang chạy, chưa chốt{curM < 12 ? " · tháng chưa tới không vẽ" : ""}.</div>}
      </div>
    ),
    coin: (c) => <CoinTile key="coin" session={settings.paperBot} className={c} />,
    receipts: (c) => (
      <div key="receipts" className={`card p-4 ${coinOn ? "" : "md:col-span-2"} lg:col-span-4 ${c}`}>
        <div className="mb-2 flex items-center justify-between"><h3 className="text-[15px] font-extrabold text-slate-800">Phiếu thu gần đây</h3><Link className="text-[12px] font-bold text-indigo-600" to="/ke-toan">Tất cả →</Link></div>
        <div className="space-y-1.5">{recent.map((x) => (
          <div key={x.key} className="flex items-center gap-2.5 rounded-xl bg-slate-50 px-2.5 py-2">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-indigo-50 text-[11px] font-bold text-indigo-600">{(x.customerName || "?").slice(0, 2).toUpperCase()}</div>
            <div className="min-w-0 flex-1"><div className="break-words text-[13px] font-semibold leading-snug text-slate-800">{x.projectName}{x.label ? ` · ${x.label}` : ""}</div><div className="break-words text-[11px] leading-snug text-slate-400">{x.customerName} · đã thu {fmtDateVI(x.date)}</div></div>
            <b className="shrink-0 text-[13px] tabular-nums text-slate-800">{formatShort(x.amount)}</b>
          </div>))}
          {!recent.length && <div className="text-[13px] text-slate-400">Chưa có phiếu thu.</div>}</div>
      </div>
    ),
  };
  // Máy tính bảng (md) khi giữ thứ tự mặc định: câu trả lời + 4 số trải ngang, rồi lịch tuần | sức khoẻ thương hiệu
  const MD_ORDER = { today: "md:order-1 lg:order-none", kpi: "md:order-2 lg:order-none", week: "md:order-3 lg:order-none", health: "md:order-4 lg:order-none" };
  const mdOf = (id) => MD_ORDER[id] || "md:order-5 lg:order-none";

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3 gap-y-0.5">
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">{ownerUi ? "Chào anh Quang" : `Chào ${myName || "bạn"}`}</h1>
          <span className="text-[13px] font-medium text-slate-500"><span className="whitespace-nowrap">{fmtDateVI(now)}</span><span className="max-sm:hidden"> · </span><br className="sm:hidden" />âm lịch {li.label}{li.special ? ` · ${li.special}` : ""} · {li.canChiYear}</span>
        </div>
        <button type="button" onClick={() => setCustomizing(true)} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12.5px] font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50" title="Chọn ô hiện và thứ tự"><SlidersHorizontal size={14} /> Tuỳ chỉnh</button>
      </div>

      {ownerUi && <Suspense fallback={hsRemembered() ? <HealthStripGhost /> : null}><HealthStrip /></Suspense>}

      {/* 11/11: một lưới chung — ô xếp theo thứ tự đã tuỳ chỉnh; "dense" để ô sau lấp chỗ trống cạnh cột Tuần này */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-flow-row-dense lg:grid-cols-12">
        {vis.flatMap((id, i) => [
          BLOCKS[id](cls(id, mdOf(id))),
          id === "today" && more ? <div key="today-more" className={`min-w-0 md:col-span-2 lg:col-span-12 ${dflt ? mdOf("today") : ""}`}><TodayPanel /></div> : null,
          // 10/11: điện thoại — ô sau ô thứ 4 gập lại (trang dài hơn 3 màn hình); máy tính giữ nguyên
          i === PHONE_FIRST - 1 && vis.length > PHONE_FIRST ? (
            <button key="phone-rest" type="button" onClick={() => setPhoneRest((o) => !o)} aria-expanded={phoneRest} className={`flex w-full items-center justify-center gap-1.5 rounded-2xl bg-white px-3 py-3 text-[13px] font-bold text-slate-600 ring-1 ring-slate-100 sm:hidden ${phoneRest ? "order-last" : ""}`}>
              <span className="min-w-0 leading-snug">{phoneRest ? "Thu gọn" : "Xem thêm mục khác"}</span> <ChevronDown size={14} className={`shrink-0 transition ${phoneRest ? "rotate-180" : ""}`} />
            </button>
          ) : null,
        ])}
        {!vis.length && <div className="card col-span-full p-6 text-center text-[13px] text-slate-500">Đang ẩn hết các ô. <button onClick={() => setCustomizing(true)} className="font-bold text-indigo-600">Bấm Tuỳ chỉnh để bật lại</button></div>}
      </div>

      {customizing && <DashLayoutDialog layout={layout} avail={avail} labels={ownerUi ? {} : { health: { label: "Top khách hàng", hint: "Khách có doanh thu cao nhất" } }} onSave={saveLayout} onClose={() => setCustomizing(false)} />}
    </div>
  );
}

function MiniTile({ to, icon: Icon, label, value, sub, tone = "text-slate-900" }) {
  const body = <>
    <span className="flex items-center gap-1.5 whitespace-nowrap text-[11px] font-bold uppercase tracking-wide text-slate-400"><Icon size={13} className="shrink-0 max-sm:hidden" />{label}</span>
    <span className={`text-xl font-extrabold tabular-nums ${tone}`}>{value}</span>
    {/* 22/12: luôn chừa dòng phụ — số về trễ thì dòng này hiện thêm làm cả khối bên dưới nhảy 20px */}
    <span className="truncate text-[11.5px] text-slate-400">{sub || "\u00a0"}</span>
  </>;
  // to = false → không có quyền vào trang đích: hiện số, không bấm được
  if (!to) return <div className="grid min-w-0 gap-0.5 rounded-2xl bg-white p-2.5 ring-1 ring-slate-100 sm:p-3">{body}</div>;
  return <Link to={to} className="grid min-w-0 gap-0.5 rounded-2xl bg-white p-2.5 sm:p-3 ring-1 ring-slate-100 transition hover:-translate-y-0.5 hover:ring-indigo-200">{body}</Link>;
}

// Thông báo: Cảnh báo (quảng cáo 48 giờ + kênh đi xuống) · Thu tiền gần đây
// Danh sách cảnh báo lần tải gần nhất nhớ trong tab theo TÀI KHOẢN (lib/reports.js) — mở lại Tổng quan hiện ngay, tải lỗi vẫn còn danh sách cũ
function useAdsAlerts(isOwner, uid) {
  const [alerts, setAlerts] = useState(() => peekAlerts(uid));
  const [alertErr, setAlertErr] = useState(false), [tries, setTries] = useState(0);
  useEffect(() => {
    if (!isOwner || !uid) return undefined;
    let on = true;
    setAlertErr(false);
    setAlerts(peekAlerts(uid)); // 03/12: đổi tài khoản → không giữ danh sách của người trước
    if (!tries && alertsFresh(uid)) return undefined; // 12/12: vừa tải < 1 phút → dùng luôn, không gọi máy chủ
    // 02/12: tải lỗi → báo lỗi + nút Thử lại (trước lỗi bị nuốt thành "Không có cảnh báo")
    supabase.functions.invoke("qws-meta-ads", { body: { mode: "alerts_list" } })
      .then(({ data, error }) => { if (error || data?.error) throw new Error(error?.message || data.error); return data?.alerts || []; })
      .then((list) => { if (on) { rememberAlerts(uid, list); setAlerts(list); } })
      .catch(() => { if (on) setAlertErr(true); });
    return () => { on = false; };
  }, [isOwner, uid, tries]);
  // 25/12: để trang mở lâu → máy chủ soát lượt mới (mỗi 15 phút) thì lấy lại, chỉ khi đang xem
  useVisibleRefresh(() => { if (!alertsFresh(uid)) setTries((n) => n + 1); }, 5 * 60000, isOwner && !!uid, () => alertsAt(uid));
  return { alerts, alertErr, setTries };
}
function Feed({ feed, names, rows, recent, isOwner, miss = [] }) {
  const [pick, setTab] = useState(null), tab = pick || (isOwner ? "warn" : "money");
  const { alerts, alertErr, setTries } = feed;
  const down = rows.flatMap((r) => [["web", "Website"], ["fp", "Fanpage"], ["ads", "Quảng cáo"]].filter(([k]) => r.cells[k].t === "b").map(([k, l]) => ({ key: r.id + k, id: r.id, text: `${r.name}: ${l} ${r.cells[k].why || r.cells[k].v || ""}` }))); // 25/12: ghi đúng lý do — trước "814 tin (31%)" là % của tiếp cận, mất cả dấu
  // 25/12: quảng cáo đang ngừng (hết tiền, bị khoá) → đỏ, đứng đầu; lỗi đã hết → chữ xám kèm nhãn
  const top = topPerAccount(alerts), stopped = top.filter((x) => isStopped(x)).slice(0, 4), others = top.filter((x) => !isStopped(x)).slice(0, 4 - stopped.length);
  const line = (x) => { const red = isStopped(x), end = endedNote(x, alerts); return <Link key={x.key} to="/quang-cao" className={`flex gap-2 rounded-xl px-2.5 py-2 text-[12.5px] ${red ? "bg-rose-50/60" : "bg-slate-50"} ${end ? "text-slate-400" : "text-slate-700"}`}><span className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${red ? "bg-rose-500" : end ? "bg-slate-300" : "bg-amber-400"}`} /><span className="min-w-0"><span className="line-clamp-2"><EndedTag t={end} />{alertText(renameAlert(x.text, names), end)}</span><span className="text-[11px] text-slate-400">{gioNgay(alertAt(x))}</span></span></Link>; };
  const tabs = [...(isOwner ? [["warn", "Cảnh báo"]] : []), ["money", "Thu tiền"]];
  return (
    <div className="mt-4">
      <div className="mb-2 flex gap-4 border-b border-slate-100">{tabs.map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`-mb-px border-b-2 pb-1.5 text-[12.5px] font-bold ${tab === k ? "border-indigo-500 text-slate-900" : "border-transparent text-slate-400"}`}>{l}</button>)}</div>
      {tab === "warn" ? (
        <div className="space-y-1.5">
          {stopped.map(line)}
          {miss.length > 0 && <MeasureList items={miss} max={2} compact />}
          {down.slice(0, 3).map((x) => <Link key={x.key} to={`/bao-cao/${x.id}`} className="flex gap-2 rounded-xl bg-rose-50/60 px-2.5 py-2 text-[12.5px] text-slate-700"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-rose-500" />{x.text}</Link>)}
          {alertErr && <div role="alert" className="flex items-center gap-2 rounded-xl bg-amber-50 px-2.5 py-2 text-[12.5px] text-amber-800"><span className="min-w-0 flex-1">{alerts ? "Không tải được cảnh báo mới (đang hiện lần trước)" : "Không tải được cảnh báo"}</span><button type="button" onClick={() => setTries((n) => n + 1)} className="shrink-0 font-bold text-indigo-600 hover:underline">Thử lại</button></div>}
          {alerts == null ? (alertErr ? null : <div className="flex items-center gap-2 py-2 text-[12px] text-slate-400"><Loader2 size={13} className="animate-spin" /> Đang tải cảnh báo…</div>)
            : others.map(line)}
          {alerts && !alertErr && !alerts.length && !down.length && !miss.length && <div className="py-2 text-[12.5px] text-emerald-600">Không có cảnh báo 48 giờ qua.</div>}
        </div>
      ) : (
        <div className="space-y-1.5">{recent.slice(0, 4).map((x) => <div key={x.key} className="flex items-center gap-2 rounded-xl bg-slate-50 px-2.5 py-2 text-[12.5px]"><span className="min-w-0 flex-1 break-words leading-snug text-slate-700">{x.customerName} · {x.projectName}</span><b className="tabular-nums">{formatShort(x.amount)}</b></div>)}
          {!recent.length && <div className="py-2 text-[12.5px] text-slate-400">Chưa có khoản đã thu.</div>}</div>
      )}
    </div>
  );
}

// Ô Coin: kết quả Demo (tính ngầm, nhớ 5 phút) — chỉ khi có quyền xem Demo và đang có phiên
function CoinTile({ session, className = "" }) {
  const [fin, setFin] = useState(null);
  // 14/11: mở app chậm trên điện thoại vì ô này chạy lại CẢ phiên Demo ngay lúc mở (phiên từ 10/08, 18 mã, nến M15).
  // Giờ: hiện kết quả lần trước ngay; chỉ tính lại khi chưa có bản lưu, hoặc bản lưu > 30 phút trên máy tính (lúc rảnh, sau 8 giây).
  useEffect(() => {
    let on = true, t = null;
    import("../lib/coinShared.js").then(async (m) => {
      const c = await m.demoFromCache(session);
      if (!on) return;
      if (c) setFin(c.fin);
      if (c && (m.isPhone() || Date.now() - c.at < 30 * 60000)) return;
      t = setTimeout(() => {
        const go = () => m.demoResult(session).then((f) => on && setFin(f)).catch(() => {});
        if (window.requestIdleCallback) window.requestIdleCallback(go, { timeout: 5000 }); else go();
      }, c ? 8000 : 2500);
    }).catch(() => {});
    return () => { on = false; clearTimeout(t); };
  }, [session]);
  const P = fin?.portfolio, cap = session?.cfg?.capital || 1000;
  const curve = P?.curve?.map((x) => x.eq) || [];
  const step = Math.max(1, Math.floor(curve.length / 40));
  return (
    <Link to="/coin" className={`card flex flex-col gap-1 p-4 transition hover:-translate-y-0.5 lg:col-span-3 ${className}`}>
      <div className="flex items-center justify-between"><h3 className="flex items-center gap-1.5 text-[15px] font-extrabold text-slate-800"><Coins size={15} className="text-amber-500" /> Đầu tư Coin</h3><Badge tone="emerald">Demo</Badge></div>
      {!P ? <div className="flex items-center gap-2 py-6 text-[12.5px] text-slate-400"><Loader2 size={14} className="animate-spin" /> Đang tính Demo…</div> : <>
        <div className={`text-2xl font-extrabold tabular-nums ${P.equity >= cap ? "text-emerald-600" : "text-rose-600"}`}>{P.equity >= cap ? "+" : ""}{(((P.equity - cap) / cap) * 100).toFixed(1).replace(".", ",")}%</div>
        <div className="text-[12px] text-slate-400">{Math.round(P.equity).toLocaleString("vi-VN")}$ · sụt vốn lớn nhất {Math.round(P.maxDD)}%</div>
        <Spark data={curve.filter((_, i) => i % step === 0 || i === curve.length - 1)} color="#10b981" />
      </>}
    </Link>
  );
}
