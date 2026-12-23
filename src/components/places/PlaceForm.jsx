// Thêm / sửa 1 địa điểm: MỘT ô vừa gõ tên quán để tìm, vừa dán link. Không thấy → mở Google Maps tìm rồi dán link về.
// Quán không có trên Google Maps: ghim chỗ đang đứng, chạm bản đồ, hoặc cứ lưu không vị trí. Link Facebook / ShopeeFood… vẫn giữ được.
import { useRef, useState } from "react";
import { X, Plus, Trash2, LocateFixed, ExternalLink, Loader2 } from "lucide-react";
import PlacesMap from "./PlacesMap.jsx";
import Stars from "./Stars.jsx";
import { KINDS, STATUS, hasPos, splitPasted, isShortLink, parseMapUrl, isGoogleMapsLink, googleSearchUrl, fmtKm } from "../../lib/places.js";
import { newId } from "../../lib/placesStore.js";
import { getHere, resolveShort, searchAddress, searchPlaces } from "../../lib/placesGeo.js";
import { vnToday } from "../../lib/vnTime.js";
import { guardClose, markDirty } from "../ConfirmDialog.jsx";
import { useDialogFocus } from "./useDialogFocus.js";

export const inputCls = "w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm";
const Label = ({ children }) => <span className="mb-1 block text-sm font-semibold text-slate-600">{children}</span>;
const chip = (on) => `rounded-xl px-3 py-2 text-sm font-bold ${on ? "bg-indigo-600 text-white" : "border border-slate-200 text-slate-600"}`;
const toK = (v) => (v > 0 ? String(v / 1000) : "");
const fromK = (s) => { const n = Number(String(s).replace(",", ".")); return n > 0 ? Math.round(n * 1000) : 0; };

const isLink = (s) => /https?:\/\//i.test(s) || /^\s*-?\d{1,2}\.\d{2,}\s*,/.test(s);

export default function PlaceForm({ initial, here = null, onClose, onSave }) {
  const [f, setF] = useState(() => ({ name: "", kind: "an", status: "roi", addr: "", url: "", lat: null, lng: null, rating: 0, note: "", ...initial, price: toK(initial?.price), dishes: (initial?.dishes || []).map((d) => ({ ...d, price: toK(d.price) })) }));
  const [link, setLink] = useState(() => (initial?.id && !hasPos(initial) ? [initial.name, initial.addr].filter(Boolean).join(", ") : ""));
  const [msg, setMsg] = useState(null); // { tone: "ok" | "warn" | "err", text }
  const [busy, setBusy] = useState("");
  const [found, setFound] = useState([]);
  const [google, setGoogle] = useState(""); // tên đang tìm → hiện lối sang Google Maps
  const [away, setAway] = useState(false); // đã mở Google Maps → hiện nút dán link về
  const center = useRef(here); // tìm quanh vùng đang xem trên bản đồ nhỏ
  const auto = useRef({ name: null, addr: null }); // tên / địa chỉ do máy điền → tìm quán khác thì được thay; người dùng tự gõ thì giữ
  const mine = (p, k) => !!p[k]?.trim() && p[k] !== auto.current[k];
  const root = useRef(null), panel = useDialogFocus();
  const touched = () => { if (root.current) root.current.dataset.dirty = "1"; }; // dán link, chấm ghim, chọn sao… cũng là "đã nhập" → chạm ra ngoài phải hỏi lại
  const put = (patch) => { touched(); setF((p) => ({ ...p, ...patch })); };
  const say = (tone, text) => setMsg({ tone, text });

  const readLink = async (text) => {
    const { url, name, addr } = splitPasted(text);
    const raw = url || String(text || "").trim();
    if (!raw) return;
    if (url && !isGoogleMapsLink(url)) { // Facebook, TikTok, ShopeeFood… không có vị trí nhưng vẫn đáng giữ
      put({ url }); setFound([]); setGoogle("");
      say("ok", "Đã giữ link này. Điền tên quán rồi ghim vị trí.");
      return;
    }
    setBusy("link"); setMsg(null); setFound([]); setGoogle(""); setAway(false);
    try {
      const full = isShortLink(raw) ? await resolveShort(raw) : raw;
      const r = parseMapUrl(full);
      if (!r.name && r.lat == null && !name) { say("err", "Không đọc được link này. Dán link từ nút Chia sẻ của Google Maps."); return; }
      touched();
      const nm = name || r.name, ad0 = addr || r.addr, keepName = mine(f, "name"), keepAddr = mine(f, "addr");
      auto.current = { name: keepName ? null : nm || f.name, addr: keepAddr ? null : ad0 };
      setF((p) => ({ ...p, name: keepName ? p.name : nm || p.name, addr: keepAddr ? p.addr : ad0, url: url || (full.startsWith("http") ? full : p.url), lat: r.lat ?? p.lat, lng: r.lng ?? p.lng }));
      if (r.lat != null) say(r.approx ? "warn" : "ok", r.approx ? "Đã lấy vị trí gần đúng, kéo ghim lại nếu lệch." : "Đã lấy tên và vị trí.");
      else {
        const ad = addr || r.addr; // có địa chỉ thì tìm luôn, đỡ 1 lần bấm
        const list = ad ? await searchAddress(ad, "").catch(() => []) : [];
        setFound(list.map((x) => ({ ...x, addr: x.label })));
        say("warn", list.length ? "Link chưa kèm vị trí. Chọn địa chỉ gần đúng bên dưới, rồi kéo ghim nếu lệch." : "Link chưa kèm vị trí. Gõ tên quán ở ô trên để tìm, hoặc chạm vào bản đồ để ghim.");
      }
    } catch (e) { say("err", e.message || "Không đọc được link"); } finally { setBusy(""); }
  };
  const paste = async () => {
    try { const t = (await navigator.clipboard.readText()).trim(); if (!t) throw new Error(); setLink(splitPasted(t).url || t); await readLink(t); }
    catch { say("warn", "Chưa lấy được link đã chép. Chạm giữ ô trên rồi chọn Dán."); }
  };
  const useHere = async () => {
    setBusy("here"); setMsg(null);
    try { const p = await getHere(); put({ lat: p.lat, lng: p.lng, ...(initial?.id || f.lastAt ? {} : { lastAt: vnToday() }) }); say("ok", "Đã ghim đúng chỗ đang đứng."); }
    catch (e) { say("err", e.message); } finally { setBusy(""); }
  };
  const find = async () => {
    const q = link.trim();
    if (!q) return;
    if (isLink(q)) { await readLink(q); return; }
    setBusy("find"); setMsg(null); setFound([]); setGoogle(""); setAway(false);
    if (!mine(f, "name")) { // tìm quán khác: bỏ vị trí và địa chỉ của lần chọn trước
      const again = auto.current.name != null;
      put({ name: q, ...(again ? { lat: null, lng: null, url: "", ...(mine(f, "addr") ? {} : { addr: "" }) } : {}) });
      auto.current = { name: q, addr: auto.current.addr };
    }
    try {
      const list = await searchPlaces(q, center.current);
      setFound(list);
      if (!list.length) say("warn", "Bản đồ miễn phí chưa có quán này.");
    } catch (e) { say("err", e.message); } finally { setGoogle(q); setBusy(""); }
  };
  const choose = (x) => {
    const name = x.name && x.kind && !mine(f, "name") ? x.name : f.name, addr = x.addr && !mine(f, "addr") ? x.addr : f.addr;
    auto.current = { name: name === f.name ? auto.current.name : name, addr: addr === f.addr ? auto.current.addr : addr };
    put({ lat: x.lat, lng: x.lng, name, addr, ...(x.kind && !initial?.id ? { kind: x.kind } : {}) });
    setFound([]); setGoogle(""); say("ok", "Đã ghim, kéo lại nếu lệch.");
  };
  const setDish = (i, patch) => put({ dishes: f.dishes.map((d, j) => (j === i ? { ...d, ...patch } : d)) });
  const save = () => {
    if (!f.name.trim()) { say("err", "Cần tên địa điểm."); return; }
    onSave({
      ...f, name: f.name.trim(), price: fromK(f.price),
      lastAt: f.status === "roi" ? f.lastAt || "" : initial?.lastAt || "",
      dishes: f.dishes.filter((d) => d.name.trim()).map((d) => ({ id: d.id || newId(), name: d.name.trim(), rating: d.rating || 0, price: fromK(d.price) })),
    });
  };

  return (
    <div ref={root} className="fixed inset-0 z-[60] grid place-items-end sm:place-items-center sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={initial?.id ? "Sửa địa điểm" : "Thêm địa điểm"} className="relative outline-none max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{initial?.id ? "Sửa địa điểm" : "Thêm địa điểm"}</h3>
          <button aria-label="Đóng" onClick={guardClose(onClose)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>

        <label className="mb-2 block"><Label>Tên quán hoặc link</Label>
          <div className="flex gap-2">
            <input value={link} enterKeyHint="search" onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) find(); } }}
              onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/https?:\/\//.test(t)) { e.preventDefault(); setLink(splitPasted(t).url); readLink(t); } }}
              placeholder="Gõ tên quán, hoặc dán link" className={inputCls} />
            <button type="button" onClick={() => (link.trim() ? find() : paste())} disabled={!!busy} className={`min-w-[3.75rem] shrink-0 rounded-xl px-3 text-sm font-bold disabled:opacity-40 ${link.trim() ? "bg-indigo-600 text-white" : "border border-slate-200 text-slate-600"}`}>{busy === "link" || busy === "find" ? <Loader2 size={16} className="mx-auto animate-spin" /> : link.trim() ? "Tìm" : "Dán"}</button>
          </div>
        </label>
        {msg && <div role={msg.tone === "err" ? "alert" : "status"} className={`mb-2 rounded-xl px-3 py-2 text-sm font-semibold ${msg.tone === "ok" ? "bg-emerald-50 text-emerald-700" : msg.tone === "warn" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600"}`}>{msg.text}</div>}
        {found.length > 0 && (
          <div className="mb-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {found.map((x, i) => (
              <button key={i} type="button" onClick={() => choose(x)} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-slate-50">
                <span className="min-w-0 flex-1">
                  {x.name && <span className="block break-words text-sm font-bold text-slate-900">{KINDS[x.kind]?.emoji || "📍"} {x.name}</span>}
                  <span className="block break-words text-[12px] text-slate-500">{x.addr}</span>
                </span>
                {here && x.km != null && <span className="shrink-0 text-[12px] font-semibold text-slate-500">{fmtKm(x.km)}</span>}
              </button>
            ))}
          </div>
        )}
        {google && (
          <div className="mb-2">
            <a href={googleSearchUrl(google)} target="_blank" rel="noreferrer" onClick={() => setAway(true)} className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2.5 text-center text-sm font-bold text-indigo-600"><ExternalLink size={15} className="shrink-0" /> {found.length ? "Không đúng? Tìm trên Google Maps" : "Tìm trên Google Maps"}</a>
            {away && <button type="button" onClick={paste} disabled={!!busy} className="mt-2 w-full rounded-xl bg-indigo-600 px-3 py-2.5 text-sm font-bold text-white disabled:opacity-40">Dán link vừa chép</button>}
            <div className="mt-1 text-[12px] text-slate-500">Bên đó bấm Chia sẻ → Sao chép link, rồi quay lại đây dán.</div>
          </div>
        )}
        <button type="button" onClick={useHere} disabled={!!busy} className="mb-2 flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">{busy === "here" ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />} Ghim chỗ đang đứng</button>
        <PlacesMap className="mb-1 h-48" pin={hasPos(f) ? { lat: f.lat, lng: f.lng } : null} onPick={(p) => put(p)} center={here} onMove={(c) => { center.current = c; }} />
        <div className="mb-3 text-[12px] text-slate-500">{hasPos(f) ? "Kéo ghim hoặc chạm chỗ khác để sửa vị trí." : "Quán không có trên Google Maps: chạm vào bản đồ để ghim, hoặc cứ lưu rồi ghim sau."}</div>

        <label className="mb-3 block"><Label>Tên</Label><input value={f.name} onChange={(e) => put({ name: e.target.value })} className={inputCls} placeholder="VD: Bún chả Hương Liên" /></label>
        <label className="mb-3 block"><Label>Địa chỉ</Label><input value={f.addr} onChange={(e) => put({ addr: e.target.value })} className={inputCls} /></label>
        <div className="mb-3"><Label>Loại</Label><div className="flex flex-wrap gap-2">{Object.entries(KINDS).map(([k, v]) => <button key={k} type="button" aria-pressed={f.kind === k} onClick={() => put({ kind: k })} className={chip(f.kind === k)}>{v.emoji} {v.label}</button>)}</div></div>
        <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
          <div><Label>Trạng thái</Label><div className="flex gap-2">{Object.entries(STATUS).map(([k, v]) => <button key={k} type="button" aria-pressed={f.status === k} onClick={() => put({ status: k })} className={chip(f.status === k)}>{v}</button>)}</div></div>
          <label className="block w-36"><Label>Giá / người (nghìn)</Label><input inputMode="decimal" value={f.price} onChange={(e) => put({ price: e.target.value.replace(/[^\d.,]/g, "") })} className={inputCls} placeholder="50" /></label>
        </div>
        {f.status === "roi" && (
          <div className="mb-3 flex flex-wrap items-end gap-x-4 gap-y-3">
            <div><Label>Chấm điểm</Label><Stars value={f.rating} onChange={(v) => put({ rating: v })} size={26} /></div>
            <label className="block w-44"><Label>Đi gần nhất</Label><input type="date" max={vnToday()} value={f.lastAt || ""} onChange={(e) => put({ lastAt: e.target.value })} className={inputCls} /></label>
          </div>
        )}

        <div className="mb-3"><Label>{f.kind === "ks" ? "Phòng / dịch vụ" : "Món"}</Label>
          {f.dishes.map((d, i) => (
            <div key={d.id || i} className="mb-2 rounded-xl border border-slate-200 p-2">
              <div className="flex gap-2">
                <input value={d.name} onChange={(e) => setDish(i, { name: e.target.value })} placeholder="Tên món" aria-label="Tên món" className={inputCls} />
                <input inputMode="decimal" value={d.price} onChange={(e) => setDish(i, { price: e.target.value.replace(/[^\d.,]/g, "") })} placeholder="Giá k" aria-label="Giá món (nghìn)" className="w-20 shrink-0 rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm" />
                <button type="button" aria-label="Bỏ món này" onClick={() => put({ dishes: f.dishes.filter((_, j) => j !== i) })} className="shrink-0 rounded-lg p-2 text-slate-400 hover:text-rose-600"><Trash2 size={16} /></button>
              </div>
              <Stars value={d.rating || 0} onChange={(v) => setDish(i, { rating: v })} size={20} />
            </div>
          ))}
          <button type="button" onClick={() => put({ dishes: [...f.dishes, { name: "", price: "", rating: 0 }] })} className="flex items-center gap-1 rounded-xl border border-dashed border-slate-300 px-3 py-2 text-sm font-bold text-slate-500"><Plus size={15} /> Thêm món</button>
        </div>
        <label className="mb-4 block"><Label>Ghi chú</Label><textarea value={f.note} onChange={(e) => put({ note: e.target.value })} rows={2} className={inputCls} placeholder="Chỗ để xe, nên đi giờ nào…" /></label>
        <button onClick={save} className="w-full rounded-xl bg-indigo-600 py-3 text-sm font-bold text-white shadow-lg">Lưu</button>
      </div>
    </div>
  );
}
