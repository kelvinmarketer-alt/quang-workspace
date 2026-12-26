// SỨC KHOẺ — kho dữ liệu riêng (bảng qws_health, mỗi người vài dòng nhỏ; KHÔNG nằm trong khối dữ liệu chung của app).
// Lý do tách: bấm "uống 1 ly" chỉ gửi 1 dòng vài trăm byte, không phải đẩy lại cả khối chung; máy chủ nhắc cũng đọc bảng này.
// Hiện ngay từ bản nhớ trong máy, rồi chỉ tải các dòng ĐỔI SAU lần đồng bộ trước (tiết kiệm băng thông Supabase).
import { useEffect, useMemo, useSyncExternalStore } from "react";
import { supabase } from "./supabase.js";
import { useAuth } from "./auth.jsx";
import { withDefaults, dayKeyOf, uid as rid } from "./health.js";
import { dropNaps } from "../../supabase/functions/qws-health-ingest/logic.js";

const TABLE = "qws_health";
const KEEP_DAYS = 200; // giữ trong máy ~6 tháng gần nhất (đủ vẽ biểu đồ); bản đầy đủ vẫn nằm trên máy chủ
const cacheKey = (u) => `qws-cache:health:${u}`; // tiền tố qws-cache: → tự xoá khi đăng xuất (auth.jsx)

// 03/12: loadErr = lần tải từ máy chủ gần nhất bị lỗi (khác lỗi LƯU) → trang không hiểu nhầm "chưa có dữ liệu" thành người dùng mới
let S = { uid: null, cfg: null, days: {}, vit: {}, sync: "", dirty: [], ready: false, cloud: "idle", loadErr: "" }; // cloud: idle | saving | ok | error | off (chưa tạo bảng)
const subs = new Set();
let saveTimer = null, loading = null, lastPull = 0, retries = 0, flushing = null, flushAgain = false;

function persist() {
  if (!S.uid) return;
  try { localStorage.setItem(cacheKey(S.uid), JSON.stringify({ cfg: S.cfg, days: S.days, vit: S.vit, sync: S.sync, dirty: S.dirty })); } catch { /* đầy bộ nhớ → bỏ qua */ }
}
function set(patch, keep = true) { S = { ...S, ...patch }; if (keep) persist(); subs.forEach((f) => f()); }
function trimDays(days) {
  const min = dayKeyOf(Date.now() - KEEP_DAYS * 86400000);
  const out = {}; for (const k of Object.keys(days)) if (k >= min) out[k] = days[k];
  return out;
}

// Hai máy cùng sửa 1 ngày: gộp thay vì đè. Nước gộp theo thời điểm uống, bữa ăn gộp theo id; số đơn (cân, eo, bước, buổi tập) lấy bản trong máy nếu có.
// 02/12: _rm = khoá các mục đã XOÁ (ly nước, bữa ăn) → gộp không hồi sinh mục vừa xoá; gym: null = đã xoá buổi tập (khác "chưa có").
const wKey = (w) => `w:${w.t}:${w.ml}`, mKey = (m) => `m:${m.id}`;
export function mergeDay(local, remote) {
  if (!remote) return local; if (!local) return remote;
  const rm = new Set([...(local._rm || []), ...(remote._rm || [])]);
  const byKey = (a, b, key) => { const m = new Map(); for (const x of [...(b || []), ...(a || [])]) if (!rm.has(key(x))) m.set(key(x), x); return [...m.values()].sort((x, y) => (x.t || 0) - (y.t || 0)); };
  const out = { ...remote, ...local };
  if (local.water || remote.water) out.water = byKey(local.water, remote.water, wKey);
  if (local.meals || remote.meals) out.meals = byKey(local.meals, remote.meals, mKey);
  if (local.gym === undefined && remote.gym) out.gym = remote.gym;
  // 03/12: số đơn (cân, eo, bước, buổi tập…) có dấu giờ sửa _at[trường] → bản nào sửa SAU thắng (máy cầm bản cũ không đè số máy kia vừa ghi).
  // Dữ liệu cũ chưa có dấu giờ: 2 bên bằng 0 → giữ bản trong máy như trước.
  const la = local._at || {}, ra = remote._at || {};
  for (const f of new Set([...Object.keys(la), ...Object.keys(ra)])) {
    if ((ra[f] || 0) > (la[f] || 0)) { if (remote[f] === undefined) delete out[f]; else out[f] = remote[f]; }
  }
  if (local._at || remote._at) { const at = { ...ra }; for (const [f, t] of Object.entries(la)) at[f] = Math.max(t || 0, at[f] || 0); out._at = at; }
  if (rm.size) out._rm = [...rm].slice(-200);
  return out;
}
const withRm = (d, k) => [...(d._rm || []), k].slice(-200);

async function pull() {
  const u = S.uid; if (!u) return;
  let q = supabase.from(TABLE).select("k, data, updated_at").eq("user_id", u).neq("k", "rs");
  // 23/12: bảng này còn chứa địa điểm + ảnh của "Ăn gì, ở đâu" (khoá pl:, ph:) → chỉ lấy cfg và các ngày (d:), không tải ảnh quán về trang Sức khoẻ
  // 24/12: v:ngày = giấc ngủ, nhịp tim, vận động do Phím tắt iPhone gửi lên (hàm qws-health-ingest ghi, app chỉ đọc)
  // 26/12: chặn trên phải là CHỮ ('e', 'w'). Máy chủ xếp chữ bỏ qua dấu câu nên 'v;' từng loại hết v:ngày → số iPhone về mà app không hiện.
  const onlyHealth = (from) => `k.eq.cfg,and(k.gte."d:${from}",k.lt."e"),and(k.gte."v:${from}",k.lt."w")`;
  // 02/12: lùi 10 phút — máy khác chạy đồng hồ chậm ghi updated_at nhỏ hơn mốc của máy này → trước bị bỏ sót vĩnh viễn
  q = S.sync ? q.or(onlyHealth("")).gt("updated_at", new Date(new Date(S.sync).getTime() - 10 * 60000).toISOString()) : q.or(onlyHealth(dayKeyOf(Date.now() - KEEP_DAYS * 86400000)));
  const { data, error } = await q;
  if (u !== S.uid) return;
  if (error) { const off = /does not exist|schema cache|404/i.test(error.message || ""); set({ ready: true, cloud: off ? "off" : "error", loadErr: off ? "" : error.message || "Mất mạng" }, false); return; }
  let cfg = S.cfg, sync = S.sync; const days = { ...S.days }, vit = { ...S.vit };
  for (const r of data || []) {
    if (r.updated_at > sync) sync = r.updated_at;
    const mine = S.dirty.includes(r.k); // máy này đang có bản sửa chưa lưu
    if (r.k === "cfg") { if (!mine) cfg = r.data; } // cấu hình: giữ bản trong máy
    else if (r.k.startsWith("v:")) vit[r.k.slice(2)] = r.data;
    else if (r.k.startsWith("d:")) days[r.k.slice(2)] = mine ? mergeDay(days[r.k.slice(2)], r.data) : r.data; // ngày: gộp cả hai
  }
  lastPull = Date.now();
  set({ cfg, days: trimDays(days), vit: trimDays(vit), sync, ready: true, loadErr: "", cloud: S.dirty.length ? S.cloud : "ok" });
  if (S.dirty.length) flush();
}

function start(u) {
  if (S.uid === u) { refresh(5 * 60000); return; }
  let c = null; try { c = JSON.parse(localStorage.getItem(cacheKey(u)) || "null"); } catch { /* bỏ qua */ }
  S = { uid: u, cfg: c?.cfg || null, days: c?.days || {}, vit: c?.vit || {}, sync: c?.sync || "", dirty: Array.isArray(c?.dirty) ? c.dirty : [], ready: !!c, cloud: "idle", loadErr: "" };
  subs.forEach((f) => f());
  loading = pull().finally(() => { loading = null; });
}

// Tải lại phần mới từ máy chủ nếu lần tải trước đã quá `olderThan` ms (mở lại app, quay lại tab)
export function refresh(olderThan = 60000) { if (S.uid && !loading && Date.now() - lastPull > olderThan) loading = pull().finally(() => { loading = null; }); }

// 03/12: chỉ 1 lượt gửi tại một thời điểm — trước hẹn giờ + pull() + "online" có thể cùng gọi flush → 2 lượt upsert chồng nhau,
// lượt về sau (bản cũ hơn) đè lượt trước trên máy chủ. Gọi lúc đang gửi → chờ xong rồi gửi tiếp 1 lần.
export function flush(opts = {}) {
  if (flushing) { flushAgain = true; return flushing; }
  flushing = flushOnce(opts).finally(() => { flushing = null; if (flushAgain) { flushAgain = false; if (S.dirty.length) flush(); } });
  return flushing;
}
async function flushOnce({ skipRead = false } = {}) {
  clearTimeout(saveTimer); saveTimer = null;
  const u = S.uid, keys = [...S.dirty];
  if (!u || !keys.length || S.cloud === "off") return;
  set({ cloud: "saving" }, false);
  const cur = (k) => (k === "cfg" ? S.cfg : S.days[k.slice(2)]);
  // 03/12: GỘP với bản trên máy chủ trước khi ghi — trước upsert thẳng bản trong máy: máy khác vừa thêm ly nước / bữa ăn
  // mà máy này chưa kéo về thì bị xoá mất. Ngày: gộp mergeDay (giữ cả 2, tôn trọng mục đã xoá); cấu hình: giữ bản trong máy như cũ.
  const dayKeys = keys.filter((k) => k.startsWith("d:"));
  if (dayKeys.length && !skipRead) {
    const r = await supabase.from(TABLE).select("k, data").eq("user_id", u).in("k", dayKeys);
    if (u !== S.uid) return;
    if (r?.error) { set({ cloud: /does not exist|schema cache|404/i.test(r.error.message || "") ? "off" : "error" }, false); return; }
    const remote = new Map((r?.data || []).map((x) => [x.k, x.data]));
    let days = null;
    for (const k of dayKeys) {
      const rd = remote.get(k), ld = S.days[k.slice(2)];
      if (!rd || !ld) continue;
      const m = mergeDay(ld, rd);
      if (JSON.stringify(m) !== JSON.stringify(ld)) (days ||= { ...S.days })[k.slice(2)] = m;
    }
    if (days) set({ days }); // hiện luôn mục máy khác vừa thêm
  }
  const now = new Date().toISOString();
  const sent = Object.fromEntries(keys.map((k) => [k, cur(k)])); // bản ĐÃ gửi (đã gộp)
  const rows = keys.map((k) => ({ user_id: u, k, data: sent[k] || {}, updated_at: now }));
  const { error } = await supabase.from(TABLE).upsert(rows);
  if (u !== S.uid) return;
  if (error) { set({ cloud: /does not exist|schema cache|404/i.test(error.message || "") ? "off" : "error" }, false); return; }
  retries = 0;
  // 02/12: chỉ bỏ cờ "chưa lưu" cho khoá KHÔNG bị sửa thêm trong lúc đang gửi — trước sửa giữa chừng là mất bản sửa đó trên máy chủ
  set({ dirty: S.dirty.filter((k) => !keys.includes(k) || cur(k) !== sent[k]), cloud: "ok" });
  if (S.dirty.length) queue();
}
function queue() { retries = 0; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 700); }
function touch(k) { return S.dirty.includes(k) ? S.dirty : [...S.dirty, k]; }

// ===== Ghi =====
export function setCfg(fn) { set({ cfg: fn(withDefaults(S.cfg)), dirty: touch("cfg") }); queue(); }
export function setDay(key, fn) { set({ days: { ...S.days, [key]: fn(S.days[key] || {}) }, dirty: touch("d:" + key) }); queue(); }
export const addWater = (ml, key = dayKeyOf(Date.now())) => setDay(key, (d) => ({ ...d, water: [...(d.water || []), { t: Date.now(), ml }] }));
export const undoWater = (key = dayKeyOf(Date.now())) => setDay(key, (d) => { const w = (d.water || []).at(-1); return w ? { ...d, water: d.water.slice(0, -1), _rm: withRm(d, wKey(w)) } : d; });
const stamp = (d, f) => ({ ...(d._at || {}), [f]: Date.now() });
export const setWeight = (kg, key = dayKeyOf(Date.now())) => setDay(key, (d) => ({ ...d, weight: kg || undefined, _at: stamp(d, "weight") }));
export const addMeal = (m, key = dayKeyOf(Date.now())) => setDay(key, (d) => ({ ...d, meals: [...(d.meals || []), { id: "m" + rid(), t: Date.now(), ...m }] }));
export const removeMeal = (id, key) => setDay(key, (d) => ({ ...d, meals: (d.meals || []).filter((m) => m.id !== id), _rm: withRm(d, mKey({ id })) }));
export const setDayField = (field, value, key = dayKeyOf(Date.now())) => setDay(key, (d) => ({ ...d, [field]: value || undefined, _at: stamp(d, field) })); // waist (cm), steps
export const setGym = (key, fn) => setDay(key, (d) => ({ ...d, gym: fn(d.gym || null) || null, _at: stamp(d, "gym") })); // null = đã xoá (lưu được qua JSON, gộp không lấy lại bản máy khác)

if (typeof document !== "undefined") {
  // 03/12: tab ẩn (đóng app trên điện thoại) → trình duyệt hay cắt trang sau 1 lượt mạng. Vừa kéo bản mới < 2 phút thì gửi THẲNG (bỏ bước đọc trước)
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") { if (S.dirty.length) flush({ skipRead: Date.now() - lastPull < 120000 }); } else refresh(60000); });
  // Mất mạng lúc ghi: có mạng lại thì tự gửi; còn lỗi thì 30 giây thử lại một lần
  window.addEventListener("online", () => { retries = 0; if (S.dirty.length) flush(); });
  // thử lại thưa dần, tối đa 10 lần liên tiếp (không gọi máy chủ mãi nếu lỗi không phải do mạng); ghi thêm / có mạng lại thì đếm lại
  setInterval(() => { if (S.uid && S.dirty.length && S.cloud === "error" && navigator.onLine !== false && retries < 10) { retries++; flush(); } }, 30000);
}

// Số bước do iPhone gửi thay cho số nhập tay, trừ khi anh vừa sửa tay SAU lần gửi đó. Chỉ để hiển thị — không ghi vào d:ngày.
export function withVitSteps(days, vit) {
  let out = days;
  for (const [k, v] of Object.entries(vit || {})) {
    const d = days[k] || {};
    if (!v?.steps || v.steps === d.steps || (d._at?.steps || 0) > (v.at || 0)) continue;
    if (out === days) out = { ...days };
    out[k] = { ...d, steps: v.steps };
  }
  return out;
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const snap = () => S;
export function useHealth() {
  const { user } = useAuth();
  const s = useSyncExternalStore(subscribe, snap, snap);
  useEffect(() => { if (user?.id) start(user.id); }, [user?.id]);
  const mine = s.uid === user?.id;
  const days = useMemo(() => (mine ? withVitSteps(s.days, s.vit) : {}), [mine, s.days, s.vit]);
  const vit = useMemo(() => (mine ? dropNaps(s.vit) : {}), [mine, s.vit]); // ngủ trưa không tính là một đêm
  return { ready: mine && s.ready, cloud: s.cloud, rawCfg: mine ? s.cfg : null, cfg: withDefaults(mine ? s.cfg : null), days, vit, pending: s.dirty.length, loadErr: mine ? s.loadErr || "" : "" };
}
// 03/12: nút "Thử lại" khi tải lỗi — tải lại ngay (bỏ qua mốc 60 giây)
export const retryLoad = () => refresh(0);
// Cho kiểm thử: đặt lại kho
export function __resetHealth(next) { clearTimeout(saveTimer); flushing = null; flushAgain = false; S = { uid: null, cfg: null, days: {}, vit: {}, sync: "", dirty: [], ready: false, cloud: "idle", loadErr: "", ...(next || {}) }; lastPull = next ? Date.now() : 0; subs.forEach((f) => f()); }
