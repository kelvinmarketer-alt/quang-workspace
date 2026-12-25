// Trung tâm báo cáo (31/10): gom số mọi kênh về TỪNG thương hiệu (khách) — dùng chung cho Tổng quan (lưới sức khoẻ),
// /bao-cao (bảng tổng) và /bao-cao/:id (Thương hiệu 360). Chỉ chủ tải (tài khoản phụ không có quyền đọc hết các kênh).
// Kỳ: 30 ngày kết thúc HÔM QUA (số Google / Facebook ngày hôm nay chưa chốt) so với 30 ngày trước đó.
import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "./supabase.js";
import { listGoogleProps } from "./google.js";
import { buildSites, loadSiteSummary, rangesOf, pctChange, lagDays, daysBetween, verdictOf } from "./webData.js";
import { listPages, loadPageSummary, fbRanges, pageVerdict } from "./fbPages.js";
import { cached, baseKey, clearWebCache } from "./webSums.js";
import { pageCached, pageSumKey, clearPageCache } from "./pageCache.js";
import { seenSet, webSeenKey, pageSeenKey } from "./lastSeen.js";
import { diagnose } from "./adsDiagnose.js";
import { loadBrandKpis, withBrandTargets, withGoalBase } from "./brandKpi.js";
import { installmentsInRange, sumInstallments, projectMetrics } from "./selectors.js";
import { formatShort } from "./format.js";
import { useData } from "./store.jsx";
import { jobKind } from "./selectors.js";
import { fold } from "./text.js";
import { vnToday } from "./vnTime.js";

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function reportPeriod(days = 30) {
  const u = new Date(); u.setDate(u.getDate() - 1);
  const s = new Date(u); s.setDate(s.getDate() - (days - 1));
  return { since: iso(s), until: iso(u), days };
}

// Bỏ dấu + ký tự lạ → so tên (vuadonggoi.vn ↔ "Vua Đóng Gói")
export const squash = (s) => fold(s).replace(/[^a-z0-9]/g, "");
// TK quảng cáo → khách: gắn tay (cust) > "none" = sếp đã bỏ gắn (KHÔNG đoán lại theo tên, 02/12: trước bấm X xong tự gắn lại) > đoán theo tên
export const adsCustomer = (a, customers) => (a.cust === "none" ? null : a.cust || guessCustomer(a.name, customers));
export function guessCustomer(name, customers) {
  const a = squash(name); if (a.length < 3) return null;
  const hit = customers.find((c) => { const b = squash(c.name); return b.length >= 3 && (a.includes(b) || b.includes(a)); });
  return hit?.id || null;
}
export const siteKey = (domain) => String(domain || "").replace(/^www\./, "").split(".")[0];

// ---------- tải số liệu ----------
// 01/12: nhớ trong máy (localStorage, theo tài khoản chủ) thay vì chỉ trong tab — mở tab mới / mở lại app hiện ngay số lần trước
// (≤36 giờ) rồi tự tải số mới phía sau; số còn mới (<20 phút) thì không tải lại. Trước đây mỗi lần mở app chờ ~6 giây.
// 02/12: lần tải có kênh lỗi chỉ coi là "còn mới" 2 phút (trước nhớ cả 20 phút → mất mạng 1 lần là 20 phút không thử lại).
const TTL = 60 * 60000, ERR_TTL = 5 * 60000, STALE = 36 * 3600000, CK = "qws-report-v4"; // v4 (24/12): chấm quảng cáo theo mục tiêu + mốc chung · v3: chuyển sang localStorage + khoá theo tài khoản
let MEM = null;
const lsKey = (uid) => `${CK}:${uid}`;
export const isFresh = (c, key, now = Date.now()) => !!c && c.key === key && now - (c.errAt || c.at) < (c.errors?.length ? ERR_TTL : TTL);
// Dấu vân tay ngắn của cài đặt ảnh hưởng tới đánh giá quảng cáo (chỉ tiêu + kết quả nhập tay) → đổi cài đặt là tải lại
export function settingsSig(adsTargets, adsResults) {
  const str = JSON.stringify([adsTargets || {}, adsResults || []]);
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
export const reportKey = (P, sig) => `${P.since}_${P.until}_${sig}`;
const readAny = (uid) => {
  if (!uid) return null;
  if (MEM && MEM.uid === uid && Date.now() - MEM.at < STALE) return MEM;
  try { const c = JSON.parse(localStorage.getItem(lsKey(uid)) || "null"); if (c && c.uid === uid && Date.now() - c.at < STALE) return (MEM = c); } catch { /* bỏ qua */ }
  return null;
};
const writeCache = (v) => { MEM = v; try { localStorage.setItem(lsKey(v.uid), JSON.stringify(v)); } catch { /* đầy bộ nhớ → chỉ giữ trong RAM */ } };
try { sessionStorage.removeItem("qws-report-v2"); Object.keys(localStorage).filter((k) => k.startsWith("qws-report-v3")).forEach((k) => localStorage.removeItem(k)); } catch { /* bỏ bản cũ */ }

async function pool(list, n, fn) {
  const out = new Array(list.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) { const k = i++; out[k] = await fn(list[k]).catch((e) => ({ error: e.message || String(e) })); } }));
  return out;
}

// 12/12: nhóm kênh — lỗi nhóm nào thì lần sau CHỈ tải lại nhóm đó (trước tải lại cả Meta + Google + Fanpage)
const GROUPS = { ads: "Quảng cáo", web: "Website", pages: "Fanpage" };
// keep = { uid, period } → số từng web / page lấy ở đây cũng cất cho trang Website, Fanpage (mở ra có số ngay, khỏi hỏi Google / Facebook lần 2)
async function loadAll(P, settings, adsResults, only = null, customers = [], keep = null) {
  const errors = [], failed = [];
  const want = (g) => !only || only.includes(g);
  const fail = (g) => (e) => { errors.push(`${GROUPS[g]}: ${e.message}`); failed.push(g); return []; };
  const ads = !want("ads") ? null : (async () => {
    const { data, error } = await supabase.functions.invoke("qws-meta-ads", { body: { since: P.since, until: P.until, compare: true } });
    if (error || data?.error) throw new Error(error?.message || data.error);
    const accounts = (data.accounts || []).filter((a) => !a.error);
    // 24/12: CÙNG THƯỚC với trang Quảng cáo — chỉ lấy tiền chạy tin nhắn chia cho tin nhắn (trước lấy cả tiền tiếp cận/video → "11279% mốc")
    const metaIds = accounts.filter((a) => a.platform !== "google" && !String(a.id).startsWith("g")).map((a) => a.id);
    const [goalRes, brandKpis] = await Promise.all([
      import("./fbAds.js").then((m) => m.loadCampaignGoalsMany(metaIds).then((r) => Object.fromEntries(metaIds.map((id) => [id, r[id]?.v || m.peekCampaignGoals(id)])))).catch(() => ({})),
      loadBrandKpis(),
    ]);
    const { list, goalBase } = withGoalBase(accounts, goalRes);
    const targets = withBrandTargets(settings.adsTargets, accounts, brandKpis, (a) => adsCustomer(a, customers));
    const diag = diagnose(list, { targets, adsResults: adsResults || [], since: P.since, until: P.until, goalBase });
    const v = new Map(diag.accounts.map((d) => [d.id, d]));
    return list.map((a) => ({ id: a.id, name: a.name, platform: a.platform || (String(a.id).startsWith("g") ? "google" : "meta"), group: a.group, cust: a.cust || null,
      spend: a.totals?.spend || 0, results: a.totals?.results || 0, resSpend: a.goalSummary?.spend ?? a.totals?.spend ?? 0, resN: a.goalSummary?.results ?? a.totals?.results ?? 0, prevSpend: a.prev?.spend ?? null, prevResults: a.prev?.results ?? null,
      verdict: v.get(a.id)?.verdict || null }));
  })().catch(fail("ads"));
  const web = !want("web") ? null : (async () => {
    const { props, conn } = await listGoogleProps();
    const { sites } = buildSites(props, conn, { hidden: settings.webHidden || [], gaOverride: settings.webGa || {} });
    const R = rangesOf({ since: P.since, until: P.until });
    const sums = await pool(sites, 20, (s) => cached(`s|${baseKey(s, R)}|0`, () => loadSiteSummary(s, R), (v) => !v?.errors?.length).then((v) => { if (keep && v && !v.errors?.length) seenSet(webSeenKey(keep.uid, s), keep.period, R.key, v); return v; })); // lệnh Google được gom 1 lần gọi máy chủ → chạy song song nhiều web
    return sites.map((s, i) => { const x = sums[i] || {}; return { domain: s.domain,
      clicks: x.gsc?.cur.clicks ?? null, prevClicks: x.gsc?.prev.clicks ?? null, impressions: x.gsc?.cur.impressions ?? null, prevImpressions: x.gsc?.prev.impressions ?? null,
      position: x.gsc?.cur.position ?? null, users: x.ga?.cur.activeUsers ?? null, prevUsers: x.ga?.prev.activeUsers ?? null, conv: x.ga?.cur.keyEvents ?? null, prevConv: x.ga?.prev?.keyEvents ?? null,
      daily: (x.gsc?.daily || []).map((d) => [d.date, d.clicks]), verdict: x.verdict?.key || "na",
      hasGsc: !!s.gsc, hasGa: !!s.ga, gscFirst: x.fresh?.gsc?.first ?? null, gscLast: x.fresh?.gsc?.last ?? null, gaFirst: x.fresh?.ga?.first ?? null, gaLast: x.fresh?.ga?.last ?? null }; });
  })().catch(fail("web"));
  const pages = !want("pages") ? null : (async () => {
    const { pages: list } = await listPages();
    const shown = list.filter((p) => p.enabled !== false && !(settings.fbHidden || []).includes(p.page_id));
    const R = fbRanges({ since: P.since, until: P.until });
    const sums = await pool(shown, 5, (p) => pageCached(pageSumKey(p.page_id, R), () => loadPageSummary(p, R)).then((v) => { if (keep && v?.cur) seenSet(pageSeenKey(keep.uid, "sum", p.page_id), keep.period, R.key, v); return v; }));
    return shown.map((p, i) => { const x = sums[i] || {}; return { id: p.page_id, name: p.name,
      reach: x.cur?.reach ?? null, prevReach: x.prev?.reach ?? null, messages: x.cur?.messages ?? null, prevMessages: x.prev?.messages ?? null,
      engagement: x.cur?.engagement ?? null, prevEngagement: x.prev?.engagement ?? null, verdict: x.verdict?.key || "na", first: x.first ?? null, last: x.last ?? null }; });
  })().catch(fail("pages"));
  const [a, w, p] = await Promise.all([ads, web, pages]);
  const out = { errors, failed };
  if (a) out.ads = a;
  if (w) out.web = w;
  if (p) out.pages = p;
  return out;
}

// Ghép kết quả mới vào bản cũ: nhóm tải được → số mới; nhóm lỗi → giữ số cũ (nếu có)
export function mergeReport(old, fresh) {
  const v = {};
  for (const g of Object.keys(GROUPS)) v[g] = fresh.failed.includes(g) || !(g in fresh) ? (old?.[g] || []) : fresh[g];
  return v;
}

// 22/12: nhớ lúc lấy được số của TỪNG nhóm — nhóm nào lỗi thì hiện số cũ kèm giờ, không hiện "?"
export function okStamps(old, fresh, now = Date.now()) {
  const v = {};
  for (const g of Object.keys(GROUPS)) {
    const before = old?.okAt?.[g] ?? (old?.[g]?.length && !old.failed?.includes(g) ? old.at : null);
    const got = g in fresh && !fresh.failed.includes(g);
    const at = got ? now : before;
    if (at) v[g] = at;
  }
  return v;
}
// Đang lỗi nhưng mọi nhóm lỗi đều còn số cũ → trả giờ của số cũ nhất; có nhóm chưa từng lấy được → null
export function staleAt(data) {
  const f = data?.failed || [];
  if (!data?.errors?.length || !f.length || !f.every((g) => data.okAt?.[g])) return null;
  return Math.min(...f.map((g) => data.okAt[g]));
}
export function atText(ts, now = new Date()) {
  const d = new Date(ts), hm = d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === now.toDateString() ? hm : `${d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })} ${hm}`;
}

// 22/12: đóng / tải lại app giữa lúc đang lấy số → yêu cầu bị huỷ, KHÔNG phải lỗi kênh → đừng nhớ lỗi đó
let LEAVING = false;
if (typeof window !== "undefined") {
  window.addEventListener("beforeunload", () => { LEAVING = true; });
  window.addEventListener("pagehide", () => { LEAVING = true; });
  window.addEventListener("pageshow", () => { LEAVING = false; });
  // beforeunload rồi huỷ (hộp "rời trang?") → người dùng còn ở lại, bấm tiếp là đủ biết
  window.addEventListener("pointerdown", () => { LEAVING = false; });
}
export const isLeaving = () => LEAVING || (typeof document !== "undefined" && document.visibilityState === "hidden");

export function dropReportCache() {
  MEM = null;
  try { Object.keys(localStorage).filter((k) => k.startsWith(CK + ":")).forEach((k) => localStorage.removeItem(k)); } catch { /* bỏ qua */ }
}
const AK = "qws-alerts-v1";
const dropAlertStore = () => { try { Object.keys(localStorage).filter((k) => k.startsWith(AK + ":")).forEach((k) => localStorage.removeItem(k)); } catch { /* bỏ qua */ } };

// 03/12: danh sách cảnh báo quảng cáo 48 giờ (Tổng quan → Thông báo) nhớ trong tab THEO TÀI KHOẢN — trước là 1 biến chung
// của cả tab: đăng xuất rồi đăng nhập tài khoản khác vẫn thấy cảnh báo của người trước cho tới khi tải xong.
let ALERTS = null; // { uid, list }
// 12/12: nhớ thêm vào máy (localStorage) theo tài khoản → mở lại app hiện ngay, không chờ 4–5 giây; < 5 phút thì không tải lại
const ALERT_TTL = 60000; // 25/12: 5 phút → 1 phút (vẫn hiện bản cũ ngay, số mới về thì thay) — trước trang chủ chậm hơn trang Quảng cáo tới 5 phút
const readAlerts = (uid) => {
  if (!uid) return null;
  if (ALERTS && ALERTS.uid === uid) return ALERTS;
  try { const c = JSON.parse(localStorage.getItem(`${AK}:${uid}`) || "null"); if (c && c.uid === uid && Array.isArray(c.list) && Date.now() - c.at < STALE) return (ALERTS = c); } catch { /* bỏ qua */ }
  return null;
};
export const peekAlerts = (uid) => readAlerts(uid)?.list || null;
// 25/12: máy chủ soát lúc :00 :15 :30 :45 → số lấy TRƯỚC lượt soát gần nhất (cộng 1 phút chạy) coi là cũ ngay, không đợi đủ 5 phút
const slot = (t) => Math.floor((t - 60000) / (15 * 60000));
export const alertsFresh = (uid, now = Date.now()) => { const c = readAlerts(uid); return !!c && !!c.at && now - c.at < ALERT_TTL && slot(now) === slot(c.at); };
export const alertsAt = (uid) => readAlerts(uid)?.at || 0;
export const rememberAlerts = (uid, list) => {
  if (!uid) return;
  ALERTS = { uid, list, at: Date.now() };
  try { localStorage.setItem(`${AK}:${uid}`, JSON.stringify(ALERTS)); } catch { /* đầy bộ nhớ → chỉ giữ trong RAM */ }
};
// Quên mọi số đang nhớ của tab (số kênh trong RAM + cảnh báo cả trong máy) — gọi khi đăng xuất / đổi tài khoản
export function dropSessionCaches() { MEM = null; ALERTS = null; dropAlertStore(); }
try {
  supabase.auth.onAuthStateChange((ev, s) => {
    const uid = s?.user?.id || null;
    if (ev === "SIGNED_OUT" || !uid || (ALERTS && ALERTS.uid !== uid) || (MEM && MEM.uid !== uid)) dropSessionCaches();
  });
} catch { /* môi trường không có auth (kiểm thử) */ }


// Bản số liệu đang nhớ (không tải mới) — cho chuông thông báo
export function peekReportData(uid) { return readAny(uid); }

// Hook: số liệu thô các kênh (chỉ chủ). reload(true) = bỏ bộ nhớ, tải lại.
export function useReportData(days = 30) {
  const { isOwner, ownerId, settings = {}, adsResults, customerList } = useData();
  const P = useMemo(() => reportPeriod(days), [days]);
  const sig = useMemo(() => settingsSig(settings.adsTargets, adsResults), [settings.adsTargets, adsResults]);
  const key = reportKey(P, sig);
  const uid = isOwner ? ownerId : null;
  const [st, setSt] = useState(() => ({ data: readAny(uid), loading: false }));
  const load = useCallback((force) => {
    if (!uid) return;
    const c = readAny(uid);
    if (!force && isFresh(c, key)) { setSt({ data: c, loading: false }); return; }
    // số cũ (kỳ trước / quá 60 phút) vẫn hiện trong lúc tải số mới
    setSt((s) => ({ data: s.data || c, loading: true }));
    // 12/12: bản cùng kỳ, còn trong 60 phút, chỉ vài nhóm lỗi → CHỈ tải lại nhóm lỗi, giữ nguyên số nhóm đã có
    const only = !force && c && c.key === key && c.failed?.length && Date.now() - c.at < TTL ? c.failed : null;
    if (force) { clearWebCache(); clearPageCache(); }
    loadAll(P, settings, adsResults, only, customerList || [], { uid, period: `${days}d` }).then((d) => {
      // đang đóng / ẩn app mà có lỗi → bỏ lượt này (giữ bộ nhớ cũ), lần mở sau tải lại
      if (d.errors.length && isLeaving()) { setSt((s) => ({ ...s, loading: false })); return; }
      const old = readAny(uid);
      const merged = { ...mergeReport(old, d), okAt: okStamps(old, d) };
      const v = d.errors.length
        ? { ...merged, key, uid, at: only ? c.at : Date.now(), errors: d.errors, failed: d.failed, errAt: Date.now() } // lỗi tạm → giữ số cũ nhóm lỗi, 5 phút sau thử lại riêng nhóm đó
        : { ...merged, key, uid, at: only ? c.at : Date.now(), errors: [], failed: [] };
      writeCache(v);
      setSt({ data: v, loading: false });
    }).catch((e) => setSt((s) => ({ ...s, loading: false, data: s.data || { errors: [e.message] } })));
  }, [uid, key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(false); }, [load]);
  return { ...st, period: P, reload: () => load(true) };
}

// ---------- ghép theo thương hiệu ----------
// Màu ô: g = tốt · w = cần theo dõi · b = cần xử lý · n = không chạy / chưa có số (24/12: không gọi "chỉ tiêu" — chỉ tiêu là thứ anh đặt ở trang Thương hiệu)
const ADS_TONE = { great: "g", good: "g", ok: "g", warn: "w", fatigue: "w", thin: "w", bad: "b", burn: "b", off: "n" };
const WEB_TONE = { up: "g", flat: "g", warn: "w", down: "b", na: "n", live: "n", off: "n" };
const worst = (tones) => (tones.includes("b") ? "b" : tones.includes("w") ? "w" : tones.includes("g") ? "g" : "n");
const sum = (list, k) => list.reduce((a, x) => a + (Number(x[k]) || 0), 0);
const sumOrNull = (list, k) => (list.some((x) => x[k] != null) ? sum(list, k) : null);
export const monthRange = (d = new Date(), back = 0) => { const s = new Date(d.getFullYear(), d.getMonth() - back, 1), e = new Date(d.getFullYear(), d.getMonth() - back + 1, 0); return [iso(s), iso(e)]; };
export const monthKey = (d = new Date()) => iso(d).slice(0, 7);

// Tự gắn kênh ↔ khách: TK quảng cáo theo "Dự án" đã gắn ở Cài đặt; web/fanpage theo bảng gắn tay (settings.reportLinks), chưa có thì đoán theo tên
export function linkChannels(data, customers, links = {}) {
  const web = {}, page = {};
  for (const s of data?.web || []) { const v = links.web?.[s.domain]; web[s.domain] = v === "none" ? null : v || guessCustomer(siteKey(s.domain), customers); }
  for (const p of data?.pages || []) { const v = links.page?.[p.id]; page[p.id] = v === "none" ? null : v || guessCustomer(p.name, customers); }
  const ads = {};
  for (const a of data?.ads || []) ads[a.id] = adsCustomer(a, customers);
  return { web, page, ads };
}

// Việc trễ của 1 khách: chưa xong, có ngày < hôm nay, gắn khách đó HOẶC tên việc chứa tên khách (≥4 ký tự).
// Dùng chung cho bảng tổng, Tổng quan và trang Thương hiệu 360 → cùng 1 con số.
export function lateTasksFor(tasks, cust, today = vnToday()) {
  if (!cust) return [];
  const nm = squash(cust.name);
  return (tasks || []).filter((t) => t.status !== "done" && t.date && t.date < today && (t.customerId === cust.id || (nm.length >= 4 && squash(t.title).includes(nm))));
}

// Báo cáo tháng: thương hiệu CẦN gửi = đang có job chạy. Dùng chung cho Tổng quan (nhắc từ ngày 25) và Trung tâm báo cáo.
export function reportStatus(rows, reportLog = {}, mk = monthKey()) {
  const due = (rows || []).filter((r) => r.jobs?.length);
  const sent = due.filter((r) => reportLog[r.id]?.[mk]).length;
  return { due: due.length, sent, unsent: due.length - sent };
}

// Kênh có lỗi lấy số không (theo nhãn lỗi "Quảng cáo: …" / "Website: …" / "Fanpage: …")
const CH_ERR = { ads: "Quảng cáo", web: "Website", fp: "Fanpage" };
export const channelError = (data, ch) => (data?.errors || []).some((e) => String(e).startsWith(CH_ERR[ch]));
// Chi quảng cáo kỳ báo cáo: { spend, prev, error } — error = kênh quảng cáo lỗi → hiện "?" chứ không hiện 0
export function adsSpendSummary(data) {
  if (!data) return { spend: null, prev: null, error: false };
  if (channelError(data, "ads") || (!data.ads && data.errors?.length)) {
    const at = data.okAt?.ads;
    if (!at || !data.ads) return { spend: null, prev: null, error: true };
    return { spend: data.ads.reduce((a, x) => a + (Number(x.spend) || 0), 0), prev: data.ads.reduce((a, x) => a + (Number(x.prevSpend) || 0), 0), error: true, staleAt: at };
  }
  if (!data.ads) return { spend: null, prev: null, error: false };
  return { spend: data.ads.reduce((a, x) => a + (Number(x.spend) || 0), 0), prev: data.ads.reduce((a, x) => a + (Number(x.prevSpend) || 0), 0), error: false };
}

// 25/12: màu ô Website / Fanpage chấm theo TỔNG của thương hiệu, cùng thước với trang Website / Fanpage — trước 1 page phụ 1 lượt tiếp cận tụt là cả ô đỏ,
// chữ lại ghi "giảm" dù tổng đang tăng. Kênh con chiếm từ 20% trở lên mà đi xuống → ô vàng để vẫn biết.
const MAIN_SHARE = 0.2;
const hasVerdict = (x) => !["na", "live", "off"].includes(x.verdict);
function channelTone(list, total, size) {
  if (!list.some(hasVerdict)) return "n";
  const t = WEB_TONE[total.key] || "n", all = list.reduce((a, x) => a + size(x), 0);
  const mainDown = t === "g" && list.length > 1 && all > 0 && list.some((x) => size(x) / all >= MAIN_SHARE && ["w", "b"].includes(WEB_TONE[x.verdict]));
  return mainDown ? "w" : t;
}
const drop = (label, d) => (d != null && d < 0 ? `${label} giảm ${Math.abs(Math.round(d))}%` : null); // chỉ nói "giảm" khi số thật sự giảm

export function buildBrandRows({ customers = [], projects = [], tasks = [], data, links, reportLog = {}, today = vnToday() }) {
  const L = linkChannels(data, customers, links);
  const [m0, m1] = monthRange(), [p0, p1] = monthRange(new Date(), 1), mk = monthKey();
  return customers.filter((c) => c.active !== false).map((c) => {
    const cps = projects.filter((p) => p.customerId === c.id);
    const jobs = cps.filter((p) => !p.status || p.status === "doing" || p.status === "paused");
    const cur = sumInstallments(installmentsInRange(cps, m0, m1)), prev = sumInstallments(installmentsInRange(cps, p0, p1));
    const debt = cps.reduce((a, p) => a + projectMetrics(p).debt, 0);
    const ads = (data?.ads || []).filter((a) => L.ads[a.id] === c.id);
    const webs = (data?.web || []).filter((s) => L.web[s.domain] === c.id);
    const pages = (data?.pages || []).filter((p) => L.page[p.id] === c.id);
    const late = lateTasksFor(tasks, c, today).length;

    const spend = sum(ads, "spend"), conv = ads.filter((a) => a.group !== "brand" && a.spend > 0);
    // 24/12: chi phí/KQ chỉ tính tiền chạy tin nhắn, lead, chuyển đổi (bỏ tiền tiếp cận/video) — giống trang Quảng cáo
    const rn = (a) => a.resN ?? a.results ?? 0, rs = (a) => a.resSpend ?? a.spend ?? 0;
    const results = (conv.length ? conv : ads).reduce((t, a) => t + rn(a), 0), resSpend = (conv.length ? conv : ads).reduce((t, a) => t + rs(a), 0);
    const adsCell = !ads.length || !spend ? { v: ads.length ? "Không chạy" : null, t: "n" }
      : { v: results ? `${formatShort(resSpend / results)}/KQ` : `${formatShort(spend)} · 0 KQ`, t: worst((conv.length ? conv : ads).map((a) => ADS_TONE[a.verdict?.key] || "w")), sub: `chi ${formatShort(spend)}` };
    const clicks = sumOrNull(webs, "clicks"), prevClicks = sumOrNull(webs, "prevClicks"), users = sumOrNull(webs, "users"), prevUsers = sumOrNull(webs, "prevUsers"), conv_ = sumOrNull(webs, "conv"), prevConv = sumOrNull(webs, "prevConv");
    const webCell = !webs.length ? { v: null, t: "n" } : { v: clicks != null ? `${clicks.toLocaleString("vi-VN")} click` : users != null ? `${users.toLocaleString("vi-VN")} người` : "—", t: channelTone(webs, verdictOf({ gsc: { cur: { clicks }, prev: { clicks: prevClicks } }, ga: { cur: { activeUsers: users, keyEvents: conv_ }, prev: { activeUsers: prevUsers, keyEvents: prevConv } } }), (s) => s.prevClicks ?? s.prevUsers ?? 0), d: pctChange(clicks, prevClicks) };
    const impr = sumOrNull(webs, "impressions"), prevImpr = sumOrNull(webs, "prevImpressions"), dImpr = pctChange(impr, prevImpr);
    const posW = webs.filter((s) => s.position != null && s.impressions), pos = posW.length ? posW.reduce((a, s) => a + s.position * s.impressions, 0) / sum(posW, "impressions") : null;
    const seoCell = impr == null ? { v: null, t: "n" } : { v: pos != null ? `VT ${pos.toLocaleString("vi-VN", { maximumFractionDigits: 1 })}` : "—", t: dImpr == null ? "w" : dImpr >= -10 ? "g" : dImpr >= -30 ? "w" : "b", d: dImpr, sub: `${formatShort(impr)} hiển thị` };
    const msgs = sumOrNull(pages, "messages");
    const reach = sumOrNull(pages, "reach"), prevReach = sumOrNull(pages, "prevReach"), eng = sumOrNull(pages, "engagement"), prevEng = sumOrNull(pages, "prevEngagement");
    const dReach = pctChange(reach, prevReach); // 24/12: % đứng cạnh "tiếp cận" phải là của tiếp cận (trước là % tin nhắn)
    const fpCell = !pages.length ? { v: null, t: "n" } : { v: msgs != null ? `${msgs.toLocaleString("vi-VN")} tin` : "—", t: channelTone(pages, pageVerdict({ cur: { reach, engagement: eng }, prev: { reach: prevReach, engagement: prevEng } }), (p) => p.prevReach || 0), d: dReach, sub: `${formatShort(reach || 0)} tiếp cận` };
    const sent = reportLog[c.id]?.[mk];
    const repCell = { v: sent ? `Đã gửi ${sent.slice(8, 10)}/${sent.slice(5, 7)}` : "Chưa gửi", t: sent ? "g" : "w" };
    // 09/12 (đợt 2): ô ĐỎ phải nói lý do ngay trong ô (trước chỉ có màu, sếp phải đoán)
    const pc = (d) => (d == null ? "" : ` ${Math.abs(Math.round(d))}%`);
    if (adsCell.t === "b") { const a = (conv.length ? conv : ads).find((x) => ADS_TONE[x.verdict?.key] === "b"); adsCell.why = a?.verdict?.reason || a?.verdict?.label || "giá/KQ vượt mốc"; }
    const dUsers = clicks == null ? pctChange(users, prevUsers) : null; // không có Search Console thì chấm theo người xem
    if (webCell.t === "b") webCell.why = webCell.d != null && webCell.d <= -20 ? drop("click Google", webCell.d) : dUsers != null && dUsers <= -20 ? drop("người xem", dUsers) : drop("chuyển đổi", pctChange(conv_, prevConv));
    if (seoCell.t === "b") seoCell.why = `hiển thị Google giảm${pc(dImpr)}`;
    if (fpCell.t === "b") fpCell.why = dReach != null && dReach <= -25 ? drop("tiếp cận", dReach) : drop("tương tác", pctChange(eng, prevEng));
    const cells = { ads: adsCell, web: webCell, fp: fpCell, seo: seoCell };
    const score = Object.values(cells).reduce((a, x) => a + (x.t === "b" ? 3 : x.t === "w" ? 1 : 0), 0) + late;
    const state = Object.values(cells).some((x) => x.t === "b") || late >= 3 ? "b" : score > 0 ? "w" : Object.values(cells).some((x) => x.t === "g") ? "g" : "n"; // 24/12: "tốt" = MỌI kênh có số đều xanh
    return { c, id: c.id, name: c.name, type: c.type || "remote", logo: c.logo, jobs, cps, revenue: cur.revenue, prevRevenue: prev.revenue, profit: cur.grossProfit, debt, late,
      ads, webs, pages, cells, rep: repCell, score, state, spend, results };
  });
}

// ---------- Kiểm đủ số trước khi gửi báo cáo khách (11/11) ----------
// Mỗi nguồn: ok (đủ) · partial (có số nhưng không phủ hết kỳ) · missing (không có số / lỗi / chưa gắn).
// Cho phép trễ bình thường: Search Console 3 ngày, GA4 & Facebook 1 ngày (số chốt sau nửa đêm).
const TOL = { gsc: 3, ga: 1, fb: 1 };
const dmy = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
// Phủ kỳ: [first,last] so với [since,until] — trả ghi chú khi thiếu đầu / cuối kỳ quá mức cho phép
function coverNote(spans, P, tol) {
  const L = spans.filter((x) => x && x.last);
  if (!L.length || !P?.until) return null;
  const last = L.map((x) => x.last).sort()[0]; // web/page cập nhật CHẬM nhất quyết định
  if (lagDays(last, P.until) > tol) return `số tới ${dmy(last)}`;
  const firsts = L.map((x) => x.first).filter(Boolean).sort();
  const first = firsts[firsts.length - 1]; // web/page có số MUỘN nhất
  if (first && P.since && first > P.since && daysBetween(P.since, first) - 1 > tol) return `số từ ${dmy(first)}`;
  return null;
}
const JOB_NEED = { ADS: "ads", Seo: "seo", Web: "web", Landing: "web" };
export function reportCompleteness(row, data, P = {}) {
  const items = [];
  const add = (key, label, status, note = null) => items.push({ key, label, status, note });
  if (!row) return { items, ok: 0, total: 0, bad: [], loaded: false };
  const loaded = !!data?.at, err = (data?.errors || []).join(" ");
  const need = new Set(row.jobs.filter((p) => !p.status || p.status === "doing").map((p) => JOB_NEED[jobKind(p)]).filter(Boolean));
  const chan = (key, label, list, failRe, hasNum, spans, tol, unlinked) => {
    if (!list.length && !need.has(key)) return; // kênh không dùng → không tính
    if (!loaded) return add(key, label, "missing", "đang lấy số");
    if (failRe.test(err)) return add(key, label, "missing", "lỗi lấy số");
    if (!list.length) return add(key, label, "missing", unlinked);
    if (!list.some(hasNum)) return add(key, label, "missing", "chưa có số trong kỳ");
    const n = spans && coverNote(spans, P, tol);
    add(key, label, n ? "partial" : "ok", n);
  };
  // Doanh thu: kỳ chưa hết mà chưa có đợt thu là bình thường (đầu tháng) → chỉ nhắc nhẹ, không tính thiếu
  if (row.jobs.length) {
    const ended = P.until && P.until < vnToday();
    if (row.revenue > 0) add("rev", "Doanh thu", "ok");
    else if (ended) add("rev", "Doanh thu", "missing", "chưa ghi đợt thu trong kỳ");
  }
  chan("ads", "Quảng cáo", row.ads, /Quảng cáo/, () => true, null, 0, "chưa gắn tài khoản QC");
  chan("web", "Website", row.webs, /Website/, (s) => s.clicks != null || s.users != null,
    row.webs.map((s) => (s.hasGsc === false ? { first: s.gaFirst, last: s.gaLast } : { first: s.gscFirst, last: s.gscLast })), TOL.gsc, "chưa gắn website");
  const gscWebs = row.webs.filter((s) => s.hasGsc !== false);
  if (gscWebs.length || need.has("seo")) chan("seo", "SEO", gscWebs, /Website/, (s) => s.impressions != null, gscWebs.map((s) => ({ first: s.gscFirst, last: s.gscLast })), TOL.gsc, "chưa có Search Console");
  chan("fp", "Fanpage", row.pages, /Fanpage/, (p) => p.reach != null, row.pages.map((p) => ({ first: p.first, last: p.last })), TOL.fb, "chưa gắn fanpage");
  const bad = items.filter((x) => x.status !== "ok");
  return { items, ok: items.length - bad.length, total: items.length, bad, loaded };
}
// "Thiếu số: Fanpage, SEO" — câu ngắn cho popup / chip
export const completenessText = (c) => (c?.bad?.length ? `Thiếu số: ${c.bad.map((x) => x.label).join(", ")}` : "Đủ số các kênh");

// Job đang chạy chưa gắn kênh đo lường (01/11 sếp yêu cầu): ADS cần TK quảng cáo, Seo/Web/Landing cần website,
// Lương cần ít nhất 1 kênh. App/Coaching/Khác không bắt buộc. Sếp bấm "Không cần đo" → settings.measureSkip[projectId] → không báo nữa.
const NEED = { ADS: ["ads", "tài khoản quảng cáo"], Seo: ["web", "website (Search Console)"], Web: ["web", "website (Google)"], Landing: ["web", "website (Google)"], "Lương": ["any", "kênh đo nào (quảng cáo / website / fanpage)"] };
export function missingMeasure(rows, data, skip = {}) {
  if (!data?.at) return [];
  const err = (data.errors || []).join(" ");
  const ok = { ads: !/Quảng cáo/.test(err), web: !/Website/.test(err), any: !err };
  const out = [];
  for (const r of rows) for (const p of r.jobs) {
    if ((p.status && p.status !== "doing") || skip[p.id]) continue;
    const n = NEED[jobKind(p)];
    if (!n || !ok[n[0]]) continue;
    const has = n[0] === "ads" ? r.ads.length : n[0] === "web" ? r.webs.length : r.ads.length + r.webs.length + r.pages.length;
    if (!has) out.push({ id: p.id, custId: r.id, brand: r.name, job: p.name, cat: jobKind(p), need: n[1] });
  }
  return out;
}
