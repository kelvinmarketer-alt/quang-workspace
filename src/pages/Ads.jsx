import { Card, StatCard } from "../components/ui.jsx";
import OwnerWait from "../components/OwnerWait.jsx";
import { AlertTriangle, Eye, Loader2, Megaphone, MessageCircle, RefreshCw, Sparkles, Target, TrendingUp, Wallet } from "lucide-react";
import { RangePicker, makePeriod, usePeriod } from "./Web.jsx";
import { SideDrawer, ViewToggle, loadView, saveView } from "../components/ReportKit.jsx";
import { aiAdsAnalysis } from "../lib/ai.js";
import { classifyAdsError, loadHealth, saveHealth, tokenWarnings, updateHealth } from "../lib/adsTokenHealth.js";
import { diagnose, prevCost } from "../lib/adsDiagnose.js";
import { loadBrandKpis, withBrandTargets, withGoalBase } from "../lib/brandKpi.js";
import { loadCampaignGoalsMany, peekCampaignGoals } from "../lib/fbAds.js";
import { rawToName, withAdsNames } from "../lib/adsNames.js";
import { adsCustomer } from "../lib/reports.js";
import { useVisibleRefresh } from "../lib/visibleRefresh.js";
import { todayISO } from "../lib/format.js";
import { useData } from "../lib/store.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { AccountCard, AdsAnswer, AdsRank, AdsTodo, TokenBanner, sumGroup } from "../components/ads/AdsAccount.jsx";
import { AiReport, AlertsPanel, Scorecard, invoke } from "../components/ads/AdsPanels.jsx";
import { dec, dm, int, lsGet, lsSet, vnd } from "../components/ads/adsUtil.jsx";

// ---------- định dạng (kiểu Việt: dấu phẩy thập phân, giống Website / Fanpage) ----------
const REPORT_CACHE = new Map();
// 10/11: nhớ bộ số quảng cáo gần nhất trên máy → mở trang là thấy số cũ ngay (mờ + "Đang tải…"), số mới về thì thay. Trước phải chờ Meta 6–10 giây mới có gì để xem.
const LS_ADS = "qws_ads_last";
const adsSaved = (u) => { try { const o = JSON.parse(lsGet(LS_ADS) || "null"); return o && o.key && o.v && o.u === u ? o : null; } catch { return null; } }; // u = email đang đăng nhập: không hiện số của tài khoản khác trên cùng máy

export default function Ads() {
  const { isOwner, ownerId, ownerPending, perms = [], settings = {}, adsResults = [], myEmail = "", customerList } = useData();
  const canView = isOwner || (!!ownerId && perms.includes("ads")); // tài khoản phụ có quyền Quảng cáo: xem số liệu (máy chủ chỉ cho chế độ đọc)
  const [period, setPeriod] = usePeriod("7d"); // nhớ chung với Website / Fanpage; chưa chọn bao giờ → 7 ngày (09/12: "Hôm nay" quá ít số, cảnh báo nhảy lung tung)
  const [compare, setCompare] = useState(true);
  const [group, setGroupS] = useState(() => (lsGet("qws-ads-group") === "brand" ? "brand" : "conv"));
  const setGroup = (g) => { setGroupS(g); lsSet("qws-ads-group", g); };
  const { since, until } = period;
  const rKey = `${since}|${until}|${compare}`;
  const [rawData, setData] = useState(() => { const o = adsSaved(myEmail); if (o && o.key === rKey && !REPORT_CACHE.has(rKey)) REPORT_CACHE.set(rKey, { at: o.at || 0, v: o.v }); return REPORT_CACHE.get(rKey)?.v || o?.v || null; });
  const data = useMemo(() => withAdsNames(rawData, customerList), [rawData, customerList]); // 25/12: tên khách thay tên đặt trên Facebook / Google
  const alertNames = useMemo(() => rawToName(data?.accounts), [data]);
  const [dataKey, setDataKey] = useState(() => (REPORT_CACHE.get(rKey) ? rKey : adsSaved(myEmail)?.key || "")); // kỳ của số đang hiện
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false); // tải ngầm
  const [err, setErr] = useState("");
  const [aiState, setAiState] = useState({}); // kết quả AI theo "nhóm|từ|đến" → mỗi kỳ hiện đúng phân tích của nó
  const [view, setView] = useState(() => loadView("qws_ads_view"));
  const [openAcc, setOpenAcc] = useState(null); // tài khoản mở trong ngăn chi tiết
  const live = until >= todayISO();
  const stale = !!data && dataKey !== rKey; // số đang hiện là của kỳ khác (đang chờ kỳ mới)
  const reqRef = useRef(0);

  // force = bỏ qua cache (Làm mới) · silent = tải ngầm, không che màn hình, không báo lỗi
  const busyRef = useRef(0); // 03/12: số lượt tải đang chạy → lượt tự làm mới bỏ qua (không gọi chồng 2 lần)
  const triedRef = useRef(0); // 03/12: mốc lần tải gần nhất (kể cả lỗi) → máy chủ lỗi thì 5 phút mới tự thử lại, không dồn 30 giây/lần
  const load = async ({ force = false, silent = false } = {}) => {
    const key = rKey, c = REPORT_CACHE.get(key), id = ++reqRef.current;
    if (!force && c) { // kỳ đã chốt (không có hôm nay): 15 phút mới lấy lại
      setData(c.v); setDataKey(key); setErr("");
      if (Date.now() - c.at < (live ? 300000 : 900000)) { setLoading(false); setSyncing(false); return; }
      silent = true;
    }
    setLoading(!silent); setSyncing(silent);
    if (!silent) setErr("");
    busyRef.current++; triedRef.current = Date.now();
    try {
      const d = await invoke({ since, until, compare });
      REPORT_CACHE.set(key, { at: Date.now(), v: d });
      lsSet(LS_ADS, JSON.stringify({ key, u: myEmail, at: Date.now(), v: d }));
      if (id === reqRef.current) { setData(d); setDataKey(key); setErr(""); }
    } catch (e) { if (id === reqRef.current && !silent) setErr(e.message || String(e)); }
    busyRef.current--;
    if (id === reqRef.current) { setLoading(false); setSyncing(false); }
  };
  useEffect(() => { if (canView) load();   }, [rKey, canView]);
  // Kỳ có HÔM NAY → tự làm mới khi số cũ quá 5 phút (Meta trễ ~15-30 phút so với thực tế).
  // 03/12: CHỈ khi tab đang hiện — tab ẩn thì dừng hẳn, quay lại mà số đã cũ thì tải ngay (lib/visibleRefresh.js)
  useVisibleRefresh(() => { if (!busyRef.current) load({ force: true, silent: true }); }, 300000, canView && live, () => Math.max(REPORT_CACHE.get(rKey)?.at || 0, triedRef.current));

  // Mục tiêu từng chiến dịch Meta (lấy 1 lần/30 phút/TK) → gắn kết quả + chi phí theo mục tiêu. Lỗi → báo + Thử lại
  // 03/12: mọi TK gom 1 lần gọi máy chủ (trước mỗi TK 1 lần)
  const [goals, setGoals] = useState({});
  const [goalErr, setGoalErr] = useState({});
  const goalReq = useRef(new Set());
  const fetchGoals = (list) => {
    const ids = list.filter((id) => !goalReq.current.has(id));
    if (!ids.length) return;
    ids.forEach((id) => goalReq.current.add(id));
    setGoalErr((o) => { if (!ids.some((id) => o[id])) return o; const n = { ...o }; ids.forEach((id) => delete n[id]); return n; });
    const old = {}; // hiện mục tiêu lần trước ngay, số mới về thì thay
    for (const id of ids) { const v = peekCampaignGoals(id); if (v) old[id] = v; }
    if (Object.keys(old).length) setGoals((o) => ({ ...old, ...o }));
    loadCampaignGoalsMany(ids)
      .then((res) => {
        const ok = {}, bad = {};
        for (const id of ids) { const r = res[id]; if (r?.v) ok[id] = r.v; else bad[id] = r?.error || "Facebook lỗi"; }
        setGoals((o) => ({ ...o, ...ok }));
        if (Object.keys(bad).length) setGoalErr((o) => ({ ...o, ...bad }));
      })
      .catch((e) => setGoalErr((o) => ({ ...o, ...Object.fromEntries(ids.map((id) => [id, e.message || String(e)])) })))
      .finally(() => ids.forEach((id) => goalReq.current.delete(id)));
  };
  useEffect(() => {
    fetchGoals((data?.accounts || []).filter((a) => a.platform !== "google" && !a.error && !goals[a.id] && !goalErr[a.id]).map((a) => a.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  const { list: allAccs, goalBase } = useMemo(() => withGoalBase(data?.accounts, goals), [data, goals]);
  // 24/12: mốc chấm lấy từ lib/brandKpi — CÙNG thước với Tổng quan và Trung tâm báo cáo
  const [brandKpis, setBrandKpis] = useState({});
  useEffect(() => { if (!isOwner) return undefined; let on = true; loadBrandKpis().then((v) => on && setBrandKpis(v)); return () => { on = false; }; }, [isOwner]);
  const targets = useMemo(() => withBrandTargets(settings.adsTargets, data?.accounts, brandKpis, (a) => adsCustomer(a, customerList || [])), [settings.adsTargets, data, brandKpis, customerList]);
  const accounts = allAccs.filter((a) => a.group === group);
  const tot = useMemo(() => sumGroup(accounts), [data, group]);
  const prevTot = useMemo(() => {
    if (!data?.prev) return null;
    const ok = accounts.filter((a) => !a.error && a.prev && (!a.currency || a.currency === "VND")); // cùng phạm vi với sumGroup
    const s = { spend: 0, results: 0, impressions: 0, reach: 0 };
    for (const a of ok) for (const k of Object.keys(s)) s[k] += a.prev[k] || 0;
    const c = prevCost(accounts); s.cpr = c.cpr; s.skip = c.skip; s.cpm = s.impressions ? (s.spend / s.impressions) * 1000 : null;
    return s;
  }, [data, group]);

  // 11/11: sổ sức khoẻ token (nhớ trên máy) — cập nhật mỗi lần có số MỚI của đúng kỳ
  const [health, setHealth] = useState(loadHealth);
  useEffect(() => {
    if (!data?.accounts || stale) return;
    setHealth((h) => { const n = updateHealth(h, data.accounts); saveHealth(n); return n; });
  }, [data, stale]);
  const tokenWarns = useMemo(() => (data?.accounts && !stale ? tokenWarnings(health, data.accounts) : []), [health, data, stale]);
  const officeTokErr = useMemo(() => Object.entries(goalErr).filter(([, m]) => classifyAdsError(m) === "token").map(([id]) => ({ id, name: (data?.accounts || []).find((a) => a.id === id)?.name || id })), [goalErr, data]);

  const diag = useMemo(() => (data ? diagnose(accounts, { targets, adsResults, since, until, goalBase }) : null), [allAccs, goalBase, group, targets, adsResults, since, until]);

  const aiKey = `${group}|${since}|${until}`;
  const ai = aiState[aiKey] || {};
  const runAi = async () => {
    const key = aiKey;
    setAiState((s) => ({ ...s, [key]: { busy: true } }));
    try {
      const text = await aiAdsAnalysis({ diagnosis: diag, group, apiKey: settings.openaiKey });
      setAiState((s) => ({ ...s, [key]: { text } }));
    } catch (e) { setAiState((s) => ({ ...s, [key]: { err: e.message || String(e) } })); }
  };
  if (ownerPending) return <OwnerWait />;
  if (!canView) return <Card><div className="text-sm text-slate-500">Bạn chưa được cấp quyền xem Quảng cáo.</div></Card>;

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <RangePicker value={period} onChange={setPeriod} />
          <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-slate-500"><input type="checkbox" checked={compare} onChange={(e) => setCompare(e.target.checked)} />So <span className="hidden sm:inline">với </span>kỳ trước</label>
          <button onClick={() => load({ force: true })} disabled={loading} aria-label="Làm mới" className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><RefreshCw size={13} className={loading || syncing ? "animate-spin" : ""} /><span className="hidden sm:inline">Làm mới</span></button>
        </div>
        <div className="mt-2 text-[11px] text-slate-400">
          {dm(since)}{since !== until && " → " + dm(until)}
          {data?.updatedAt && !stale && ` · cập nhật ${new Date(data.updatedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`}
          {live && " · Meta trễ 15–30 phút"}
          {data?.prev && !stale && ` · kỳ trước ${dm(data.prev.since)} → ${dm(data.prev.until)}`}
        </div>
        {/* 03/12: lỗi có nút Thử lại; đang có số cũ thì nói rõ đang hiện số cũ */}
        {err && (
          <div role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-2 text-xs text-rose-700">
            <AlertTriangle size={14} className="shrink-0" />
            <span className="min-w-0 flex-1 break-words">Lỗi tải số liệu{data ? " (đang hiện số lần trước)" : ""}: {err}</span>
            <button type="button" onClick={() => load({ force: true })} disabled={loading} className="min-h-7 shrink-0 rounded-lg bg-rose-600 px-3 py-1 text-[11.5px] font-bold text-white disabled:opacity-50">Thử lại</button>
          </div>
        )}
      </Card>

      <TokenBanner warns={tokenWarns} officeErr={officeTokErr} isOwner={isOwner} />
      {/* 03/12: máy chủ vừa tự thay token ở Cài đặt bằng token còn sống của Văn phòng AI */}
      {!stale && (data?.accounts || []).some((a) => a.tokenHealed) && <div role="status" className="rounded-xl bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-700">Token ở Cài đặt của {(data.accounts || []).filter((a) => a.tokenHealed).map((a) => a.name).join(", ")} đã hết hạn — app đã tự dùng token còn sống bên Văn phòng AI và cập nhật lại Cài đặt.</div>}
      <div className={`transition-opacity ${stale ? "opacity-50" : ""}`}><AdsAnswer diag={diag} tot={tot} group={group} live={live} /></div>
      <AlertsPanel tick={data?.updatedAt} names={alertNames} />

      <div className="flex flex-wrap items-center gap-2">
        {[["conv", "Chuyển đổi", Target], ["brand", "Thương hiệu", Megaphone]].map(([k, l, I]) => (
          <button key={k} onClick={() => setGroup(k)} className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold ${group === k ? "bg-white text-slate-900 shadow ring-1 ring-slate-200" : "text-slate-500 hover:bg-white/60"}`}><I size={15} />{l}</button>
        ))}
        <span className="ml-auto"><ViewToggle value={view} onChange={(v) => { setView(v); saveView("qws_ads_view", v); }} /></span>
        {stale && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-700">{loading ? <><Loader2 size={12} className="animate-spin" /> Đang tải…</> : "Đang hiện số của kỳ khác"}</span>}
      </div>

      {/* Đang tải kỳ mới → làm mờ số cũ để không nhầm là số của kỳ vừa chọn */}
      <div className={`space-y-4 transition-opacity ${stale ? "opacity-50" : ""}`}>
        {!data ? (err ? (
          <Card><div className="py-6 text-center text-sm text-slate-500">Chưa tải được số quảng cáo. Kiểm tra kết nối rồi bấm <b>Thử lại</b> ở trên.</div></Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true" aria-label="Đang tải số quảng cáo">{[0, 1, 2, 3].map((i) => <div key={i} className="card h-[74px] animate-pulse sm:h-[104px]" />)}</div>
        )) : (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard icon={Wallet} label="Chi phí" value={tot.spend} sub={prevTot ? "Kỳ trước " + vnd(prevTot.spend) : null} tone="indigo" />
            {group === "conv" ? <>
              <StatCard icon={MessageCircle} label="Kết quả (tin + lead + CĐ)" value={int(tot.results)} money={false} sub={`${int(tot.msgs)} tin · ${int(tot.leads)} lead · ${dec(tot.gconv)} CĐ Google`} tone="emerald" />
              <StatCard icon={Target} label="Giá / kết quả" value={vnd(tot.cpr)} money={false} sub={prevTot?.cpr ? <>Kỳ trước {vnd(prevTot.cpr)}{prevTot.skip.length > 0 && <span className="block">Không so {prevTot.skip.join(", ")}: đổi cách đếm</span>}</> : null} tone="rose" />
            </> : <>
              <StatCard icon={Eye} label="Tiếp cận (cộng các TK)" value={int(tot.reach)} money={false} sub={`${int(tot.impressions)} lượt hiển thị`} tone="amber" />
              <StatCard icon={Megaphone} label="Hiển thị" value={int(tot.impressions)} money={false} sub={prevTot ? "Kỳ trước " + int(prevTot.impressions) : null} tone="sky" />
            </>}
            <StatCard icon={TrendingUp} label="CPM" value={vnd(tot.cpm)} money={false} sub={prevTot ? "Kỳ trước " + vnd(prevTot.cpm) : null} tone="sky" />
          </div>
        )}
        {/* 02/12: TK tính tiền ngoại tệ không cộng vào tổng (không quy đổi) → nói rõ để khỏi tưởng tổng thiếu */}
        {data && (() => { const fx = accounts.filter((a) => !a.error && a.currency && a.currency !== "VND"); return fx.length > 0 && <div className="px-1 text-[11.5px] text-amber-700">Tổng chỉ cộng tài khoản tiền VND — chưa cộng {fx.length} tài khoản ngoại tệ: {fx.map((a) => `${a.name} (${a.currency})`).join(", ")}.</div>; })()}

        <Card>
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles size={16} className="text-violet-500" />
            <span className="text-sm font-extrabold">AI phân tích nhóm {group === "conv" ? "Chuyển đổi" : "Thương hiệu"}</span>
            <button onClick={runAi} disabled={ai.busy || !data || stale} className="ml-auto rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50">{ai.busy ? "Đang phân tích…" : ai.text ? "Phân tích lại" : "Phân tích"}</button>
          </div>
          {ai.err && <div className="mt-2 text-xs text-rose-600">{ai.err}</div>}
          {!ai.text && !ai.busy && !ai.err && <div className="mt-2 text-xs text-slate-400">AI đọc bảng chấm điểm bên dưới (số đã tính sẵn, không tự đoán) và đưa ra việc cần làm cụ thể cho từng chiến dịch.</div>}
          <AiReport r={ai.text} />
        </Card>

        <AdsTodo who={myEmail} diag={diag} onPick={setOpenAcc} />
        {view === "rank" ? <AdsRank diag={diag} accounts={accounts} group={group} onPick={setOpenAcc} /> : <Scorecard diag={diag} onWeek={() => setPeriod(makePeriod("7d"))} />}

        {loading && !data && <Card><div className="text-sm text-slate-400">Đang tải số liệu từ Meta…</div></Card>}
        {data && !data.accounts?.length && <Card><div className="text-sm text-slate-500">Chưa có tài khoản quảng cáo nào. Vào <b>Cài đặt → Quảng cáo — tài khoản Meta & Google</b> để dán token và chọn tài khoản.</div></Card>}
        {view === "cards" && accounts.map((a) => <AccountCard key={a.id} a={a} since={since} until={until} goalBase={goalBase} kpi={targets[a.id]} goalErr={goalErr[a.id]} onRetryGoals={() => fetchGoals([a.id])} onChanged={() => load({ force: true, silent: true })} />)}
      </div>
      {openAcc && (() => { const a = accounts.find((x) => x.id === openAcc); const sc = diag?.accounts?.find((x) => x.id === openAcc); if (!a) return null;
        return (
          <SideDrawer onClose={() => setOpenAcc(null)} label={a.name}>
            {sc && <Scorecard diag={{ ...diag, accounts: [sc] }} onWeek={() => setPeriod(makePeriod("7d"))} />}
            <AccountCard a={a} since={since} until={until} goalBase={goalBase} kpi={targets[a.id]} goalErr={goalErr[a.id]} onRetryGoals={() => fetchGoals([a.id])} onChanged={() => load({ force: true, silent: true })} />
          </SideDrawer>
        ); })()}
    </div>
  );
}
