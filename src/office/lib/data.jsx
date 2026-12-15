// 15/12/2026 sếp chốt dừng Văn phòng AI: bản rút gọn của web/src/lib/data.jsx (ai-office) — chỉ phần Thương hiệu / Tiến độ / Kết nối cần.
// Chỉ CHỦ QWS dùng các trang này → ACCESS luôn là chủ (đặt bởi OfficeGate).
import { supabase } from "./supabase.js";

const ALL_PERMS = { agents: [], approve: true, chat: true, view_costs: true, see_all: true };
export let ACCESS = { role: "loading", ownerId: null, uid: null, perms: ALL_PERMS, name: "" };
export function setOwnerAccess(uid) { ACCESS = { role: "owner", ownerId: uid, uid, perms: ALL_PERMS, name: "Sếp" }; }
export const canAgent = () => true;
export const brandLimited = () => false;

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// Việc giao cho nhân viên AI: đội AI đã dừng (prefs.ai_off) → không tạo việc treo không ai làm
export async function createTask() {
  throw new Error("Đội nhân viên AI đã dừng từ 15/12 — việc này cần AI làm nên chưa làm được.");
}
export function pruneIgnored(rows, ignored) {
  const dead = [...ignored].filter((k) => k.startsWith("h:") && !rows.some((r) => r.key === k.slice(2) && !r.ok));
  if (dead.length) savePrefs((p) => ({ conn_ignored: (p.conn_ignored || []).filter((k) => !dead.includes(k)) })).catch(() => {});
}
export async function replaceSources(cid, src) {
  if (src.length) must(await supabase.from("office_client_sources").upsert(src, { onConflict: "client_id,kind,ref_id" }));
  const keep = new Set(src.map((s) => `${s.kind}|${s.ref_id}`));
  for (const s of must(await supabase.from("office_client_sources").select("kind,ref_id").eq("client_id", cid)) || []) if (!keep.has(`${s.kind}|${s.ref_id}`)) must(await supabase.from("office_client_sources").delete().eq("client_id", cid).eq("kind", s.kind).eq("ref_id", s.ref_id));
}
// đọc lại prefs mới nhất rồi chỉ đổi khoá cần đổi (không đè cài đặt khác, gồm ai_off)
export async function savePrefs(fn) {
  const data = must(await supabase.from("office_settings").select("prefs").maybeSingle());
  const p = data?.prefs || {};
  must(await supabase.from("office_settings").upsert({ owner_id: ACCESS.ownerId, prefs: { ...p, ...fn(p) }, updated_at: new Date().toISOString() }, { onConflict: "owner_id" }));
}
