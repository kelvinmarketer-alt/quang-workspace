import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import { RefreshCw, ArrowLeft, Sparkles, Loader2, AlertTriangle, EyeOff, Eye, ExternalLink, Users, MessageCircle, Heart, PlayCircle, ThumbsUp, Clock } from "lucide-react";
import { ResponsiveContainer, ComposedChart, Bar, Line, XAxis, YAxis, Tooltip, CartesianGrid } from "recharts";
import { Card, Badge } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { dropReportCache } from "../lib/reports.js";
import { seenGet, seenSet } from "../lib/lastSeen.js";
import { dropChannelCache } from "../lib/channelCache.js";
import { listPages, loadPageSummary, loadPagePosts, fbRanges, pageVerdict, comparePeriods, sumClicks, topEngaged } from "../lib/fbPages.js";
import InfoTip from "../components/InfoTip.jsx";
import { aiPageAnalysis } from "../lib/ai.js";
import { int, k, pct1, dm, Delta, Spark, Table, AiBox, RangePicker, usePeriod, FreshTag, StaleNote } from "./Web.jsx";
import { DeltaChip } from "../components/ReportKit.jsx";
import { AnswerCard, Leaderboard, SideDrawer, ViewToggle, loadView, saveView } from "../components/ReportKit.jsx";

const pctChange = (c, p) => (c == null || p == null || !p ? null : ((c - p) / Math.abs(p)) * 100);
// 03/12: chỉ số Xếp hạng [khoá, nhãn] — "clicks" cộng từ bài đăng (tải riêng, xem clicks{}), còn lại lấy từ số tổng của page
export const RANK_BY = [["messages", "Tin nhắn mới"], ["reach", "Tiếp cận"], ["engagement", "Tương tác"], ["clicks", "Click"]];
// 03/12: danh sách xếp hạng — THUẦN (kiểm thử được). clicks[id]: undefined = đang tải · null = không lấy được · số = đã cộng
export function fanpageRankRows(pages, sums, clicks, rankBy = "messages") {
  const rows = [], waiting = [];
  for (const p of pages) {
    const x = sums[p.page_id], c = x?.cur;
    if (!c) continue;
    const clk = clicks[p.page_id];
    if (rankBy === "clicks" && clk === undefined) { waiting.push(p.page_id); continue; }
    const value = rankBy === "clicks" ? clk ?? 0 : c[rankBy] || 0;
    const prev = rankBy === "clicks" ? null : x.prev?.[rankBy];
    rows.push({ p, x, value, unknown: rankBy === "clicks" && clk === null, delta: pctChange(value, prev) });
  }
  return { rows: rows.sort((a, b) => b.value - a.value), waiting };
}
const CACHE = new Map();
// nhớ cả lệnh ĐANG tải (không chỉ kết quả) → danh sách page đổi giữa chừng (số cũ → số mới) không gọi máy chủ 2 lần
const cached = (key, fn) => {
  const c = CACHE.get(key);
  if (c && Date.now() - c.at < 600000) return c.p;
  const p = fn();
  CACHE.set(key, { at: Date.now(), p });
  p.catch(() => CACHE.delete(key));
  return p;
};
// 01/12: nhớ số trong máy (theo tài khoản, ≤36 giờ) — mở lại trang / tab mới hiện ngay số lần trước rồi tải mới phía sau
// (trước đây mỗi lần mở chờ ~19 lần gọi máy chủ, mỗi lần 2–3 giây). Đăng xuất là xoá (auth.jsx: qws-swr:).
const FP_TTL = 36 * 3600000;
const fpGet = (k) => { try { const c = JSON.parse(localStorage.getItem("qws-swr:fp:" + k) || "null"); return c && Date.now() - c.at < FP_TTL ? c.v : null; } catch { return null; } };
const fpSet = (k, v) => { try { localStorage.setItem("qws-swr:fp:" + k, JSON.stringify({ at: Date.now(), v })); } catch { /* đầy bộ nhớ → bỏ qua */ } };
const avatar = (id) => `https://graph.facebook.com/${id}/picture?type=square&width=64&height=64`;
const when = (s) => { const d = new Date(s); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

// 02/12: báo khi thẻ lọt vào màn hình (1 lần) → chỉ khi đó mới tải bài đăng để cộng click (trước tải bài của MỌI page ngay khi mở trang)
function useSeen(onSeen) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !onSeen) return undefined;
    if (typeof IntersectionObserver === "undefined") { onSeen(); return undefined; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); onSeen(); } }, { rootMargin: "200px" });
    io.observe(el);
    return () => io.disconnect();
  }, [onSeen]);
  return ref;
}

function PageCard({ p, sum, clk, onOpen, onSeen }) {
  const seenRef = useSeen(onSeen);
  const c = sum?.cur, v = sum?.prev;
  const M = ({ label, val, d }) => (
    <div className="min-w-0"><div className="text-[10px] font-bold uppercase leading-tight tracking-wide text-slate-400">{label}</div><div className="flex items-baseline gap-1"><span className="text-[15px] font-extrabold tabular-nums text-slate-800">{val}</span>{d}</div></div>
  );
  return (
    <button ref={seenRef} onClick={onOpen} className="card block w-full p-3 text-left transition hover:bg-indigo-50/30">
      <div className="flex items-center gap-2">
        <img src={avatar(p.page_id)} alt="" className="h-8 w-8 shrink-0 rounded-full bg-slate-100" />
        <div className="min-w-0 flex-1"><div className="break-words text-[13.5px] font-extrabold leading-tight text-slate-800">{p.name}</div><div className="break-words text-[10.5px] leading-snug text-slate-400">{p.category} · {int(c?.followers ?? p.fans)} theo dõi</div></div>
        {sum?.verdict && <span className="shrink-0"><Badge tone={sum.verdict.tone}>{sum.verdict.label}</Badge></span>}
      </div>
      {!sum ? <div className="mt-3 h-16 animate-pulse rounded-lg bg-slate-100" /> : sum.errors.length ? (
        <div className="mt-2 text-[11px] font-semibold text-amber-600">⚠ {sum.errors[0]}</div>
      ) : (
        <>
          <div className="mt-2 grid grid-cols-3 gap-x-2 gap-y-1.5">
            <M label="Tiếp cận" val={k(c.reach)} d={<Delta cur={c.reach} prev={v.reach} />} />
            <M label="Lượt xem" val={k(c.views)} d={<Delta cur={c.views} prev={v.views} />} />
            <M label="Tương tác" val={k(c.engagement)} d={<Delta cur={c.engagement} prev={v.engagement} />} />
            <M label="Tin nhắn mới" val={k(c.messages)} d={<Delta cur={c.messages} prev={v.messages} />} />
            <M label="Theo dõi ròng" val={(c.netFollows > 0 ? "+" : "") + int(c.netFollows)} d={null} />
            <M label="Xem video" val={k(c.videoViews)} d={<Delta cur={c.videoViews} prev={v.videoViews} />} />
          </div>
          {/* 13/11: click cộng từ bài đăng trong kỳ (page không có chỉ số click riêng) — tải dần sau số chính */}
          <div className="mt-1.5 text-[11px] text-slate-400">Click từ bài đăng: <b className="tabular-nums text-slate-700">{clk === undefined ? "…" : clk === null ? "—" : k(clk)}</b></div>
          <div className="mt-2"><Spark data={sum.daily} field="views" /></div>
        </>
      )}
    </button>
  );
}

// So với kỳ trước (cùng độ dài liền trước): tiếp cận, tương tác, click, tỉ lệ tương tác, tin nhắn — kỳ này / kỳ trước / % đổi
function ComparePanel({ sum, R, clicks, clicksLoading }) {
  const rows = comparePeriods(sum.cur, sum.prev, clicks);
  const fmt = (r, v) => (v == null ? (r.key === "clicks" && clicksLoading ? "…" : "—") : r.unit === "pt" ? pct1(v) : k(v));
  return (
    <Card className="!p-3">
      <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">So với kỳ trước</span>
        <span className="text-[10.5px] text-slate-400">{dm(R.cur[0])}→{dm(R.cur[1])} so với {dm(R.prev[0])}→{dm(R.prev[1])}</span>
        <FreshTag className="sm:ml-auto" items={[{ date: sum.last, until: R.cur[1] }]} />
      </div>
      <div className="divide-y divide-slate-50">
        <div className="grid grid-cols-[minmax(0,1fr)_4.2rem_4.2rem_3.6rem] gap-2 pb-1 text-[10px] font-bold uppercase tracking-wide text-slate-400"><span>Chỉ số</span><span className="text-right">Kỳ này</span><span className="text-right">Kỳ trước</span><span className="text-right">Đổi</span></div>
        {rows.map((r) => (
          <div key={r.key} className="grid grid-cols-[minmax(0,1fr)_4.2rem_4.2rem_3.6rem] items-center gap-2 py-1.5 text-[12.5px]">
            <span className="min-w-0 truncate font-semibold text-slate-700">{r.label}</span>
            <span className="text-right font-extrabold tabular-nums text-slate-900">{fmt(r, r.cur)}</span>
            <span className="text-right tabular-nums text-slate-500">{fmt(r, r.prev)}</span>
            <span className="flex justify-end">{r.unit === "pt"
              ? (r.d == null ? <span className="text-slate-300">—</span> : <span className={`text-[11px] font-bold ${Math.abs(r.d) < 0.05 ? "text-slate-400" : r.d > 0 ? "text-emerald-600" : "text-rose-600"}`}>{r.d > 0 ? "+" : r.d < 0 ? "−" : ""}{Math.abs(r.d).toFixed(1).replace(".", ",")} điểm</span>)
              : r.d == null ? <span className="text-slate-300">—</span> : <DeltaChip d={r.d} />}</span>
          </div>
        ))}
      </div>
      <div className="mt-1 text-[10.5px] leading-snug text-slate-400">Click cộng từ các bài đăng trong từng kỳ{R.hasToday ? " · hôm nay Facebook chưa chốt số nên kỳ này thiếu 1 ngày" : ""}.</div>
    </Card>
  );
}

// Bài kéo tương tác nhất trong kỳ (cảm xúc + bình luận + chia sẻ)
function TopPosts({ posts }) {
  const top = topEngaged(posts, 5);
  return (
    <Card className="!p-3">
      <div className="mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Bài kéo tương tác nhất</div>
      {!top.length ? <div className="py-3 text-center text-[12px] text-slate-400">Chưa có bài nào có tương tác trong kỳ.</div> : (
        <div className="space-y-1.5">
          {top.map((x, i) => (
            <a key={x.id} href={x.url} target="_blank" rel="noreferrer" className="flex items-start gap-2 rounded-xl bg-slate-50 p-2 hover:bg-indigo-50/40">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-indigo-600 text-[11px] font-bold text-white">{i + 1}</span>
              {x.img ? <img src={x.img} alt="" className="h-11 w-11 shrink-0 rounded-md object-cover" loading="lazy" /> : <div className="h-11 w-11 shrink-0 rounded-md bg-slate-100" />}
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-[12px] font-semibold text-slate-700">{x.text || "(không có chữ)"}</div>
                <div className="mt-0.5 flex flex-wrap gap-x-2 text-[10.5px] text-slate-400"><span>{x.type} · {when(x.at)}</span><span><b className="text-slate-600">{int(x.eng)}</b> tương tác ({int(x.reactions)} cảm xúc · {int(x.comments)} bình luận · {int(x.shares)} chia sẻ)</span>{x.clicks > 0 && <span>{int(x.clicks)} click</span>}{x.er != null && <span>TT {pct1(x.er)}</span>}</div>
              </div>
            </a>
          ))}
        </div>
      )}
    </Card>
  );
}

function aiPayload(p, sum, det, R) {
  const c = sum.cur, v = sum.prev, d = (a, b) => { const x = pctChange(a, b); return x == null ? null : Math.round(x); };
  const post = (x) => ({ ngay: x.at.slice(0, 16), loai: x.type, noi_dung: x.text.slice(0, 160), tiep_can: x.reach, xem: x.views, click: x.clicks, cam_xuc: x.reactions, binh_luan: x.comments, chia_se: x.shares, er: x.er != null ? +x.er.toFixed(1) : null });
  return {
    page: p.name, linh_vuc: p.category, so_ngay: R.days, ky: R.cur,
    nguoi_theo_doi: c.followers, theo_doi_moi: c.follows, bo_theo_doi: c.unfollows,
    tiep_can: c.reach, d_tiep_can: d(c.reach, v.reach), luot_xem: c.views, d_luot_xem: d(c.views, v.views),
    tuong_tac: c.engagement, d_tuong_tac: d(c.engagement, v.engagement), cam_xuc: c.reactions,
    tin_nhan_moi: c.messages, d_tin_nhan: d(c.messages, v.messages), vao_trang: c.pageViews, xem_video: c.videoViews,
    bai_trong_ky: det?.posts.length || 0, bai_moi_tuan: det ? +det.perWeek.toFixed(1) : null,
    theo_loai: det?.byType.map((x) => ({ loai: x.label, so_bai: x.n, tiep_can_tb: Math.round(x.reach), tuong_tac_tb: +x.eng.toFixed(1), er_tb: +x.er.toFixed(1) })),
    theo_gio: det?.bySlot.map((x) => ({ khung: x.label, so_bai: x.n, tiep_can_tb: Math.round(x.reach), tuong_tac_tb: +x.eng.toFixed(1) })),
    theo_thu: det?.byDow.map((x) => ({ thu: x.label, so_bai: x.n, tiep_can_tb: Math.round(x.reach) })),
    bai_top: det?.posts.slice(0, 6).map(post),
    bai_kem: det?.posts.length > 8 ? det.posts.slice(-4).map(post) : [],
  };
}

function Detail({ owner, p, sum, R, tick, onBack, onHide, aiState, setAiState, apiKey, aiReady }) {
  const [det, setDet] = useState(null);
  const [err, setErr] = useState("");
  const [retry, setRetry] = useState(0);
  const [sort, setSort] = useState("reach");
  // tick (Làm mới) nằm trong khoá cache → bấm Làm mới là tải lại bài đăng
  useEffect(() => {
    let alive = true; setDet(null); setErr("");
    cached(`posts|${p.page_id}|${R.key}|${tick}`, () => loadPagePosts(p, R)).then((v) => alive && setDet(v)).catch((e) => alive && setErr(e.message || String(e)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.page_id, R.key, tick, retry]);
  // Bài kỳ trước — chỉ để cộng click so sánh (page không có chỉ số click riêng)
  const [prevPosts, setPrevPosts] = useState(null);
  useEffect(() => {
    let alive = true; setPrevPosts(null);
    if (R.partial) return () => { alive = false; };
    const PR = { ...R, cur: R.prev, key: `${R.prev[0]}_${R.prev[1]}` };
    cached(`posts|${p.page_id}|${PR.key}|${tick}`, () => loadPagePosts(p, PR)).then((v) => alive && setPrevPosts(v.posts)).catch(() => alive && setPrevPosts(false));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.page_id, R.key, tick, retry]);
  const clicks = det && prevPosts ? { cur: sumClicks(det.posts), prev: sumClicks(prevPosts) } : det ? { cur: sumClicks(det.posts), prev: null } : null;
  const c = sum?.cur, v = sum?.prev;
  const key = `${p.page_id}|${R.key}`, ai = aiState[key];
  const runAi = async () => {
    setAiState((s) => ({ ...s, [key]: { busy: true } }));
    try { const r = await aiPageAnalysis({ data: aiPayload(p, sum, det, R), apiKey }); setAiState((s) => ({ ...s, [key]: { r } })); }
    catch (e) { setAiState((s) => ({ ...s, [key]: { err: e.message || String(e) } })); }
  };
  const posts = useMemo(() => [...(det?.posts || [])].sort((a, b) => (sort === "at" ? b.at.localeCompare(a.at) : (b[sort] || 0) - (a[sort] || 0))), [det, sort]);
  const KPI = ({ label, val, d, icon: I }) => (
    <div className="bg-white px-3 py-2"><div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-slate-400">{I && <I size={11} />}{label}</div><div className="flex items-baseline gap-1.5"><span className="text-lg font-extrabold tabular-nums text-slate-900">{val}</span>{d}</div></div>
  );
  const best = (l) => (l?.length ? [...l].filter((x) => x.n >= 2).sort((a, b) => b.reach - a.reach)[0] : null);

  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={onBack} className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[12px] font-bold text-slate-600 hover:bg-slate-200"><ArrowLeft size={14} /> Tất cả page</button>
          <img src={avatar(p.page_id)} alt="" className="h-8 w-8 rounded-full bg-slate-100" />
          <a href={`https://facebook.com/${p.page_id}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-lg font-extrabold text-slate-900 hover:text-indigo-600"><span className="truncate">{p.name}</span> <ExternalLink size={14} className="shrink-0 text-slate-300" /></a>
          {sum?.verdict && <Badge tone={sum.verdict.tone}>{sum.verdict.label}</Badge>}
          {owner && <button onClick={onHide} className="ml-auto flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[12px] font-bold text-slate-500 hover:text-rose-600"><EyeOff size={13} /> Ẩn page</button>}
        </div>
        <div className="mt-1 text-[11px] text-slate-400">{dm(R.cur[0])} → {dm(R.cur[1])} · so với {R.days} ngày liền trước<span className="hidden sm:inline"> · "Tiếp cận" = số người xem nội dung cộng theo ngày (chỉ số mới của Facebook)</span></div>
      </Card>

      {c && (
        <div className="grid grid-cols-2 gap-px bg-slate-100 sm:grid-cols-4 xl:grid-cols-8">
          <KPI icon={Users} label="Người theo dõi" val={k(c.followers)} d={<span className={`text-[10.5px] font-bold ${c.netFollows >= 0 ? "text-emerald-600" : "text-rose-600"}`}>{c.netFollows >= 0 ? "+" : ""}{int(c.netFollows)}</span>} />
          <KPI label="Tiếp cận" val={k(c.reach)} d={<Delta cur={c.reach} prev={v.reach} />} />
          <KPI label="Lượt xem" val={k(c.views)} d={<Delta cur={c.views} prev={v.views} />} />
          <KPI icon={Heart} label="Tương tác" val={k(c.engagement)} d={<Delta cur={c.engagement} prev={v.engagement} />} />
          <KPI label="Tỉ lệ tương tác" val={c.er != null ? pct1(c.er) : "—"} d={<Delta cur={c.er} prev={v.er} />} />
          <KPI icon={MessageCircle} label="Tin nhắn mới" val={k(c.messages)} d={<Delta cur={c.messages} prev={v.messages} />} />
          <KPI label="Lượt vào trang" val={k(c.pageViews)} d={<Delta cur={c.pageViews} prev={v.pageViews} />} />
          <KPI icon={PlayCircle} label="Xem video" val={k(c.videoViews)} d={<Delta cur={c.videoViews} prev={v.videoViews} />} />
        </div>
      )}

      {c && !R.partial && (
        <div className="grid gap-3 xl:grid-cols-2">
          <ComparePanel sum={sum} R={R} clicks={clicks} clicksLoading={!det || prevPosts === null} />
          {det ? <TopPosts posts={det.posts} /> : !err && <Card className="!p-3"><div className="h-40 animate-pulse rounded-lg bg-slate-50" /></Card>}
        </div>
      )}

      <div className="grid gap-3 xl:grid-cols-3">
        <Card className="!p-3 xl:col-span-2">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5"><span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Theo ngày</span>{sum?.cur && <FreshTag items={[{ date: sum.last, until: R.cur[1] }]} />}</div>
          <div className="h-56">
            <ResponsiveContainer>
              <ComposedChart data={(sum?.daily || []).map((x) => ({ ...x, day: dm(x.date) }))}>
                <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
                <XAxis dataKey="day" tick={{ fontSize: 10 }} />
                <YAxis yAxisId="l" tick={{ fontSize: 10 }} />
                <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar isAnimationActive={false} yAxisId="l" dataKey="reach" name="Tiếp cận" fill="#818cf8" radius={[3, 3, 0, 0]} />
                <Line isAnimationActive={false} yAxisId="r" dataKey="engagement" name="Tương tác" stroke="#ec4899" strokeWidth={2} dot={false} />
                <Line isAnimationActive={false} yAxisId="r" dataKey="messages" name="Tin nhắn mới" stroke="#10b981" strokeWidth={2} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="!p-3">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-violet-500" /><span className="text-[14px] font-extrabold">AI phân tích</span>
            <button onClick={runAi} disabled={!det || !c || ai?.busy || !aiReady} className="ml-auto flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">
              {ai?.busy ? <><Loader2 size={13} className="animate-spin" /> Đang phân tích…</> : ai?.r ? "Phân tích lại" : "Phân tích"}
            </button>
          </div>
          {!aiReady && <div className="mt-2 text-[12px] font-semibold text-amber-600">Chưa có API key OpenAI — vào Cài đặt.</div>}
          {ai?.err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600">{ai.err}</div>}
          {det && (
            <div className="mt-3 space-y-1 text-[12px]">
              <div className="flex justify-between"><span className="text-slate-500">Bài đăng trong kỳ</span><b>{det.posts.length} <span className="font-semibold text-slate-400">({det.perWeek.toFixed(1).replace(".", ",")}/tuần)</span></b></div>
              <div className="flex justify-between"><span className="text-slate-500">Tiếp cận TB / bài</span><b>{int(det.avgReach)}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Tương tác TB / bài</span><b>{det.avgEng.toFixed(1).replace(".", ",")}</b></div>
              {best(det.byType) && <div className="flex justify-between"><span className="text-slate-500">Loại bài tốt nhất</span><b className="text-emerald-600">{best(det.byType).label}</b></div>}
              {best(det.bySlot) && <div className="flex justify-between"><span className="text-slate-500">Khung giờ tốt nhất</span><b className="text-emerald-600">{best(det.bySlot).label}</b></div>}
            </div>
          )}
          {!ai?.r && !ai?.busy && <div className="mt-2 text-[12px] leading-snug text-slate-500">AI đọc tiếp cận, tương tác, tin nhắn và từng bài đăng (loại bài, giờ đăng) rồi chỉ ra nên đăng gì, giờ nào, bao nhiêu bài/tuần.</div>}
        </Card>
      </div>

      {ai?.r && <Card className="!p-3"><AiBox r={ai.r} titles={["Nội dung", "Lịch đăng", "Tin nhắn & bán hàng"]} /></Card>}

      <Card className="!p-3">
        {err ? (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 p-2.5 text-[12px] text-rose-600">
            <AlertTriangle size={14} className="shrink-0" /><span className="min-w-0 flex-1">Không tải được bài đăng: {err}</span>
            <button onClick={() => setRetry((n) => n + 1)} className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-[12px] font-bold text-white">Thử lại</button>
          </div>
        ) : !det ? <div className="h-40 animate-pulse rounded-lg bg-slate-50" /> : (<>
          <div className="grid gap-4 md:grid-cols-3">
            {[["Theo loại bài", det.byType], ["Theo khung giờ đăng", det.bySlot], ["Theo thứ trong tuần", det.byDow]].map(([t, l]) => (
              <div key={t}>
                <div className="mb-1 flex items-center gap-1 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{t === "Theo khung giờ đăng" && <Clock size={11} />}{t}</div>
                <Table rows={l} empty="Chưa có bài" cols={[{ h: "", v: (x) => <b className="text-slate-700">{x.label}</b> }, { h: "Bài", right: true, v: (x) => x.n, s: (x) => x.n }, { h: "Tiếp cận TB", right: true, v: (x) => int(x.reach), s: (x) => x.reach }, { h: "Tương tác TB", right: true, v: (x) => x.eng.toFixed(1).replace(".", ","), s: (x) => x.eng }]} />
              </div>
            ))}
          </div>
          <div className="mb-2 mt-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">Bài đăng ({posts.length})</span>
            <span className="ml-auto text-[11px] text-slate-400">Xếp theo:</span>
            {[["reach", "Tiếp cận"], ["eng", "Tương tác"], ["clicks", "Click"], ["er", "Tỉ lệ TT"], ["at", "Mới nhất"]].map(([kk, l]) => (
              <button key={kk} onClick={() => setSort(kk)} className={`min-h-8 rounded-md px-2.5 py-1.5 text-[11.5px] font-bold ${sort === kk ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>
            ))}
          </div>
          <Table rows={posts} resetKey={sort} csvName={`bai-dang-${p.name}-${R.key}`} empty="Không có bài đăng trong kỳ." cols={[
            { h: "Bài", wide: true, v: (x) => (
              <a href={x.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-start gap-2 hover:text-indigo-600">
                {x.img ? <img src={x.img} alt="" className="h-10 w-10 shrink-0 rounded-md object-cover" loading="lazy" /> : <div className="h-10 w-10 shrink-0 rounded-md bg-slate-100" />}
                <div className="min-w-0"><div className="line-clamp-2 text-[12px] font-semibold text-slate-700">{x.text || "(không có chữ)"}</div><div className="text-[10.5px] text-slate-400">{x.type} · {when(x.at)}</div></div>
              </a>
            ), s: (x) => x.text, csvH: "Nội dung" },
            { h: "Loại", csvOnly: true, csv: (x) => x.type },
            { h: "Ngày đăng", csvOnly: true, csv: (x) => x.at },
            { h: "Link", csvOnly: true, csv: (x) => x.url },
            { h: "Tiếp cận", right: true, v: (x) => <span className={x.reach >= (det.avgReach || 0) * 1.5 ? "font-bold text-emerald-600" : ""}>{int(x.reach)}</span>, s: (x) => x.reach },
            { h: "Lượt xem", right: true, sm: true, v: (x) => int(x.views), s: (x) => x.views },
            { h: "Click", right: true, sm: true, v: (x) => int(x.clicks), s: (x) => x.clicks },
            { h: <ThumbsUp size={11} />, right: true, v: (x) => int(x.reactions), s: (x) => x.reactions, csvH: "Cảm xúc" },
            { h: "Bình luận", right: true, sm: true, v: (x) => int(x.comments), s: (x) => x.comments },
            { h: "Chia sẻ", right: true, sm: true, v: (x) => int(x.shares), s: (x) => x.shares },
            { h: "Tỉ lệ TT", right: true, v: (x) => (x.er != null ? pct1(x.er) : "—"), s: (x) => x.er, csvH: "Tỉ lệ TT %" },
          ]} />
        </>)}
      </Card>
    </div>
  );
}

// Câu trả lời đầu trang: tin nhắn mới + page nào kéo tụt
function PageAnswer({ shown, sums, tot }) {
  const L = shown.map((p) => ({ p, x: sums[p.page_id] })).filter((o) => o.x?.cur);
  if (!L.length) return <AnswerCard eyebrow="Fanpage" title="Đang lấy số các page…" />;
  const dm_ = pctChange(tot.msg, tot.pMsg);
  const down = L.filter((o) => ["down", "warn"].includes(pageVerdict(o.x).key)).sort((a, b) => (pctChange(a.x.cur.reach, a.x.prev?.reach) ?? 0) - (pctChange(b.x.cur.reach, b.x.prev?.reach) ?? 0));
  const top = [...L].sort((a, b) => b.x.cur.messages - a.x.cur.messages).slice(0, 2);
  const share = tot.msg ? Math.round((top.reduce((s, o) => s + o.x.cur.messages, 0) / tot.msg) * 100) : 0;
  const title = `${int(tot.msg)} tin nhắn mới${dm_ != null ? ` (${dm_ >= 0 ? "+" : "−"}${Math.abs(Math.round(dm_))}%)` : ""}, ${down.length ? `${down.length} page đang giảm tiếp cận` : "các page giữ ổn định"}`;
  const desc = [top.length && tot.msg ? `${top.map((o) => o.p.name).join(" và ")} chiếm ${share}% tin nhắn` : null, down.length ? `Giảm mạnh: ${down.slice(0, 2).map((o) => o.p.name).join(", ")}` : null].filter(Boolean).join(" · ");
  return <AnswerCard eyebrow={`Fanpage · ${L.length} page`} title={title} desc={desc} live="Số hôm nay chốt sau nửa đêm" />;
}

export default function Fanpage() {
  const { isOwner, ownerId, perms = [], settings = {}, setSettings } = useData();
  const member = !!ownerId && !isOwner; // tài khoản phụ → dữ liệu đi qua máy chủ (không lộ token)
  const canView = isOwner || perms.includes("fanpage");
  const [days, setDays] = usePeriod("30d"); // { key, since, until } — nhớ chung với Quảng cáo / Website
  const [pages, setPages] = useState(null);
  const [meta, setMeta] = useState({});
  const [sums, setSums] = useState({});
  const [clicks, setClicks] = useState({}); // 13/11: click từng page (cộng từ bài đăng), tải 2 page một lúc
  const [wait, setWait] = useState({ ids: [], at: Infinity, failed: 0 }); // page đang chờ số mới · giờ của số lần trước đang hiện
  const [err, setErr] = useState("");
  // Page đang xem nằm trên URL (?page=…) → nút Back điện thoại quay về danh sách, mở link thẳng vào chi tiết
  const [sp, setSp] = useSearchParams();
  const loc = useLocation(), nav = useNavigate();
  const sel = sp.get("page");
  const [tick, setTick] = useState(0);
  const [aiState, setAiState] = useState({});
  const [showHidden, setShowHidden] = useState(false);
  const [view, setView] = useState(() => loadView("qws_fb_view"));
  // 03/12: Xếp hạng chọn được chỉ số (tin nhắn · tiếp cận · tương tác · click) — nhớ trên máy
  const [rankBy, setRankByS] = useState(() => { try { return RANK_BY.some(([kk]) => kk === localStorage.getItem("qws_fb_rank")) ? localStorage.getItem("qws_fb_rank") : "messages"; } catch { return "messages"; } });
  const setRankBy = (v) => { setRankByS(v); try { localStorage.setItem("qws_fb_rank", v); } catch { /* bỏ qua */ } };
  const hidden = settings.fbHidden || [];
  const R = useMemo(() => fbRanges(days), [days]);
  const [want, setWant] = useState(() => new Set()); // page đã hiện thẻ trên màn hình → mới tải bài đăng
  const clkRef = useRef({ gen: 0, done: new Set(), queue: [], running: 0 });
  const seenFns = useRef(new Map());
  const onSeen = useCallback((id) => {
    if (!seenFns.current.has(id)) seenFns.current.set(id, () => setWant((s) => (s.has(id) ? s : new Set(s).add(id))));
    return seenFns.current.get(id);
  }, []);

  useEffect(() => {
    if (!canView || !ownerId) return;
    // 02/12: KHÔNG xoá cache khi mở trang nữa (trước mỗi lần vào là tải lại hết ~9,7s) — số trong cache ≤10 phút; nút "Làm mới" mới xoá
    let alive = true; setErr("");
    if (tick === 0 && !member) { const old = fpGet(`${ownerId}:pages`); if (old) { setPages((p) => p || old.pages); setMeta((m) => (m.pages ? m : old)); } }
    listPages(tick > 0).then((r) => { if (!alive) return; setPages(r.pages); setMeta(r); if (!member) fpSet(`${ownerId}:pages`, r); }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [canView, member, ownerId, tick]);
  const shown = (pages || []).filter((p) => !hidden.includes(p.page_id));
  const isIdle = (p) => { const sm = sums[p.page_id]; return !!sm?.cur && pageVerdict(sm).key === "off"; }; // page không hoạt động → gom xuống cuối, thu gọn
  const hid = (pages || []).filter((p) => hidden.includes(p.page_id));

  useEffect(() => {
    if (!pages) return;
    let alive = true;
    const keep = tick === 0 && !member; // bấm Làm mới → lấy lại hết, số cũ vẫn hiện tới khi số mới về
    const sk = (p, t) => `fp:${ownerId}:${t}:${p.page_id}`;
    // 25/12: số lần trước của cùng nút kỳ hiện ngay (kể cả sang ngày mới, có ghi giờ) → số mới về thì thay
    const old = Object.fromEntries((member ? [] : shown).map((p) => [p.page_id, seenGet(sk(p, "sum"), days.key, R.key)]).filter(([, c]) => c));
    setSums(Object.fromEntries(Object.entries(old).map(([id, c]) => [id, c.v])));
    const need = shown.filter((p) => { const c = old[p.page_id]; return !(keep && c?.same && Date.now() - c.at < 600000); }); // vừa lấy <10 phút → không hỏi lại máy chủ
    setWait({ ids: need.map((p) => p.page_id), at: Math.min(...need.map((p) => old[p.page_id]?.at || Infinity)), failed: 0 });
    need.forEach((p) => cached(`sum|${p.page_id}|${R.key}|${tick}`, () => loadPageSummary(p, R)).then((v) => {
      if (!alive) return;
      const bad = !v.cur && !!old[p.page_id]; // lỗi mà đang có số lần trước → giữ số lần trước
      if (!bad) setSums((o) => ({ ...o, [p.page_id]: v }));
      setWait((w) => ({ ...w, ids: w.ids.filter((x) => x !== p.page_id), failed: w.failed + (bad ? 1 : 0) }));
      if (!member && v.cur) seenSet(sk(p, "sum"), days.key, R.key, v);
    }).catch(() => {}));
    setClicks(Object.fromEntries((member ? [] : shown).map((p) => [p.page_id, seenGet(sk(p, "clk"), days.key, R.key)]).filter(([, c]) => c).map(([id, c]) => [id, c.v])));
    const st = clkRef.current; st.gen++; st.done = new Set(); st.queue = []; st.running = 0; // lượt mới: bỏ hàng chờ tải bài cũ
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, R.key, tick, hidden.join(",")]);

  // 03/12: chế độ Xếp hạng không có thẻ nào lọt màn hình → trước KHÔNG BAO GIỜ tải bài → mất số click.
  // Giờ: đang ở Xếp hạng thì xếp hàng tải bài cho MỌI page có số (vẫn 2 page một lúc, có cache + nhớ trong máy).
  useEffect(() => {
    if (view !== "rank" || !pages) return;
    setWant((s) => { let n = s; for (const p of shown) if (sums[p.page_id]?.cur && !isIdle(p) && !n.has(p.page_id)) { if (n === s) n = new Set(s); n.add(p.page_id); } return n; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, pages, sums, hidden.join(",")]);

  // 02/12: bài đăng (để cộng click) tải LƯỜI — chỉ page có thẻ đã hiện trên màn hình (want), 2 page một lúc
  useEffect(() => {
    if (!pages) return;
    const st = clkRef.current, gen = st.gen;
    const sk = (p) => `fp:${ownerId}:clk:${p.page_id}`;
    for (const p of shown) if (want.has(p.page_id) && !st.done.has(p.page_id)) {
      st.done.add(p.page_id);
      const c = tick === 0 && !member ? seenGet(sk(p), days.key, R.key) : null;
      if (!(c?.same && c.v != null && Date.now() - c.at < 600000)) st.queue.push(p); // vừa lấy <10 phút → thôi
    }
    const worker = async () => {
      st.running++;
      while (st.gen === gen && st.queue.length) {
        const p = st.queue.shift();
        const v = await cached(`posts|${p.page_id}|${R.key}|${tick}`, () => loadPagePosts(p, R)).catch(() => null);
        if (st.gen === gen) { const c = v ? sumClicks(v.posts) : null; setClicks((o) => ({ ...o, [p.page_id]: c })); if (v && !member) seenSet(sk(p), days.key, R.key, c); }
      }
      if (st.gen === gen) st.running--;
    };
    while (st.running < 2 && st.queue.length) worker();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [want, pages, R.key, tick, hidden.join(",")]);


  const tot = useMemo(() => {
    const t = { reach: 0, pReach: 0, eng: 0, pEng: 0, msg: 0, pMsg: 0 };
    for (const s of Object.values(sums)) if (s.cur) { t.reach += s.cur.reach; t.pReach += s.prev?.reach || 0; t.eng += s.cur.engagement; t.pEng += s.prev?.engagement || 0; t.msg += s.cur.messages; t.pMsg += s.prev?.messages || 0; }
    t.er = t.reach ? (t.eng / t.reach) * 100 : null; t.pEr = t.pReach ? (t.pEng / t.pReach) * 100 : null;
    return t;
  }, [sums]);

  if (!canView) return <Card><div className="text-sm text-slate-500">Bạn chưa được cấp quyền xem Hiệu quả Fanpage.</div></Card>;
  const page = sel && pages?.find((p) => String(p.page_id) === sel);
  const setHidden = (l) => { dropReportCache(); dropChannelCache(); setSettings({ fbHidden: l }); };
  const refresh = () => { CACHE.clear(); setTick((t) => t + 1); };
  const openPage = (id) => { const n = new URLSearchParams(sp); n.set("page", id); setSp(n, { state: { qwsList: true } }); };
  const closePage = () => { if (loc.state?.qwsList) nav(-1); else { const n = new URLSearchParams(sp); n.delete("page"); setSp(n, { replace: true }); } };

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={days} onChange={setDays} />
          <span className="min-w-0 flex-1 basis-28 text-[11px] leading-snug text-slate-400 sm:basis-40">{dm(R.cur[0])}/{R.cur[0].slice(2, 4)}{R.cur[0] !== R.cur[1] ? ` → ${dm(R.cur[1])}/${R.cur[1].slice(2, 4)}` : ""} · so với {R.days} ngày liền trước{R.hasToday ? " · số hôm nay Facebook chốt sau nửa đêm" : ""}</span>
          <button onClick={refresh} className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[12px] font-bold text-white sm:min-h-0"><RefreshCw size={13} /> <span className="sr-only sm:not-sr-only">Làm mới</span></button>
        </div>
        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-slate-400">Kết nối Facebook · {meta.conns || 0} token BM{meta.offCount ? ` · ${meta.offCount} page đang tắt` : ""} <InfoTip label="Cách thêm page">Dùng kết nối Facebook của Văn phòng AI. Chỉ hiện page đang <b>bật</b> bên Văn phòng AI. <b>Thêm page mới:</b> gán page cho System User trong Business Manager → Văn phòng AI → Kết nối → Facebook → Làm mới → bật công tắc.</InfoTip></div>
        <StaleNote wait={wait} total={shown.length} unit="page" />
        {err && <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[12px] font-semibold text-rose-600"><AlertTriangle size={14} className="shrink-0" /><span className="min-w-0 flex-1 break-words">Không tải được danh sách page{pages ? " (đang hiện danh sách lần trước)" : ""}: {err}</span><button type="button" onClick={refresh} className="min-h-7 shrink-0 rounded-lg bg-rose-600 px-3 py-1 text-[11.5px] font-bold text-white">Thử lại</button></div>}
      </Card>

      {page && (
        <SideDrawer onClose={closePage} label={page.name}>
        <Detail owner={isOwner} p={page} sum={sums[page.page_id]} R={R} tick={tick} apiKey={settings.openaiKey} aiReady={settings.aiReady ?? !!settings.openaiKey}
          onBack={closePage} onHide={() => { setHidden([...hidden, page.page_id]); closePage(); }} aiState={aiState} setAiState={setAiState} />
        </SideDrawer>
      )}
      {(<>
        {shown.length > 0 && <PageAnswer shown={shown} sums={sums} tot={tot} />}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {[["Tiếp cận", tot.reach, tot.pReach, Users], ["Tương tác", tot.eng, tot.pEng, Heart], ["Tỉ lệ tương tác", tot.er, tot.pEr, ThumbsUp, true], ["Tin nhắn mới", tot.msg, tot.pMsg, MessageCircle]].map(([l, c, p, I, rate]) => (
            <div key={l} className="card min-w-0 px-2.5 py-2.5 sm:px-4 sm:py-3"><div className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400 sm:tracking-wide"><I size={11} className="hidden shrink-0 sm:block" /> <span className="min-w-0 leading-tight">{l}{l === "Tiếp cận" && <span className="hidden sm:inline"> · tất cả page</span>}</span></div>
              <div className="flex flex-wrap items-baseline gap-x-1.5"><span className="text-lg font-extrabold sm:text-xl tabular-nums text-slate-900">{rate ? (c != null ? pct1(c) : "—") : k(c)}</span>{rate ? (c != null && p != null && <span className={`text-[10.5px] font-bold ${Math.abs(c - p) < 0.05 ? "text-slate-400" : c > p ? "text-emerald-600" : "text-rose-600"}`}>{c > p ? "+" : c < p ? "−" : ""}{Math.abs(c - p).toFixed(1).replace(".", ",")} điểm</span>) : <Delta cur={c} prev={p} />}</div>
              {!R.partial && Object.keys(sums).length > 0 && <div className="truncate text-[10.5px] text-slate-400">kỳ trước {rate ? (p != null ? pct1(p) : "—") : k(p)}</div>}</div>
          ))}
        </div>
        {!pages ? (err ? <Card><div className="py-6 text-center text-sm text-slate-500">Chưa tải được danh sách page — bấm <b>Thử lại</b> ở trên.</div></Card> : <Card><div className="h-24 animate-pulse rounded-lg bg-slate-50" aria-busy="true" aria-label="Đang tải danh sách page" /></Card>) : shown.length === 0 ? (
          <Card><div className="py-8 text-center text-sm text-slate-500">{meta.offCount ? <>Có {meta.offCount} page nhưng đang <b>tắt</b> bên Văn phòng AI. Vào <b>Văn phòng AI → Kết nối → Facebook</b> bật công tắc page cần theo dõi.</> : <>Chưa có page nào. Vào <b>Văn phòng AI → Kết nối → Facebook</b> để thêm token Business Manager.</>}</div></Card>
        ) : (
          <>
          <div className="flex justify-end"><ViewToggle value={view} onChange={(v) => { setView(v); saveView("qws_fb_view", v); }} /></div>
          {view === "rank" ? ((() => {
            const { rows, waiting } = fanpageRankRows(shown.filter((p) => !isIdle(p)), sums, clicks, rankBy);
            const lbl = RANK_BY.find(([kk]) => kk === rankBy)?.[1] || "Tin nhắn mới";
            const noSum = shown.filter((p) => sums[p.page_id] && !sums[p.page_id].cur).length;
            return (<>
              <div className="flex flex-wrap items-center gap-1.5 px-1" role="group" aria-label="Xếp hạng theo">
                <span className="text-[11px] font-bold text-slate-400">Xếp theo:</span>
                {RANK_BY.map(([kk, l]) => <button key={kk} type="button" onClick={() => setRankBy(kk)} aria-pressed={rankBy === kk} className={`min-h-7 rounded-lg px-2.5 py-1 text-[11.5px] font-bold ${rankBy === kk ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>)}
              </div>
              <Leaderboard title={`Xếp hạng theo ${lbl.toLowerCase()}`} hint={waiting.length ? `đang cộng click từ bài đăng · còn ${waiting.length} page` : "bấm 1 page để xem chi tiết · % = so kỳ trước của chính chỉ số đang xếp"} loading={shown.some((p) => !sums[p.page_id]) || waiting.length > 0}
                rows={rows.map(({ p, x, value, unknown, delta }) => { const c = x.cur, clk = clicks[p.page_id];
                  return { key: p.page_id, name: p.name,
                    sub: [rankBy !== "messages" && `${int(c.messages)} tin nhắn`, rankBy !== "reach" && `${k(c.reach)} tiếp cận`, rankBy !== "engagement" && `${k(c.engagement)} tương tác`, rankBy !== "clicks" && (clk === undefined ? "click …" : clk === null ? "click —" : `${k(clk)} click`)].filter(Boolean).join(" · "),
                    value, text: unknown ? "—" : rankBy === "messages" ? int(value) : k(value), tone: "a", // 09/12: thanh 1 màu — trước tô theo xu hướng TIẾP CẬN nên xếp theo tin nhắn +139% vẫn hiện thanh đỏ
                    delta, icon: <img src={avatar(p.page_id)} alt="" className="h-7 w-7 shrink-0 rounded-full bg-slate-100" /> }; })}
                onPick={(r) => openPage(r.key)} />
              {noSum > 0 && <div className="px-1 text-[11px] text-amber-600">{noSum} page lỗi số liệu nên không xếp hạng — mở dạng Thẻ để xem lỗi.</div>}
            </>);
          })()) : (
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {shown.filter((p) => !isIdle(p)).map((p) => <PageCard key={p.page_id} p={p} sum={sums[p.page_id]} clk={clicks[p.page_id]} onSeen={onSeen(p.page_id)} onOpen={() => openPage(p.page_id)} />)}
          </div>)}
          {shown.some(isIdle) && (
            <details className="group px-3 sm:px-0">
              <summary className="cursor-pointer text-[12px] font-bold text-slate-500 hover:text-slate-700"><span className="group-open:hidden">▸</span><span className="hidden group-open:inline">▾</span> {shown.filter(isIdle).length} page không hoạt động trong kỳ này (không có tiếp cận / lượt xem)</summary>
              <div className="mt-2 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{shown.filter(isIdle).map((p) => <PageCard key={p.page_id} p={p} sum={sums[p.page_id]} clk={clicks[p.page_id]} onSeen={onSeen(p.page_id)} onOpen={() => openPage(p.page_id)} />)}</div>
            </details>
          )}
          </>
        )}
        {hid.length > 0 && (
          <div className="px-3 text-[11px] text-slate-400">
            <button onClick={() => setShowHidden((v) => !v)} aria-expanded={showHidden} className="font-bold hover:text-slate-600">{showHidden ? "▾" : "▸"} {hid.length} page đã ẩn</button>
            {showHidden && <div className="mt-1 flex flex-wrap gap-1">{hid.map((p) => <button key={p.page_id} onClick={() => setHidden(hidden.filter((h) => h !== p.page_id))} className="flex items-center gap-1 rounded-md bg-white px-2 py-1 font-semibold text-slate-500 ring-1 ring-slate-200 hover:text-indigo-600"><Eye size={11} /> {p.name}</button>)}</div>}
          </div>
        )}
      </>)}
    </div>
  );
}
