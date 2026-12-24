import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { Globe, RefreshCw, ArrowLeft, Sparkles, Loader2, AlertTriangle, TrendingUp, TrendingDown, EyeOff, Eye, ExternalLink, Lightbulb, Search, MousePointerClick, Users, Target, Info, Download } from "lucide-react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Card, Badge, DateField } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { dropReportCache } from "../lib/reports.js";
import { dropChannelCache } from "../lib/channelCache.js";
import { buildSites, loadSiteDetail, rangesOf, pctChange, expectedCtr, freshText, lagDays, latestOf, lastDataDate } from "../lib/webData.js";
import { listGoogleProps } from "../lib/google.js";
import { seenGet, seenSet, seenLabel } from "../lib/lastSeen.js";
import { cached, clearWebCache, dropWebCache, hasErrors, useSiteSums } from "../lib/webSums.js";
import { useVisibleRefresh } from "../lib/visibleRefresh.js";
import { Star, Bot, CalendarClock } from "lucide-react";
import { aiWebAnalysis } from "../lib/ai.js";
import { downloadCSV, gioNgay } from "../lib/format.js";
import InfoTip from "../components/InfoTip.jsx";
import { ask } from "../components/ConfirmDialog.jsx";
import { AnswerCard, Leaderboard, SideDrawer, ViewToggle, loadView, saveView } from "../components/ReportKit.jsx";

// ---------- định dạng ----------
export const int = (v) => (v == null ? "—" : Math.round(v).toLocaleString("vi-VN"));
export const k = (v) => (v == null ? "—" : v >= 10000 ? (v / 1000).toFixed(v >= 100000 ? 0 : 1).replace(".", ",") + "k" : Math.round(v).toLocaleString("vi-VN"));
export const pct1 = (v) => (v == null ? "—" : Number(v).toFixed(1).replace(".", ",") + "%");
const pos1 = (v) => (v == null ? "—" : Number(v).toFixed(1).replace(".", ","));
const dur = (s) => (s == null ? "—" : s >= 60 ? `${Math.floor(s / 60)}p${String(Math.round(s % 60)).padStart(2, "0")}` : `${Math.round(s)}s`);
export const dm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : "");
// BỘ LỌC KỲ DÙNG CHUNG cho mọi báo cáo đo lường (Quảng cáo, Website, Fanpage…):
// Hôm nay · Hôm qua · 7 ngày · 30 ngày · Tháng này · Tháng trước · Tuỳ chọn (từ ngày → đến ngày). So với kỳ liền trước cùng độ dài.
const ALWAYS = "2000-01-01_2000-01-30"; // danh sách web không theo kỳ
const shiftIso = (s, n) => { const d = new Date(s + "T00:00:00"); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const PERIODS = [["today", "Hôm nay"], ["yesterday", "Hôm qua"], ["7d", "7 ngày"], ["30d", "30 ngày"], ["month", "Tháng này"], ["lastmonth", "Tháng trước"]];
export function periodRange(key) {
  const t = todayIso(), d = new Date(t + "T00:00:00");
  const ymd = (x) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  if (key === "today") return { since: t, until: t };
  if (key === "yesterday") return { since: shiftIso(t, -1), until: shiftIso(t, -1) };
  // 24/12: 7 / 30 ngày KẾT THÚC HÔM QUA (ngày chưa hết làm số lệch) — cùng cách tính với Trung tâm báo cáo, Tổng quan
  if (key === "7d") return { since: shiftIso(t, -7), until: shiftIso(t, -1) };
  if (key === "month") return { since: ymd(new Date(d.getFullYear(), d.getMonth(), 1)), until: t };
  if (key === "lastmonth") return { since: ymd(new Date(d.getFullYear(), d.getMonth() - 1, 1)), until: ymd(new Date(d.getFullYear(), d.getMonth(), 0)) };
  return { since: shiftIso(t, -30), until: shiftIso(t, -1) }; // 30d
}
export const makePeriod = (key) => ({ key, ...periodRange(key) });
// Kỳ đã chọn nhớ CHUNG cho Quảng cáo / Website / Fanpage (1 khoá localStorage) — chọn ở đâu, mở module khác vẫn giữ
const PERIOD_KEY = "qws-period";
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
export function loadPeriod(def = "30d") {
  try {
    const p = JSON.parse(localStorage.getItem(PERIOD_KEY) || "null");
    if (p?.key === "custom" && isDay(p.since) && isDay(p.until)) return { key: "custom", since: p.since, until: p.until };
    if (p?.key && PERIODS.some(([kk]) => kk === p.key)) return makePeriod(p.key); // kỳ có sẵn → tính lại theo hôm nay
  } catch { /* bỏ qua */ }
  return makePeriod(def);
}
export function usePeriod(def) {
  const [p, setP] = useState(() => loadPeriod(def));
  const set = (v) => { setP(v); try { localStorage.setItem(PERIOD_KEY, JSON.stringify({ key: v.key, since: v.since, until: v.until })); } catch { /* bỏ qua */ } };
  return [p, set];
}

// 25/12: dòng nhỏ báo đang hiện số lần trước, số mới đang về (Website + Fanpage)
export function StaleNote({ wait, total, unit }) {
  if (!wait.ids.length) return wait.failed ? <div role="status" className="mt-1.5 text-[11.5px] font-semibold text-amber-600">{wait.failed} {unit} chưa lấy được số mới, đang hiện số lần trước</div> : null;
  return <div role="status" className="mt-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-sky-600"><Loader2 size={12} className="shrink-0 animate-spin" aria-hidden="true" />{isFinite(wait.at) ? `Số lúc ${seenLabel(wait.at)}, đang lấy số mới` : "Đang lấy số"} · {total - wait.ids.length}/{total} {unit}</div>;
}

// value = { key, since, until } · onChange(value mới)
export function RangePicker({ value, onChange }) {
  const [open, setOpen] = useState(value?.key === "custom");
  const [draft, setDraft] = useState({ since: value?.since, until: value?.until });
  // kỳ bị đổi từ bên ngoài (vd nút "Xem 7 ngày") → đóng ô tuỳ chọn cho nút sáng đúng kỳ
  useEffect(() => { if (value?.key !== "custom") setOpen(false); }, [value?.key]);
  const btn =(on) => `hidden shrink-0 rounded-lg px-3 sm:block py-1.5 text-[12px] font-bold ${on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`;
  return (
    <>
      {/* 25/12: điện thoại gom 7 nút thành 1 ô chọn (trước chiếm gần nửa màn đầu) */}
      <select aria-label="Khoảng ngày" value={open ? "custom" : value?.key || ""} onChange={(e) => { const k = e.target.value; if (k === "custom") { setDraft({ since: value?.since, until: value?.until }); setOpen(true); } else { setOpen(false); onChange(makePeriod(k)); } }} className="min-h-9 shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 text-[13px] font-bold text-slate-800 sm:hidden">
        {PERIODS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}<option value="custom">Tuỳ chọn…</option>
      </select>
      {/* 03/12: aria-pressed — trình đọc màn hình biết kỳ nào đang chọn */}
      {PERIODS.map(([k, l]) => <button key={k} type="button" aria-pressed={!open && value?.key === k} onClick={() => { setOpen(false); onChange(makePeriod(k)); }} className={btn(!open && value?.key === k)}>{l}</button>)}
      <button type="button" aria-pressed={open || value?.key === "custom"} aria-expanded={open} onClick={() => { setDraft({ since: value?.since, until: value?.until }); setOpen(true); }} className={btn(open || value?.key === "custom")}>Tuỳ chọn</button>
      {open && (
        <div className="flex w-full flex-wrap items-center gap-1.5 text-[12px] sm:w-auto">
          <DateField value={draft.since} onChange={(v) => setDraft((d) => ({ since: v, until: d.until < v ? v : d.until }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5" />
          <span className="text-slate-400">→</span>
          <DateField value={draft.until} onChange={(v) => setDraft((d) => ({ since: d.since > v ? v : d.since, until: v }))} className="rounded-lg border border-slate-200 bg-white px-2 py-1.5" />
          <button type="button" onClick={() => onChange({ key: "custom", ...draft })} className="rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white">Xem</button>
        </div>
      )}
    </>
  );
}

// Mũi tên % thay đổi. lowerBetter: vị trí (giảm = tốt). abs: so chênh lệch tuyệt đối (vị trí).
export function Delta({ cur, prev, lowerBetter, abs }) {
  if (cur == null || prev == null || (!abs && !prev)) return null;
  const d = abs ? cur - prev : pctChange(cur, prev);
  if (d == null || !isFinite(d) || Math.abs(d) < (abs ? 0.05 : 0.5)) return <span className="text-[10.5px] font-bold text-slate-400">0</span>;
  const up = d > 0, good = lowerBetter ? !up : up;
  const I = up ? TrendingUp : TrendingDown;
  // 03/12: % lớn có dấu chấm nghìn kiểu Việt (1.234%, trước "1234%")
  const txt = abs ? Math.abs(d).toFixed(1).replace(".", ",") : Math.round(Math.abs(d)).toLocaleString("vi-VN") + "%";
  return <span className={`inline-flex items-center gap-0.5 text-[10.5px] font-bold ${good ? "text-emerald-600" : "text-rose-600"}`} aria-label={`${up ? "tăng" : "giảm"} ${txt} so kỳ trước`}><I size={11} aria-hidden="true" />{txt}</span>;
}

// "Số tới ngày dd/mm" (11/11) — ngày mới nhất THỰC có trong dữ liệu. Thiếu ngày cuối kỳ → màu hổ phách + nhắc đừng đọc là tụt.
// items: [{ src: "Google", date, until }] (1 hoặc nhiều nguồn) · compact = chỉ chữ, không nhắc
export function FreshTag({ items, compact, className = "" }) {
  const L = (items || []).filter((x) => x && (x.date || x.until));
  if (!L.length) return null;
  const late = L.some((x) => lagDays(x.date, x.until) > 0);
  const txt = L.length === 1 && !L[0].src ? freshText(L[0].date)
    : "Số tới ngày " + L.map((x) => `${x.src} ${x.date ? dm(x.date) : "—"}`).join(" · ");
  return (
    <span title={late ? "Google/Facebook chốt số chậm 1–3 ngày: phần cuối kỳ chưa có số, không phải bị giảm" : undefined}
      className={`inline-flex min-w-0 max-w-full items-center gap-1 text-[10.5px] font-semibold normal-case tracking-normal ${late ? "text-amber-600" : "text-slate-400"} ${className}`}>
      <CalendarClock size={11} className="shrink-0" /><span className="leading-tight">{txt}{late && !compact ? " · cuối kỳ chưa đủ số" : ""}</span>
    </span>
  );
}

export function Spark({ data, field = "clicks" }) {
  if (!data?.length || data.length < 3) return null;
  const v = data.map((d) => d[field] || 0), max = Math.max(...v, 1), W = 120, H = 28;
  const pts = v.map((x, i) => `${(i / (v.length - 1)) * W},${H - (x / max) * (H - 2) - 1}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} className="h-7 w-full" preserveAspectRatio="none" aria-hidden="true"><polyline points={pts} fill="none" stroke="#6366f1" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg>;
}

// ---------- cache trong phiên (10 phút): lib/webSums.js (03/12 — kết quả có lỗi không giữ, bấm Thử lại là tải thật) ----------

// Thanh tỉ lệ nguồn truy cập (theo phiên) + chú thích — chạm vào màu/nhãn để xem số phiên (điện thoại không rê chuột được)
// 03/12: chú thích là <button> thật (Tab + Enter/Space, aria-pressed) — trước là <span role="button"> chỉ bấm chuột được,
// lại nằm TRONG nút thẻ web (nút lồng nút). Thanh màu chỉ là hình (aria-hidden): mỗi màu đã có nút chú thích tương ứng;
// chạm vào thanh vẫn xem được (tiện cho điện thoại) nhưng không thành nút — đoạn màu nhỏ mà ép ≥24px sẽ méo tỉ lệ.
export function SourceBar({ groups, max = 5, big }) {
  const [pick, setPick] = useState(null);
  if (!groups?.length) return null;
  const ai = groups.find((g) => g.key === "ai");
  const sel = pick && groups.find((g) => g.key === pick);
  const tap = (kk) => () => setPick((p) => (p === kk ? null : kk));
  // Hàm vẽ (không phải component lồng) → bấm xong nút không bị dựng lại, giữ được tiêu điểm bàn phím
  const btn = (g, children, className = "") => (
    <button key={g.key} type="button" onClick={tap(g.key)} aria-pressed={pick === g.key} aria-label={`${g.label}: ${pct1(g.share)} phiên — bấm xem số phiên`}
      className={`inline-flex min-h-6 cursor-pointer items-center gap-1 rounded px-0.5 hover:text-slate-800 ${className}`}>{children}</button>
  );
  return (
    <div>
      <div className={`flex w-full overflow-hidden rounded-full bg-slate-100 ${big ? "h-3" : "h-2"}`} aria-hidden="true">
        {groups.filter((g) => g.share >= 0.5).map((g) => <div key={g.key} onClick={tap(g.key)} title={`${g.label}: ${int(g.cur.sessions)} phiên (${pct1(g.share)})`} className="cursor-pointer" style={{ width: g.share + "%", background: g.color }} />)}
      </div>
      <div className="mt-0.5 flex flex-wrap gap-x-1.5 text-[10.5px] text-slate-500">
        {groups.slice(0, max).map((g) => btn(g, <><span className="h-2 w-2 rounded-full" style={{ background: g.color }} />{g.label.replace(/ \(.*\)/, "")} <b className="text-slate-700">{pct1(g.share)}</b></>, pick === g.key ? "font-bold text-slate-800" : ""))}
        {ai && groups.indexOf(ai) >= max && btn(ai, <><Bot size={11} aria-hidden="true" />AI {pct1(ai.share)}</>, "font-bold text-violet-600")}
      </div>
      {sel && <div className="mt-0.5 text-[10.5px] font-semibold text-slate-600" aria-live="polite">{sel.label}: {int(sel.cur.sessions)} phiên ({pct1(sel.share)}){sel.cur.keyEvents ? ` · ${int(sel.cur.keyEvents)} sự kiện chính` : ""}</div>}
    </div>
  );
}

// Độ mới số 1 web: Google (Search Console) + GA4, so với ngày cuối kỳ đang chọn
const freshItems = (site, sum, R, det) => [
  site.gsc && { src: "Google", date: sum?.fresh?.gsc?.last ?? null, until: R.until },
  site.ga && { src: "GA4", date: latestOf([sum?.fresh?.ga?.last, lastDataDate(det?.gaDaily, ["activeUsers", "sessions"])]), until: R.until },
].filter(Boolean);

const CardMetric = ({ label, v, d }) => (
  <div className="min-w-0"><div className="truncate text-[10px] font-bold uppercase text-slate-400 sm:tracking-wide">{label}</div><div className="flex items-baseline gap-1"><span className="text-[15px] font-extrabold tabular-nums text-slate-800">{v}</span>{d}</div></div>
);
// 03/12: THẺ WEB KHÔNG CÒN LÀ 1 NÚT LỚN — trước cả thẻ là <button> nên không đặt được nút "Thử lại" (nút lồng nút) và chú thích
// nguồn truy cập nằm lồng bên trong. Giờ: thẻ là <div>, tên web là nút "mở chi tiết" có lớp phủ ::after phủ kín thẻ
// (bấm chỗ nào trên thẻ cũng mở như cũ); nút Thử lại + chú thích nguồn nổi lên trên lớp phủ (relative z-10) — không lồng nhau.
// !static + after:!inset-0: màn cảm ứng index.css gắn `position: relative; ::after inset -6px` cho MỌI nút (nới vùng bấm) →
// lớp phủ sẽ chỉ bọc tên web; ép lại để lớp phủ bám thẻ (thẻ là khung relative).
// memo: 1 web có số mới chỉ vẽ lại thẻ đó (onOpen/onRetry ổn định từ trang cha).
export const SiteCard = memo(function SiteCard({ site, sum, onOpen, onRetry, busy, R }) {
  const g = sum?.gsc, a = sum?.ga;
  const errs = sum?.errors || [];
  return (
    <div className="card relative w-full p-3 text-left transition hover:bg-indigo-50/30" aria-busy={!sum || busy ? true : undefined}>
      <div className="flex items-center gap-2">
        <Globe size={15} className="shrink-0 text-indigo-500" aria-hidden="true" />
        <h3 className="min-w-0 truncate text-[14px] font-extrabold text-slate-800">
          <button type="button" onClick={() => onOpen(site.domain)} aria-label={`Xem chi tiết ${site.domain}`}
            className="!static max-w-full truncate text-left outline-none after:absolute after:!inset-0 after:rounded-[inherit] after:content-[''] focus-visible:after:ring-2 focus-visible:after:ring-indigo-400">{site.domain}</button>
        </h3>
        {busy && sum && <Loader2 size={12} className="shrink-0 animate-spin text-slate-300" aria-label="Đang làm mới số" />}
        {sum?.verdict && <span className="ml-auto shrink-0"><Badge tone={sum.verdict.tone}>{sum.verdict.label}</Badge></span>}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] font-bold">
        <span className={site.gsc ? "text-emerald-600" : "text-slate-300"}>● Search Console</span>
        <span className={site.ga ? "text-emerald-600" : "text-slate-300"}>● GA4</span>
      </div>
      {!sum ? <div className="mt-3 h-16 animate-pulse rounded-lg bg-slate-100" /> : (
        <>
          <div className="mt-2 grid grid-cols-3 gap-x-2 gap-y-1.5">
            <CardMetric label="Click Google" v={k(g?.cur.clicks)} d={g && <Delta cur={g.cur.clicks} prev={g.prev.clicks} />} />
            <CardMetric label="Hiển thị" v={k(g?.cur.impressions)} d={g && <Delta cur={g.cur.impressions} prev={g.prev.impressions} />} />
            <CardMetric label="Vị trí TB" v={pos1(g?.cur.position)} d={g && <Delta cur={g.cur.position} prev={g.prev.position} lowerBetter abs />} />
            <CardMetric label="Người dùng" v={k(a?.cur.activeUsers)} d={a && <Delta cur={a.cur.activeUsers} prev={a.prev.activeUsers} />} />
            <CardMetric label="Tương tác" v={a?.cur.engagementRate != null ? pct1(a.cur.engagementRate * 100) : "—"} d={a && <Delta cur={a.cur.engagementRate} prev={a.prev.engagementRate} />} />
            <CardMetric label="Sự kiện chính" v={k(a?.cur.keyEvents)} d={a && <Delta cur={a.cur.keyEvents} prev={a.prev.keyEvents} />} />
          </div>
          {g?.daily && <div className="mt-2"><Spark data={g.daily} /></div>}
          {R && <FreshTag compact className="mt-1" items={freshItems(site, sum, R)} />}
          {sum.sources?.length > 0 && <div className="relative z-10 mt-2 border-t border-slate-100 pt-2"><div className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Nguồn truy cập</div><SourceBar groups={sum.sources} max={4} /></div>}
          {errs.length > 0 && (
            <div className="relative z-10 mt-1.5 flex items-center gap-2 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-semibold text-amber-700">
              <AlertTriangle size={12} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate" title={errs.join("\n")}>{errs[0]}{errs.length > 1 ? ` (+${errs.length - 1} lỗi)` : ""}</span>
              {onRetry && <button type="button" onClick={() => onRetry(site)} disabled={busy} aria-label={`Thử lại tải số ${site.domain}`}
                className="inline-flex min-h-6 shrink-0 items-center gap-1 rounded-md bg-amber-600 px-2 text-[11px] font-bold text-white hover:bg-amber-700 disabled:opacity-50">
                {busy ? <Loader2 size={11} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={11} aria-hidden="true" />} Thử lại</button>}
            </div>
          )}
        </>
      )}
    </div>
  );
});

// ---------- sắp xếp theo cột + xuất CSV (dùng chung Website / Fanpage / Quảng cáo) ----------
const numOf = (x) => (typeof x === "number" ? (isFinite(x) ? x : null) : typeof x === "string" && x.trim() !== "" && !isNaN(+x) ? +x : null);
const blank = (x) => x == null || x === "" || (typeof x === "number" && !isFinite(x));
// Ô trống luôn xuống cuối; số so theo số, chữ so theo tiếng Việt (có số bên trong: "trang 2" < "trang 10")
export function sortRows(rows, get, dir = "desc") {
  return [...(rows || [])].sort((x, y) => {
    const a = get(x), b = get(y);
    if (blank(a)) return blank(b) ? 0 : 1;
    if (blank(b)) return -1;
    const na = numOf(a), nb = numOf(b);
    const r = na != null && nb != null ? na - nb : String(a).localeCompare(String(b), "vi", { numeric: true, sensitivity: "base" });
    return dir === "asc" ? r : -r;
  });
}
// sort = { i, dir } · bấm cột số lần đầu = giảm dần, cột chữ = A→Z; bấm lại đảo chiều
export function useSort() {
  const [st, setSt] = useState(null);
  // 03/12: hàm ổn định (useCallback) → Table bỏ xếp theo resetKey không cần tắt cảnh báo phụ thuộc hook
  const toggle = useCallback((i, numeric) => setSt((s) => (s?.i === i ? { i, dir: s.dir === "asc" ? "desc" : "asc" } : { i, dir: numeric ? "desc" : "asc" })), []);
  const reset = useCallback(() => setSt(null), []);
  return [st, toggle, reset];
}
export function SortTh({ label, on, dir, onClick, className = "" }) {
  return <th className={className} aria-sort={on ? (dir === "asc" ? "ascending" : "descending") : undefined}><button type="button" onClick={onClick} className={`inline-flex items-center gap-0.5 uppercase tracking-wide hover:text-slate-600 ${on ? "text-slate-700" : ""}`}>{label}{on && <span className="text-[10px]">{dir === "asc" ? "▲" : "▼"}</span>}</button></th>;
}
export const CsvButton = ({ onClick }) => (
  <button type="button" onClick={onClick} className="inline-flex shrink-0 items-center gap-1 rounded-md px-2 py-1.5 text-[11px] font-bold text-slate-500 hover:bg-slate-100 hover:text-slate-700"><Download size={12} /> Xuất CSV</button>
);

// cols: { h, v(r), right, sm, wide } + tuỳ chọn s(r) = giá trị để xếp (có s mới bấm xếp được),
// csv(r) / csvH = giá trị / tiêu đề khi xuất, csvOnly = chỉ có trong CSV. csvName → hiện nút "Xuất CSV". resetKey đổi → bỏ xếp theo cột.
export function Table({ rows, cols, empty = "Không có dữ liệu trong kỳ", csvName, resetKey }) {
  const [st, toggle, reset] = useSort();
  useEffect(() => { reset(); }, [resetKey, reset]);
  if (!rows?.length) return <div className="py-4 text-center text-xs text-slate-400">{empty}</div>;
  const shown = cols.filter((c) => !c.csvOnly);
  const sc = st && shown[st.i]?.s ? shown[st.i] : null;
  const list = sc ? sortRows(rows, sc.s, st.dir) : rows;
  const exportCsv = () => {
    const prim = (x) => (typeof x === "string" || typeof x === "number" ? x : "");
    downloadCSV(csvName, [cols.map((c) => c.csvH || prim(c.h)), ...list.map((r) => cols.map((c) => (c.csv ? c.csv(r) : c.s ? c.s(r) : prim(c.v(r)))))]);
  };
  // Bảng nhiều cột mới cần bề rộng tối thiểu (cuộn ngang); bảng ít cột co theo khung để không bị khuất cột
  const wideTable = shown.length > 4;
  return (
    <div>
      {csvName && <div className="-mt-1 mb-0.5 flex justify-end"><CsvButton onClick={exportCsv} /></div>}
      <div className="overflow-x-auto">
        <table className={`w-full text-[12px] ${wideTable ? "sm:min-w-[620px]" : ""}`}>
          <thead><tr className="border-b border-slate-100 text-left text-[10px] uppercase tracking-wide text-slate-400">{shown.map((c, i) => {
            const cls = `py-2 pr-3 ${c.right ? "text-right" : ""} ${c.sm ? "hidden sm:table-cell" : ""}`;
            return c.s ? <SortTh key={i} label={c.h} on={st?.i === i} dir={st?.dir} onClick={() => toggle(i, !!c.right)} className={cls} /> : <th key={i} className={cls}>{c.h}</th>;
          })}</tr></thead>
          <tbody>{list.map((r, i) => (
            <tr key={i} className="border-b border-slate-50 align-top">{shown.map((c, i) => <td key={i} className={`py-1.5 pr-3 ${c.right ? "text-right tabular-nums" : ""} ${c.wide ? "max-w-[180px] sm:max-w-[360px]" : ""} ${c.sm ? "hidden sm:table-cell" : ""}`}>{c.v(r)}</td>)}</tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  );
}
const short = (u) => { try { const x = new URL(u); return decodeURIComponent(x.pathname + x.search) || "/"; } catch { return u; } };
const Name = ({ t, href }) => (
  <div className="flex min-w-0 items-center gap-1"><span className="truncate font-semibold text-slate-700" title={t}>{t}</span>{href && <a href={href} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} aria-label={`Mở ${t} (tab mới)`} className="inline-grid min-h-6 min-w-6 shrink-0 place-items-center text-slate-300 hover:text-indigo-600"><ExternalLink size={11} aria-hidden="true" /></a>}</div>
);

// Danh sách dạng thanh ngang (tỉ trọng) — gọn, dễ đọc trên cả điện thoại lẫn máy tính
const DEVICE_VI = { desktop: "Máy tính", mobile: "Điện thoại", tablet: "Máy tính bảng", "smart tv": "TV thông minh" };
export const deviceVi = (d) => DEVICE_VI[String(d || "").toLowerCase()] || d;
export function BarList({ title, unit, rows, color = "#6366f1", empty = "Chưa có dữ liệu" }) {
  const total = (rows || []).reduce((t, r) => t + (r.value || 0), 0);
  const max = Math.max(1, ...(rows || []).map((r) => r.value || 0));
  return (
    <div className="rounded-xl border border-slate-100 p-3">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <span className="text-[12px] font-extrabold text-slate-700">{title}</span>
        {unit && <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{unit}</span>}
      </div>
      {!rows?.length ? <div className="py-3 text-center text-[12px] text-slate-400">{empty}</div> : (
        <div className="space-y-1">
          {rows.map((r) => (
            <div key={r.label} className="relative overflow-hidden rounded-md px-2 py-1.5">
              <div className="absolute inset-y-0 left-0 rounded-md" style={{ width: `${((r.value || 0) / max) * 100}%`, background: color, opacity: 0.12 }} />
              <div className="relative flex items-center gap-2 text-[12.5px]">
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-700" title={r.label}>{r.label}</span>
                {r.sub && <span className="hidden shrink-0 text-[11px] text-slate-400 sm:inline">{r.sub}</span>}
                <span className="shrink-0 font-extrabold tabular-nums text-slate-800">{int(r.value)}</span>
                <span className="w-11 shrink-0 text-right text-[11px] font-semibold tabular-nums text-slate-400">{total ? pct1((r.value / total) * 100) : ""}</span>
              </div>
              {r.sub && <div className="relative text-[10.5px] text-slate-400 sm:hidden">{r.sub}</div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AiBox({ r, titles = ["SEO & thứ hạng", "Ý tưởng nội dung", "Nguồn khách & chuyển đổi"] }) {
  if (!r) return null;
  const List = ({ title, items, icon: I, tone }) => items?.length ? (
    <div><div className="mb-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{title}</div>{items.map((t) => <div key={t} className={`mt-1 flex gap-1.5 text-[12.5px] leading-snug ${tone}`}><I size={13} className="mt-0.5 shrink-0" />{t}</div>)}</div>
  ) : null;
  return (
    <div className="mt-3 space-y-3">
      {r.overview && <div className="rounded-xl bg-violet-50 p-3 text-[13px] font-semibold leading-relaxed text-violet-900">{r.overview}</div>}
      {r.priorities?.length > 0 && (
        <ol className="space-y-1.5">
          {r.priorities.map((p, i) => (
            <li key={i} className="flex gap-2 rounded-xl border border-slate-100 p-2.5">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>
              <div className="min-w-0 text-[12.5px]"><div className="font-bold text-slate-800">{p.what}</div>{p.how && <div className="text-slate-600">{p.how}</div>}{p.impact && <div className="mt-0.5 font-semibold text-emerald-700">→ {p.impact}</div>}</div>
            </li>
          ))}
        </ol>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <List title={titles[0]} items={r.seo} icon={Search} tone="text-slate-700" />
        <List title={titles[1]} items={r.content} icon={Lightbulb} tone="text-indigo-700" />
        <List title={titles[2]} items={r.conversion} icon={Target} tone="text-slate-700" />
      </div>
      {r.needData?.length > 0 && <div className="rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-500"><b>Để đánh giá chuẩn hơn:</b> {r.needData.join(" · ")}</div>}
    </div>
  );
}

// Gói số liệu gọn gửi AI (đã tính sẵn % thay đổi)
function aiPayload(site, sum, det, R) {
  const g = sum.gsc, a = sum.ga, d = (c, p) => { const x = pctChange(c, p); return x == null ? null : Math.round(x); };
  return {
    web: site.domain, so_ngay: R.days, ky_gsc: R.gsc?.cur || "Search Console chưa có số cho kỳ này (trễ ~2 ngày)", ky_ga: R.ga.cur,
    gsc: g && { clicks: g.cur.clicks, d_clicks: d(g.cur.clicks, g.prev.clicks), impressions: g.cur.impressions, d_impressions: d(g.cur.impressions, g.prev.impressions), ctr: +g.cur.ctr.toFixed(2), position: g.cur.position && +g.cur.position.toFixed(1), position_truoc: g.prev.position && +g.prev.position.toFixed(1) },
    ga4: a && { users: a.cur.activeUsers, d_users: d(a.cur.activeUsers, a.prev.activeUsers), new_users: a.cur.newUsers, sessions: a.cur.sessions, d_sessions: d(a.cur.sessions, a.prev.sessions), engagement_rate: a.cur.engagementRate && +(a.cur.engagementRate * 100).toFixed(1), avg_time_s: Math.round(a.cur.averageSessionDuration || 0), key_events: a.cur.keyEvents, d_key_events: d(a.cur.keyEvents, a.prev.keyEvents) },
    top_tu_khoa: det.queries?.slice(0, 20).map((q) => ({ q: q.name, clicks: q.clicks, d_clicks: q.prev ? d(q.clicks, q.prev.clicks) : "mới", impr: q.impressions, pos: +q.position.toFixed(1), pos_truoc: q.prev ? +q.prev.position.toFixed(1) : null })),
    co_hoi: det.opportunities && { near: det.opportunities.near.slice(0, 10).map((q) => ({ q: q.name, pos: +q.position.toFixed(1), impr: q.impressions, ctr: +q.ctr.toFixed(1), gain: q.gain })), lowCtr: det.opportunities.lowCtr.slice(0, 6).map((q) => ({ q: q.name, pos: +q.position.toFixed(1), impr: q.impressions, ctr: +q.ctr.toFixed(1), ctr_ky_vong: expectedCtr(q.position), gain: q.gain })) },
    trang_top: det.pages?.slice(0, 10).map((p) => ({ url: short(p.name), clicks: p.clicks, d_clicks: p.prev ? d(p.clicks, p.prev.clicks) : "mới", pos: +p.position.toFixed(1) })),
    trang_tut: det.losingPages?.slice(0, 8).map((p) => ({ url: short(p.name), clicks: p.clicks, clicks_truoc: p.prev.clicks, pos: +p.position.toFixed(1), pos_truoc: +p.prev.position.toFixed(1) })),
    kenh: det.channels?.slice(0, 8).map((c) => ({ kenh: c.name, sessions: c.cur.sessions || 0, d_sessions: d(c.cur.sessions, c.prev.sessions), engagement: c.cur.engagementRate != null ? +(c.cur.engagementRate * 100).toFixed(0) : null, key_events: c.cur.keyEvents || 0 })),
    trang_dich: det.landing?.slice(0, 10).map((l) => ({ url: l.landingPagePlusQueryString, sessions: l.sessions, engagement: +(l.engagementRate * 100).toFixed(0), key_events: l.keyEvents })),
    chuyen_doi: det.conversions?.map((c) => ({ su_kien: c.name, ky_nay: c.cur.keyEvents || 0, ky_truoc: c.prev.keyEvents || 0 })),
    nguon: det.sources?.map((g) => ({ nguon: g.label, phien: g.cur.sessions, ty_trong: +g.share.toFixed(1), d_phien: d(g.cur.sessions, g.prev.sessions), tuong_tac: g.cur.engagementRate != null ? +(g.cur.engagementRate * 100).toFixed(0) : null, chuyen_doi: g.cur.keyEvents, chi_tiet: g.items.slice(0, 4).map((i) => `${i.src}/${i.med}=${i.cur.sessions || 0}`) })),
    su_kien: det.events?.filter((e) => !e.auto).slice(0, 25).map((e) => ({ su_kien: e.name, ten: e.label || null, la_chuyen_doi: e.key, so_lan: e.cur.eventCount || 0, so_nguoi: e.cur.totalUsers || 0, ky_truoc: e.prev.eventCount || 0 })),
    thiet_bi: det.gaDevices?.map((x) => ({ thiet_bi: x.deviceCategory, sessions: x.sessions, engagement: +(x.engagementRate * 100).toFixed(0), key_events: x.keyEvents })),
  };
}

// Bảng nguồn truy cập: [tiêu đề, giá trị xếp, cột số, ẩn trên điện thoại]
const SRC_COLS = [["Nguồn", (g) => g.label], ["Phiên", (g) => g.cur.sessions, 1], ["Tỉ trọng", (g) => g.share, 1, 1], ["Người dùng", (g) => g.cur.activeUsers, 1, 1], ["Tương tác", (g) => g.cur.engagementRate, 1], ["Sự kiện chính", (g) => g.cur.keyEvents, 1]];
const DetailKpi = ({ label, v, d, icon: I }) => (
  <div className="bg-white px-3 py-2"><div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{I && <I size={11} aria-hidden="true" />}{label}</div><div className="flex items-baseline gap-1.5"><span className="text-lg font-extrabold tabular-nums text-slate-900">{v}</span>{d}</div></div>
);
// Biểu đồ: số kiểu Việt (1.234) ở trục + ô chú thích khi rê/chạm
const chartTip = (v) => int(v);

function Detail({ owner, site, sum, R, gen, gaProps, gaOverride, onGa, onHide, onBack, aiState, setAiState, apiKey, aiReady }) {
  const [det, setDet] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState(site.ga ? "sources" : "opp");
  const [openSrc, setOpenSrc] = useState(null);
  const [showAuto, setShowAuto] = useState(false);
  const [srcSort, toggleSrc] = useSort();
  // gen (Làm mới tay / tự động) nằm trong khoá cache → làm mới là tải lại cả bảng chi tiết.
  // 03/12: làm mới CÙNG web + CÙNG kỳ thì giữ bảng cũ trên màn hình tới khi có số mới (trước xoá trắng → nháy khung xám);
  // đổi web / đổi kỳ mới xoá. Kết quả có lỗi không giữ trong cache → bấm Thử lại là tải thật. `alive` chặn kết quả lượt cũ về muộn.
  const base = `${site.domain}|${site.gsc}|${site.ga}|${R.key}`;
  const baseRef = useRef(base);
  const siteRef = useRef(site);
  useEffect(() => { siteRef.current = site; });
  useEffect(() => {
    let alive = true;
    if (baseRef.current !== base) { baseRef.current = base; setDet(null); }
    setErr(""); setBusy(true);
    cached(`d|${base}|${gen}`, () => loadSiteDetail(siteRef.current, R), (v) => !hasErrors(v))
      .then((v) => { if (alive) setDet(v); }, (e) => { if (alive) setErr(e.message || String(e)); })
      .finally(() => { if (alive) setBusy(false); });
    return () => { alive = false; };
  }, [base, R, gen, retry]);
  const g = sum?.gsc, a = sum?.ga;
  const fr = freshItems(site, sum, R, det), frG = fr.filter((x) => x.src === "Google"), frA = fr.filter((x) => x.src === "GA4");
  const chart = useMemo(() => {
    const m = new Map();
    for (const x of g?.daily || []) m.set(x.date, { date: x.date, clicks: x.clicks, impressions: x.impressions });
    for (const x of det?.gaDaily || []) m.set(x.date, { ...(m.get(x.date) || { date: x.date }), users: x.activeUsers, keyEvents: x.keyEvents });
    return [...m.values()].sort((x, y) => x.date.localeCompare(y.date)).map((x) => ({ ...x, day: dm(x.date) }));
  }, [g, det]);
  const ai = aiState[`${site.domain}|${R.key}`];
  const runAi = async () => {
    const key = `${site.domain}|${R.key}`;
    setAiState((s) => ({ ...s, [key]: { busy: true } }));
    try { const r = await aiWebAnalysis({ data: aiPayload(site, sum, det, R), apiKey }); setAiState((s) => ({ ...s, [key]: { r } })); }
    catch (e) { setAiState((s) => ({ ...s, [key]: { err: e.message || String(e) } })); }
  };

  const TABS = [
    site.ga && ["sources", "Nguồn truy cập"], site.ga && ["events", "Sự kiện"],
    site.gsc && ["opp", "Cơ hội SEO"], site.gsc && ["queries", "Từ khoá"], site.gsc && ["pages", "Trang (Google)"], site.ga && ["channels", "Nhóm kênh GA4"], site.ga && ["landing", "Trang đích"], ["device", "Thiết bị & khu vực"],
  ].filter(Boolean);
  const qCols = [
    { h: "Từ khoá", v: (q) => <Name t={q.name} />, wide: true, s: (q) => q.name },
    { h: "Click", right: true, v: (q) => <span>{int(q.clicks)} {q.prev ? <Delta cur={q.clicks} prev={q.prev.clicks} /> : <Badge tone="indigo">mới</Badge>}</span>, s: (q) => q.clicks },
    { h: "Hiển thị", right: true, sm: true, v: (q) => int(q.impressions), s: (q) => q.impressions },
    { h: "CTR", right: true, sm: true, v: (q) => pct1(q.ctr), s: (q) => q.ctr, csvH: "CTR %" },
    { h: "Vị trí", right: true, v: (q) => <span>{pos1(q.position)} {q.prev && <Delta cur={q.position} prev={q.prev.position} lowerBetter abs />}</span>, s: (q) => q.position },
  ];
  const csvOf = (name) => `${name}-${site.domain}-${R.key}`;
  const er100 = (c) => (c?.engagementRate != null && c.engagementRate !== "" ? c.engagementRate * 100 : "");
  // Bảng nguồn truy cập (có dòng con) — xếp theo cột + xuất CSV cả nhóm lẫn nguồn chi tiết
  const srcRows = useMemo(() => (srcSort ? sortRows(det?.sources, SRC_COLS[srcSort.i][1], srcSort.dir) : det?.sources || []), [det, srcSort]);
  const srcCsv = () => downloadCSV(csvOf("nguon-truy-cap"), [["Nhóm nguồn", "Nguồn / phương tiện", "Phiên", "Tỉ trọng %", "Người dùng", "Tương tác %", "Sự kiện chính", "Phiên kỳ trước"],
    ...srcRows.flatMap((g) => [[g.label, "(cả nhóm)", g.cur.sessions || 0, g.share, g.cur.activeUsers || 0, er100(g.cur), g.cur.keyEvents || 0, g.prev?.sessions || 0],
      ...g.items.map((it) => [g.label, `${it.src} / ${it.med}`, it.cur.sessions || 0, "", it.cur.activeUsers || 0, er100(it.cur), it.cur.keyEvents || 0, it.prev?.sessions || 0])])]);

  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={onBack} className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[12px] font-bold text-slate-600 hover:bg-slate-200"><ArrowLeft size={14} aria-hidden="true" /> Tất cả web</button>
          <a href={`https://${site.domain}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 break-all text-lg font-extrabold text-slate-900 hover:text-indigo-600">{site.domain} <ExternalLink size={14} className="shrink-0 text-slate-300" aria-label="(mở web ở tab mới)" /></a>
          {sum?.verdict && <Badge tone={sum.verdict.tone}>{sum.verdict.label}</Badge>}
          {busy && det && <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-400" role="status"><Loader2 size={12} className="animate-spin" aria-hidden="true" /> Đang làm mới…</span>}
          {owner && <div className="flex w-full items-center gap-1.5 text-[12px] sm:ml-auto sm:w-auto">
            <span className="text-slate-400">GA4:</span>
            <select aria-label={`Property GA4 ghép với ${site.domain}`} value={gaOverride[site.domain] || site.ga || "none"} onChange={(e) => onGa(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] sm:max-w-[200px] sm:flex-none">
              <option value="none">— không ghép —</option>
              {gaProps.map((p) => <option key={p.prop_id} value={p.prop_id}>{p.name}</option>)}
            </select>
            <button type="button" onClick={onHide} className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 font-bold text-slate-500 hover:text-rose-600"><EyeOff size={13} aria-hidden="true" /> Ẩn web</button>
          </div>}
        </div>
        <div className="mt-1 text-[11px] text-slate-400">GA4 {dm(R.ga.cur[0])}→{dm(R.ga.cur[1])} · Search Console {R.gsc ? `${dm(R.gsc.cur[0])}→${dm(R.gsc.cur[1])}${R.gscCut ? " (Google trễ ~2 ngày)" : ""}` : "chưa có số cho kỳ này (Google trễ ~2 ngày)"} · so với {R.days} ngày liền trước</div>
      </Card>

      <div>
      <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4 xl:grid-cols-8">
        <DetailKpi icon={MousePointerClick} label="Click Google" v={k(g?.cur.clicks)} d={g && <Delta cur={g.cur.clicks} prev={g.prev.clicks} />} />
        <DetailKpi label="Hiển thị" v={k(g?.cur.impressions)} d={g && <Delta cur={g.cur.impressions} prev={g.prev.impressions} />} />
        <DetailKpi label="CTR" v={g ? pct1(g.cur.ctr) : "—"} d={g && <Delta cur={g.cur.ctr} prev={g.prev.ctr} />} />
        <DetailKpi label="Vị trí TB" v={pos1(g?.cur.position)} d={g && <Delta cur={g.cur.position} prev={g.prev.position} lowerBetter abs />} />
        <DetailKpi icon={Users} label="Người dùng" v={k(a?.cur.activeUsers)} d={a && <Delta cur={a.cur.activeUsers} prev={a.prev.activeUsers} />} />
        <DetailKpi label="Phiên" v={k(a?.cur.sessions)} d={a && <Delta cur={a.cur.sessions} prev={a.prev.sessions} />} />
        <DetailKpi label="Tỉ lệ tương tác" v={a?.cur.engagementRate != null ? pct1(a.cur.engagementRate * 100) : "—"} d={a && <Delta cur={a.cur.engagementRate} prev={a.prev.engagementRate} />} />
        <DetailKpi icon={Target} label="Sự kiện chính" v={k(a?.cur.keyEvents)} d={a && <Delta cur={a.cur.keyEvents} prev={a.prev.keyEvents} />} />
      </div>
      <div className="mt-1 px-1"><FreshTag items={fr} /></div>
      </div>

      {(det?.sources || sum?.sources) && (
        <Card className="!p-3">
          <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Khách đến từ đâu <span className="hidden font-semibold normal-case tracking-normal sm:inline">· theo phiên truy cập GA4</span>
            <FreshTag compact items={frA} />
            <button type="button" onClick={() => setTab("sources")} className="ml-auto min-h-6 font-bold normal-case tracking-normal text-indigo-600">Xem chi tiết →</button>
          </div>
          <SourceBar groups={det?.sources || sum.sources} max={10} big />
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
        <Card className="!p-3 xl:col-span-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5"><span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Theo ngày</span><FreshTag items={fr} /></div>
          {/* 03/12: chưa có ngày nào có số → nói rõ thay vì khung trục trống */}
          {!chart.length ? <div className="grid h-56 place-items-center text-center text-[12px] text-slate-400">{det || !site.ga ? "Chưa có số theo ngày trong kỳ này" : "Đang tải số theo ngày…"}</div> : (
          <div className="h-56" role="img" aria-label={`Biểu đồ theo ngày của ${site.domain}: click Google, người dùng và sự kiện chính`}>
            <ResponsiveContainer>
              <ComposedChart data={chart}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                <YAxis yAxisId="l" tick={{ fontSize: 10 }} tickFormatter={k} width={36} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10 }} tickFormatter={k} width={36} />
                <Tooltip formatter={chartTip} />
                {site.gsc && <Bar isAnimationActive={false} yAxisId="l" dataKey="clicks" name="Click Google" fill="#818cf8" radius={[3, 3, 0, 0]} />}
                {site.ga && <Line isAnimationActive={false} yAxisId="r" dataKey="users" name="Người dùng (GA4)" stroke="#10b981" strokeWidth={2} dot={false} />}
                {site.ga && <Line isAnimationActive={false} yAxisId="l" dataKey="keyEvents" name="Sự kiện chính" stroke="#f59e0b" strokeWidth={2} dot={false} />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>)}
        </Card>
        <Card className="!p-3">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-violet-500" /><span className="text-[14px] font-extrabold">AI phân tích</span>
            <button type="button" onClick={runAi} disabled={!det || !sum || ai?.busy || !aiReady} className="ml-auto flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">
              {ai?.busy ? <><Loader2 size={13} className="animate-spin" /> Đang phân tích…</> : ai?.r ? "Phân tích lại" : "Phân tích"}
            </button>
          </div>
          {!aiReady && <div className="mt-2 text-[12px] font-semibold text-amber-600">Chưa có API key OpenAI — vào Cài đặt.</div>}
          {ai?.err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600">{ai.err}</div>}
          {!ai?.r && !ai?.busy && <div className="mt-2 text-[12px] leading-snug text-slate-500">AI đọc từ khoá, cơ hội lên top, trang bị tụt, nguồn khách và chuyển đổi (số đã tính sẵn) rồi đưa ra việc cần làm cụ thể cho web này. Kết quả hiện bên dưới.</div>}
          {det && site.gsc && det.opportunities && (
            <div className="mt-3 space-y-1 text-[12px]">
              <div className="flex justify-between"><span className="text-slate-500">Từ khoá vị trí 4–20 đáng đẩy</span><b>{det.opportunities.near.length}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Top 3 nhưng CTR thấp</span><b>{det.opportunities.lowCtr.length}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Trang mất click so kỳ trước</span><b className={det.losingPages?.length ? "text-rose-600" : ""}>{det.losingPages?.length || 0}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Click có thể thêm nếu lên top 3</span><b className="text-emerald-600">+{int(det.opportunities.near.reduce((s, q) => s + q.gain, 0))}</b></div>
            </div>
          )}
        </Card>
      </div>

      {ai?.r && <Card className="!p-3"><AiBox r={ai.r} /></Card>}

      <Card className="!p-3">
        {/* 03/12: 1 phần lỗi (vd từ khoá) có nút Thử lại ngay đó — trước chỉ hiện chữ, phải đóng mở lại */}
        {det?.errors?.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-700">
            <AlertTriangle size={13} className="shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 break-words">Thiếu 1 phần số: {det.errors.join(" · ")}</span>
            <button type="button" onClick={() => setRetry((n) => n + 1)} disabled={busy} className="min-h-6 shrink-0 rounded-md bg-amber-600 px-2.5 text-[11px] font-bold text-white disabled:opacity-50">{busy ? "Đang tải…" : "Thử lại"}</button>
          </div>
        )}
        {err && det && (
          <div role="alert" className="mb-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-600">
            <AlertTriangle size={13} className="shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 break-words">Không làm mới được (đang hiện số lần trước): {err}</span>
            <button type="button" onClick={() => setRetry((n) => n + 1)} disabled={busy} className="min-h-6 shrink-0 rounded-md bg-rose-600 px-2.5 text-[11px] font-bold text-white disabled:opacity-50">Thử lại</button>
          </div>
        )}
        <div className="mb-2 flex gap-1 overflow-x-auto" aria-label="Chọn bảng chi tiết">
          {TABS.map(([kk, l]) => <button key={kk} type="button" aria-pressed={tab === kk} onClick={() => setTab(kk)} className={`shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-bold ${tab === kk ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
        </div>
        <div className="mb-1.5"><FreshTag items={["opp", "queries", "pages"].includes(tab) ? frG : tab === "device" ? fr : frA} /></div>
        {err && !det ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-2.5 text-[12px] text-rose-600">
            <AlertTriangle size={14} className="shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 break-words">Không tải được chi tiết: {err}</span>
            <button type="button" onClick={() => setRetry((n) => n + 1)} disabled={busy} className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">Thử lại</button>
          </div>
        ) : !det ? <div className="h-40 animate-pulse rounded-lg bg-slate-50" aria-busy="true" aria-label="Đang tải bảng chi tiết" /> : (<>
          {tab === "opp" && (
            <div className="space-y-4">
              <div>
                <div className="mb-1 flex items-center gap-1 text-[12px] font-extrabold text-slate-700"><TrendingUp size={14} className="text-emerald-500" /> Đẩy lên top 3 (đang vị trí 4–20, nhiều người tìm)</div>
                <Table rows={det.opportunities?.near} empty="Chưa có từ khoá nào ở vị trí 4–20 đủ hiển thị." cols={[...qCols.slice(0, 1), { h: "Hiển thị", right: true, v: (q) => int(q.impressions), s: (q) => q.impressions }, { h: "Vị trí", right: true, v: (q) => pos1(q.position), s: (q) => q.position }, { h: "CTR", right: true, v: (q) => pct1(q.ctr), s: (q) => q.ctr }, { h: "Thêm nếu top 3", right: true, v: (q) => <b className="text-emerald-600">+{int(q.gain)} click</b>, s: (q) => q.gain }]} />
              </div>
              <div>
                <div className="mb-1 flex items-center gap-1 text-[12px] font-extrabold text-slate-700"><Info size={14} className="text-amber-500" /> Top 3 nhưng ít người bấm → sửa tiêu đề / mô tả</div>
                <Table rows={det.opportunities?.lowCtr} empty="Không có từ khoá top 3 bị CTR thấp." cols={[...qCols.slice(0, 1), { h: "Vị trí", right: true, v: (q) => pos1(q.position), s: (q) => q.position }, { h: "CTR", right: true, v: (q) => <span className="text-rose-600">{pct1(q.ctr)}</span>, s: (q) => q.ctr }, { h: "CTR thường gặp", right: true, v: (q) => pct1(expectedCtr(q.position)) }, { h: "Thêm nếu đạt", right: true, v: (q) => <b className="text-emerald-600">+{int(q.gain)} click</b>, s: (q) => q.gain }]} />
              </div>
              {det.losingPages?.length > 0 && (
                <div>
                  <div className="mb-1 flex items-center gap-1 text-[12px] font-extrabold text-slate-700"><TrendingDown size={14} className="text-rose-500" /> Trang đang tụt click</div>
                  <Table rows={det.losingPages} cols={[{ h: "Trang", wide: true, v: (p) => <Name t={short(p.name)} href={p.name} />, s: (p) => p.name }, { h: "Click", right: true, v: (p) => <span>{int(p.clicks)} <span className="text-slate-400">/ trước {int(p.prev.clicks)}</span></span>, s: (p) => p.clicks }, { h: "Vị trí", right: true, v: (p) => <span>{pos1(p.position)} <Delta cur={p.position} prev={p.prev.position} lowerBetter abs /></span>, s: (p) => p.position }]} />
                </div>
              )}
            </div>
          )}
          {tab === "queries" && <Table rows={det.queries?.slice(0, 100)} csvName={csvOf("tu-khoa")} cols={[...qCols, { h: "Click kỳ trước", csvOnly: true, csv: (q) => q.prev?.clicks ?? "" }]} />}
          {tab === "pages" && <Table rows={det.pages?.slice(0, 100)} csvName={csvOf("trang-google")} cols={[{ h: "Trang", wide: true, v: (p) => <Name t={short(p.name)} href={p.name} />, s: (p) => p.name }, ...qCols.slice(1)]} />}
          {tab === "channels" && <Table rows={det.channels} csvName={csvOf("nhom-kenh")} cols={[{ h: "Kênh", v: (c) => <b className="text-slate-700">{c.name}</b>, s: (c) => c.name }, { h: "Phiên", right: true, v: (c) => <span>{int(c.cur.sessions)} <Delta cur={c.cur.sessions} prev={c.prev.sessions} /></span>, s: (c) => c.cur.sessions }, { h: "Người dùng", right: true, sm: true, v: (c) => int(c.cur.activeUsers), s: (c) => c.cur.activeUsers }, { h: "Tương tác", right: true, v: (c) => (c.cur.engagementRate != null ? pct1(c.cur.engagementRate * 100) : "—"), s: (c) => c.cur.engagementRate, csv: (c) => er100(c.cur), csvH: "Tương tác %" }, { h: "Sự kiện chính", right: true, v: (c) => <span>{int(c.cur.keyEvents)} <Delta cur={c.cur.keyEvents} prev={c.prev.keyEvents} /></span>, s: (c) => c.cur.keyEvents }]} />}
          {tab === "landing" && <Table rows={det.landing} csvName={csvOf("trang-dich")} cols={[{ h: "Trang đích", wide: true, v: (l) => <Name t={l.landingPagePlusQueryString} href={`https://${site.domain}${l.landingPagePlusQueryString}`} />, s: (l) => l.landingPagePlusQueryString }, { h: "Phiên", right: true, v: (l) => int(l.sessions), s: (l) => l.sessions }, { h: "Tương tác", right: true, v: (l) => <span className={l.engagementRate < 0.4 ? "font-bold text-rose-600" : ""}>{pct1(l.engagementRate * 100)}</span>, s: (l) => l.engagementRate, csv: (l) => er100(l), csvH: "Tương tác %" }, { h: "TG TB", right: true, sm: true, v: (l) => dur(l.averageSessionDuration), s: (l) => l.averageSessionDuration, csvH: "TG TB (giây)" }, { h: "Sự kiện chính", right: true, v: (l) => int(l.keyEvents), s: (l) => l.keyEvents }]} />}
          {tab === "sources" && (
            <div>
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400"><span className="min-w-0 flex-1">Bấm 1 dòng để xem nguồn gốc chi tiết (nguồn / phương tiện GA4). Tương tác thấp (&lt;40%) = khách vào rồi thoát nhanh.</span>{srcRows.length > 0 && <CsvButton onClick={srcCsv} />}</div>
              <div className="overflow-x-auto">
                <table className="w-full text-[12px] sm:min-w-[640px]">
                  <thead><tr className="border-b border-slate-100 text-left text-[10px] uppercase tracking-wide text-slate-400">{SRC_COLS.map(([h, , num, sm], i) => <SortTh key={h} label={h} on={srcSort?.i === i} dir={srcSort?.dir} onClick={() => toggleSrc(i, !!num)} className={`py-2 pr-3 ${num ? "text-right" : ""} ${sm ? "hidden sm:table-cell" : ""}`} />)}</tr></thead>
                  <tbody>{srcRows.map((g) => (<Fragment key={g.key}>
                    <tr data-toggle onClick={() => setOpenSrc(openSrc === g.key ? null : g.key)} className="cursor-pointer border-b border-slate-50 hover:bg-slate-50">
                      {/* 03/12: nút thật trong ô đầu (Tab + Enter mở/đóng, aria-expanded) — trước chỉ bấm chuột vào dòng được. Nút không tự bắt click: click nổi lên dòng → không đảo 2 lần */}
                      <td className="py-1.5 pr-3"><button type="button" aria-expanded={openSrc === g.key} aria-label={`${g.label}: ${openSrc === g.key ? "ẩn" : "xem"} ${g.items.length} nguồn chi tiết`} className="flex min-h-6 items-center gap-1.5 text-left font-bold text-slate-700"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.color }} />{g.label}<span className="whitespace-nowrap text-[10px] font-semibold text-slate-400">{openSrc === g.key ? "▾" : "▸"} {g.items.length}</span></button></td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{int(g.cur.sessions)} <Delta cur={g.cur.sessions} prev={g.prev.sessions} /></td>
                      <td className="hidden py-1.5 pr-3 text-right tabular-nums sm:table-cell">{pct1(g.share)}</td>
                      <td className="hidden py-1.5 pr-3 text-right tabular-nums sm:table-cell">{int(g.cur.activeUsers)}</td>
                      <td className={`py-1.5 pr-3 text-right tabular-nums ${g.cur.engagementRate != null && g.cur.engagementRate < 0.4 ? "font-bold text-rose-600" : ""}`}>{g.cur.engagementRate != null ? pct1(g.cur.engagementRate * 100) : "—"}</td>
                      <td className="py-1.5 pr-3 text-right tabular-nums">{int(g.cur.keyEvents)} <Delta cur={g.cur.keyEvents} prev={g.prev.keyEvents} /></td>
                    </tr>
                    {openSrc === g.key && g.items.slice(0, 30).map((it) => (
                      <tr key={g.key + it.src + it.med} className="border-b border-slate-50 bg-slate-50/60 text-slate-500">
                        <td className="break-all py-1 pl-6 pr-3">{it.src} <span className="text-slate-400">/ {it.med}</span></td>
                        <td className="py-1 pr-3 text-right tabular-nums">{int(it.cur.sessions)}</td><td className="hidden sm:table-cell" />
                        <td className="hidden py-1 pr-3 text-right tabular-nums sm:table-cell">{int(it.cur.activeUsers)}</td>
                        <td className="py-1 pr-3 text-right tabular-nums">{it.cur.engagementRate != null ? pct1(it.cur.engagementRate * 100) : "—"}</td>
                        <td className="py-1 pr-3 text-right tabular-nums">{int(it.cur.keyEvents)}</td>
                      </tr>
                    ))}
                  </Fragment>))}</tbody>
                </table>
              </div>
            </div>
          )}
          {tab === "events" && (() => {
            const ev = (det.events || []).filter((e) => showAuto || !e.auto);
            return (
              <div>
                <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                  <span><Star size={11} className="inline text-amber-500" /> = sự kiện chính (GA4 tính là chuyển đổi)</span>
                  <label className="ml-auto flex min-h-6 items-center gap-1 font-semibold text-slate-500"><input type="checkbox" checked={showAuto} onChange={(e) => setShowAuto(e.target.checked)} /> Hiện cả sự kiện tự động (xem trang, cuộn…)</label>
                </div>
                <Table rows={ev} csvName={csvOf("su-kien")} empty="Chưa có sự kiện hành động nào (ngoài xem trang). Nên cài đo: bấm gọi, bấm Zalo, gửi form, đặt hàng…" cols={[
                  { h: "Sự kiện", wide: true, v: (e) => <div className="min-w-0"><div className="flex items-center gap-1 font-bold text-slate-700">{e.key && <Star size={12} className="shrink-0 fill-amber-400 text-amber-500" />}{e.label || e.name}{e.auto && <span className="text-[10px] font-semibold text-slate-400">tự động</span>}</div>{e.label && <div className="text-[10.5px] text-slate-400">{e.name}</div>}</div>, s: (e) => e.label || e.name },
                  { h: "Tên GA4", csvOnly: true, csv: (e) => e.name },
                  { h: "Sự kiện chính", csvOnly: true, csv: (e) => (e.key ? "Có" : "") },
                  { h: "Số lần", right: true, v: (e) => <span>{int(e.cur.eventCount)} <Delta cur={e.cur.eventCount} prev={e.prev.eventCount} /></span>, s: (e) => e.cur.eventCount },
                  { h: "Số người", right: true, v: (e) => int(e.cur.totalUsers), s: (e) => e.cur.totalUsers },
                  { h: "Lần/người", right: true, sm: true, v: (e) => (e.cur.totalUsers ? (e.cur.eventCount / e.cur.totalUsers).toFixed(1).replace(".", ",") : "—"), s: (e) => (e.cur.totalUsers ? e.cur.eventCount / e.cur.totalUsers : null) },
                  { h: "Kỳ trước", right: true, sm: true, v: (e) => int(e.prev.eventCount), s: (e) => e.prev.eventCount },
                ]} />
                {(det.events || []).some((e) => e.name === "form_submit" && e.key && (e.cur.eventCount || 0) > (e.cur.totalUsers || 0) * 2) && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[11.5px] text-amber-800">⚠ "Gửi form" đang là sự kiện chính nhưng mỗi người gửi trung bình nhiều lần → có thể GA4 đếm cả ô tìm kiếm/form phụ. Nên kiểm tra lại cấu hình sự kiện chính.</div>}
              </div>
            );
          })()}
          {tab === "device" && (![det.gscDevices, det.gaDevices, det.cities].some((l) => l?.length)
            ? <div className="py-4 text-center text-xs text-slate-400">Chưa có số thiết bị / khu vực trong kỳ này</div> : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {det.gscDevices && <BarList title="Google tìm kiếm theo thiết bị" unit="Click" color="#4285F4"
                rows={det.gscDevices.map((r) => ({ label: deviceVi(r.keys[0]), value: r.clicks, sub: `vị trí ${pos1(r.position)} · CTR ${pct1(r.ctr)}` }))} />}
              {det.gaDevices && <BarList title="Người vào web theo thiết bị" unit="Phiên" color="#10b981"
                rows={det.gaDevices.map((r) => ({ label: deviceVi(r.deviceCategory), value: r.sessions, sub: `tương tác ${pct1(r.engagementRate * 100)}${r.keyEvents ? ` · ${int(r.keyEvents)} CĐ` : ""}` }))} />}
              {det.cities && <BarList title="Khu vực (thành phố)" unit="Người dùng" color="#f59e0b"
                rows={det.cities.filter((r) => r.city).map((r) => ({ label: r.city === "(not set)" ? "Không rõ" : r.city, value: r.activeUsers, sub: r.keyEvents ? `${int(r.keyEvents)} CĐ` : "" }))} />}
            </div>
          ))}
        </>)}
      </Card>
    </div>
  );
}

// Câu trả lời đầu trang: tổng click + web nào đang giảm / tăng mạnh nhất
// 03/12: hết kẹt "Đang lấy số các web…" mãi khi KHÔNG web nào có số Google (kỳ Hôm nay — Search Console trễ ~2 ngày;
// web chỉ gắn GA4; hoặc tải lỗi) — giờ nói rõ lý do. Đang tải dở thì ghi "đang tải x/y web".
export function WebAnswer({ sites, get, tot, gscLast, R }) {
  const loaded = sites.filter((s) => get(s));
  const L = loaded.map((s) => ({ s, x: get(s) })).filter((o) => o.x.gsc);
  const prog = loaded.length < sites.length ? ` · đang tải ${loaded.length}/${sites.length} web` : "";
  if (!L.length) {
    if (prog) return <AnswerCard eyebrow={`Website · Search Console + GA4${prog}`} title="Đang lấy số các web…" />;
    const failed = loaded.filter((s) => hasErrors(get(s))).length;
    const ga = tot.users || tot.conv ? `GA4: ${int(tot.users)} người dùng · ${int(tot.conv)} lượt sự kiện chính` : "";
    const title = !R?.gsc ? "Google chưa có số cho kỳ này (Search Console trễ ~2 ngày)" : failed ? `Không lấy được số Google của ${failed} web` : "Chưa web nào có số Google trong kỳ này";
    return <AnswerCard eyebrow="Website · Search Console + GA4" title={title} desc={[ga, failed ? "Bấm Thử lại ở thẻ web bị lỗi." : ""].filter(Boolean).join(" — ") || undefined} />;
  }
  const d = (o) => pctChange(o.x.gsc.cur.clicks, o.x.gsc.prev.clicks);
  const down = L.filter((o) => ["down", "warn"].includes(o.x.verdict?.key) && d(o) != null && d(o) < 0 && o.x.gsc.prev.clicks >= 20).sort((a, b) => (d(a) ?? 0) - (d(b) ?? 0));
  const best = L.filter((o) => o.x.gsc.cur.clicks >= 20 && d(o) > 10).sort((a, b) => d(b) - d(a))[0];
  const dt = pctChange(tot.clicks, tot.pClicks);
  const title = `${int(tot.clicks)} click Google${dt != null ? ` (${dt >= 0 ? "+" : "−"}${int(Math.abs(dt))}%)` : ""}, ${down.length ? `${down.length} web đang giảm` : "không web nào giảm click"}`;
  const desc = [down.slice(0, 2).map((o) => `${o.s.domain} −${int(Math.abs(d(o)))}% click`).join(" · "), best && `Tăng tốt nhất: ${best.s.domain} +${int(d(best))}%`].filter(Boolean).join(" — ");
  return <AnswerCard eyebrow={`Website · ${L.length} web có số${prog}`} title={title} desc={desc || "Các web giữ ổn định so với kỳ trước."} live={gscLast ? `Số Google tới ngày ${dm(gscLast)}` : "Số Google trễ ~2 ngày"} />;
}

// 03/12: tự làm mới khi ĐANG XEM trang (tab ẩn thì dừng; quay lại mà số đã cũ quá 30 phút → tải ngay). GA4 cập nhật trong ngày,
// Search Console 1 lần/ngày → 30 phút là đủ mới mà không tốn lượt gọi Google. Số cũ vẫn hiện trong lúc tải số mới.
export const WEB_AUTO_MS = 30 * 60000;

export default function Web() {
  const { isOwner, ownerId, perms = [], settings = {}, setSettings } = useData();
  const member = !!ownerId && !isOwner; // tài khoản phụ → dữ liệu đi qua máy chủ (không lộ khoá)
  const canView = isOwner || perms.includes("web");
  const [days, setDays] = usePeriod("30d"); // { key, since, until } — nhớ chung với Quảng cáo / Fanpage
  const [raw, setRaw] = useState(null); // { props, conn } từ Google — ẩn web / đổi GA4 chỉ ghép lại tại chỗ, không tải lại
  const [err, setErr] = useState("");
  // Web đang xem nằm trên URL (?site=…) → nút Back điện thoại quay về danh sách, mở link thẳng vào chi tiết
  const [sp, setSp] = useSearchParams();
  const loc = useLocation(), nav = useNavigate();
  const sel = sp.get("site");
  // gen = số lần Làm mới (tay hoặc tự động). 03/12: thay `tick` cũ — làm mới không còn xoá trắng các thẻ (giữ số cũ tới khi có số mới)
  const [gen, setGen] = useState(0);
  const lastRef = useRef(Date.now());
  const [aiState, setAiState] = useState({});
  const [showHidden, setShowHidden] = useState(false);
  const [view, setView] = useState(() => loadView("qws_web_view"));
  const hidden = settings.webHidden || [];
  const gaOverride = settings.webGa || {};
  const hidKey = JSON.stringify(hidden), gaKey = JSON.stringify(gaOverride);
  const R = useMemo(() => rangesOf(days), [days]);
  const meta = useMemo(() => (raw ? buildSites(raw.props, raw.conn, { hidden, gaOverride }) : { sites: null, hiddenSites: [], gaProps: [], conn: null }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [raw, hidKey, gaKey]);
  const sites = meta.sites;

  useEffect(() => {
    if (!canView || !ownerId) return;
    // 02/12: KHÔNG xoá cache khi mở trang (trước mỗi lần vào là tải lại toàn bộ) — cache ≤10 phút; nút "Làm mới" mới xoá
    let alive = true; setErr("");
    if (isOwner) { const old = seenGet(`web:${ownerId}:props`, "30d", ALWAYS); if (old) setRaw((r) => r || old.v); }
    listGoogleProps(gen > 0).then((r) => { if (!alive) return; setRaw(r); if (isOwner) seenSet(`web:${ownerId}:props`, "30d", ALWAYS, r); }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [canView, member, isOwner, ownerId, gen]);

  // Chỉ tải web chưa có số cho kỳ này / lần làm mới này (đổi GA4 1 web → chỉ web đó tải lại) — xem lib/webSums.js
  const S = useSiteSums(sites, R, gen, isOwner ? { uid: ownerId, period: days.key } : null); // chủ: nhớ số lần trước trên máy
  const { get, busy: isBusySite, retry } = S;

  const refresh = useCallback(() => { clearWebCache(); lastRef.current = Date.now(); setGen((g) => g + 1); }, []);
  useVisibleRefresh(refresh, WEB_AUTO_MS, canView && !!ownerId, () => lastRef.current);

  // Tổng / độ mới / danh sách đã xếp: tính 1 lần mỗi khi có số mới (03/12: trước tính lại ở MỌI lần vẽ, kể cả khi chỉ mở ngăn chi tiết)
  const tot = useMemo(() => {
    const t = { clicks: 0, pClicks: 0, users: 0, pUsers: 0, conv: 0, pConv: 0 };
    for (const s of sites || []) {
      const v = get(s); if (!v) continue;
      t.clicks += v.gsc?.cur.clicks || 0; t.pClicks += v.gsc?.prev.clicks || 0;
      t.users += v.ga?.cur.activeUsers || 0; t.pUsers += v.ga?.prev.activeUsers || 0;
      t.conv += v.ga?.cur.keyEvents || 0; t.pConv += v.ga?.prev.keyEvents || 0;
    }
    return t;
  }, [sites, get]);
  // Ngày mới nhất có số trên tất cả web (Google / GA4) — hiện "Số tới ngày dd/mm" ở ô tổng
  const fresh = useMemo(() => {
    const L = (sites || []).map((s) => get(s)?.fresh);
    return { gsc: latestOf(L.map((f) => f?.gsc?.last)), ga: latestOf(L.map((f) => f?.ga?.last)) };
  }, [sites, get]);
  const lists = useMemo(() => {
    if (!sites) return null;
    // Web đã tải số mà không có click Google lẫn người dùng → gom xuống cuối (đỡ hàng loạt ô trống).
    // 03/12: web TẢI LỖI không tính là "chưa có số" — trước bị gom vào mục ẩn cuối trang, không thấy lỗi lẫn nút Thử lại
    const isEmpty = (s) => { const x = get(s); return !!x && !hasErrors(x) && !(x.gsc?.cur.clicks > 0) && !(x.ga?.cur.activeUsers > 0); };
    const shown = [], empty = [], failed = [];
    for (const s of sites) { (isEmpty(s) ? empty : shown).push(s); if (hasErrors(get(s))) failed.push(s); }
    shown.sort((a, b) => (get(b)?.gsc?.cur.clicks ?? -1) - (get(a)?.gsc?.cur.clicks ?? -1));
    const rank = shown.filter((s) => get(s)).map((s) => { const x = get(s), g = x.gsc, a = x.ga;
      return { key: s.domain, name: s.domain, sub: [hasErrors(x) && "⚠ lỗi tải số", g && `${k(g.cur.impressions)} hiển thị`, a && `${k(a.cur.activeUsers)} người dùng`, a?.cur.keyEvents ? `${k(a.cur.keyEvents)} lượt sự kiện chính` : null].filter(Boolean).join(" · "),
        value: g?.cur.clicks || 0, text: g ? int(g.cur.clicks) : "—", tone: "a", delta: g ? pctChange(g.cur.clicks, g.prev.clicks) : null,
        icon: <Globe size={15} className="shrink-0 text-indigo-500" aria-hidden="true" /> }; });
    return { shown, empty, failed, rank, loading: sites.filter((s) => !get(s)).length };
  }, [sites, get]);
  const anyBusy = !!sites?.some(isBusySite);

  // Mở / đóng chi tiết: đọc URL qua ref → hàm ổn định, thẻ web (memo) không vẽ lại khi URL đổi
  const navRef = useRef({ sp, setSp });
  useEffect(() => { navRef.current = { sp, setSp }; });
  const openSite = useCallback((d) => { const { sp: q, setSp: set } = navRef.current; const n = new URLSearchParams(q); n.set("site", d); set(n, { state: { qwsList: true } }); }, []);

  if (!canView) return <Card><div className="text-sm text-slate-500">Bạn chưa được cấp quyền xem Hiệu quả Website.</div></Card>;
  const site = sel && sites?.find((s) => s.domain === sel);
  // 03/12: ẩn VÀ hiện lại web đều báo Trung tâm báo cáo + thẻ khách tải lại (trước chỉ lúc ẩn)
  const setHidden = (list) => { dropReportCache(); dropChannelCache(); setSettings({ webHidden: list }); };
  const closeSite = () => { if (loc.state?.qwsList) nav(-1); else { const n = new URLSearchParams(sp); n.delete("site"); setSp(n, { replace: true }); } };
  // Bỏ cache riêng 1 web (đổi GA4) — các web khác giữ nguyên số
  const dropSite = (d) => dropWebCache((key) => key.startsWith(`s|${d}|`) || key.startsWith(`d|${d}|`));
  // 03/12: ẩn web hỏi lại bằng popup của app (bấm nhầm là web biến khỏi trang + Trung tâm báo cáo)
  const hideSite = async (d) => {
    if (!(await ask(`Ẩn ${d} khỏi trang Website và Trung tâm báo cáo? Hiện lại được ở mục "web đã ẩn" cuối trang.`, { ok: "Ẩn web", title: "Ẩn web" }))) return;
    setHidden([...hidden, d]); closeSite();
  };
  const retryFailed = () => lists?.failed.forEach((s) => retry(s));
  const cards = (list) => list.map((s) => <SiteCard key={s.domain} site={s} sum={get(s)} busy={isBusySite(s)} R={R} onOpen={openSite} onRetry={retry} />);

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={days} onChange={setDays} />
          <span className="min-w-0 flex-1 basis-28 text-[11px] leading-snug text-slate-400 sm:basis-40">{dm(R.since)}/{R.since.slice(2, 4)}{R.since !== R.until ? ` → ${dm(R.until)}/${R.until.slice(2, 4)}` : ""} · so với {R.days} ngày liền trước{!R.gsc ? " · Search Console chưa có số (trễ ~2 ngày)" : ""}</span>
          <button type="button" onClick={refresh} aria-busy={anyBusy || undefined} title="Tải lại số mới nhất (trang cũng tự làm mới mỗi 30 phút khi đang mở)" className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-60 sm:min-h-0"><RefreshCw size={13} className={anyBusy ? "animate-spin" : ""} aria-hidden="true" /> <span className="sr-only sm:not-sr-only">{anyBusy ? "Đang tải…" : "Làm mới"}</span></button>
        </div>
        {meta.conn && <div className="mt-1.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-400">Kết nối Google · đồng bộ lúc {gioNgay(meta.conn.last_sync_at)}{meta.conn.last_error ? <span className="break-words text-rose-500"> · lỗi: {meta.conn.last_error}</span> : ""} <InfoTip label="Cách thêm web">Dùng kết nối Google của Văn phòng AI · đồng bộ danh sách web lúc {gioNgay(meta.conn.last_sync_at)}{meta.conn.last_error ? ` · lỗi: ${meta.conn.last_error}` : ""}. Chỉ hiện web/property đang <b>bật</b> bên Văn phòng AI. <b>Thêm web mới:</b> thêm email robot vào Search Console/GA4 của web đó → Văn phòng AI → Kết nối → Google → Làm mới → bật công tắc.</InfoTip></div>}
        <StaleNote wait={S.wait} total={sites?.length || 0} unit="web" />
        {err && <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-600"><AlertTriangle size={14} className="shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1 break-words">Không tải được danh sách web{raw ? " (đang hiện danh sách lần trước)" : ""}: {err}</span><button type="button" onClick={refresh} className="min-h-7 shrink-0 rounded-lg bg-rose-600 px-3 py-1 text-[11.5px] font-bold text-white">Thử lại</button></div>}
      </Card>

      {site && (
        <SideDrawer onClose={closeSite} label={site.domain}>
        <Detail owner={isOwner} site={site} sum={get(site)} R={R} gen={gen} gaProps={meta.gaProps} gaOverride={gaOverride} apiKey={settings.openaiKey} aiReady={settings.aiReady ?? !!settings.openaiKey}
          onGa={(v) => { dropSite(site.domain); dropReportCache(); dropChannelCache(); setSettings({ webGa: { ...gaOverride, [site.domain]: v } }); }}
          onHide={() => hideSite(site.domain)} onBack={closeSite} aiState={aiState} setAiState={setAiState} />
        </SideDrawer>
      )}
      {(<>
        {sites?.length > 0 && <WebAnswer sites={sites} get={get} tot={tot} gscLast={fresh.gsc} R={R} />}
        <div className="grid grid-cols-3 gap-2 sm:gap-3" aria-busy={lists?.loading ? true : undefined}>
          {[["Click Google", tot.clicks, tot.pClicks, MousePointerClick, fresh.gsc], ["Người dùng", tot.users, tot.pUsers, Users, fresh.ga], ["Sự kiện chính", tot.conv, tot.pConv, Target, fresh.ga]].map(([l, c, p, I, fd]) => (
            <div key={l} className="card min-w-0 px-2.5 py-2.5 sm:px-4 sm:py-3"><div className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400 sm:tracking-wide"><I size={11} className="hidden shrink-0 sm:block" aria-hidden="true" /> <span className="truncate leading-tight">{l.replace(" Google", "")}<span className="hidden sm:inline">{l.includes("Google") && " Google"} · tất cả web</span></span></div>{/* 09/12: chưa web nào tải xong → khung chờ, trước hiện "0" như thể không có click */}{!sites || sites.every((s) => !get(s)) ? <div className="mt-1 h-6 w-16 animate-pulse rounded bg-slate-100" role="status" aria-label="Đang tải" /> : <div className="flex flex-wrap items-baseline gap-x-1.5"><span className="text-lg font-extrabold sm:text-xl tabular-nums text-slate-900">{k(c)}</span><Delta cur={c} prev={p} /></div>}
              {fd && <FreshTag compact items={[{ date: fd, until: R.until }]} />}</div>
          ))}
        </div>
        {!sites ? (err ? <Card><div className="py-6 text-center text-sm text-slate-500">Chưa tải được danh sách web — bấm <b>Thử lại</b> ở trên.</div></Card> : <Card><div className="h-24 animate-pulse rounded-lg bg-slate-50" aria-busy="true" aria-label="Đang tải danh sách web" /></Card>) : sites.length === 0 ? (
          <Card><div className="py-8 text-center text-sm text-slate-500">{meta.hiddenSites?.length ? <>Đã ẩn hết {meta.hiddenSites.length} web — bấm <b>web đã ẩn</b> bên dưới để hiện lại.</> : <>Chưa có web nào. Vào <b>Văn phòng AI → Kết nối → Google</b>, thêm email robot vào Search Console / GA4 của web rồi bấm Làm mới.</>}</div></Card>
        ) : (
          <>
          {/* 03/12: web lỗi gom 1 dòng có nút Thử lại tất cả — thấy ngay tổng phía trên đang thiếu số web nào (cả kiểu Xếp hạng lẫn Thẻ) */}
          {lists.failed.length > 0 && (
            <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[12px] font-semibold text-amber-700">
              <AlertTriangle size={14} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 flex-1 break-words">{lists.failed.length} web lỗi khi lấy số ({lists.failed.slice(0, 3).map((s) => s.domain).join(", ")}{lists.failed.length > 3 ? "…" : ""}) — tổng phía trên đang thiếu phần này.</span>
              <button type="button" onClick={retryFailed} disabled={lists.failed.every(isBusySite)} className="min-h-7 shrink-0 rounded-lg bg-amber-600 px-3 py-1 text-[11.5px] font-bold text-white disabled:opacity-50">Thử lại {lists.failed.length} web</button>
            </div>
          )}
          <div className="flex justify-end"><ViewToggle value={view} onChange={(v) => { setView(v); saveView("qws_web_view", v); }} /></div>
          {view === "rank" ? (
            <Leaderboard title="Xếp hạng theo click Google" hint={`bấm 1 web để xem chi tiết · % = so kỳ trước${fresh.gsc ? ` · số Google tới ${dm(fresh.gsc)}` : ""}`} loading={lists.loading > 0}
              rows={lists.rank} onPick={(r) => openSite(r.key)} />
          ) : (
          // 03/12: grid-cols-1 (= minmax(0,1fr)) — cột mặc định co theo chữ dài nhất nên tên miền dài đẩy thẻ tràn ngang ở khổ 390px
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{cards(lists.shown)}</div>)}
          {lists.empty.length > 0 && (
            <details className="group px-3 sm:px-0">
              <summary className="cursor-pointer text-[12px] font-bold text-slate-500 hover:text-slate-700"><span className="group-open:hidden" aria-hidden="true">▸</span><span className="hidden group-open:inline" aria-hidden="true">▾</span> {lists.empty.length} web chưa có số trong kỳ này (Google chưa ghi nhận click / người dùng)</summary>
              <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{cards(lists.empty)}</div>
            </details>
          )}
          </>
        )}
        {meta.hiddenSites?.length > 0 && (
          <div className="px-3 text-[11px] text-slate-400">
            <button type="button" onClick={() => setShowHidden((v) => !v)} aria-expanded={showHidden} className="min-h-6 font-bold hover:text-slate-600">{showHidden ? "▾" : "▸"} {meta.hiddenSites.length} web đã ẩn</button>
            {showHidden && <div className="mt-1 flex flex-wrap gap-1">{meta.hiddenSites.map((s) => <button key={s.domain} type="button" onClick={() => setHidden(hidden.filter((h) => h !== s.domain))} aria-label={`Hiện lại ${s.domain}`} className="flex min-h-6 items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-slate-500 ring-1 ring-slate-200 hover:text-indigo-600"><Eye size={11} aria-hidden="true" /> {s.domain}</button>)}</div>}
          </div>
        )}
      </>)}
    </div>
  );
}
