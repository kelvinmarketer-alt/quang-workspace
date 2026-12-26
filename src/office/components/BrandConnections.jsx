import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, Check, ChevronRight, Copy, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS, savePrefs, pruneIgnored } from "../lib/data.jsx";
import { timeAgo } from "../lib/meta.js";
import { useBrandList, normVi } from "../lib/brands.js";
import { SRC_KINDS } from "../lib/sources.js";
import { humanErr } from "../lib/human.js";
import { useLoad, must } from "../lib/useLoad.js";
import { HEALTH_NAME, HEALTH_FIX, healthIssues, healthBad, healthMsg, systemFault, dropAiRows } from "../lib/healthText.js";
import { Sheet, Skeleton } from "./ui.jsx";
import { ask, toast, toastErr } from "./dialog.jsx";

// KẾT NỐI THEO JOB (sếp chốt 01/11/2026: job nào quản trị kết nối job đó, không dồn về 1 module): JobConnections nằm trong trang thương hiệu và trang dự án,
// hiện tên thật từng kênh với nút Thêm / Gỡ, không cần biết token hay tên biến. Module Kết nối chỉ còn phần chung: việc cần xử lý, kênh chưa có chủ. Liên kết kênh ↔ thương hiệu dùng lại office_client_sources (cùng nguồn số với báo cáo và link khách).
// src = khoá bật / tắt nguồn, health = khoá trong office_health, adv = mục ở Nâng cao để cài đặt lần đầu.
export const COLS = [
  { k: "page", label: "Fanpage", kinds: ["fb_page", "ig"], unit: "trang", src: "facebook", health: "facebook", adv: "facebook", service: "Facebook" },
  { k: "ads", label: "Quảng cáo Facebook", kinds: ["fb_ads"], unit: "tài khoản", src: "facebook", health: "facebook", adv: "facebook", service: "Facebook" },
  { k: "gads", label: "Google Ads", kinds: ["gads"], unit: "tài khoản", src: "gads", health: "gads" },
  { k: "web", label: "Website", kinds: ["gsc", "ga4"], unit: "web", src: "google", health: "google", adv: "google", service: "Google" },
  { k: "yt", label: "YouTube", kinds: ["yt"], unit: "kênh", src: "youtube", health: "youtube", adv: "youtube", service: "YouTube" },
  { k: "inbox", label: "Tin nhắn khách", kinds: ["pancake"], unit: "trang", src: "pancake", health: "pancake", adv: "pancake", service: "Pancake" },
  { k: "zalo", label: "Nhóm Zalo", unit: "nhóm", src: "zalo", health: "zalo", adv: "zalo" },
  { k: "sale", label: "Phễu bán hàng" },
  { k: "sys", label: "App, web, bot", unit: "mục", adv: "he-thong" },
];
const DESC = { page: "Bài đăng và số liệu fanpage, Instagram", ads: "Chi tiêu và kết quả quảng cáo Facebook", gads: "Chi tiêu và kết quả Google Ads", web: "Lượt truy cập, từ khoá tìm kiếm, Google Maps", yt: "Video và lượt xem", inbox: "Tin nhắn khách qua Pancake", zalo: "Tin nhắn trong nhóm Zalo", sale: "Số khách và đơn từ Pancake hoặc Google Sheet", sys: "App, web, bot được kiểm tra 30 phút một lần" };
const KIND_LABEL = Object.fromEntries(SRC_KINDS.map(([k, l]) => [k, l]));
const ENABLE = { fb_page: ["office_fb_pages", "page_id"], fb_ads: ["office_fb_ads", "account_id"], yt: ["office_youtube", "channel_id"], gsc: ["office_google_props", "prop_id", "gsc"], ga4: ["office_google_props", "prop_id", "ga4"] };
const ACTION = { facebook: "facebook", google: "google", youtube: "youtube", pancake: "pancake", zalo: "zalo", fabi: "khoa", grab: "khoa", shopeefood: "khoa", sapo: "khoa", systems: "he-thong", "google-drive": "tong" };

async function loadAll() {
  const [b, c, s, z, h, sys, pg, ad, gp, yt, g, st, ...lists] = await Promise.all([
    supabase.from("office_brands").select("id,name,client_id,sales,sales_error,sales_synced_at,report_opts").order("sort").order("name"),
    supabase.from("office_clients").select("id,last_sync_at,sync_error"),
    supabase.from("office_client_sources").select("client_id,kind,ref_id,name"),
    supabase.from("office_zalo_groups").select("id,name,in_group,followed").order("name"),
    supabase.from("office_health").select("key,ok,detail,updated_at"),
    supabase.from("office_systems").select("id,brand,kind,name,url,active,last_ok,last_status").order("name"),
    supabase.from("office_fb_pages").select("page_id,enabled"),
    supabase.from("office_fb_ads").select("account_id,enabled"),
    supabase.from("office_google_props").select("kind,prop_id,enabled"),
    supabase.from("office_youtube").select("channel_id,enabled"),
    supabase.from("office_google").select("sa_email").maybeSingle(),
    supabase.from("office_settings").select("prefs").maybeSingle(),
    ...SRC_KINDS.map(([, , f]) => f()),
  ]);
  const enabled = {};
  for (const x of must(pg)) enabled[`fb_page|${x.page_id}`] = x.enabled;
  for (const x of must(ad)) enabled[`fb_ads|${x.account_id}`] = x.enabled;
  for (const x of must(gp)) enabled[`${x.kind}|${x.prop_id}`] = x.enabled;
  for (const x of must(yt)) enabled[`yt|${x.channel_id}`] = x.enabled;
  pruneIgnored(must(h), new Set(st.data?.prefs?.conn_ignored || []));
  return { brands: must(b), clients: must(c), sources: must(s), zalo: must(z), health: dropAiRows(must(h), st.data?.prefs?.ai_off), systems: must(sys), enabled, saEmail: g.data?.sa_email || "",
    sourcesOff: new Set(st.data?.prefs?.sources_off || []), ignored: new Set(st.data?.prefs?.conn_ignored || []), avail: Object.fromEntries(SRC_KINDS.map(([k], i) => [k, lists[i]])) };
}

// Thêm / bỏ kênh của 1 thương hiệu. Chỉ đụng đúng các dòng đổi, nguồn khác và cài đặt của khách giữ nguyên. Kênh mới gắn thì bật luôn cho nhân viên AI đọc.
async function linkSources(brand, add, remove) {
  let cid = brand.client_id;
  if (!cid) {
    cid = must(await supabase.from("office_clients").insert({ owner_id: ACCESS.ownerId, name: brand.name, brand: brand.name, brand_id: brand.id, active: true }).select("id").single()).id;
    must(await supabase.from("office_brands").update({ client_id: cid }).eq("id", brand.id));
  }
  for (const kind of new Set(remove.map((x) => x.kind))) must(await supabase.from("office_client_sources").delete().eq("client_id", cid).eq("kind", kind).in("ref_id", remove.filter((x) => x.kind === kind).map((x) => x.id)));
  if (add.length) must(await supabase.from("office_client_sources").upsert(add.map((x) => ({ owner_id: ACCESS.ownerId, client_id: cid, kind: x.kind, ref_id: x.id, name: x.name })), { onConflict: "client_id,kind,ref_id" }));
  for (const kind of new Set(add.map((x) => x.kind))) await enableItems(kind, add.filter((x) => x.kind === kind).map((x) => x.id));
  must(await supabase.from("office_clients").update({ sync_requested_at: new Date().toISOString() }).eq("id", cid));
}
async function enableItems(kind, ids) {
  const e = ENABLE[kind];
  if (!e || !ids.length) return;
  let q = supabase.from(e[0]).update({ enabled: true }).in(e[1], ids);
  if (e[2]) q = q.eq("kind", e[2]);
  must(await q);
}
const ignore = (key) => savePrefs((p) => ({ conn_ignored: [...new Set([...(p.conn_ignored || []), key])] }));

// Tính trạng thái 1 ô của bảng. state: ok | warn | none | off
function cellOf(col, b, d, rx, off) {
  const client = b.client_id;
  if (col.kinds) {
    const items = client ? d.sources.filter((s) => s.client_id === client && col.kinds.includes(s.kind)) : [];
    if (!items.length) return { state: "none", items };
    const n = col.k === "web" ? Math.max(items.filter((x) => x.kind === "gsc").length, items.filter((x) => x.kind === "ga4").length) : col.k === "page" ? items.filter((x) => x.kind === "fb_page").length || items.length : items.length;
    const text = `${n} ${col.unit}`;
    if (off?.has(col.src)) return { state: "off", items, text };
    const h = d.health.find((x) => x.key === col.health), down = items.filter((x) => d.enabled[`${x.kind}|${x.ref_id}`] === false);
    if (h && healthBad(h)) return { state: "warn", items, text: "Cần xử lý", msg: humanErr(healthMsg(h)) };
    if (down.length) return { state: "warn", items, down, text: "Đang tắt", msg: `${down.length} ${col.unit} đang tắt nên nhân viên AI chưa đọc được.` };
    return { state: "ok", items, text };
  }
  if (col.k === "zalo") {
    const items = d.zalo.filter((z) => z.followed && z.in_group && rx?.test(normVi(z.name)));
    if (!items.length) return { state: "none", items };
    if (off?.has("zalo")) return { state: "off", items, text: `${items.length} nhóm` };
    const h = d.health.find((x) => x.key === "zalo");
    return h && healthBad(h) ? { state: "warn", items, text: "Cần xử lý", msg: humanErr(healthMsg(h)) } : { state: "ok", items, text: `${items.length} nhóm` };
  }
  if (col.k === "sale") {
    const s = b.sales || {}, has = s.pancake?.length || s.sheet?.url;
    if (!has) return { state: "none", items: [] };
    return b.sales_error ? { state: "warn", items: [], text: "Cần xử lý", msg: humanErr(b.sales_error) } : { state: "ok", items: [], text: "Đã nối" };
  }
  const items = d.systems.filter((x) => x.brand === b.name && x.active !== false);
  if (!items.length) return { state: "none", items };
  const bad = items.filter((x) => x.last_ok === false);
  return bad.length ? { state: "warn", items, text: `${bad.length} mục lỗi`, msg: `${bad.map((x) => systemFault(x).text).join(" · ")}.` } : { state: "ok", items, text: `${items.length} mục` };
}

function rowOf(b, d, off, brandList) {
  const rx = brandList.find((x) => x.id === b.id)?.rx;
  const cells = Object.fromEntries(COLS.map((c) => [c.k, cellOf(c, b, d, rx, off)]));
  const vals = Object.values(cells);
  return { b, rx, cells, on: vals.filter((c) => c.state !== "none").length, bad: vals.filter((c) => c.state === "warn").length, client: d.clients.find((c) => c.id === b.client_id) };
}
function useRows(d, off, brandList) {
  return useMemo(() => {
    if (!d) return [];
    const offIds = new Set(brandList.filter((b) => b.off).map((b) => b.id));
    return d.brands.filter((b) => !b.report_opts?.qws_off && !offIds.has(b.id)).map((b) => rowOf(b, d, off, brandList))
      .sort((x, y) => y.bad - x.bad || y.on - x.on || x.b.name.localeCompare(y.b.name, "vi"));
  }, [d, off, brandList]);
}
const brandLink = (id) => `/thuong-hieu/${id}#ket-noi`;
// Kênh nào liên quan tới loại job nào: ADS thấy tài khoản quảng cáo, SEO / web thấy website, job khác thấy đủ. Kênh còn lại vẫn mở được.
function channelsForJob(category, name) {
  const t = normVi(`${category || ""} ${name || ""}`);
  if (/\bads?\b|quang cao/.test(t)) return ["ads", "gads"];
  if (/seo|web|landing/.test(t)) return ["web", "sys"];
  if (/fanpage|content|social/.test(t)) return ["page", "inbox"];
  if (/youtube|video/.test(t)) return ["yt", "page"];
  return null;
}

// Việc cần xử lý, viết bằng lời thường, mỗi việc 1 nút
function buildIssues(d, rows, off) {
  if (!d) return [];
  const out = [];
  const alive = d.health.filter((r) => r.key.startsWith("runner:") && Date.now() - new Date(r.updated_at) < 10 * 60_000);
  if (!alive.length && d.health.some((r) => r.key.startsWith("runner:"))) out.push({ id: "h:runner", title: "Máy chạy đang tắt", text: "Đội AI không nhận việc và không lấy số mới cho tới khi có một máy bật lại.", go: "tong", label: "Xem máy chạy" });
  for (const r of healthIssues(d.health, d.ignored, off)) {
    const base = r.key.split(":")[0];
    if (base === "systems" && r.detail?.broken) { // app/web/bot lỗi: thương hiệu có trong danh sách đã có dòng riêng bên dưới → chỉ nêu phần còn lại, không lặp
      const rest = d.systems.filter((x) => x.active !== false && x.last_ok === false && !rows.some((w) => w.b.name === x.brand));
      if (rest.length) out.push({ id: "h:systems", title: "App, web, bot", text: `${rest.map((x) => systemFault(x).text).join(" · ")}.`, go: "he-thong", label: "Xem hệ thống" });
      continue;
    }
    out.push({ id: `h:${r.key}`, title: HEALTH_NAME(r.key), text: r.ok ? healthMsg(r) : HEALTH_FIX[base] || humanErr(healthMsg(r)), go: ACTION[base] || "tong", label: ACTION[base] === "khoa" ? "Nhập lại tài khoản" : "Xử lý" });
  }
  for (const row of rows) {
    const { b, cells, client } = row;
    if (cells.sale.state === "warn") out.push({ id: `s:${b.id}`, title: `${b.name}, phễu bán hàng`, text: cells.sale.msg, to: `/thuong-hieu/${b.id}#bao-cao-khach`, label: "Mở thiết lập" });
    if (client?.sync_error) out.push({ id: `c:${b.id}`, title: `${b.name}, cập nhật số`, text: humanErr(client.sync_error), row, label: "Xem kênh" });
    const down = Object.values(cells).reduce((n, c) => n + (c.down?.length || 0), 0);
    if (down) out.push({ id: `d:${b.id}`, title: `${b.name}, ${down} kênh đang tắt`, text: "Đã gắn cho thương hiệu nhưng đang tắt, nhân viên AI chưa đọc được và báo cáo sẽ thiếu số.", row, label: "Xem kênh" });
    if (cells.sys.state === "warn") out.push({ id: `y:${b.id}`, title: `${b.name}, app và web`, text: cells.sys.msg, go: "he-thong", label: "Xem hệ thống" });
  }
  return out;
}

// Hướng dẫn ngắn khi kênh cần có chưa hiện trong danh sách: chỉ 1 việc phải làm
function NotListed({ col, d, goTab }) {
  const [copied, setCopied] = useState(false);
  const adv = col.adv && <button onClick={() => goTab(col.adv)} className="font-semibold text-indigo-600 underline">Mở cài đặt {col.service || col.label}</button>;
  if (col.k === "web") return (
    <div className="space-y-1.5 text-[13px] text-slate-600">
      <p>Chưa thấy web? Thêm email dưới đây vào Search Console và Analytics của web đó với quyền xem. Khoảng 2 phút sau web tự hiện ở đây.</p>
      {d.saEmail ? <div className="flex min-w-0 items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5"><code className="min-w-0 flex-1 truncate text-xs">{d.saEmail}</code><button onClick={() => { navigator.clipboard?.writeText(d.saEmail); setCopied(true); }} className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Đã chép" : "Chép"}</button></div> : <p>Google chưa được cài lần đầu. {adv}</p>}
    </div>
  );
  if (col.k === "page" || col.k === "ads") return <p className="text-[13px] text-slate-600">Chưa thấy {col.k === "page" ? "trang" : "tài khoản"}? Vào Business Manager gán thêm cho robot của văn phòng, rồi tải lại trang. {adv}</p>;
  if (col.k === "gads") return <p className="text-[13px] text-slate-600">Chưa thấy tài khoản? Tài khoản hiện ở đây sau khi dán tập lệnh Google Ads từ Quang Workspace vào tài khoản đó, làm 1 lần.</p>;
  if (col.k === "yt") return <p className="text-[13px] text-slate-600">Chưa thấy kênh? Kênh mới cần đăng nhập Google 1 lần. {adv}</p>;
  if (col.k === "inbox") return <p className="text-[13px] text-slate-600">Chưa thấy trang? Thêm trang từ Pancake 1 lần. {adv}</p>;
  if (col.k === "zalo") return <p className="text-[13px] text-slate-600">Chưa thấy nhóm? Thêm nick Zalo của văn phòng vào nhóm đó, vài phút sau nhóm tự hiện.</p>;
  return null;
}

// Khách xem được số của kênh được gắn nên kênh chỉ vào thương hiệu khi sếp tự bấm Thêm; gợi ý theo tên chỉ đưa lên đầu danh sách.
function AddSheet({ row, col, d, onClose, onChanged, goTab }) {
  const { b, rx } = row;
  const zalo = col.k === "zalo";
  const all = useMemo(() => (zalo ? d.zalo.filter((z) => z.in_group).map((z) => ({ kind: "zalo", id: z.id, name: z.name, key: `zalo|${z.id}`, linked: !!z.followed && !!rx?.test(normVi(z.name)) }))
    : col.kinds.flatMap((kind) => (d.avail[kind] || []).map((it) => ({ ...it, kind, key: `${kind}|${it.id}`, linked: !!b.client_id && d.sources.some((s) => s.client_id === b.client_id && s.kind === kind && s.ref_id === it.id) })))), [d, col, b, zalo, rx]);
  const owners = useMemo(() => { const m = {}; if (zalo) return m; for (const s of d.sources) { if (s.client_id === b.client_id) continue; const o = d.brands.find((x) => x.client_id === s.client_id); if (o) (m[`${s.kind}|${s.ref_id}`] ||= []).push(o.name); } return m; }, [d, b, zalo]);
  const [q, setQ] = useState(""), [more, setMore] = useState(false), [busy, setBusy] = useState("");
  const hit = (x) => !!rx && (rx.test(normVi(x.name)) || rx.test(normVi(x.id)));
  const nq = normVi(q.trim());
  const sorted = [...all].sort((x, y) => Number(hit(y)) - Number(hit(x)) || x.name.localeCompare(y.name, "vi"));
  const shown = nq ? sorted.filter((x) => normVi(x.name).includes(nq)) : more ? sorted : sorted.filter(hit);
  const hiddenN = all.length - shown.length;
  const add = async (x) => {
    const own = owners[x.key];
    if (own?.length && !(await ask(`${x.name} đang thuộc ${own.join(", ")}. Thêm vào ${b.name} thì báo cáo của cả hai đều tính số kênh này, và khách của ${b.name} sẽ thấy số của kênh này.`, { ok: "Vẫn thêm", cancel: "Không" }))) return;
    setBusy(x.key);
    try {
      if (zalo) must(await supabase.from("office_zalo_groups").update({ followed: true, followed_by: "sep", updated_at: new Date().toISOString() }).eq("id", x.id));
      else await linkSources(b, [x], []);
      toast(zalo && !rx?.test(normVi(x.name)) ? `Đã theo dõi nhóm ${x.name}. Tên nhóm không chứa tên ${b.name} nên nhóm không hiện ở đây; nhân viên AI vẫn đọc được.` : `Đã thêm ${x.name} cho ${b.name}. Máy tự lấy số trong khoảng 2 phút.`);
      await onChanged(); // chờ tải lại xong mới cho thêm tiếp: lần đầu máy vừa tạo hồ sơ khách cho thương hiệu
    } catch (e) { toastErr(e); }
    setBusy("");
  };
  return (
    <Sheet onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="shrink-0 border-b border-slate-200 px-4 pb-3 pr-14 pt-1 sm:pt-4">
          <h2 className="font-display text-lg font-semibold text-slate-900">Thêm {col.label.toLowerCase()}</h2>
          <p className="text-[13px] text-slate-500">Cho {b.name}. {zalo ? "Nhân viên AI chỉ đọc tin trong nhóm, không gửi gì vào nhóm." : "Nhân viên AI chỉ đọc. Khách của thương hiệu sẽ thấy số của kênh này trong link báo cáo."}</p>
          {all.length > 6 && <label className="mt-2 flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-300 px-2.5 text-slate-500"><Search size={15} className="shrink-0" /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm trong danh sách" placeholder="Tìm tên" className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" /></label>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {!all.length && <p className="px-1 py-2 text-sm text-slate-500">Chưa có mục nào để chọn.</p>}
          {all.length > 0 && !shown.length && <p className="px-1 py-2 text-sm text-slate-500">{nq ? `Không thấy "${q}".` : "Không có mục nào trùng tên thương hiệu."}</p>}
          <div className="divide-y divide-slate-200">{shown.map((x) => {
            const own = owners[x.key];
            return (
              <div key={x.key} className="flex min-h-[50px] items-center gap-2.5 px-1 py-1.5">
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium text-slate-800">{x.name}</span>
                  <span className="block truncate text-xs text-slate-500">{[col.kinds?.length > 1 && KIND_LABEL[x.kind], !x.linked && hit(x) && "Trùng tên thương hiệu", own?.length && `Đang thuộc ${own.join(", ")}`].filter(Boolean).join(", ")}</span></span>
                {x.linked ? <span className="flex shrink-0 items-center gap-1 px-2 text-xs font-medium text-emerald-600"><Check size={14} />Đã có</span>
                  : <button disabled={!!busy} onClick={() => add(x)} className="min-h-[44px] md:min-h-[38px] shrink-0 rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white disabled:opacity-40">{busy === x.key ? "Đang thêm…" : "Thêm"}</button>}
              </div>
            );
          })}</div>
          {!nq && hiddenN > 0 && <button onClick={() => setMore(true)} className="min-h-[40px] px-1 text-[13px] font-semibold text-indigo-600">Hiện thêm {hiddenN} mục khác</button>}
          <div className="px-1 pt-3"><NotListed col={col} d={d} goTab={goTab} /></div>
        </div>
      </div>
    </Sheet>
  );
}

// Thêm app / web / bot ngay tại thương hiệu, cùng bảng với mục App, web, bot ở Nâng cao
function SysAdd({ b, onClose, onChanged }) {
  const [f, setF] = useState({ kind: "web", name: "", link: "" }), [busy, setBusy] = useState(false);
  const field = "mt-1 min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900";
  const save = async () => {
    const link = f.link.trim(), bot = f.kind === "bot";
    if (!f.name.trim() || !link) return toast(bot ? "Cần tên và repo GitHub" : "Cần tên và đường link", "err");
    if (!bot && !/^https?:\/\//.test(link)) return toast("Link phải bắt đầu bằng https://", "err");
    setBusy(true);
    try {
      must(await supabase.from("office_systems").insert({ owner_id: ACCESS.ownerId, brand: b.name, kind: f.kind, name: f.name.trim(), url: bot ? null : link, repo: bot ? link.replace(/^https?:\/\/github\.com\//, "").replace(/\/+$/, "") : null }));
      toast(`Đã thêm ${f.name.trim()}. Máy kiểm tra trong vòng 30 phút.`);
      await onChanged(); onClose();
    } catch (e) { toastErr(e); setBusy(false); }
  };
  return (
    <Sheet onClose={onClose}>
      <div className="space-y-3 overflow-y-auto px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-1 sm:pt-4">
        <div className="pr-12"><h2 className="font-display text-lg font-semibold text-slate-900">Thêm app, web, bot</h2><p className="text-[13px] text-slate-500">Cho {b.name}. Máy văn phòng kiểm tra 30 phút một lần, hỏng thì báo anh.</p></div>
        <label className="block text-[13px] text-slate-600">Loại<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={field}><option value="web">Website</option><option value="app">App</option><option value="bot">Bot GitHub</option></select></label>
        <label className="block text-[13px] text-slate-600">Tên<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={field} /></label>
        <label className="block text-[13px] text-slate-600">{f.kind === "bot" ? "Repo GitHub" : "Đường link"}<input value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} placeholder={f.kind === "bot" ? "tên-tài-khoản/tên-repo" : "https://"} className={field} /></label>
        <div className="flex justify-end gap-2"><button onClick={onClose} className="min-h-[44px] rounded-lg px-4 text-sm font-medium text-slate-600 hover:bg-slate-100 md:min-h-[40px]">Huỷ</button><button disabled={busy} onClick={save} className="min-h-[44px] rounded-lg bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-40 md:min-h-[40px]">{busy ? "Đang lưu…" : "Thêm"}</button></div>
      </div>
    </Sheet>
  );
}

// Trạng thái từng kênh bằng lời: state ok | down (đã gắn nhưng tắt) | off (cả nguồn đang tắt) | bad | wait
const ITEM = { ok: ["Đang chạy", "text-emerald-600"], down: ["Đang tắt", "font-semibold text-amber-600"], off: ["Nguồn đang tắt", "text-slate-500"], bad: ["Không mở được", "font-semibold text-amber-600"], bot: ["Bot chạy lỗi", "font-semibold text-amber-600"], wait: ["Chờ kiểm tra", "text-slate-500"] };
function itemsOf(col, cell, d) {
  if (col.kinds) return cell.items.map((s) => ({ key: `${s.kind}|${s.ref_id}`, name: s.name || s.ref_id, sub: col.kinds.length > 1 ? KIND_LABEL[s.kind] : "", state: cell.state === "off" ? "off" : d.enabled[`${s.kind}|${s.ref_id}`] === false ? "down" : "ok", raw: s }));
  if (col.k === "zalo") return cell.items.map((z) => ({ key: z.id, name: z.name, state: cell.state === "off" ? "off" : "ok", raw: z }));
  if (col.k === "sys") return cell.items.map((x) => ({ key: x.id, name: x.name, sub: x.url || "", state: x.last_ok === false ? systemFault(x).state : x.last_ok ? "ok" : "wait", raw: x }));
  return [];
}

// Chỉ 1 màn cho 1 thương hiệu: thấy tên thật từng kênh, thêm bằng nút Thêm, bỏ bằng nút Gỡ.
function BrandPanel({ row, d, onAdd, onChanged, only, nested }) {
  const { b, cells, client } = row;
  const [busy, setBusy] = useState("");
  const pool = only ? COLS.filter((c) => only.includes(c.k)) : COLS, rest = only && !nested ? COLS.filter((c) => !only.includes(c.k)) : [];
  const on = pool.filter((c) => cells[c.k].state !== "none"), none = pool.filter((c) => cells[c.k].state === "none");
  const run = async (key, fn, msg) => { setBusy(key); try { await fn(); toast(msg); await onChanged(); } catch (e) { toastErr(e); } setBusy(""); };
  const remove = async (col, it) => {
    const body = col.k === "sys" ? "Máy văn phòng sẽ không kiểm tra mục này nữa, app hoặc web thật không bị ảnh hưởng." : col.k === "zalo" ? "Nhân viên AI sẽ không đọc nhóm này nữa, nhóm Zalo thật không bị ảnh hưởng." : `Nhân viên AI và báo cáo của ${b.name} sẽ không dùng kênh này nữa. Kênh thật không bị ảnh hưởng, anh có thể thêm lại bất cứ lúc nào.${it.raw?.kind === "fb_ads" || it.raw?.kind === "gads" ? " Số đã lấy được giữ lại để báo cáo kỳ cũ đủ chi tiêu, nên khách vẫn thấy dòng \"TK đã ngừng\" ở các kỳ có số." : ""}`;
    if (!(await ask(`Gỡ ${it.name} khỏi ${b.name}?\n\n${body}`, { danger: true, ok: "Gỡ", cancel: "Giữ lại" }))) return;
    run(it.key, async () => {
      if (col.k === "sys") must(await supabase.from("office_systems").delete().eq("id", it.raw.id));
      else if (col.k === "zalo") must(await supabase.from("office_zalo_groups").update({ followed: false, followed_by: "sep", updated_at: new Date().toISOString() }).eq("id", it.raw.id));
      else await linkSources(b, [], [{ kind: it.raw.kind, id: it.raw.ref_id }]);
    }, `Đã gỡ ${it.name}`);
  };
  const add = (c) => <button onClick={() => onAdd(row, c)} className="flex min-h-[44px] md:min-h-[38px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-indigo-50"><Plus size={14} />Thêm</button>;
  const sale = (label) => <Link to={`/thuong-hieu/${b.id}#bao-cao-khach`} className="flex min-h-[44px] min-w-[44px] md:min-h-[38px] md:min-w-0 shrink-0 items-center justify-center rounded-lg px-2.5 text-xs font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-indigo-50">{label}</Link>;
  return (
    <div className="min-w-0 space-y-4">
      {!nested && <p className="text-[13px] text-slate-500">{client?.last_sync_at ? `Số của ${b.name} cập nhật ${timeAgo(client.last_sync_at)}.` : on.length ? `${b.name} chưa lấy số lần nào.` : `${b.name} chưa có kết nối nào.`} Kênh gắn cho thương hiệu nên các job cùng thương hiệu dùng chung.</p>}

      {on.map((c) => {
        const x = cells[c.k], items = itemsOf(c, x, d);
        return (
          <section key={c.k} className="card overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-2.5">
              <div className="min-w-0 flex-1"><h3 className="text-sm font-semibold text-slate-900">{c.label}</h3><p className="text-xs text-slate-500">{DESC[c.k]}</p></div>
              {c.k === "sale" ? sale("Sửa") : add(c)}
            </div>
            {x.msg && !x.down?.length && c.k !== "sys" && <p className="border-t border-slate-200 px-4 py-2 text-[13px] text-amber-700">{x.msg}</p>}
            {c.k === "sale" && !x.msg && <p className="flex items-center gap-1.5 border-t border-slate-200 px-4 py-2.5 text-[13px] text-emerald-600"><Check size={14} />Đã thiết lập</p>}
            {items.length > 0 && <ul className="divide-y divide-slate-200 border-t border-slate-200">{items.map((it) => (
              <li key={it.key} className="flex items-center gap-x-2 px-4 py-1.5 sm:gap-x-3">
                <span className="min-w-0 flex-1"><span title={it.name} className="block break-words text-sm font-medium text-slate-800 md:truncate">{it.name}</span>{it.sub && <span title={it.sub} className="block break-words text-xs text-slate-500 md:truncate">{it.sub}</span>}</span>
                <span className={`shrink-0 whitespace-nowrap text-xs ${ITEM[it.state][1]}`}>{ITEM[it.state][0]}</span>
                {it.state === "down" && <button disabled={!!busy} onClick={() => run(it.key, () => enableItems(it.raw.kind, [it.raw.ref_id]), `Đã bật lại ${it.name}`)} className="min-h-[44px] md:min-h-[36px] shrink-0 rounded-lg bg-indigo-600 px-2.5 text-xs font-semibold text-white disabled:opacity-40">Bật lại</button>}
                <button disabled={!!busy} onClick={() => remove(c, it)} aria-label={`Gỡ ${it.name}`} className="flex min-h-[44px] md:min-h-[36px] shrink-0 items-center gap-1 rounded-lg px-2 text-xs font-medium text-slate-500 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"><Trash2 size={13} /><span className="hidden sm:inline">Gỡ</span></button>
              </li>))}</ul>}
          </section>
        );
      })}

      {none.length > 0 && (
        <section className="card overflow-hidden">
          <h3 className="border-b border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-900">Chưa kết nối</h3>
          <ul className="divide-y divide-slate-200">{none.map((c) => (
            <li key={c.k} className="flex items-center gap-2 px-4 py-2"><span className="min-w-0 flex-1"><span className="block text-sm font-medium text-slate-700">{c.label}</span><span className="block text-xs text-slate-500">{DESC[c.k]}</span></span>{c.k === "sale" ? sale("Thiết lập") : add(c)}</li>
          ))}</ul>
        </section>
      )}
      {rest.length > 0 && (
        <details className="card">
          <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-sm font-semibold text-slate-800"><span className="min-w-0 flex-1">Kênh khác của {b.name}</span><span className="text-xs font-medium text-indigo-600">Xem</span></summary>
          <div className="border-t border-slate-200 p-3"><BrandPanel row={row} d={d} onAdd={onAdd} onChanged={onChanged} only={rest.map((c) => c.k)} nested /></div>
        </details>
      )}
    </div>
  );
}

// Khối kết nối đặt trong trang thương hiệu / dự án. category + name để job chỉ thấy trước đúng kênh của nó.
export function JobConnections({ brandId, category, name, demo }) {
  const brandList = useBrandList(), nav = useNavigate();
  const { data, error, reload } = useLoad(demo ? async () => demo.data : loadAll, { cache: demo ? undefined : "ket-noi" });
  const [adding, setAdding] = useState(null);
  const list = demo?.brands || brandList;
  if (!data) return error ? <div className="card p-4 text-sm text-rose-600">Chưa tải được kết nối: {error} <button onClick={reload} className="ml-1 font-semibold underline">Thử lại</button></div> : <Skeleton rows={4} />;
  const b = data.brands.find((x) => x.id === brandId);
  if (!b) return <div className="card p-4 text-sm text-slate-500">Job này chưa gắn thương hiệu nên chưa có kết nối.</div>;
  const row = rowOf(b, data, data.sourcesOff, list), goTab = (k) => nav(`/ket-noi#${k}`);
  return (
    <>
      <BrandPanel row={row} d={data} onAdd={(r, c) => setAdding(c)} onChanged={reload} only={channelsForJob(category, name)} />
      {adding?.k === "sys" && <SysAdd b={b} onClose={() => setAdding(null)} onChanged={reload} />}
      {adding && adding.k !== "sys" && <AddSheet row={row} col={adding} d={data} onClose={() => setAdding(null)} onChanged={reload} goTab={goTab} />}
    </>
  );
}

// Kênh đã kết nối nhưng chưa thuộc thương hiệu nào. Kênh trùng tên khách đã off thì không hiện, đỡ rối.
function Unlinked({ d, rows, brandList, onSaved }) {
  const items = useMemo(() => {
    const used = new Set(d.sources.map((s) => `${s.kind}|${s.ref_id}`));
    return SRC_KINDS.filter(([k]) => k !== "ig").flatMap(([kind]) => (d.avail[kind] || []).map((it) => ({ ...it, kind, key: `${kind}|${it.id}` }))).filter((x) => !used.has(x.key) && !d.ignored.has(x.key))
      .map((x) => ({ ...x, guess: brandList.find((b) => b.rx.test(normVi(x.name)) || b.rx.test(normVi(x.id))) })).filter((x) => !x.guess?.off);
  }, [d, brandList]);
  const [sel, setSel] = useState({}), [busy, setBusy] = useState("");
  if (!items.length) return null;
  const assign = async (x) => {
    const id = sel[x.key] ?? x.guess?.id, row = rows.find((r) => r.b.id === id);
    if (!row) return toast("Chọn thương hiệu trước", "err");
    setBusy(x.key);
    try { await linkSources(row.b, [x], []); toast(`Đã gắn ${x.name} cho ${row.b.name}`); onSaved(); } catch (e) { toastErr(e); }
    setBusy("");
  };
  const skip = async (x) => { setBusy(x.key); try { await ignore(x.key); onSaved(); } catch (e) { toastErr(e); } setBusy(""); };
  return (
    <details className="card">
      <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-sm font-semibold text-slate-800"><span className="min-w-0 flex-1">{items.length} kênh chưa thuộc thương hiệu nào</span><span className="text-xs font-medium text-indigo-600">Xem</span></summary>
      <div className="divide-y divide-slate-200 border-t border-slate-200">
        {items.slice(0, 60).map((x) => (
          <div key={x.key} className="flex flex-wrap items-center gap-2 px-4 py-2">
            <div className="min-w-0 flex-[1_1_220px]"><div className="break-words text-sm font-medium text-slate-800 [overflow-wrap:anywhere]">{x.name}</div><div className="text-xs text-slate-500">{KIND_LABEL[x.kind]}</div></div>
            <select value={sel[x.key] ?? x.guess?.id ?? ""} onChange={(e) => setSel({ ...sel, [x.key]: e.target.value })} aria-label={`Thương hiệu của ${x.name}`} className="min-h-[40px] min-w-0 flex-[1_1_180px] rounded-lg border border-slate-300 bg-white px-2 text-sm text-slate-900"><option value="">Chọn thương hiệu</option>{rows.map((r) => <option key={r.b.id} value={r.b.id}>{r.b.name}</option>)}</select>
            <button disabled={busy === x.key} onClick={() => assign(x)} className="min-h-[40px] rounded-lg bg-indigo-600 px-3 text-xs font-semibold text-white disabled:opacity-40">Gắn</button>
            <button disabled={busy === x.key} onClick={() => skip(x)} className="min-h-[40px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100">Không thuộc ai</button>
          </div>
        ))}
      </div>
      {items.length > 60 && <p className="border-t border-slate-200 px-4 py-2 text-xs text-slate-500">Đang hiện 60 mục đầu. Gắn xong, các mục còn lại sẽ hiện tiếp.</p>}
    </details>
  );
}

export default function BrandConnections({ off, goTab, demo }) {
  const brandList = useBrandList();
  const { data, error, reload } = useLoad(demo ? async () => demo.data : loadAll, { cache: demo ? undefined : "ket-noi" });
  const list = demo?.brands || brandList;
  const rows = useRows(data, off, list);
  const issues = useMemo(() => buildIssues(data, rows, off), [data, rows, off]);
  const [q, setQ] = useState("");
  if (!data) return error ? <div className="card p-4 text-sm text-rose-600">Chưa tải được kết nối: {error} <button onClick={reload} className="ml-1 font-semibold underline">Thử lại</button></div> : <Skeleton rows={6} />;
  const nq = normVi(q.trim()), shown = rows.filter((r) => !nq || normVi(r.b.name).includes(nq));
  const hide = async (i) => { try { await ignore(i.id); reload(); } catch (e) { toastErr(e); } };
  return (
    <div className="space-y-4">
      {issues.length > 0 ? (
        <section className="card overflow-hidden border-amber-300" aria-label="Việc cần xử lý">
          <h2 className="flex items-center gap-2 px-4 pb-1.5 pt-3 font-display text-[15px] font-semibold text-amber-600"><AlertTriangle size={16} className="shrink-0" />{issues.length} việc cần xử lý</h2>
          <div className="divide-y divide-slate-200">{issues.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-2.5">
              <p className="min-w-0 flex-[1_1_320px] text-[13px] text-slate-600"><b className="font-semibold text-slate-900">{i.title}:</b> {i.text}</p>
              {i.to || i.row ? <Link to={i.to || brandLink(i.row.b.id)} className="min-h-[44px] md:min-h-[38px] content-center rounded-lg px-3 text-xs font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-indigo-50">{i.label}</Link>
                : <button onClick={() => goTab(i.go)} className="min-h-[44px] md:min-h-[38px] rounded-lg px-3 text-xs font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-indigo-50">{i.label}</button>}
              {i.id.startsWith("h:") && i.id !== "h:runner" && <button onClick={() => hide(i)} className="min-h-[44px] md:min-h-[38px] rounded-lg px-2.5 text-xs font-medium text-slate-500 hover:bg-slate-100">Bỏ qua</button>}
            </div>))}</div>
        </section>
      ) : <p className="flex items-center gap-2 text-sm font-medium text-emerald-600"><Check size={16} />Mọi kết nối đang chạy tốt.</p>}

      <Unlinked d={data} rows={rows} brandList={list} onSaved={reload} />

      <section className="card overflow-hidden" aria-label="Mở kết nối của từng thương hiệu">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 p-2 pl-4">
          <h2 className="min-w-0 flex-[1_1_180px] font-display text-[15px] font-semibold text-slate-900">Kết nối từng thương hiệu</h2>
          <label className="flex min-h-[40px] min-w-0 flex-[1_1_180px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-2.5 text-slate-500 sm:max-w-xs"><Search size={15} className="shrink-0" /><input value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm thương hiệu" placeholder="Tìm thương hiệu" className="min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none" /></label>
          <button onClick={reload} title="Tải lại" aria-label="Tải lại" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"><RefreshCw size={16} /></button>
        </div>
        <ul className="grid divide-slate-200 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((r) => (
            <li key={r.b.id} className="border-b border-slate-200"><Link to={brandLink(r.b.id)} className="flex min-h-[52px] items-center gap-2 px-4 py-2 hover:bg-slate-50">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-slate-800">{r.b.name}</span><span className={`block text-xs ${r.bad ? "text-amber-600" : "text-slate-500"}`}>{r.on ? `${r.on} loại kênh${r.bad ? `, ${r.bad} cần xử lý` : ""}` : "Chưa có kết nối"}</span></span>
              <ChevronRight size={15} className="shrink-0 text-slate-400" />
            </Link></li>))}
          {!shown.length && <li className="px-4 py-5 text-sm text-slate-500">{nq ? `Không có thương hiệu nào khớp "${q}".` : "Chưa có thương hiệu nào đang hoạt động."}</li>}
        </ul>
      </section>
    </div>
  );
}
