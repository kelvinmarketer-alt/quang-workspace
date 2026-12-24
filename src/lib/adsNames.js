// 25/12: MỘT TÊN cho mỗi tài khoản quảng cáo — lấy tên khách (giống Trung tâm báo cáo) thay cho tên đặt trên Facebook / Google
// (trước trang Quảng cáo ghi "Vạn Thiên Ý" còn báo cáo ghi "VTY Logistics"). Khách có nhiều tài khoản thì thêm phần riêng phía sau.
import { adsCustomer } from "./reports.js";

const tailOf = (raw) => { const i = String(raw).lastIndexOf(" · "); return i > 0 ? raw.slice(i + 3) : raw; };
export function adsNames(accounts, customers = []) { // → { mã tài khoản: tên hiện }
  const cust = Object.fromEntries((customers || []).map((c) => [c.id, c.name])), owner = {}, n = {}, out = {};
  for (const a of accounts || []) { const c = adsCustomer(a, customers || []); if (c && cust[c]) { owner[a.id] = c; n[c] = (n[c] || 0) + 1; } }
  for (const a of accounts || []) { const c = owner[a.id]; out[a.id] = !c ? a.name : n[c] > 1 ? `${cust[c]} · ${tailOf(a.name)}` : cust[c]; }
  return out;
}
// Bộ số quảng cáo → đổi tên hiện, giữ tên gốc ở rawName
export function withAdsNames(data, customers) {
  if (!data?.accounts?.length) return data;
  const m = adsNames(data.accounts, customers);
  return { ...data, accounts: data.accounts.map((a) => (m[a.id] && m[a.id] !== a.name ? { ...a, rawName: a.name, name: m[a.id] } : a)) };
}
// Tên gốc → tên hiện (cảnh báo từ máy chủ chỉ ghi tên gốc trong câu "💰 Tên: …")
export const rawToName = (accounts) => Object.fromEntries((accounts || []).filter((a) => a.rawName).map((a) => [a.rawName, a.name]));
export function renameAlert(text, map) {
  const t = String(text || ""), i = t.indexOf(":"); if (i < 0) return t;
  const m = t.slice(0, i).match(/^([^\p{L}\p{N}]*)(.*)$/u), to = map?.[m[2].trim()];
  return to ? m[1] + to + t.slice(i) : t;
}
