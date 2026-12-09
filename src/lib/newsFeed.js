// 09/12/2026 — tin tài chính + lịch kinh tế cho trang Thị trường. Lấy từ /api/tin (Cloudflare Pages Function, functions/api/tin.js):
// tin = RSS công khai + thông báo Binance (đã gắn mã), lịch = Forex Factory tuần này (ảnh hưởng cao/vừa).
// Nhớ đệm trong module: nhiều chỗ dùng chung 1 lần tải (khung Tin tức, dải "Sắp tới", AI phân tích). Tin làm mới 5 phút, lịch 30 phút.
import { useEffect, useState } from "react";

const TTL = { tin: 5 * 60e3, lich: 30 * 60e3 };
const mem = { tin: null, lich: null }; // { at, data, err }
const inflight = {};
const subs = { tin: new Set(), lich: new Set() };

export async function loadFeed(loai, force = false) {
  const m = mem[loai];
  if (!force && m && Date.now() - m.at < TTL[loai]) return m;
  if (inflight[loai]) return inflight[loai];
  inflight[loai] = (async () => {
    try {
      const r = await fetch(`/api/tin?loai=${loai}`, { headers: { accept: "application/json" } });
      const j = await r.json().catch(() => null);
      if (!j || !Array.isArray(j.items) || (!r.ok && !j.items.length)) throw new Error(j?.err || (r.ok ? "dữ liệu tin không đúng dạng" : `máy chủ tin trả lỗi ${r.status}`));
      mem[loai] = { at: Date.now(), data: j, err: null };
    } catch (e) {
      mem[loai] = { at: Date.now() - TTL[loai] + 60e3, data: mem[loai]?.data || null, err: String(e.message || e) }; // lỗi → thử lại sau 1 phút
    } finally { inflight[loai] = null; }
    subs[loai].forEach((f) => f(mem[loai]));
    return mem[loai];
  })();
  return inflight[loai];
}
export const peekFeed = (loai) => mem[loai]?.data || null;

export function useFeed(loai, enabled = true) {
  const [st, setSt] = useState(() => mem[loai]);
  useEffect(() => {
    if (!enabled) return undefined;
    subs[loai].add(setSt);
    loadFeed(loai);
    const id = setInterval(() => { if (!document.hidden) loadFeed(loai); }, Math.min(TTL[loai], 5 * 60e3));
    return () => { subs[loai].delete(setSt); clearInterval(id); };
  }, [loai, enabled]);
  return { data: st?.data || null, err: st?.err || null, loading: !st };
}

// Mã đang xem → nhãn tin liên quan + đồng tiền của lịch kinh tế
const OIL = /^(XTI|XBR|WTI|BRENT|USOIL|UKOIL|CL|BZ)/;
export function symTags(v, sym) {
  const s = String(sym || "").toUpperCase();
  if (v !== "forex") return [s];
  if (OIL.test(s)) return ["OIL", "USD"];
  if (/^NATGAS|^XNG/.test(s)) return ["USD"];
  const m = s.match(/^([A-Z]{3})([A-Z]{3})$/);
  return m ? [m[1], m[2]] : [s.replace(/USD$/, ""), "USD"];
}
export function symCurrencies(v, sym) {
  if (v !== "forex") return ["USD"]; // tin vĩ mô Mỹ tác động mạnh nhất tới crypto
  const t = symTags(v, sym).filter((x) => /^(USD|EUR|GBP|JPY|AUD|CAD|CHF|NZD|CNY)$/.test(x));
  return t.length ? t : ["USD"];
}

// Tóm tắt gửi AI: ≤ 6 tiêu đề liên quan trong 24 giờ + sự kiện ảnh hưởng cao trong 48 giờ tới
export function newsBrief(v, sym, now = Date.now()) {
  const tin = peekFeed("tin"), lich = peekFeed("lich");
  if (!tin && !lich) return null;
  const tags = symTags(v, sym), cur = symCurrencies(v, sym);
  const headlines = (tin?.items || []).filter((x) => x.at && now - x.at < 864e5 && x.tags?.some((t) => tags.includes(t))).slice(0, 6)
    .map((x) => ({ t: x.t, src: x.src, gio_truoc: Math.round((now - x.at) / 36e5 * 10) / 10 }));
  const events = (lich?.items || []).filter((e) => e.impact === "cao" && e.at && e.at > now - 36e5 && e.at - now < 1728e5 && cur.includes(e.cur))
    .slice(0, 6).map((e) => ({ t: e.t, cur: e.cur, con_gio: Math.round((e.at - now) / 36e5 * 10) / 10, du_bao: e.forecast || null, ky_truoc: e.previous || null }));
  return headlines.length || events.length ? { headlines, events } : null;
}
