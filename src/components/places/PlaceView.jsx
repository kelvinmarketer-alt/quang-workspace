// Xem 1 địa điểm: món, ảnh (tải khi mở), Chỉ đường, "Hôm nay vừa đi".
import { useEffect, useState } from "react";
import { X, Navigation, ExternalLink, Pencil, Trash2, ImagePlus, Loader2, CheckCircle2 } from "lucide-react";
import Stars from "./Stars.jsx";
import { KINDS, STATUS, fmtPrice, directionsUrl, isGoogleMapsLink } from "../../lib/places.js";
import { addPlacePhoto, loadPlacePhotos, deletePlacePhoto, thumbOf } from "../../lib/placesStore.js";
import { safeHref } from "../../lib/resources.js";
import { vnToday } from "../../lib/vnTime.js";
import { ask } from "../ConfirmDialog.jsx";
import { useDialogFocus } from "./useDialogFocus.js";

const ddmmyyyy = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

export default function PlaceView({ place: p, onClose, onEdit, onDelete, onSave }) {
  const [photos, setPhotos] = useState(null); // null = đang tải
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [big, setBig] = useState(null);
  const today = vnToday(), panel = useDialogFocus();

  useEffect(() => {
    let alive = true;
    setPhotos(null); setErr("");
    loadPlacePhotos(p.id).then((l) => alive && setPhotos(l)).catch((e) => { if (alive) { setPhotos([]); setErr(e.message); } });
    return () => { alive = false; };
  }, [p.id]);

  const add = async (files) => {
    setBusy(true); setErr("");
    let hasThumb = !!p.thumb;
    try {
      for (const file of [...files].slice(0, 6)) {
        const ph = await addPlacePhoto(p.id, file);
        setPhotos((l) => [...(l || []), ph]);
        if (!hasThumb) { const thumb = await thumbOf(file); hasThumb = true; onSave({ id: p.id, thumb }); } // lưu ngay từng ảnh: ảnh sau lỗi không làm mất ảnh trước
      }
      if (files.length > 6) setErr("Mỗi lần thêm tối đa 6 ảnh, chọn tiếp để thêm phần còn lại.");
    } catch (e) { setErr(e.message || "Không thêm được ảnh"); } finally { setBusy(false); }
  };
  const delPhoto = async (ph) => {
    if (!(await ask("Xoá ảnh này?", { ok: "Xoá", danger: true }))) return;
    try {
      await deletePlacePhoto(p.id, ph.id);
      const left = photos.filter((x) => x.id !== ph.id);
      setPhotos(left); setBig(null);
      if (!left.length) onSave({ id: p.id, thumb: "" });
    } catch (e) { setErr(e.message); }
  };
  const went = () => onSave({ id: p.id, status: "roi", lastAt: today, visits: (p.visits || 0) + (p.lastAt === today ? 0 : 1) });

  return (
    <div className="fixed inset-0 z-[55] grid place-items-end sm:place-items-center sm:p-4">
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={onClose} />
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={p.name} className="relative outline-none max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-2xl sm:rounded-2xl sm:p-5">
        <div className="mb-2 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="break-words text-lg font-extrabold leading-snug">{KINDS[p.kind]?.emoji} {p.name}</h3>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-slate-500">
              <span>{STATUS[p.status]}</span><Stars value={p.rating} />
              {p.price > 0 && <span>{fmtPrice(p.price)}/người</span>}
              {p.lastAt && <span>đi gần nhất {ddmmyyyy(p.lastAt)}{p.visits > 1 ? ` · ${p.visits} lần` : ""}</span>}
            </div>
          </div>
          <button aria-label="Đóng" onClick={onClose} className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {p.addr && <div className="mb-2 text-sm text-slate-600">{p.addr}</div>}

        <div className="mb-3 grid grid-cols-2 gap-2">
          <a href={directionsUrl(p)} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white"><Navigation size={16} /> Chỉ đường</a>
          <button onClick={went} disabled={p.lastAt === today} className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-50"><CheckCircle2 size={16} /> {p.lastAt === today ? "Đã ghi hôm nay" : "Hôm nay vừa đi"}</button>
        </div>

        {(p.dishes || []).length > 0 && (
          <div className="mb-3 divide-y divide-slate-100 rounded-xl border border-slate-200">
            {p.dishes.map((d) => (
              <div key={d.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="min-w-0 break-words font-semibold text-slate-700">{d.name}</span>
                <span className="flex shrink-0 items-center gap-2 text-slate-500">{fmtPrice(d.price)}<Stars value={d.rating} /></span>
              </div>
            ))}
          </div>
        )}
        {p.note && <div className="mb-3 whitespace-pre-line rounded-xl bg-slate-50 px-3 py-2 text-sm text-slate-600">{p.note}</div>}

        <div className="mb-3">
          <div className="grid grid-cols-3 gap-2">
            {(photos || []).map((ph, i) => <button key={ph.id} type="button" onClick={() => setBig(ph)} aria-label={`Xem ảnh ${i + 1}`} className="aspect-square overflow-hidden rounded-xl bg-slate-100"><img src={ph.src} alt="" className="h-full w-full object-cover" /></button>)}
            {photos === null ? <div className="grid aspect-square place-items-center rounded-xl bg-slate-50"><Loader2 size={18} className="animate-spin text-slate-400" /></div> : (
              <label className="grid aspect-square cursor-pointer place-items-center rounded-xl border border-dashed border-slate-300 text-center text-[12px] font-bold text-slate-500">
                <span>{busy ? <Loader2 size={20} className="mx-auto animate-spin" /> : <ImagePlus size={20} className="mx-auto" />}{busy ? "Đang tải" : "Thêm ảnh"}</span>
                <input type="file" accept="image/*" multiple disabled={busy} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
              </label>
            )}
          </div>
          {err && <div role="alert" className="mt-2 text-sm font-semibold text-rose-600">{err}</div>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm font-bold">
          {safeHref(p.url) ? <a href={safeHref(p.url)} target="_blank" rel="noreferrer" className="flex items-center gap-1 py-1 text-indigo-600"><ExternalLink size={14} /> {isGoogleMapsLink(p.url) ? "Xem trên Google Maps" : "Mở link của quán"}</a> : <span />}
          <span className="flex gap-1">
            <button onClick={onEdit} className="flex items-center gap-1 rounded-lg px-3 py-2 text-slate-600 hover:bg-slate-100"><Pencil size={14} /> Sửa</button>
            <button onClick={onDelete} className="flex items-center gap-1 rounded-lg px-3 py-2 text-rose-600 hover:bg-rose-50"><Trash2 size={14} /> Xoá</button>
          </span>
        </div>
      </div>
      {big && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-black/90 p-4" onClick={() => setBig(null)}>
          <img src={big.src} alt="" className="max-h-[80dvh] max-w-full rounded-xl" />
          <div className="absolute bottom-6 flex gap-2" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setBig(null)} className="rounded-xl bg-white px-4 py-2 text-sm font-bold text-slate-700">Đóng</button>
            <button onClick={() => delPhoto(big)} className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white">Xoá ảnh</button>
          </div>
        </div>
      )}
    </div>
  );
}
