// Dữ liệu dùng chung trong module Coin (tab Tổng quan + Đầu tư + Demo): ví Binance (hàm qws-binance), sổ nạp VND, giá 24h, kết quả Demo.
// Mỗi thứ chỉ tải 1 lần rồi chia sẻ → mở nhiều tab không gọi trùng.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase.js";
import { runSessionAsync } from "./botRunner.js";
import { finalize } from "./paperBot.js";

// ---------- Ví Binance: tải 1 lần, làm mới 5 phút/lần khi còn tab đang xem ----------
let W = { bn: null, err: "", syncing: false, at: 0 }, wP = null;
const wSubs = new Set();
const wEmit = () => wSubs.forEach((f) => f({ ...W }));
// 04/12 (đo trên điện thoại): hàm qws-binance mất 3,6–4,8 giây (hỏi Binance lịch sử lệnh từng coin, nạp, P2P) → mỗi lần mở Coin
// phải chờ chừng đó mới có số. Nay nhớ lần đồng bộ gần nhất trên máy (khoá qws-swr:* → tự xoá khi đăng xuất), hiện NGAY rồi làm mới ngầm.
const BN_MAX_AGE = 7 * 86400000;
const bnKey = () => { try { const s = JSON.parse(localStorage.getItem(supabase.auth.storageKey) || "null"); return s?.user?.id ? "qws-swr:binance:" + s.user.id : null; } catch { return null; } };
function hydrateBinance() {
  if (W.bn) return false;
  try {
    const k = bnKey(), c = k && JSON.parse(localStorage.getItem(k) || "null");
    if (c?.v && Date.now() - c.at < BN_MAX_AGE) { W = { ...W, bn: c.v, at: c.at }; return true; }
  } catch { /* bỏ qua */ }
  return false;
}
export async function syncBinance(silent) {
  if (wP) return wP;
  W = { ...W, syncing: !silent, err: silent ? W.err : "" }; wEmit();
  wP = (async () => {
    try {
      // 18/12 (sếp: hiện cả Spot / Funding + check số nạp): hàm phụ qws-binance-extra đọc ví Funding + nạp/rút on-chain + mua bằng thẻ; chạy SONG SONG, lỗi thì giữ bản cũ — không làm hỏng ví chính
      const [{ data, error }, ex] = await Promise.all([
        supabase.functions.invoke("qws-binance"), // 04/12: bỏ ?debug=1 (chỉ thêm bản trùng p2pItems/fiatItems)
        supabase.functions.invoke("qws-binance-extra").catch((e) => ({ error: e })),
      ]);
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      const extra = ex?.data && !ex.data.error ? ex.data : W.bn?.extra || null;
      const extraError = ex?.error ? String(ex.error.message || ex.error) : ex?.data?.error || null;
      W = { ...W, bn: { ...(data || {}), extra, extraError: extra ? null : extraError }, err: "", at: Date.now() };
      try { const k = bnKey(); if (k) localStorage.setItem(k, JSON.stringify({ at: W.at, v: W.bn })); } catch { /* đầy bộ nhớ → bỏ qua */ }
    } catch (e) { if (!silent || !W.bn) W = { ...W, err: "Đồng bộ lỗi: " + (e.message || String(e)) }; }
    W = { ...W, syncing: false }; wP = null; wEmit();
  })();
  return wP;
}
// enabled = chỉ chủ; active = tab đang xem (ẩn → ngừng làm mới)
export function useBinance(enabled, active = true) {
  const [s, setS] = useState(() => { if (enabled) hydrateBinance(); return { ...W }; });
  useEffect(() => { wSubs.add(setS); return () => wSubs.delete(setS); }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    if (hydrateBinance()) wEmit();
    // chưa có gì → đồng bộ có vòng xoay; có bản nhớ cũ hơn 1 phút → làm mới ngầm (không vòng xoay, lỗi mạng không che số cũ)
    if (!wP && !W.bn) syncBinance();
    else if (!wP && Date.now() - W.at > 60000) syncBinance(true);
    if (!active) return undefined;
    const t = setInterval(() => { if (!document.hidden && Date.now() - W.at > 290000) syncBinance(true); }, 60000);
    return () => clearInterval(t);
  }, [enabled, active]);
  return { ...s, sync: syncBinance };
}

// ---------- Tỉ giá USD→VND (tự động, tải 1 lần) ----------
let VND = 26000, vP = null;
export function useUsdVnd() {
  const [v, setV] = useState(VND);
  useEffect(() => {
    let off = false; // fetch không huỷ (dùng chung mọi nơi) — chỉ bỏ kết quả nếu màn đã đóng
    vP ||= fetch("https://open.er-api.com/v6/latest/USD").then((r) => r.json()).then((d) => { if (d?.rates?.VND) VND = d.rates.VND; return VND; }).catch(() => VND);
    vP.then((x) => { if (!off) setV(x); });
    return () => { off = true; };
  }, []);
  return v;
}

// ---------- Sổ nạp VND (settings.coinDeposits) ----------
export function depositInfo(settings, bn) {
  const ledger = settings?.coinDeposits || { items: {}, extraVnd: 0 };
  const allList = Object.values(ledger.items || {});
  const net = (l) => l.reduce((s, x) => s + (x.t === "SELL" ? -x.vnd : x.vnd), 0);
  const fromTs = ledger.fromDate ? new Date(ledger.fromDate + "T00:00:00+07:00").getTime() : 0;
  const ledgerList = allList.filter((x) => x.date >= fromTs);
  const ledgerVnd = net(ledgerList), allVnd = net(allList);
  const depVnd = (allList.length ? ledgerVnd : Number(bn?.deposited?.vnd) || 0) + (Number(ledger.extraVnd) || 0);
  return { ledger, allList, ledgerList, ledgerVnd, allVnd, fromTs, depVnd };
}

// 25/12: TỔNG VỐN BỎ VÀO (USD) — một cách tính cho khung đầu trang Coin, tab Tổng quan và bảng Đối chiếu
// (trước khung đầu quên trừ tiền đã rút ra ví ngoài nên lệch bảng Đối chiếu ~3$).
// = VND đã nạp quy đổi + mua thẻ USD + coin nạp từ ví ngoài − coin rút ra ví ngoài. fromTs: chỉ tính khoản từ ngày đó.
const USD_STABLE = new Set(["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USDP", "DAI"]);
export function capitalInfo(bn, { depVnd, vnd, px, fromTs = 0 }) {
  const raw = bn?.extra || null, keep = (g) => g && { ...g, items: (g.items || []).filter((x) => !fromTs || (x.time || 0) >= fromTs) };
  const ex = raw && fromTs ? { ...raw, deposits: keep(raw.deposits), withdrawals: keep(raw.withdrawals), cardBuys: keep(raw.cardBuys) } : raw;
  const usdOf = (asset, qty) => { const a = String(asset || "").toUpperCase(); if (USD_STABLE.has(a)) return qty; const p = px(a); return p == null ? null : qty * p; };
  const sum = (items, f) => { let v = 0; const miss = new Set(); for (const x of items || []) { const u = f(x); if (u == null) miss.add(x.asset || x.crypto); else v += u; } return { v, miss: [...miss] }; };
  const dep = sum((ex?.deposits?.items || []).filter((x) => !x.internal), (x) => usdOf(x.asset, x.amount));
  const depInt = sum((ex?.deposits?.items || []).filter((x) => x.internal), (x) => usdOf(x.asset, x.amount));
  const wd = sum(ex?.withdrawals?.items, (x) => usdOf(x.asset, x.amount + (x.fee || 0)));
  const card = (ex?.cardBuys?.items || []).reduce((s, x) => s + (x.fiat === "USD" ? x.amount : 0), 0); // thẻ VND đã nằm trong sổ nạp VND (depVnd) → không cộng lại
  const vndUsd = depVnd / vnd;
  return { ex, usdOf, dep, depInt, wd, card, vndUsd, onchain: card + dep.v - wd.v, inUsd: vndUsd + card + dep.v - wd.v };
}

// ---------- Giá + biến động 24h (Binance Spot) ----------
export const STABLES = new Set(["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USDP", "DAI"]);
export async function fetchTickers(syms) {
  const list = [...new Set(syms.map((s) => String(s || "").toUpperCase()))].filter((s) => s && !STABLES.has(s));
  if (!list.length) return {};
  const out = {}, put = (d) => { if (d?.symbol) out[d.symbol.replace(/USDT$/, "")] = { price: Number(d.lastPrice), chg: Number(d.priceChangePercent) }; };
  const T = "https://api.binance.com/api/v3/ticker/24hr";
  try {
    const r = await fetch(`${T}?symbols=${encodeURIComponent(JSON.stringify(list.map((s) => s + "USDT")))}`);
    if (r.ok) { const d = await r.json(); (Array.isArray(d) ? d : [d]).forEach(put); return out; }
    (await Promise.all(list.map((s) => fetch(`${T}?symbol=${s}USDT`).then((x) => (x.ok ? x.json() : null)).catch(() => null)))).forEach(put);
  } catch { /* giữ trống */ }
  return out;
}

// ---------- Kết quả Demo (chạy lại phiên trong Web Worker), nhớ 5 phút theo phiên ----------
// 03/12: dùng chung 1 lượt chạy cho mọi nơi (Demo tự động, thanh so sánh, Tổng quan, Thị trường) — trước Demo tự động chạy riêng,
// thanh so sánh ngay trên nó chạy thêm 1 lượt nữa cùng lúc (2 lần tải nến + 2 lần tính). raw giữ lại, finalize chỉ khi có nơi cần.
let D = { key: "", at: 0, fin: null, raw: null, p: null }; // p: lượt đang chạy (trả raw)
const demoSubs = new Set();
const finOf = () => (D.fin ||= D.raw ? finalize(D.raw, null) : null);
export const demoKey = (s) => (s ? `${s.createdAt}|${s.stoppedAt || ""}|${JSON.stringify(s.cfg || {}).length}` : "");
export function shareDemoRun(session, rawPromise) {
  const key = demoKey(session);
  const p = rawPromise.then((raw) => {
    // 03/12: lượt của phiên KHÁC đang chạy (D.key ≠ key) → không ghi đè, kẻo gắn lượt đang chạy của phiên kia vào khoá phiên này
    if (D.p === p || (D.key === key && !D.raw)) D = { key, at: Date.now(), fin: null, raw, p: D.p === p ? null : D.p };
    demoCacheSet(session, raw);
    demoSubs.forEach((f) => f(key));
    return raw;
  }, (e) => { if (D.p === p) D = { ...D, p: null }; throw e; });
  D = D.key === key ? { ...D, p } : { key, at: 0, fin: null, raw: null, p };
  return p;
}
export const demoRunning = (session) => !!session && D.key === demoKey(session) && !!D.p;
export function demoResult(session) {
  const key = demoKey(session);
  if (!session) return Promise.resolve(null);
  if (D.key === key && (D.fin || D.raw) && Date.now() - D.at < 300000) return Promise.resolve(finOf());
  const p = D.key === key && D.p ? D.p : shareDemoRun(session, runSessionAsync(session));
  return p.then((raw) => (D.raw === raw ? finOf() : finalize(raw, null)));
}

// ---------- Thống kê lệnh theo tháng (giờ VN) ----------
export const monthOf = (t) => new Date(Number(t) + 7 * 3600000).toISOString().slice(0, 7); // "2026-10"
export const monthLabel = (m) => { const [y, mo] = String(m).split("-"); return `Tháng ${Number(mo)}/${y}`; };
export const MONTH_TARGET = 10; // user chốt 21/10: tối thiểu 10 lệnh/tháng

// ---------- Khung / cặp đang yếu 30 ngày gần nhất (cảnh báo sớm, sếp tự quyết tắt hay không) ----------
// Lệnh ĐÃ ĐÓNG có r, vào trong 30 ngày; khung (gộp mọi cặp) cần ≥ 8 lệnh, cặp × khung cần ≥ 5 lệnh; âm = R TB < 0
export function weakStreams(trades, cfg, days = 30) {
  const since = Date.now() - days * 86400000, done = (trades || []).filter((t) => t.status === "done" && t.r != null && t.entryAt >= since);
  const off = new Set(cfg?.offStreams || []), avg = (L) => L.reduce((a, t) => a + t.r, 0) / L.length;
  const tfs = (cfg?.tfs || []).map((tf) => { const L = done.filter((t) => t.tf === tf); return { tf, n: L.length, avgR: L.length ? avg(L) : null }; }).filter((x) => x.n >= 8 && x.avgR < 0);
  const pairs = [];
  for (const c of cfg?.coins || []) for (const tf of cfg?.tfs || []) {
    if (off.has(`${c}|${tf}`)) continue;
    const L = done.filter((t) => t.coin === c && t.tf === tf);
    if (L.length >= 5 && avg(L) < 0) pairs.push({ coin: c, tf, n: L.length, avgR: avg(L) });
  }
  pairs.sort((a, b) => a.avgR - b.avgR);
  return { tfs, pairs, days };
}

// ---------- Bộ nhớ đệm kết quả Demo trong máy (IndexedDB) → mở tab hiện NGAY kết quả lần trước, tính lại ngầm ----------
const CDB = "qws-demo-cache";
const cdb = () => new Promise((ok, no) => { const r = indexedDB.open(CDB, 1); r.onupgradeneeded = () => r.result.createObjectStore("raw"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
export async function demoCacheGet(session) {
  try {
    const key = demoKey(session); if (!key) return null;
    const db = await cdb();
    const v = await new Promise((ok) => { const q = db.transaction("raw").objectStore("raw").get("last"); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); });
    return v && v.key === key ? v.raw : null; // chỉ dùng khi đúng phiên (cùng luật) — đổi luật thì bỏ
  } catch { return null; }
}
// 14/11: kết quả lần trước + lúc tính (Tổng quan hiện ngay, không chạy lại cả phiên lúc mở app)
export async function demoFromCache(session) {
  try {
    const key = demoKey(session); if (!key) return null;
    const db = await cdb();
    const v = await new Promise((ok) => { const q = db.transaction("raw").objectStore("raw").get("last"); q.onsuccess = () => ok(q.result || null); q.onerror = () => ok(null); });
    return v && v.key === key ? { fin: finalize(v.raw, null), at: v.at || 0 } : null;
  } catch { return null; }
}
// Điện thoại / máy yếu: không tự chạy lại phiên Demo ngầm (18 mã × nến H4 + M15 từ ngày bắt đầu phiên ≈ 55–160 lượt gọi Binance + tính toán nặng)
export const isPhone = () => { try { return window.matchMedia("(max-width: 767px)").matches || (navigator.hardwareConcurrency || 8) <= 4; } catch { return false; } };
export async function demoCacheSet(session, raw) {
  try {
    const key = demoKey(session); if (!key || !raw) return;
    const db = await cdb();
    db.transaction("raw", "readwrite").objectStore("raw").put({ key, raw, at: Date.now() }, "last");
  } catch { /* chế độ riêng tư / hết chỗ → bỏ qua */ }
}

// ---------- 03/12: Demo cho Tổng quan / thanh so sánh / Thị trường — KHÔNG chạy lại cả phiên lúc mở trang ----------
// Trước: mở Coin là chạy lại phiên Demo ngay (Web Worker + vài chục lượt gọi Binance + finalize trên luồng chính) → máy khựng.
// Giờ: hiện NGAY kết quả lần trước (IndexedDB); chỉ tính lại khi bản lưu cũ hơn 5 phút, và chỉ trên máy tính, sau khi trang đã hiện.
// Điện thoại / máy yếu: không tự tính — hiện nút "Cập nhật" để chủ tự bấm.
export const DEMO_TTL = 300000, DEMO_DEFER_MS = 4000;
export function demoAutoPlan({ cacheAt = 0, now = Date.now(), phone = false, ttl = DEMO_TTL } = {}) {
  if (cacheAt && now - cacheAt < ttl) return "cache"; // vừa tính xong → dùng luôn
  return phone ? "manual" : "defer";
}
// Mở app ở trang khác (Layout): chỉ tính sẵn khi máy tính + bản lưu cũ hơn 30 phút / chưa có
export async function demoWarm(session) {
  if (!session || isPhone()) return null;
  const c = await demoFromCache(session);
  if (c && Date.now() - c.at < 30 * 60000) return c.fin;
  return demoResult(session);
}
const NO_DEMO = { fin: null, at: 0, err: "", busy: false, manual: false };
// Kết quả gần nhất có sẵn: trong bộ nhớ (lượt vừa chạy ở tab khác) → không thì IndexedDB
async function demoLatest(session) {
  const key = demoKey(session);
  if (key && D.key === key && D.raw) return { fin: finOf(), at: D.at };
  return demoFromCache(session);
}
export function useDemoSummary(session, active = true) {
  const key = demoKey(session);
  const [s, setS] = useState({ key: "", ...NO_DEMO });
  const sessRef = useRef(session); sessRef.current = session;
  const keyRef = useRef(key); keyRef.current = key;
  const refresh = useCallback(() => {
    const ss = sessRef.current, k = demoKey(ss);
    if (!ss) return Promise.resolve();
    setS((o) => (o.key === k ? { ...o, busy: true, err: "" } : { key: k, ...NO_DEMO, busy: true }));
    return demoResult(ss).then(
      (fin) => { if (keyRef.current === k) setS({ key: k, fin, at: D.key === k && D.at ? D.at : Date.now(), err: "", busy: false, manual: false }); },
      (e) => { if (keyRef.current === k) setS((o) => ({ ...o, busy: false, err: e?.message || String(e) })); },
    );
  }, []);
  useEffect(() => {
    if (!active || !key) return undefined;
    let off = false, t = null;
    // Lượt chạy ở nơi khác (vd tab Demo tự động) xong → cập nhật luôn, không tự chạy thêm lượt nữa
    const onRun = (k) => { if (!off && k === key && D.key === key && D.raw) setS({ key, fin: finOf(), at: D.at, err: "", busy: false, manual: false }); };
    demoSubs.add(onRun);
    demoLatest(sessRef.current).then((c) => {
      if (off) return;
      if (c) setS((o) => (o.key === key && o.fin && o.at >= c.at ? o : { ...(o.key === key ? o : { key, ...NO_DEMO }), key, fin: c.fin, at: c.at }));
      const phone = isPhone(), plan = demoAutoPlan({ cacheAt: c?.at, phone });
      if (plan === "manual") { setS((o) => ({ ...(o.key === key ? o : { key, ...NO_DEMO }), manual: true })); return; }
      if (phone) return; // bản lưu còn mới, điện thoại → không hẹn tính lại
      const tick = () => {
        if (off) return;
        const fresh = D.key === key && D.raw && Date.now() - D.at < DEMO_TTL;
        if (!fresh && (typeof document === "undefined" || !document.hidden)) refresh();
        t = setTimeout(tick, DEMO_TTL);
      };
      t = setTimeout(tick, plan === "cache" ? Math.max(DEMO_DEFER_MS, DEMO_TTL - (Date.now() - c.at)) : DEMO_DEFER_MS);
    });
    return () => { off = true; clearTimeout(t); demoSubs.delete(onRun); };
  }, [active, key, refresh]);
  return { ...(s.key === key ? s : NO_DEMO), refresh };
}

// Ghi dòng 'command' của bot thật (Dừng / Đóng hết / cấu hình / cảnh báo giá): đọc bản MỚI NHẤT → gộp → ghi CÓ KIỂM TRA updated_at.
// 01/11: trước đọc-gộp-ghi không kiểm tra → điện thoại thêm cảnh báo giá đúng lúc máy tính bấm "Dừng bot" là mất lệnh Dừng.
// patch = object hoặc hàm (dữ liệu hiện tại) → object. stamp=false: không đóng dấu "at" (cảnh báo giá).
export async function mergeCmd(patch, fallback, { stamp = true } = {}) {
  for (let i = 0; i < 4; i++) {
    const cur = await supabase.from("qws_live_bot").select("data,updated_at").eq("id", "command").maybeSingle();
    if (cur.error) return { error: cur.error };
    const base = cur.data?.data || fallback || {};
    const p = typeof patch === "function" ? patch(base) : patch;
    const row = { data: { ...base, ...p, ...(stamp ? { at: Date.now() } : {}) }, updated_at: new Date().toISOString() };
    if (!cur.data) {
      const r = await supabase.from("qws_live_bot").insert({ id: "command", ...row });
      if (!r.error || !/duplicate|conflict/i.test(r.error.message || "")) return r;
      continue; // máy khác vừa tạo dòng → đọc lại gộp lại
    }
    const r = await supabase.from("qws_live_bot").update(row).eq("id", "command").eq("updated_at", cur.data.updated_at).select("id");
    if (r.error || r.data?.length) return r;
  }
  return { error: new Error("Máy khác đang ghi lệnh cho bot cùng lúc — bấm lại sau vài giây") };
}


// ---------- Tổng tiền đầu tư Coin (13/11, cho trang Tài sản) ----------
// Pure: ví Binance (Spot + Earn + Funding + Futures ví + lãi/lỗ đang mở) + coin nhập tay, theo giá USDT. missing = số mã chưa có giá.
export function investTotals(bn, coins, prices) {
  const px = (a) => { const s = String(a || "").toUpperCase(); return STABLES.has(s) ? 1 : prices?.[s]?.price; };
  let binance = 0, manual = 0, missing = 0;
  for (const b of bn?.balances || []) {
    const qty = b.totalQty != null ? Number(b.totalQty) || 0 : (Number(b.qty) || 0) + (Number(b.earnQty) || 0);
    if (!qty) continue;
    const p = px(b.asset);
    if (p == null) { missing++; continue; }
    binance += qty * p;
  }
  for (const b of bn?.extra?.funding?.assets || []) { // 22/12: trang Coin có cộng ví Funding, Tài sản thì chưa
    const qty = Number(b.qty) || 0;
    if (!qty) continue;
    const p = px(b.asset);
    if (p == null) { missing++; continue; }
    binance += qty * p;
  }
  const f = bn?.futures;
  if (f) binance += (Number(f.wallet) || 0) + (Number(f.unrealized) || 0);
  for (const c of coins || []) { const q = Number(c.qty) || 0; if (!q) continue; const p = px(c.symbol); if (p == null) { missing++; continue; } manual += q * p; }
  return { binance, manual, usd: binance + manual, missing };
}
// Hook: đồng bộ ví (dùng chung useBinance) + giá 60 giây/lần. ready = đã có ví (hoặc ví lỗi) và đã có lượt giá đầu.
export function useInvestTotal(enabled, coins) {
  const w = useBinance(enabled, true);
  const [prices, setPrices] = useState(null);
  const syms = [...(w.bn?.balances || []).map((b) => b.asset), ...(w.bn?.extra?.funding?.assets || []).map((b) => b.asset), ...(coins || []).map((c) => c.symbol)].map((s) => String(s || "").toUpperCase()).filter(Boolean);
  const key = [...new Set(syms)].sort().join(",");
  useEffect(() => {
    if (!enabled) return undefined;
    let dead = false;
    const load = () => fetchTickers(key ? key.split(",") : []).then((p) => { if (!dead) setPrices(p || {}); }).catch(() => { if (!dead) setPrices((x) => x || {}); });
    load();
    const t = setInterval(load, 60000);
    return () => { dead = true; clearInterval(t); };
  }, [enabled, key]);
  const t = investTotals(w.bn, coins, prices || {});
  return { ...t, ready: !!prices && (!!w.bn || !!w.err), err: w.err, syncing: w.syncing, at: w.at, sync: w.sync, hasWallet: !!w.bn };
}
