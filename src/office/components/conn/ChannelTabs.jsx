import { useEffect, useMemo, useState } from "react";
import { Search, Plus, Trash2, Facebook, RefreshCw, BarChart3, Copy, Youtube } from "lucide-react";
import { Link } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { ACCESS } from "../../lib/data.jsx";
import { timeAgo } from "../../lib/meta.js";
import { useBrandList, brandOfList, brandOrder } from "../../lib/brands.js";
import { useLoad, must } from "../../lib/useLoad.js";
import { ask } from "../dialog.jsx";
import { PANCAKE_ID_RX, pancakePlat, pancakeIdLooksPhone, pancakeTokenPage, FB_GRAPH as GRAPH } from "../../lib/platform.js";
import { LoadErr, SecretInput, Switch, bulkSet, chk, doneMsg, input, norm } from "./shared.jsx";

export function ZaloTab() {
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("all");
  const [busy, setBusy] = useState(null);
  const { data, error: loadErr, reload: load } = useLoad(async () => {
    const [g, h] = await Promise.all([
      supabase.from("office_zalo_groups").select("id,name,members,in_group,followed,followed_by,first_seen,updated_at").order("name"),
      supabase.from("office_health").select("ok,detail,updated_at").eq("key", "zalo").maybeSingle(),
    ]);
    return { rows: must(g) || [], health: must(h) || null };
  }, { every: 60_000 });
  const rows = data?.rows ?? null, health = data?.health ?? null;

  const firstScan = useMemo(() => Math.min(...(rows || []).map((r) => +new Date(r.first_seen))), [rows]);
  const isNew = (r) => +new Date(r.first_seen) - firstScan > 3600_000 && Date.now() - new Date(r.first_seen) < 7 * 86400_000;
  const tabs = [
    ["on", "Đang nghe", (r) => r.followed],
    ["new", "Nhóm mới", (r) => isNew(r) && r.in_group],
    ["all", "Tất cả nhóm", (r) => r.in_group],
    ["left", "Đã rời", (r) => !r.in_group],
  ];
  const list = (rows || []).filter(tabs.find((t) => t[0] === tab)[2]).filter((r) => !q || norm(r.name).includes(norm(q)));
  const setFollow = async (ids, followed, key, okMsg) => {
    if (!ids.length) return;
    setBusy(key);
    chk(await supabase.from("office_zalo_groups").update({ followed, followed_by: "sep", updated_at: new Date().toISOString() }).in("id", ids), okMsg);
    await load(); setBusy(null);
  };
  const toggle = (r) => setFollow([r.id], !r.followed, r.id, `${r.followed ? "Đã tắt" : "Đã bật"} nghe nhóm ${r.name}`);
  const setAll = (brand, list, on) => bulkSet(brand, list, on, "nhóm Zalo", on ? "Nhân viên AI sẽ đọc được tin nhắn trong các nhóm này (áp dụng trong ~1 phút)." : "Nhân viên AI sẽ không đọc được tin mới của các nhóm này cho tới khi bật lại.",
    (l) => setFollow(l.map((r) => r.id), on, brand, doneMsg(l, on, "nhóm Zalo")));
  const [closed, setClosed] = useState({});
  const brands = useBrandList();
  const sections = useMemo(() => {
    const m = new Map();
    for (const r of list) { const b = brandOfList(brands, r.name); m.set(b, [...(m.get(b) || []), r]); }
    const order = brandOrder(brands);
    return [...m.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [list, brands]);
  const age = health ? (Date.now() - new Date(health.updated_at)) / 60000 : null;
  const alive = health && health.ok && age < 20;
  if (!data) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <div className="text-sm text-slate-400">Đang tải…</div>;

  return (
    <div className="space-y-3">
      {loadErr && <LoadErr error={loadErr} retry={load} stale />}
      <div className={`rounded-2xl px-4 py-3 text-sm ${alive ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
        {health ? <><b>{alive ? "● Bộ nghe đang chạy" : "● Bộ nghe có vấn đề"}</b> — {health.detail?.msg || ""} · tín hiệu {timeAgo(health.updated_at)}</> : "Chưa có tín hiệu từ bộ nghe Zalo (máy Windows)."}
        <div className="mt-1 text-xs opacity-80">Bật công tắc = nhân viên đọc được tin nhóm đó (bộ nghe áp dụng trong ~1 phút). Được thêm vào nhóm mới → hệ thống tự bật nghe và báo bạn; không cần thì tắt ở đây.</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {tabs.map(([k, label, fn]) => (
          <button key={k} onClick={() => setTab(k)} className={`md:min-h-9 rounded-xl px-3 py-1.5 text-xs font-bold ${tab === k ? "bg-indigo-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>
            {label} ({(rows || []).filter(fn).length})
          </button>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm nhóm…" className={`${input} pl-9`} />
        </div>
      </div>
        <div className="space-y-3">
          {list.length === 0 && <div className="card p-4 text-sm text-slate-400">Không có nhóm nào.</div>}
          {sections.map(([brand, items]) => {
            const on = items.filter((r) => r.followed).length, live = items.filter((r) => r.in_group);
            const open = q || !closed[brand];
            return (
              <div key={brand} className="card overflow-hidden">
                <div className="flex items-center gap-2 bg-slate-50 px-4 py-2.5">
                  <button onClick={() => setClosed({ ...closed, [brand]: !closed[brand] })} className="flex min-w-0 flex-1 items-center gap-2 text-left md:min-h-[36px]">
                    <span className="text-xs text-slate-400">{open ? "▼" : "▶"}</span>
                    <span title={brand} className="min-w-0 truncate text-sm font-extrabold text-slate-800">{brand}</span>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-white px-2 text-xs font-bold text-slate-500 ring-1 ring-slate-200">nghe {on}/{items.length}</span>
                  </button>
                  <button disabled={busy === brand} onClick={() => setAll(brand, live.filter((r) => !r.followed), true)} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 md:min-h-[36px] disabled:opacity-40">Bật hết</button>
                  <button disabled={busy === brand} onClick={() => setAll(brand, items.filter((r) => r.followed), false)} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 md:min-h-[36px] disabled:opacity-40">Tắt hết</button>
                </div>
                {open && <div className="divide-y divide-slate-100">
                  {items.map((r) => (
                    <div key={r.id} className="flex items-center gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span title={r.name} className="min-w-0 truncate text-sm font-semibold text-slate-800">{r.name}</span>
                          {isNew(r) && <span className="shrink-0 rounded-full bg-violet-100 px-1.5 text-xs font-bold text-violet-700">MỚI</span>}
                        </div>
                        <div className="text-xs text-slate-400">
                          {r.members ? `${r.members} người` : ""}{!r.in_group ? " · tài khoản đã bị out khỏi nhóm" : ""}{r.followed_by ? ` · ${r.followed ? "bật" : "tắt"} bởi ${r.followed_by === "sep" ? "sếp" : r.followed_by}` : ""}
                        </div>
                      </div>
                      <Switch label={`Theo dõi nhóm ${r.name}`} on={r.followed} disabled={!r.in_group || busy === r.id} onClick={() => toggle(r)} />
                    </div>
                  ))}
                </div>}
              </div>
            );
          })}
        </div>
    </div>
  );
}

export function PancakeTab() {
  const [f, setF] = useState({ name: "", page_id: "", token: "" });
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: rows, error: loadErr, reload: load } = useLoad(async () => {
    const [p, t] = await Promise.all([supabase.from("office_pancake_pages").select("page_id,name,active,created_at").order("name"), tails("pancake")]);
    return must(p).map((r) => ({ ...r, tail: t[r.page_id] || "" }));
  });
  const add = async (e) => {
    e.preventDefault();
    const v = { name: f.name.trim(), page_id: f.page_id.trim(), token: f.token.trim() };
    const tid = pancakeTokenPage(v.token); // token Pancake chứa sẵn page ID thật → lấy luôn, tránh nhập nhầm (vd số điện thoại Zalo)
    if (tid) v.page_id = tid;
    if (pancakeIdLooksPhone(v.page_id)) return setErr("Đây là số điện thoại, không phải page ID. Zalo trong Pancake có ID dạng pzl_… (Zalo cá nhân) hoặc zl_… (Zalo OA) — xem trên thanh địa chỉ khi mở trang Zalo trong Pancake.");
    if (!v.name || !PANCAKE_ID_RX.test(v.page_id) || v.token.length < 20) return setErr("Cần đủ: tên page, page ID (Facebook: dãy số · Zalo: pzl_… / zl_…) và token (chuỗi dài).");
    setBusy(true); setErr("");
    const { error } = await supabase.from("office_pancake_pages").upsert({ ...v, owner_id: ACCESS.ownerId, active: true }, { onConflict: "owner_id,page_id" });
    setBusy(false);
    if (error) return setErr(error.message);
    setF({ name: "", page_id: "", token: "" }); load();
  };
  const toggle = async (r) => { chk(await supabase.from("office_pancake_pages").update({ active: !r.active }).eq("page_id", r.page_id)); load(); };
  const del = async (r) => { if (!(await ask(`Gỡ page "${r.name}"? Nhân viên sẽ không đọc được page này nữa.`, { danger: true, ok: "Gỡ" }))) return; chk(await supabase.from("office_pancake_pages").delete().eq("page_id", r.page_id)); load(); };

  return (
    <div className="space-y-3">
      <form onSubmit={add} className="card space-y-2 p-4">
        <div className="text-sm font-bold text-slate-700">Thêm page Pancake</div>
        <div className="grid gap-2 sm:grid-cols-[1fr_180px]">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Tên gợi nhớ — vd: Nhậu Phi Trường" className={input} />
          <input value={f.page_id} onChange={(e) => setF({ ...f, page_id: e.target.value })} placeholder="Page ID (tự điền từ token)" className={input} />
        </div>
        <SecretInput value={f.token} onChange={(e) => setF({ ...f, token: e.target.value })} placeholder="Page access token" className="text-xs" />
        <div className="text-xs text-slate-400">Lấy ở Pancake: mở page → <b>Cài đặt</b> → <b>Công cụ</b> → mục <b>API</b> → tạo / sao chép <i>page access token</i>. Page ID nằm trên thanh địa chỉ khi mở page trong Pancake (pancake.vn/<b>ID</b>/…): Facebook là dãy số, <b>Zalo cá nhân dạng pzl_…</b>, Zalo OA dạng zl_…, Instagram igo_…, TikTok tt_…. Mỗi kênh là 1 page riêng với token riêng → báo cáo tách được số tin nhắn từng kênh. Token chỉ chủ tài khoản xem được; nhân viên chỉ dùng để ĐỌC (không gửi tin, không gắn tag).</div>
        {err && <div className="text-xs text-rose-600">{err}</div>}
        <div className="flex justify-end"><button disabled={busy} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Plus size={15} />{busy ? "Đang lưu…" : "Thêm page"}</button></div>
      </form>
      {loadErr && <LoadErr error={loadErr} retry={load} stale={!!rows} />}
      {rows === null ? !loadErr && <div className="text-sm text-slate-400">Đang tải…</div> : (
        <div className="card divide-y divide-slate-100">
          {rows.length === 0 && <div className="p-4 text-sm text-slate-400">Chưa có page nào.</div>}
          {rows.map((r) => (
            <div key={r.page_id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <div title={r.name} className="truncate text-sm font-semibold text-slate-800">{pancakePlat(r.page_id).emoji} {r.name} <span className="text-xs font-bold text-slate-400">· {pancakePlat(r.page_id).name}</span></div>
                <div className="truncate text-xs text-slate-400">ID {r.page_id} · token ••••{r.tail}<span className="hidden sm:inline"> · thêm {timeAgo(r.created_at)}</span></div>
                {pancakeIdLooksPhone(r.page_id) && <div className="text-xs font-semibold text-rose-600">⚠️ ID này là số điện thoại → Pancake báo token sai, không đọc được. Gỡ rồi thêm lại với ID dạng pzl_… + token của đúng trang Zalo.</div>}
              </div>
              <Switch label={`Bật page ${r.name}`} on={r.active} onClick={() => toggle(r)} />
              <button onClick={() => del(r)} title="Gỡ page" className="flex md:min-h-9 md:min-w-9 items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ---------- Facebook: NHIỀU token System User (mỗi BM 1 token, không hết hạn) → tự liệt kê page + tài khoản quảng cáo → sếp bật cái nào NV được đọc ----------
export async function graph(path, token) {
  const r = await fetch(`${GRAPH}/${path}${path.includes("?") ? "&" : "?"}access_token=${encodeURIComponent(token)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.error?.message || `Facebook lỗi ${r.status}`);
  return j;
}
export async function graphAll(path, token) {
  let url = path, all = [];
  for (let i = 0; i < 20 && url; i++) {
    const j = await graph(url, token);
    all = all.concat(j.data || []);
    url = j.paging?.next ? j.paging.next.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").replace(/([?&])access_token=[^&]*&?/, "$1") : null;
  }
  return all;
}
// Chỉ lấy 4 ký tự cuối của khoá / token để hiện "••••abcd" (không kéo nguyên khoá về trình duyệt)
export const tails = async (src) => Object.fromEntries(must(await supabase.rpc("office_secret_tails")).filter((r) => r.src === src).map((r) => [r.id, r.tail]));
// Đồng bộ 1 token: page + TK quảng cáo; giữ nguyên lựa chọn bật/tắt; xoá mục token này không còn thấy.
// Facebook lỗi KHÔNG phải danh sách rỗng: loại nào lỗi thì bỏ qua, không xoá gì, giữ nguyên dữ liệu cũ. Trả số = null + warn. Cả 2 loại lỗi thì throw.
export async function syncFb(conn) {
  const now = new Date().toISOString();
  if (!conn.token) conn = { ...conn, token: must(await supabase.from("office_fb").select("token").eq("id", conn.id).single())?.token }; // token chỉ tải lúc đồng bộ
  const [pages, ads] = await Promise.allSettled([
    graphAll("me/accounts?fields=id,name,category,fan_count,instagram_business_account{id,username}&limit=100", conn.token),
    graphAll("me/adaccounts?fields=name,account_id,account_status&limit=100", conn.token),
  ]);
  if (pages.status === "rejected" && ads.status === "rejected") throw pages.reason;
  const warn = [], count = { pages: null, ads: null };
  for (const [what, name, table, key, res, map] of [
    ["pages", "page", "office_fb_pages", "page_id", pages, (p) => ({ page_id: p.id, name: p.name, category: p.category, fans: p.fan_count ?? null, ig_id: p.instagram_business_account?.id || null, ig_username: p.instagram_business_account?.username || null })],
    ["ads", "TK quảng cáo", "office_fb_ads", "account_id", ads, (a) => ({ account_id: a.account_id, name: a.name, status: a.account_status })],
  ]) {
    if (res.status === "rejected") { warn.push(`Không đọc được danh sách ${name} từ Facebook (${res.reason?.message || "lỗi"})`); continue; }
    const rows = res.value;
    // đọc lỗi mà đi tiếp thì mọi mục đang bật sẽ bị ghi thành tắt → dừng
    const old = must(await supabase.from(table).select(`${key},enabled,fb_id`));
    const on = new Set((old || []).filter((x) => x.enabled).map((x) => x[key]));
    if (rows.length) {
      const { error } = await supabase.from(table).upsert(rows.map((x) => { const v = map(x); return { ...v, owner_id: ACCESS.ownerId, fb_id: conn.id, enabled: on.has(v[key]), updated_at: now }; }), { onConflict: `owner_id,${key}` });
      if (error) throw new Error(error.message);
    }
    count[what] = rows.length;
    const seen = new Set(rows.map((x) => map(x)[key]));
    const gone = (old || []).filter((x) => x.fb_id === conn.id && !seen.has(x[key])).map((x) => x[key]);
    if (gone.length) {
      const { error } = await supabase.from(table).delete().in(key, gone);
      if (error) warn.push(`Không gỡ được ${gone.length} ${name} cũ (${error.message})`);
    }
  }
  return { ...count, warn };
}
// Không ghi "0 TK" khi thực ra là lỗi: loại nào đọc lỗi thì không nêu số
export const fbCount = (n) => [n.pages === null ? "" : `${n.pages} page`, n.ads === null ? "" : `${n.ads} TK quảng cáo`].filter(Boolean).join(" · ");
export const fbWarn = (n) => `⚠️ ${n.warn.join(" · ")}. Phần lỗi được giữ nguyên dữ liệu cũ, chưa xoá gì — bấm Làm mới để thử lại.`;

export function BrandList({ items, idKey, label, sub, onSet, extra, what, effect }) {
  const [q, setQ] = useState("");
  const brands = useBrandList();
  const shown = items.filter((p) => !q || norm(`${p.name} ${p[idKey]}`).includes(norm(q)));
  const groups = useMemo(() => {
    const m = new Map();
    for (const p of shown) { const b = brandOfList(brands, p.name); m.set(b, [...(m.get(b) || []), p]); }
    const order = brandOrder(brands);
    return [...m.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [shown, brands]);
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="text-sm font-extrabold text-slate-700">{label} <span className="text-xs font-bold text-slate-400">· bật {items.filter((p) => p.enabled).length}/{items.length}</span></div>
        <div className="relative ml-auto w-full sm:w-56"><Search size={14} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm…" className={`${input} py-1.5 pl-8`} /></div>
      </div>
      {groups.map(([brand, list]) => (
        <div key={brand} className="card overflow-hidden">
          <div className="flex items-center gap-2 bg-slate-50 px-4 py-2">
            <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold text-slate-800">{brand} <span className="text-xs font-bold text-slate-400">· {list.filter((p) => p.enabled).length}/{list.length}</span></span>
            <button onClick={() => { const l = list.filter((p) => !p.enabled); bulkSet(brand, l, true, what, effect(true, l), onSet); }} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 md:min-h-[36px]">Bật hết</button>
            <button onClick={() => { const l = list.filter((p) => p.enabled); bulkSet(brand, l, false, what, effect(false, l), onSet); }} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 md:min-h-[36px]">Tắt hết</button>
          </div>
          <div className="divide-y divide-slate-100">
            {list.map((p) => (
              <div key={p[idKey]} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold text-slate-800 md:truncate">{p.name}</div>
                  <div className="break-words text-xs text-slate-400 md:truncate">{sub(p)}</div>
                </div>
                {extra?.(p)}
                <Switch label={`Bật ${p.name}`} on={p.enabled} onClick={() => onSet([p], !p.enabled)} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Nhật ký thay đổi quảng cáo văn phòng đã áp dụng (sau khi sếp duyệt) + nút Hoàn tác (máy chính đặt lại giá trị cũ trong ~2 phút)
export const FIELD_VI = { status: "Trạng thái", daily_budget: "Ngân sách ngày" };
export const valVi = (f, v) => (f === "status" ? ({ ACTIVE: "Đang chạy", PAUSED: "Tạm dừng" }[v] || v) : f === "daily_budget" ? `${(+v || 0).toLocaleString("vi-VN")}` : v);
export function AdsChanges({ ads }) {
  const [rows, setRows] = useState(null);
  const load = () => supabase.from("office_ads_changes").select("*").order("created_at", { ascending: false }).limit(50).then(({ data }) => setRows(data || []));
  useEffect(() => { load(); const t = setInterval(load, 30_000); return () => clearInterval(t); }, []);
  if (!rows?.length) return null;
  const undo = async (c) => { if (!(await ask(`Hoàn tác: đặt lại ${FIELD_VI[c.field]} của "${c.object_name}" về ${valVi(c.field, c.old_value)}?`))) return; chk(await supabase.from("office_ads_changes").update({ undo_requested_at: new Date().toISOString() }).eq("id", c.id)); load(); };
  const accName = (id) => ads.find((a) => a.account_id === id)?.name || id;
  return (
    <div className="card p-4">
      <div className="mb-2 text-sm font-extrabold text-slate-700">Nhật ký thay đổi quảng cáo <span className="text-xs font-bold text-slate-400">· văn phòng áp dụng sau khi bạn duyệt</span></div>
      <div className="divide-y divide-slate-100">{rows.map((c) => (
        <div key={c.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <div className="min-w-0 flex-1 basis-64">
            <div className="truncate font-semibold text-slate-800">{c.object_name} <span className="text-xs font-normal text-slate-400">· {({ campaign: "chiến dịch", adset: "nhóm QC", ad: "quảng cáo" })[c.object_type] || c.object_type} · {accName(c.account_id)}</span></div>
            <div className="text-xs text-slate-500">{FIELD_VI[c.field]}: <s className="text-slate-400">{valVi(c.field, c.old_value)}</s> → <b>{valVi(c.field, c.new_value)}</b> · {c.agent_id || "?"} · {timeAgo(c.created_at)}</div>
            {c.error && <div className="text-xs text-rose-600">{c.error}</div>}
          </div>
          {c.undone_at ? <span className="text-xs font-bold text-slate-400">↩️ Đã hoàn tác {timeAgo(c.undone_at)}</span>
            : c.undo_requested_at && !c.error ? <span className="text-xs font-bold text-amber-600">Đang hoàn tác…</span>
            : <button onClick={() => undo(c)} className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-600 hover:bg-rose-50 hover:text-rose-700">↩️ Hoàn tác</button>}
        </div>))}</div>
    </div>
  );
}

export function FacebookTab() {
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(null);
  const { data: loaded, error: loadErr, reload: load } = useLoad(async () => {
    const [c, p, a, t] = await Promise.all([
      supabase.from("office_fb").select("id,name,fb_user_id,updated_at").order("id"),
      supabase.from("office_fb_pages").select("*").order("name"),
      supabase.from("office_fb_ads").select("*").order("name"),
      tails("fb"),
    ]);
    return { conns: must(c).map((x) => ({ ...x, tail: t[String(x.id)] || "" })), pages: must(p), ads: must(a) };
  });
  const conns = loaded?.conns ?? null, pages = loaded?.pages || [], ads = loaded?.ads || [];
  const add = async (e) => {
    e.preventDefault();
    const t = token.trim();
    if (t.length < 50) return setMsg({ t: "err", m: "Token quá ngắn — dán đủ chuỗi token System User (EAA…)." });
    setBusy("add"); setMsg(null);
    try {
      const me = await graph("me?fields=id,name", t);
      const { data, error } = await supabase.from("office_fb").upsert({ owner_id: ACCESS.ownerId, token: t, name: me.name, fb_user_id: me.id, updated_at: new Date().toISOString() }, { onConflict: "owner_id,fb_user_id" }).select("id,token").single();
      if (error) throw new Error(error.message);
      const n = await syncFb(data);
      // Thiếu quyền đọc số (hay quên tick read_insights) → báo ngay, không để tới lúc báo cáo trống
      const granted = new Set(((await graph("me/permissions", t).catch(() => ({}))).data || []).filter((x) => x.status === "granted").map((x) => x.permission));
      const lack = granted.size ? ["pages_show_list", "pages_read_engagement", "read_insights", "pages_read_user_content", "ads_read"].filter((x) => !granted.has(x)) : [];
      if (lack.length) { setToken(""); setMsg({ t: "warn", m: `Đã thêm "${me.name}" (${fbCount(n)}) nhưng token THIẾU quyền: ${lack.join(", ")} → báo cáo sẽ thiếu số (lượt xem, tương tác, bài viết…). Vào BM → Người dùng hệ thống → Tạo mã lại, tick đủ quyền rồi dán đè token mới vào đây.${n.warn.length ? ` ${fbWarn(n)}` : ""}` }); await load(); return; }
      setToken("");
      if (n.warn.length) setMsg({ t: "warn", m: `Đã thêm "${me.name}" (${fbCount(n)}). ${fbWarn(n)}` });
      else setMsg({ t: n.pages || n.ads ? "ok" : "warn", m: n.pages || n.ads ? `✓ Đã thêm "${me.name}": ${fbCount(n)}. Bật cái cần cho nhân viên ở dưới.` : `Đã thêm "${me.name}" nhưng robot này CHƯA được gán page / TK quảng cáo nào. Vào Business Manager → Người dùng hệ thống → "${me.name}" → Gán tài sản, rồi bấm Làm mới.` });
      await load();
    } catch (err) { setMsg({ t: "err", m: err.message }); }
    setBusy(null);
  };
  const refresh = async (c) => {
    setBusy(c.id); setMsg(null);
    try { const n = await syncFb(c); setMsg(n.warn.length ? { t: "warn", m: `${c.name}: ${fbCount(n)}. ${fbWarn(n)}` } : { t: "ok", m: `✓ ${c.name}: ${fbCount(n)}.` }); await load(); } catch (err) { setMsg({ t: "err", m: `${c.name}: ${err.message} — chưa xoá gì.` }); }
    setBusy(null);
  };
  const remove = async (c) => { if (!(await ask(`Gỡ token "${c.name}"? Page / TK quảng cáo của token này sẽ bị gỡ khỏi văn phòng.`, { danger: true, ok: "Gỡ" }))) return; chk(await supabase.from("office_fb").delete().eq("id", c.id)); load(); };
  const setPagesOn = async (list, enabled) => { if (list.length) chk(await supabase.from("office_fb_pages").update({ enabled }).in("page_id", list.map((p) => p.page_id)), doneMsg(list, enabled, "page")); load(); };
  const setAdsOn = async (list, enabled) => { if (list.length) chk(await supabase.from("office_fb_ads").update({ enabled }).in("account_id", list.map((a) => a.account_id)), doneMsg(list, enabled, "TK quảng cáo")); load(); };
  const setApply = async (a) => {
    if (!a.allow_apply && !(await ask(`Cho phép văn phòng TỰ ÁP DỤNG đề xuất quảng cáo bạn đã duyệt trên TK "${a.name}"?\n\nChỉ bật/tắt chiến dịch – nhóm – quảng cáo và đổi ngân sách ngày (tăng tối đa 30%/24h). Không tạo mới, không xoá, không nạp tiền. Mọi thay đổi có nhật ký và nút Hoàn tác.`, { ok: "Cho phép" }))) return;
    chk(await supabase.from("office_fb_ads").update({ allow_apply: !a.allow_apply }).eq("account_id", a.account_id), `${a.name}: ${a.allow_apply ? "đã về Chỉ đọc" : "đã bật Áp dụng sau duyệt"}`); load();
  };
  const pageEffect = (on) => (on ? "Nhân viên AI sẽ đọc được bài viết, số liệu và tin nhắn của các page này (chỉ đọc)." : "Nhân viên AI ngừng đọc các page này cho tới khi bật lại; báo cáo sẽ thiếu số của chúng.");
  const adEffect = (on, l) => { const n = l.filter((a) => a.allow_apply).length; return on ? `NV Ads sẽ đọc được chi phí và số liệu của các TK này.${n ? `\n\nTrong đó ${n} TK đang để "Áp dụng sau duyệt": đề xuất bạn duyệt sẽ tự chạy trên TK đó.` : ""}` : "NV Ads ngừng đọc các TK này cho tới khi bật lại; báo cáo sẽ thiếu số của chúng."; };
  const nameOf = (id) => conns?.find((c) => c.id === id)?.name || "?";
  if (conns === null) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <div className="text-sm text-slate-400">Đang tải…</div>;
  return (
    <div className="space-y-4">
      {loadErr && <LoadErr error={loadErr} retry={load} stale />}
      {conns.length > 0 && (
        <div className="space-y-2">
          {conns.map((c) => {
            const np = pages.filter((p) => p.fb_id === c.id).length, na = ads.filter((a) => a.fb_id === c.id).length;
            return (
              <div key={c.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-4 py-3 text-sm ${np || na ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
                <b>● {c.name}</b>
                <span className="text-xs opacity-80">token ••••{c.tail} · {np} page · {na} TK quảng cáo{!np && !na ? " — chưa được gán tài sản trong BM" : ""}</span>
                <button disabled={busy === c.id} onClick={() => refresh(c)} className="ml-auto flex md:min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold hover:bg-white/60 disabled:opacity-40"><RefreshCw size={13} className={busy === c.id ? "animate-spin" : ""} />Làm mới</button>
                <button onClick={() => remove(c)} title="Gỡ token" className="flex md:min-h-9 md:min-w-9 items-center justify-center rounded-lg p-1.5 hover:bg-white/60"><Trash2 size={14} /></button>
              </div>
            );
          })}
        </div>
      )}
      <form onSubmit={add} className="card space-y-2 p-4">
        <div className="text-sm font-bold text-slate-700">{conns.length ? "Thêm token BM khác" : "Kết nối Facebook (mỗi BM 1 token)"}</div>
        <SecretInput value={token} onChange={(e) => setToken(e.target.value)} placeholder="Dán token System User (bắt đầu bằng EAA…)" className="text-xs" />
        <details className="text-[12px] text-slate-500" open={!conns.length}>
          <summary className="cursor-pointer font-semibold text-slate-600">Cách lấy token (mỗi BM làm 1 lần)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li><a className="text-indigo-600 underline" href="https://developers.facebook.com/apps" target="_blank" rel="noopener noreferrer">developers.facebook.com/apps</a> → Tạo ứng dụng → "Khác" → loại <b>Doanh nghiệp</b> → gắn vào BM (BM đã có app thì bỏ qua).</li>
            <li><a className="text-indigo-600 underline" href="https://business.facebook.com/settings/system-users" target="_blank" rel="noopener noreferrer">Cài đặt doanh nghiệp → Người dùng hệ thống</a> → Thêm → vai trò <b>Nhân viên</b>.</li>
            <li>Chọn robot → <b>Gán tài sản</b>: <b>Trang</b> (Xem hiệu quả + Tin nhắn), <b>Ứng dụng</b> (Quản lý), <b>Tài khoản quảng cáo</b> (Xem hiệu quả).</li>
            <li><b>Tạo mã</b> → chọn app → hết hạn <b>Không bao giờ</b> → quyền <code>pages_show_list</code>, <code>pages_read_engagement</code>, <code>read_insights</code>, <code>pages_read_user_content</code>, <code>pages_messaging</code>, <code>ads_read</code> → sao chép, dán vào ô trên.</li>
          </ol>
          <div className="mt-1">Robot đã có sẵn (vd "report-bot") thì chỉ cần làm bước 3–4. Nhân viên chỉ ĐỌC — không đăng bài, không trả lời tin. Quảng cáo chỉ được sửa khi bạn bật <b>"Áp dụng sau duyệt"</b> cho từng TK (bên dưới) và đã bấm Duyệt đề xuất.</div>
          <div className="mt-1"><b>Muốn bật "Áp dụng sau duyệt":</b> ở bước 3 gán TK quảng cáo quyền <b>Quản lý chiến dịch</b> (thay vì chỉ Xem hiệu quả), ở bước 4 tích thêm <code>ads_management</code>, tạo mã mới rồi dán đè vào ô trên.</div>
        </details>
        {msg && <div className={`rounded-xl px-3 py-2 text-xs ${msg.t === "err" ? "bg-rose-50 text-rose-600" : msg.t === "warn" ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.m}</div>}
        <div className="flex justify-end"><button disabled={busy === "add" || !token.trim()} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Plus size={15} />{busy === "add" ? "Đang kiểm tra…" : "Thêm token"}</button></div>
      </form>
      <BrandList items={pages} idKey="page_id" label="Page Facebook" what="page" effect={pageEffect} onSet={setPagesOn} sub={(p) => `${p.category || ""}${p.fans != null ? ` · ${p.fans.toLocaleString("vi-VN")} lượt thích` : ""} · qua ${nameOf(p.fb_id)}`} />
      <BrandList items={ads} idKey="account_id" label="Tài khoản quảng cáo (NV Ads đọc)" what="TK quảng cáo" effect={adEffect} onSet={setAdsOn} sub={(a) => `act_${a.account_id} · ${a.status === 1 ? "đang hoạt động" : "tạm dừng / bị khoá"} · qua ${nameOf(a.fb_id)}`}
        extra={(a) => a.enabled && <button onClick={() => setApply(a)} title="Văn phòng tự áp dụng đề xuất quảng cáo bạn đã duyệt (bật/tắt, ngân sách ngày ≤ +30%/24h)"
          className={`md:min-h-9 shrink-0 rounded-lg px-2 py-1 text-xs font-bold ${a.allow_apply ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-400 hover:text-slate-600"}`}>{a.allow_apply ? "⚡ Áp dụng sau duyệt" : "Chỉ đọc"}</button>} />
      <AdsChanges ads={ads} />
    </div>
  );
}

// ---------- Google Search Console + GA4: Service Account (không hết hạn) → runner đồng bộ danh sách web/property → sếp bật cái nào NV được đọc ----------
export function PropList({ title, icon, items, onSet }) {
  const [q, setQ] = useState("");
  const brands = useBrandList();
  const shown = items.filter((p) => !q || norm(`${p.name} ${p.prop_id} ${p.extra?.account || ""}`).includes(norm(q)));
  const groups = useMemo(() => {
    const m = new Map();
    for (const p of shown) { const b = brandOfList(brands, `${p.name} ${p.prop_id} ${p.extra?.account || ""}`); m.set(b, [...(m.get(b) || []), p]); }
    const order = brandOrder(brands);
    return [...m.entries()].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]));
  }, [shown, brands]);
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-700">{icon}{title} <span className="text-xs font-bold text-slate-400">· bật {items.filter((p) => p.enabled).length}/{items.length}</span></div>
        <div className="relative ml-auto w-full sm:w-56"><Search size={14} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm…" className={`${input} py-1.5 pl-8`} /></div>
      </div>
      {items.length === 0 && <div className="card p-3 text-xs text-slate-400">Chưa thấy mục nào — thêm email robot vào web/tài khoản rồi bấm Làm mới.</div>}
      {groups.map(([brand, list]) => (
        <div key={brand} className="card overflow-hidden">
          <div className="flex items-center gap-2 bg-slate-50 px-4 py-2">
            <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold text-slate-800">{brand} <span className="text-xs font-bold text-slate-400">· {list.filter((p) => p.enabled).length}/{list.length}</span></span>
            <button onClick={() => bulkSet(brand, list.filter((p) => !p.enabled), true, `mục ${title}`, "Nhân viên AI sẽ đọc được số liệu của các mục này.", onSet)} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-50 md:min-h-[36px]">Bật hết</button>
            <button onClick={() => bulkSet(brand, list.filter((p) => p.enabled), false, `mục ${title}`, "Nhân viên AI ngừng đọc các mục này cho tới khi bật lại; báo cáo sẽ thiếu số của chúng.", onSet)} className="shrink-0 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-bold text-slate-500 hover:bg-slate-100 md:min-h-[36px]">Tắt hết</button>
          </div>
          <div className="divide-y divide-slate-100">
            {list.map((p) => (
              <div key={p.prop_id} className="flex items-center gap-3 px-4 py-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold text-slate-800 md:truncate">{p.name}</div>
                  <div className="break-words text-xs text-slate-400 md:truncate">{p.kind === "ga4" ? `Property ${p.prop_id} · tài khoản ${p.extra?.account || "?"}` : `${p.prop_id} · quyền ${p.extra?.permission || "?"}`}</div>
                </div>
                <Switch label={`Bật ${p.name}`} on={p.enabled} onClick={() => onSet([p], !p.enabled)} />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function GoogleTab() {
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const { data: loaded, error: loadErr, reload: load } = useLoad(async () => {
    const [a, b] = await Promise.all([supabase.from("office_google").select("sa_email,sync_requested_at,last_sync_at,last_error").maybeSingle(), supabase.from("office_google_props").select("*").order("name")]);
    return { g: must(a) || null, props: must(b) };
  });
  const g = loaded ? loaded.g : undefined, props = loaded?.props || [];
  const waiting = g?.sync_requested_at && (!g.last_sync_at || new Date(g.sync_requested_at) > new Date(g.last_sync_at));
  useEffect(() => { if (!waiting) return; const t = setInterval(load, 8000); return () => clearInterval(t); }, [waiting]);
  const save = async (e) => {
    e.preventDefault(); setMsg(null);
    let k;
    try { k = JSON.parse(key); } catch { return setMsg({ t: "err", m: "Không đọc được — dán NGUYÊN nội dung file .json tải về." }); }
    if (k.type !== "service_account" || !k.client_email || !k.private_key) return setMsg({ t: "err", m: "Đây không phải khoá Service Account (thiếu client_email / private_key)." });
    setBusy(true);
    const { error } = await supabase.from("office_google").upsert({ owner_id: ACCESS.ownerId, sa_email: k.client_email, key_json: JSON.stringify(k), sync_requested_at: new Date().toISOString(), last_error: null, updated_at: new Date().toISOString() }, { onConflict: "owner_id" });
    setBusy(false);
    if (error) return setMsg({ t: "err", m: error.message });
    setKey(""); setMsg({ t: "ok", m: "✓ Đã lưu khoá. Máy chạy sẽ kiểm tra và lấy danh sách web trong ~2 phút." }); load();
  };
  const refresh = async () => { chk(await supabase.from("office_google").update({ sync_requested_at: new Date().toISOString() }).eq("owner_id", ACCESS.ownerId)); load(); };
  const onSet = async (list, enabled) => {
    for (const kind of ["gsc", "ga4"]) {
      const ids = list.filter((p) => p.kind === kind).map((p) => p.prop_id);
      if (ids.length) chk(await supabase.from("office_google_props").update({ enabled }).eq("kind", kind).in("prop_id", ids), doneMsg(list, enabled, "mục"));
    }
    load();
  };
  if (g === undefined) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <div className="text-sm text-slate-400">Đang tải…</div>;
  return (
    <div className="space-y-4">
      {loadErr && <LoadErr error={loadErr} retry={load} stale />}
      {g && (
        <div className={`space-y-2 rounded-2xl px-4 py-3 text-sm ${g.last_error ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800"}`}>
          <div className="flex flex-wrap items-center gap-2">
            <b>Email robot của văn phòng:</b>
            <code className="break-all rounded bg-white/70 px-2 py-0.5 text-xs">{g.sa_email}</code>
            <button onClick={() => navigator.clipboard?.writeText(g.sa_email)} className="flex md:min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold hover:bg-white/60"><Copy size={12} />Chép</button>
            <button disabled={waiting} onClick={refresh} className="ml-auto flex md:min-h-9 items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold hover:bg-white/60 disabled:opacity-50"><RefreshCw size={13} className={waiting ? "animate-spin" : ""} />{waiting ? "Đang làm mới…" : "Làm mới danh sách"}</button>
          </div>
          <div className="text-xs">Thêm email trên làm <b>người xem</b>: <b>Search Console</b> → chọn web → Cài đặt → Người dùng và quyền → Thêm người dùng → quyền <i>Hạn chế</i>. <b>GA4</b> → Quản trị → <i>Quản lý quyền truy cập tài khoản</i> → ＋ → vai trò <i>Người xem</i> (thêm ở cấp tài khoản = thấy mọi property bên trong). Web của đối tác: nhờ đối tác thêm email này.</div>
          {g.last_sync_at && <div className="text-xs opacity-80">Lần đồng bộ: {timeAgo(g.last_sync_at)}</div>}
          {g.last_error && <div className="text-xs font-semibold">⚠ {g.last_error}</div>}
        </div>
      )}
      <form onSubmit={save} className="card space-y-2 p-4">
        <div className="text-sm font-bold text-slate-700">{g ? "Đổi khoá Service Account" : "Kết nối Google Search Console + Analytics (1 lần)"}</div>
        <SecretInput value={key} onChange={(e) => setKey(e.target.value)} rows={3} placeholder='Dán nội dung file khoá .json ({"type": "service_account", …})' className="text-xs" />
        <details className="text-[12px] text-slate-500" open={!g}>
          <summary className="cursor-pointer font-semibold text-slate-600">Cách tạo khoá (1 lần, khoảng 5 phút)</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Vào <a className="text-indigo-600 underline" href="https://console.cloud.google.com/apis/library" target="_blank" rel="noopener noreferrer">Google Cloud → Thư viện API</a> (project "Van phong AI") → bật 3 API: <b>Google Search Console API</b>, <b>Google Analytics Data API</b>, <b>Google Analytics Admin API</b> (miễn phí, không cần thanh toán).</li>
            <li><a className="text-indigo-600 underline" href="https://console.cloud.google.com/iam-admin/serviceaccounts" target="_blank" rel="noopener noreferrer">IAM → Service Accounts</a> → <b>Tạo</b> → tên "van-phong-ai" → bỏ qua phần cấp quyền → Xong.</li>
            <li>Mở service account vừa tạo → tab <b>Khoá (Keys)</b> → Thêm khoá → Tạo khoá mới → <b>JSON</b> → file tải về máy.</li>
            <li>Mở file bằng TextEdit/Notepad → chép toàn bộ → dán vào ô trên → Kết nối. Xong thì <b>xoá file</b> khỏi máy.</li>
          </ol>
        </details>
        {msg && <div className={`rounded-xl px-3 py-2 text-xs ${msg.t === "err" ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-700"}`}>{msg.m}</div>}
        <div className="flex justify-end"><button disabled={busy || !key.trim()} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50">{busy ? "Đang lưu…" : g ? "Đổi khoá" : "Kết nối"}</button></div>
      </form>
      {g && <>
        <PropList title="Search Console" icon={<Search size={15} className="text-indigo-500" />} items={props.filter((p) => p.kind === "gsc")} onSet={onSet} />
        <PropList title="Google Analytics 4" icon={<BarChart3 size={15} className="text-amber-500" />} items={props.filter((p) => p.kind === "ga4")} onSet={onSet} />
      </>}
    </div>
  );
}

// ---------- YouTube: mỗi kênh đăng nhập OAuth 1 lần (runner/youtube-login.mjs) → video mới tự giao NV SEO tối ưu ----------
export function YouTubeTab() {
  const { data, error: loadErr, reload: load } = useLoad(async () => {
    const [c, v] = await Promise.all([
      supabase.from("office_youtube").select("channel_id,title,google_email,enabled,auto_apply,baseline_at,updated_at").order("title"),
      supabase.from("office_youtube_videos").select("video_id,channel_id,title,published_at,task_id,changes,created_at").order("created_at", { ascending: false }).limit(20),
    ]);
    return { chans: must(c), vids: must(v) };
  }, { every: 60_000 });
  const chans = data?.chans ?? null, vids = data?.vids || [];
  const set = async (c, patch, okMsg) => { chk(await supabase.from("office_youtube").update(patch).eq("channel_id", c.channel_id), okMsg); load(); };
  const flipAuto = async (c) => {
    if (!c.auto_apply && !(await ask(`Cho kênh "${c.title}" TỰ ÁP DỤNG mô tả + tag, không cần bạn duyệt?\n\nVideo mới sẽ được sửa mô tả và tag thẳng trên YouTube, người xem thấy ngay. Đổi tiêu đề vẫn cần bạn duyệt.`, { ok: "Cho tự áp dụng" }))) return;
    set(c, { auto_apply: !c.auto_apply }, `${c.title}: ${c.auto_apply ? "đã tắt" : "đã bật"} tự áp dụng`);
  };
  const remove = async (c) => { if (!(await ask(`Gỡ kênh "${c.title}" khỏi văn phòng? (không ảnh hưởng kênh YouTube)`, { danger: true, ok: "Gỡ" }))) return; chk(await supabase.from("office_youtube").delete().eq("channel_id", c.channel_id)); load(); };
  if (chans === null) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <div className="text-sm text-slate-400">Đang tải…</div>;
  return (
    <div className="space-y-4">
      {loadErr && <LoadErr error={loadErr} retry={load} stale />}
      {chans.map((c) => (
        <div key={c.channel_id} className="card space-y-2 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Youtube size={18} className="text-rose-600" />
            <a href={`https://www.youtube.com/channel/${c.channel_id}`} target="_blank" rel="noopener noreferrer" className="font-extrabold text-slate-800 hover:underline">{c.title}</a>
            <span className="text-xs text-slate-400">{c.google_email || ""} · kết nối {timeAgo(c.updated_at)}</span>
            <button onClick={() => remove(c)} title="Gỡ kênh" className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
          </div>
          <div className="flex items-center gap-3 text-sm"><Switch label="Theo dõi video mới" on={c.enabled} onClick={() => set(c, { enabled: !c.enabled }, `${c.title}: ${c.enabled ? "đã tắt" : "đã bật"} theo dõi video mới`)} /><span><b>Theo dõi video mới</b> — đăng lên là tự giao NV SEO tối ưu (kiểm 15 phút/lần)</span></div>
          <div className="flex items-center gap-3 text-sm"><Switch label="Tự áp dụng mô tả + tag" on={c.auto_apply} onClick={() => flipAuto(c)} /><span><b>Tự áp dụng</b> mô tả + tag không cần duyệt <span className="text-slate-400">(đổi tiêu đề luôn cần bạn duyệt)</span></span></div>
        </div>
      ))}
      <div className="card space-y-2 p-4 text-sm text-slate-600">
        <div className="font-bold text-slate-700">{chans.length ? "Kết nối thêm kênh" : "Kết nối kênh YouTube (mỗi kênh 1 lần, ~1 phút)"}</div>
        <ol className="list-decimal space-y-1 pl-5 text-[13px]">
          <li>Nhắn phiên máy Windows: <code>node runner/youtube-login.mjs</code> — trình duyệt máy đó mở màn hình đăng nhập Google.</li>
          <li>Chọn <b>tài khoản đang quản lý kênh</b> (kênh thương hiệu: chọn đúng tên kênh trong danh sách).</li>
          <li>Màn hình "Google chưa xác minh ứng dụng này" → <b>Nâng cao → Đi tới Van phong AI</b> → tích đủ quyền → <b>Cho phép</b>. (App của chính bạn, chỉ bạn dùng.)</li>
          <li>Thấy "✅ Đã kết nối kênh …" là xong — kênh hiện ở đây. Video đăng TRƯỚC lúc kết nối không bị tự giao việc.</li>
        </ol>
        <div className="text-[12px] text-slate-400">Quyền xin: quản lý video (sửa tiêu đề/mô tả/tag) + xem thống kê. Không xoá video, không đăng video, không đổi cài đặt kênh.</div>
      </div>
      {vids.length > 0 && (
        <div className="card divide-y divide-slate-100">
          <div className="px-4 py-2.5 text-sm font-extrabold text-slate-700">Video mới gần đây</div>
          {vids.map((v) => (
            <div key={v.video_id} className="flex items-center gap-3 px-4 py-2.5 text-sm">
              <a href={`https://youtu.be/${v.video_id}`} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate font-semibold text-slate-800 hover:underline">{v.title}</a>
              <span className="shrink-0 text-xs text-slate-400">{v.published_at ? timeAgo(v.published_at) : ""}{v.changes?.length ? ` · đã sửa ${v.changes.length} mục` : ""}</span>
              
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

