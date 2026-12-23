// Thêm / sửa 1 địa điểm: dán link Google Maps → tự điền tên + ghim; thiếu toạ độ thì tìm theo địa chỉ, lấy vị trí đang đứng, hoặc chạm bản đồ.
import { useRef, useState } from "react";
import { X, Plus, Trash2, LocateFixed, Search, Loader2 } from "lucide-react";
import PlacesMap from "./PlacesMap.jsx";
import Stars from "./Stars.jsx";
import { KINDS, STATUS, hasPos, splitPasted, isShortLink, parseMapUrl } from "../../lib/places.js";
import { newId } from "../../lib/placesStore.js";
import { getHere, resolveShort, searchAddress } from "../../lib/placesGeo.js";
import { vnToday } from "../../lib/vnTime.js";
import { guardClose, markDirty } from "../ConfirmDialog.jsx";
import { useDialogFocus } from "./useDialogFocus.js";

export const inputCls = "w-full min-w-0 rounded-xl border border-slate-200 px-3 py-2 text-base sm:text-sm";
const Label = ({ children }) => <span className="mb-1 block text-sm font-semibold text-slate-600">{children}</span>;
const chip = (on) => `rounded-xl px-3 py-2 text-sm font-bold ${on ? "bg-indigo-600 text-white" : "border border-slate-200 text-slate-600"}`;
const toK = (v) => (v > 0 ? String(v / 1000) : "");
const fromK = (s) => { const n = Number(String(s).replace(",", ".")); return n > 0 ? Math.round(n * 1000) : 0; };

export default function PlaceForm({ initial, onClose, onSave }) {
  const [f, setF] = useState(() => ({ name: "", kind: "an", status: "roi", addr: "", url: "", lat: null, lng: null, rating: 0, note: "", ...initial, price: toK(initial?.price), dishes: (initial?.dishes || []).map((d) => ({ ...d, price: toK(d.price) })) }));
  const [link, setLink] = useState("");
  const [msg, setMsg] = useState(null); // { tone: "ok" | "warn" | "err", text }
  const [busy, setBusy] = useState("");
  const [found, setFound] = useState([]);
  const root = useRef(null), panel = useDialogFocus();
  const touched = () => { if (root.current) root.current.dataset.dirty = "1"; }; // dán link, chấm ghim, chọn sao… cũng là "đã nhập" → chạm ra ngoài phải hỏi lại
  const put = (patch) => { touched(); setF((p) => ({ ...p, ...patch })); };
  const say = (tone, text) => setMsg({ tone, text });

  const readLink = async (text) => {
    const { url, name, addr } = splitPasted(text);
    const raw = url || String(text || "").trim();
    if (!raw) return;
    setBusy("link"); setMsg(null); setFound([]);
    try {
      const full = isShortLink(raw) ? await resolveShort(raw) : raw;
      const r = parseMapUrl(full);
      if (!r.name && r.lat == null && !name) { say("err", "Không đọc được link này. Dán link từ nút Chia sẻ của Google Maps."); return; }
      touched();
      setF((p) => ({ ...p, name: p.name || name || r.name, addr: p.addr || addr || r.addr, url: url || (full.startsWith("http") ? full : p.url), lat: r.lat ?? p.lat, lng: r.lng ?? p.lng }));
      if (r.lat != null) say(r.approx ? "warn" : "ok", r.approx ? "Đã lấy vị trí gần đúng, kéo ghim lại nếu lệch." : "Đã lấy tên và vị trí.");
      else {
        const ad = addr || r.addr; // có địa chỉ thì tìm luôn, đỡ 1 lần bấm
        const list = ad ? await searchAddress(ad, "").catch(() => []) : [];
        setFound(list);
        say("warn", list.length ? "Link chưa kèm vị trí. Chọn địa chỉ gần đúng bên dưới, rồi kéo ghim nếu lệch." : "Link chưa kèm vị trí. Bấm “Tìm trên bản đồ” hoặc chạm vào bản đồ để chấm.");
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
    const q = [f.name, f.addr].filter(Boolean).join(", ");
    if (!q) { say("err", "Nhập tên quán hoặc địa chỉ trước."); return; }
    setBusy("find"); setMsg(null); setFound([]);
    try {
      const list = await searchAddress(f.addr || f.name, q);
      setFound(list);
      if (!list.length) say("warn", "Không tìm thấy. Chạm vào bản đồ để chấm vị trí.");
    } catch (e) { say("err", e.message); } finally { setBusy(""); }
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

        <label className="mb-2 block"><Label>Link Google Maps</Label>
          <div className="flex gap-2">
            <input value={link} onChange={(e) => setLink(e.target.value)} onPaste={(e) => { const t = e.clipboardData.getData("text"); if (/https?:\/\//.test(t)) { e.preventDefault(); setLink(splitPasted(t).url); readLink(t); } }}
              placeholder="Dán link vào đây" className={inputCls} />
            <button type="button" onClick={() => (link.trim() ? readLink(link) : paste())} disabled={!!busy} className="shrink-0 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-600 disabled:opacity-40">{busy === "link" ? <Loader2 size={16} className="animate-spin" /> : link.trim() ? "Đọc" : "Dán"}</button>
          </div>
        </label>
        <div className="mb-2 flex flex-wrap gap-2">
          <button type="button" onClick={useHere} disabled={!!busy} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">{busy === "here" ? <Loader2 size={15} className="animate-spin" /> : <LocateFixed size={15} />} Chỗ đang đứng</button>
          <button type="button" onClick={find} disabled={!!busy} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 disabled:opacity-40">{busy === "find" ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />} Tìm trên bản đồ</button>
        </div>
        {msg && <div role={msg.tone === "err" ? "alert" : "status"} className={`mb-2 rounded-xl px-3 py-2 text-sm font-semibold ${msg.tone === "ok" ? "bg-emerald-50 text-emerald-700" : msg.tone === "warn" ? "bg-amber-50 text-amber-700" : "bg-rose-50 text-rose-600"}`}>{msg.text}</div>}
        {found.length > 0 && (
          <div className="mb-2 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {found.map((x, i) => <button key={i} type="button" onClick={() => { put({ lat: x.lat, lng: x.lng, addr: f.addr || x.label }); setFound([]); say("ok", "Đã ghim, kéo lại nếu lệch."); }} className="block w-full px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50">{x.label}</button>)}
          </div>
        )}
        <PlacesMap className="mb-1 h-48" pin={hasPos(f) ? { lat: f.lat, lng: f.lng } : null} onPick={(p) => put(p)} />
        <div className="mb-3 text-[11px] text-slate-400">{hasPos(f) ? "Kéo ghim hoặc chạm chỗ khác để sửa vị trí." : "Chưa có vị trí — vẫn lưu được, chỉ là không hiện trên bản đồ."}</div>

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
