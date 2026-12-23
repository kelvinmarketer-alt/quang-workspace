// ĂN GÌ, Ở ĐÂU — kho dữ liệu riêng. Dùng chung bảng qws_health (mỗi người chỉ đọc / ghi được dòng của mình):
//   k = 'pl:<id>'          → 1 địa điểm (chữ + ảnh đại diện bé)
//   k = 'ph:<id>:<ảnhId>'  → 1 ảnh, chỉ tải khi mở địa điểm đó (không nhớ trong máy cho nhẹ)
// Không nằm trong khối dữ liệu chung của app nên thành viên không thấy. Xoá = đánh dấu deleted (lỡ tay còn lấy lại được).
// LƯU Ý: bản sao lưu 3h sáng chưa gồm bảng này → trang có nút "Tải bản lưu".
import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase.js";
import { useAuth } from "./auth.jsx";
import { shrinkImage } from "./healthPhotos.js";

const TABLE = "qws_health";
const cacheKey = (u) => `qws-cache:places:${u}`; // tiền tố qws-cache: → tự xoá khi đăng xuất (auth.jsx)
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

let S = { uid: null, map: {}, sync: "", dirty: [], ready: false, cloud: "idle", loadErr: "" };
const subs = new Set();
let timer = null, loading = null, flushing = null, again = false, lastPull = 0;

function persist() { if (S.uid) try { localStorage.setItem(cacheKey(S.uid), JSON.stringify({ map: S.map, sync: S.sync, dirty: S.dirty })); } catch { /* đầy bộ nhớ → bỏ qua */ } }
function set(patch, keep = true) { S = { ...S, ...patch }; if (keep) persist(); subs.forEach((f) => f()); }
const newer = (a, b) => (!b ? a : !a ? b : (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a); // 2 máy cùng sửa → bản sửa sau thắng

async function pull() {
  const u = S.uid; if (!u) return;
  let q = supabase.from(TABLE).select("k, data, updated_at").eq("user_id", u).like("k", "pl:%");
  if (S.sync) q = q.gt("updated_at", new Date(new Date(S.sync).getTime() - 10 * 60000).toISOString()); // lùi 10 phút phòng đồng hồ máy khác chậm
  const { data, error } = await q;
  if (u !== S.uid) return;
  if (error) { set({ ready: true, cloud: "error", loadErr: error.message || "Mất mạng" }, false); return; }
  const map = { ...S.map }; let sync = S.sync;
  for (const r of data || []) {
    if (r.updated_at > sync) sync = r.updated_at;
    const id = r.k.slice(3);
    map[id] = S.dirty.includes(id) ? newer(map[id], r.data) : r.data;
  }
  lastPull = Date.now();
  set({ map, sync, ready: true, loadErr: "", cloud: S.dirty.length ? S.cloud : "ok" });
  if (S.dirty.length) flush();
}

function start(u) {
  if (S.uid === u) { refresh(5 * 60000); return; }
  let c = null; try { c = JSON.parse(localStorage.getItem(cacheKey(u)) || "null"); } catch { /* bỏ qua */ }
  S = { uid: u, map: c?.map || {}, sync: c?.sync || "", dirty: Array.isArray(c?.dirty) ? c.dirty : [], ready: !!c, cloud: "idle", loadErr: "" };
  subs.forEach((f) => f());
  loading = pull().finally(() => { loading = null; });
}
export function refresh(olderThan = 60000) { if (S.uid && !loading && Date.now() - lastPull > olderThan) loading = pull().finally(() => { loading = null; }); }

export function flush() {
  if (flushing) { again = true; return flushing; }
  flushing = flushOnce().finally(() => { flushing = null; if (again) { again = false; if (S.dirty.length) flush(); } });
  return flushing;
}
async function flushOnce() {
  clearTimeout(timer);
  const u = S.uid, ids = [...S.dirty];
  if (!u || !ids.length) return;
  set({ cloud: "saving" }, false);
  const r = await supabase.from(TABLE).select("k, data").eq("user_id", u).in("k", ids.map((i) => "pl:" + i));
  if (u !== S.uid) return;
  if (r.error) { set({ cloud: "error" }, false); return; }
  const map = { ...S.map };
  for (const x of r.data || []) { const id = x.k.slice(3); map[id] = newer(map[id], x.data); }
  set({ map });
  const now = new Date().toISOString();
  const sent = Object.fromEntries(ids.map((i) => [i, S.map[i]]));
  const { error } = await supabase.from(TABLE).upsert(ids.map((i) => ({ user_id: u, k: "pl:" + i, data: sent[i] || {}, updated_at: now })));
  if (u !== S.uid) return;
  if (error) { set({ cloud: "error" }, false); return; }
  set({ dirty: S.dirty.filter((i) => !ids.includes(i) || S.map[i] !== sent[i]), cloud: "ok" });
  if (S.dirty.length) queue();
}
function queue() { clearTimeout(timer); timer = setTimeout(flush, 500); }

export function savePlace(place) {
  const now = Date.now(), id = place.id || newId();
  const next = { ...S.map[id], ...place, id, createdAt: place.createdAt || S.map[id]?.createdAt || now, updatedAt: now };
  set({ map: { ...S.map, [id]: next }, dirty: S.dirty.includes(id) ? S.dirty : [...S.dirty, id] });
  queue();
  return next;
}
export const removePlace = (id) => { if (S.map[id]) savePlace({ ...S.map[id], deleted: true }); };
export const restorePlace = (id) => { if (S.map[id]) savePlace({ ...S.map[id], deleted: false }); };

// ===== Ảnh: cần có mạng (ghi thẳng lên máy chủ, mỗi ảnh ~100 KB) =====
export async function addPlacePhoto(placeId, file) {
  const u = S.uid; if (!u) throw new Error("Chưa đăng nhập");
  const src = await shrinkImage(file, 1100, 0.72), id = newId();
  const { error } = await supabase.from(TABLE).upsert([{ user_id: u, k: `ph:${placeId}:${id}`, data: { src }, updated_at: new Date().toISOString() }]);
  if (error) throw new Error(error.message || "Không tải được ảnh lên");
  return { id, src };
}
export const thumbOf = (file) => shrinkImage(file, 180, 0.6);
export async function loadPlacePhotos(placeId) {
  const u = S.uid; if (!u) return [];
  const { data, error } = await supabase.from(TABLE).select("k, data").eq("user_id", u).like("k", `ph:${placeId}:%`);
  if (error) throw new Error(error.message || "Không tải được ảnh");
  return (data || []).map((r) => ({ id: r.k.split(":")[2], src: r.data?.src })).filter((x) => x.src).sort((a, b) => (a.id < b.id ? -1 : 1));
}
export async function deletePlacePhoto(placeId, photoId) {
  const { error } = await supabase.from(TABLE).delete().eq("user_id", S.uid).eq("k", `ph:${placeId}:${photoId}`);
  if (error) throw new Error(error.message || "Không xoá được ảnh");
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { if (S.dirty.length) flush(); } else refresh(60000); });
  window.addEventListener("online", () => { if (S.dirty.length) flush(); });
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const snap = () => S;
export function usePlaces() {
  const { user } = useAuth();
  const s = useSyncExternalStore(subscribe, snap, snap);
  useEffect(() => { if (user?.id) start(user.id); }, [user?.id]);
  const mine = s.uid === user?.id;
  return { ready: mine && s.ready, cloud: s.cloud, loadErr: mine ? s.loadErr : "", pending: s.dirty.length, map: mine ? s.map : EMPTY };
}
const EMPTY = {};
export const retryLoad = () => { refresh(0); if (S.dirty.length) flush(); };
export function __resetPlaces(next) { clearTimeout(timer); flushing = null; again = false; S = { uid: null, map: {}, sync: "", dirty: [], ready: false, cloud: "idle", loadErr: "", ...next }; subs.forEach((f) => f()); }
