// 03/12: SỐ TỔNG TỪNG WEB cho trang "Hiệu quả Website" — tách khỏi Web.jsx để kiểm thử được.
// - Cache trong phiên 10 phút, lưu cả lời hứa đang chạy → 2 nơi cùng hỏi 1 khoá chỉ tải 1 lần (không tải trùng lúc mở trang).
// - Kết quả CÓ LỖI (vd GSC lỗi, GA4 được) không giữ trong cache → bấm "Thử lại" là tải thật, không trả lại lỗi cũ suốt 10 phút.
// - Mỗi lần tải đánh số thứ tự (seq): lượt cũ về SAU lượt mới thì bỏ (không đè số mới bằng số cũ).
// - "Làm mới" (tay hoặc tự động khi đang xem) tăng `gen`: số cũ vẫn hiện trong lúc tải số mới (không nháy về khung xám).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadSiteSummary } from "./webData.js";
import { seenGet, seenSet } from "./lastSeen.js";

const TTL = 600000;
const CACHE = new Map();
// keep(v) = false → trả kết quả cho người gọi nhưng không giữ lại (lần sau tải lại thật)
export function cached(key, fn, keep) {
  const c = CACHE.get(key);
  if (c && Date.now() - c.at < TTL) return c.p;
  const p = Promise.resolve().then(fn);
  CACHE.set(key, { at: Date.now(), p });
  const drop = () => { if (CACHE.get(key)?.p === p) CACHE.delete(key); };
  p.then((v) => { if (keep && !keep(v)) drop(); }, drop);
  return p;
}
export const clearWebCache = () => CACHE.clear();
export const dropWebCache = (pred) => { for (const k of [...CACHE.keys()]) if (pred(k)) CACHE.delete(k); };
export const hasErrors = (v) => !!v?.errors?.length;
const noErrors = (v) => !hasErrors(v);

// Khoá 1 web trong 1 kỳ (không gồm lượt làm mới — làm mới giữ số cũ trên màn hình tới khi có số mới)
export const baseKey = (s, R) => `${s.domain}|${s.gsc}|${s.ga}|${R.key}`;

// Thuần: nhận kết quả lượt tải số `seq` của lần làm mới `gen`. Lượt cũ hơn lượt đang hiện → giữ nguyên (bỏ kết quả cũ).
export function acceptSum(prev, seq, v, gen) {
  if (prev && prev.seq > seq) return prev;
  return { v, seq, gen, busy: false };
}
// Web đang tải lại / chưa có số lượt mới nhất
export const isBusy = (e, gen) => !e || !!e.busy || e.gen < gen;

// sites: danh sách web · R: kỳ (rangesOf) · gen: số lần làm mới
// keep: { uid, period } → nhớ số trên máy (chỉ tài khoản chủ): mở lại app / sang ngày mới hiện ngay số lần trước (25/12)
export function useSiteSums(sites, R, gen, keep = null) {
  const [sums, setSums] = useState({});
  const uid = keep?.uid, period = keep?.period;
  const seq = useRef(0), pending = useRef(new Set()), sumsRef = useRef(sums);
  useEffect(() => { sumsRef.current = sums; }, [sums]);

  const load = useCallback((s, force) => {
    const key = baseKey(s, R), ck = `s|${key}|${gen}`;
    if (force) dropWebCache((x) => x === ck);
    const my = ++seq.current;
    pending.current.add(ck);
    setSums((o) => (o[key] && !o[key].busy ? { ...o, [key]: { ...o[key], busy: true } } : o));
    return cached(ck, () => loadSiteSummary(s, R), noErrors)
      .catch((e) => ({ domain: s.domain, gsc: null, ga: null, errors: [e.message || String(e)] }))
      .then((v) => {
        pending.current.delete(ck);
        const bad = hasErrors(v);
        setSums((o) => {
          const e = o[key];
          if (bad && e?.old) return { ...o, [key]: { ...e, seq: my, gen, busy: false, failed: true } }; // lỗi mà đang có số lần trước → giữ số lần trước
          const n = acceptSum(e, my, v, gen); return n === e ? o : { ...o, [key]: n };
        });
        if (uid && !bad) seenSet(`web:${uid}:${s.domain}:${s.ga || ""}`, period, R.key, v);
      });
  }, [R, gen, uid, period]);

  // Chỉ tải web chưa có số của lần làm mới này (đổi GA4 1 web → chỉ web đó tải lại; ẩn/hiện web không tải lại web khác)
  useEffect(() => {
    if (!sites) return;
    const found = {};
    for (const s of sites) {
      const key = baseKey(s, R); let e = sumsRef.current[key];
      const c = !e && uid && gen === 0 ? seenGet(`web:${uid}:${s.domain}:${s.ga || ""}`, period, R.key) : null;
      if (c) {
        const now = c.same && Date.now() - c.at < TTL; // vừa lấy <10 phút → coi như số mới, không hỏi lại máy chủ
        e = found[key] = { v: c.v, seq: 0, gen: now ? gen : -1, busy: false, old: now ? 0 : c.at };
        sumsRef.current = { ...sumsRef.current, [key]: e };
      }
      if ((e && e.gen >= gen) || pending.current.has(`s|${key}|${gen}`)) continue;
      load(s);
    }
    if (Object.keys(found).length) setSums((o) => ({ ...found, ...o }));
  }, [sites, R, gen, load, uid, period]);

  const retry = useCallback((s) => load(s, true), [load]);
  return useMemo(() => {
    const entry = (s) => sums[baseKey(s, R)];
    const wait = { ids: [], at: Infinity, failed: 0 }; // cho dòng "Số lúc …, đang lấy số mới"
    for (const s of sites || []) { const e = entry(s); if (isBusy(e, gen)) { wait.ids.push(s.domain); if (e?.old) wait.at = Math.min(wait.at, e.old); } else if (e.failed) wait.failed++; }
    return { sums, entry, wait, get: (s) => entry(s)?.v, busy: (s) => isBusy(entry(s), gen), retry };
  }, [sites, sums, R, gen, retry]);
}
