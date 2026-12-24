// ĂN GÌ, Ở ĐÂU (23/12/2026) — sổ quán / khách sạn / chỗ chơi của riêng sếp, bản đồ là mặt chính (lọc gì ghim đổi theo nấy), tìm theo MÓN, "Chọn hộ".
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Search, Shuffle, LocateFixed, Navigation, Download, Loader2, X } from "lucide-react";
import PlacesMap from "../components/places/PlacesMap.jsx";
import PlaceForm from "../components/places/PlaceForm.jsx";
import PlaceView from "../components/places/PlaceView.jsx";
import Stars from "../components/places/Stars.jsx";
import { KINDS, STATUS, filterPlaces, sortPlaces, pickOne, matchedDishes, distanceKm, fmtKm, fmtPrice, directionsUrl, hasPos } from "../lib/places.js";
import { usePlaces, savePlace, removePlace, restorePlace, retryLoad } from "../lib/placesStore.js";
import { getHere } from "../lib/placesGeo.js";
import { useData } from "../lib/store.jsx";
import { vnToday } from "../lib/vnTime.js";
import { ask } from "../components/ConfirmDialog.jsx";

const PRICES = [[0, "Mọi giá"], [50000, "≤ 50k"], [100000, "≤ 100k"], [200000, "≤ 200k"], [500000, "≤ 500k"]];
const SORTS = [["moi", "Mới thêm"], ["gan", "Gần tôi"], ["sao", "Nhiều sao"], ["lau", "Lâu chưa đi"]];
const tab = (on) => `shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-[13px] font-bold ${on ? "bg-indigo-500 text-white" : "bg-white text-slate-500 hover:bg-slate-50"}`;
const kindTab = (on) => `${tab(on)} max-sm:px-[7px] max-sm:py-2 max-sm:text-[12.5px]`; // điện thoại 360px: đủ 5 loại trên 1 hàng
const selectCls = "min-w-0 rounded-xl border border-slate-200 bg-white px-2 py-2 text-sm font-semibold text-slate-600";

function Row({ p, q, here, onOpen }) {
  const km = here ? distanceKm(here, p) : null;
  const hit = matchedDishes(p, q);
  const dishes = (hit.length ? hit : p.dishes || []).slice(0, 3);
  return (
    <div className="card flex items-stretch gap-3 p-3">
      <button onClick={() => onOpen(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
        <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-slate-100 text-2xl">{p.thumb ? <img src={p.thumb} alt="" className="h-full w-full object-cover" /> : KINDS[p.kind]?.emoji}</span>
        <span className="min-w-0 flex-1">
          <span className="block break-words text-[15px] font-extrabold leading-snug text-slate-900">{p.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-[12px] text-slate-500">
            <Stars value={p.rating} size={12} />
            {p.status === "muon" && <span className="font-bold text-amber-700">Muốn đi</span>}
            {p.price > 0 && <span>{fmtPrice(p.price)}</span>}
            {km != null && <span>{fmtKm(km)}</span>}
            {!hasPos(p) && <span className="font-bold text-rose-600">Chưa ghim</span>}
          </span>
          {dishes.length > 0 && <span className="block truncate text-[12px] text-slate-400">{dishes.map((d) => (d.rating ? `${d.name} ${d.rating}★` : d.name)).join(" · ")}</span>}
        </span>
      </button>
      <a href={directionsUrl(p)} target="_blank" rel="noreferrer" aria-label={`Chỉ đường tới ${p.name}`} className="grid w-11 shrink-0 place-items-center self-center rounded-xl bg-indigo-50 py-3 text-indigo-600"><Navigation size={18} /></a>
    </div>
  );
}

export default function Places() {
  const { map, ready, cloud, loadErr, pending } = usePlaces();
  const { setToast } = useData();
  const all = useMemo(() => Object.values(map).filter((p) => p && !p.deleted), [map]);
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("all");
  const [status, setStatus] = useState("all");
  const [price, setPrice] = useState(0);
  const [sort, setSort] = useState("moi");
  const [noPin, setNoPin] = useState(false); // chỉ xem các chỗ chưa ghim
  const [recenter, setRecenter] = useState(0);
  const [here, setHere] = useState(null);
  const [locating, setLocating] = useState(false);
  const [shownN, setShownN] = useState(50);
  const [picking, setPicking] = useState(false);
  const [form, setForm] = useState(null); // {} = thêm mới, {id…} = sửa
  const [openId, setOpenId] = useState("");
  const [pickId, setPickId] = useState("");

  const matched = useMemo(() => sortPlaces(filterPlaces(all, { q, kind, status, maxPrice: price }), sort, { here, q }), [all, q, kind, status, price, sort, here]);
  const unpinned = useMemo(() => matched.filter((p) => !hasPos(p)), [matched]);
  const onlyNoPin = noPin && unpinned.length > 0;
  const list = onlyNoPin ? unpinned : matched;
  const open = map[openId] && !map[openId].deleted ? map[openId] : null;
  const picked = map[pickId] && !map[pickId].deleted ? map[pickId] : null;
  const unpriced = useMemo(() => (price ? filterPlaces(all, { q, kind, status }).filter((p) => !p.price).length : 0), [all, q, kind, status, price]);
  const toast = (text, extra) => setToast?.({ text, at: Date.now(), ...extra });
  // Vị trí nhớ 5 phút: đi chỗ khác rồi bấm lại thì lấy vị trí mới
  const hereAt = useRef(0);
  const locate = async () => {
    if (here && Date.now() - hereAt.current < 5 * 60000) return here;
    setLocating(true);
    try { const p = await getHere(); hereAt.current = Date.now(); setHere(p); return p; } finally { setLocating(false); }
  };

  // Đã cho quyền vị trí từ trước thì lấy luôn; chưa cho thì KHÔNG tự hỏi, chờ bấm nút
  useEffect(() => { navigator.permissions?.query?.({ name: "geolocation" }).then((r) => { if (r.state === "granted") locate().catch(() => {}); }).catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const goHere = async () => { try { await locate(); setRecenter((n) => n + 1); } catch (e) { toast(e.message); } };

  const changeSort = async (v) => {
    setSort(v);
    if (v === "gan") await locate().catch((e) => { toast(e.message); setSort("moi"); });
  };
  const pick = async (not = null) => {
    // không cho / không trả lời câu hỏi quyền vị trí → quá 6 giây vẫn chọn, chỉ là không tính gần xa
    setPicking(true);
    const at = not ? here : await Promise.race([locate().catch(() => null), new Promise((r) => setTimeout(r, 6000, null))]);
    setPicking(false);
    const p = pickOne(matched, { kind, q, today: vnToday(), not, here: at });
    if (!p) { toast("Chưa có quán nào khớp bộ lọc để chọn"); return; }
    setPickId(p.id);
  };
  const save = (data) => {
    const isNew = !data.id;
    const p = savePlace(data);
    setForm(null);
    if (isNew) { setOpenId(p.id); toast("Đã lưu — thêm ảnh ở dưới nếu muốn"); }
  };
  const del = async (p) => {
    if (!(await ask(`Xoá "${p.name}"?`, { ok: "Xoá", danger: true }))) return;
    removePlace(p.id); setOpenId(""); toast(`Đã xoá ${p.name}`, { onUndo: () => restorePlace(p.id) });
  };
  const backup = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(all, null, 2)], { type: "application/json" }));
    const a = document.createElement("a"); a.href = url; a.download = `an-gi-o-dau-${vnToday()}.json`; a.click();
    URL.revokeObjectURL(url);
  };

  const none = ready && !all.length; // 25/12: chưa có quán nào → điện thoại hiện hướng dẫn trước, bản đồ thấp lại, ẩn bộ lọc
  const filtered = q || kind !== "all" || status !== "all" || price;

  return (
    <div className="bento space-y-3 p-3 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setForm({})} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white shadow-lg"><Plus size={16} /> Thêm địa điểm</button>
        <button onClick={() => pick()} disabled={!all.length || picking} className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 disabled:opacity-40"><Shuffle size={16} /> Chọn hộ</button>
        <span role="status" className="ml-auto text-[12px] font-semibold text-slate-400">{cloud === "error" && pending ? "Chưa lưu" : cloud === "saving" || pending ? "Đang lưu…" : ""}</span>
      </div>

      {(loadErr || (cloud === "error" && pending > 0)) && (
        <div role="alert" className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-700">
          <span>{loadErr ? "Chưa tải được dữ liệu mới nhất." : "Chưa lưu được lên đám mây."}</span>
          <button onClick={retryLoad} className="shrink-0 rounded-lg px-3 py-1.5 font-bold underline">Thử lại</button>
        </div>
      )}

      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Thèm gì? Gõ món hoặc tên quán…" aria-label="Tìm món hoặc địa điểm" className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 text-base sm:text-sm" />
      </div>
      <div className={`flex-wrap gap-1 sm:gap-1.5 lg:flex ${none ? "hidden" : "flex"}`}>
        <button aria-pressed={kind === "all"} onClick={() => setKind("all")} className={kindTab(kind === "all")}>Tất cả</button>
        {Object.entries(KINDS).map(([k, v]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)} className={kindTab(kind === k)}><span className="hidden sm:inline">{v.emoji} </span>{v.label}</button>)}
      </div>
      <div className={`grid-cols-3 gap-2 lg:flex ${none ? "hidden" : "grid sm:flex"}`}>
        <select aria-label="Đã đi hay muốn đi" value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}><option value="all">Cả hai</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select aria-label="Giá mỗi người" value={price} onChange={(e) => setPrice(Number(e.target.value))} className={selectCls}>{PRICES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <select aria-label="Sắp xếp" value={sort} onChange={(e) => changeSort(e.target.value)} className={selectCls}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
      </div>

      {/* Điện thoại: bản đồ trên, danh sách dưới. Máy tính: danh sách cột trái, bản đồ chiếm phần còn lại. */}
      <div className="flex flex-col gap-3 lg:grid lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:items-start">
        <div className={`relative lg:sticky lg:top-20 lg:order-2 ${none ? "order-2" : ""}`}>
          <PlacesMap places={list} q={q} here={here} recenter={recenter} onSelect={setOpenId} className={`${none ? "h-[30dvh] min-h-[200px]" : "h-[46dvh] min-h-[280px]"} lg:h-[calc(100dvh-19rem)] lg:min-h-[420px]`} />
          <button onClick={goHere} disabled={locating} aria-label="Tới chỗ đang đứng" title="Tới chỗ đang đứng" className="absolute right-3 top-3 grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-lg">{locating ? <Loader2 size={18} className="animate-spin" /> : <LocateFixed size={18} />}</button>
        </div>
        <div className="min-w-0 space-y-2 lg:order-1">
          {!ready ? (
            <div className="flex justify-center py-10"><Loader2 className="animate-spin text-slate-400" /></div>
          ) : !all.length ? (
            <div className="card p-6 text-center">
              <div className="text-3xl">🍜</div>
              <div className="mt-2 font-extrabold text-slate-900">Chưa có địa điểm nào</div>
              <div className="mt-1 text-sm text-slate-500">Bấm “Thêm địa điểm” rồi gõ tên quán.</div>
            </div>
          ) : (
            <>
              {unpriced > 0 && <div className="px-1 text-[12px] text-slate-500">Đang ẩn {unpriced} chỗ chưa ghi giá.</div>}
              {unpinned.length > 0 && <div className="px-1 text-[12px] text-slate-500">{unpinned.length} chỗ chưa ghim nên không có trên bản đồ. <button onClick={() => setNoPin(!onlyNoPin)} className="py-1 font-bold text-indigo-600">{onlyNoPin ? "Xem tất cả" : "Xem"}</button></div>}
              {list.slice(0, shownN).map((p) => <Row key={p.id} p={p} q={q} here={here} onOpen={setOpenId} />)}
              {list.length > shownN && <button onClick={() => setShownN(shownN + 50)} className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-slate-600">Xem thêm {Math.min(50, list.length - shownN)} chỗ</button>}
              {list.length > 0 && (
                <div className="flex items-center justify-center gap-1 text-[12px] font-semibold text-slate-400">
                  {all.length} địa điểm
                  <button onClick={backup} title="Bản lưu gồm chữ, không gồm ảnh" className="flex items-center gap-1 rounded-lg px-2 py-2 text-slate-500 hover:bg-slate-100"><Download size={14} /> Tải bản lưu</button>
                </div>
              )}
              {!list.length && <div className="card p-5 text-center text-sm text-slate-500">Không có địa điểm khớp.{filtered ? <button onClick={() => { setQ(""); setKind("all"); setStatus("all"); setPrice(0); }} className="ml-1 font-bold text-indigo-600">Bỏ lọc</button> : null}</div>}
            </>
          )}
        </div>
      </div>

      {picked && !open && !form && (
        <div className="fixed inset-0 z-[50] grid place-items-center p-4">
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setPickId("")} />
          <div role="dialog" aria-modal="true" aria-label="Gợi ý" className="relative w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-2xl">
            <button aria-label="Đóng" onClick={() => setPickId("")} className="absolute right-3 top-3 rounded-lg p-2 text-slate-400"><X size={18} /></button>
            <div className="text-4xl">{KINDS[picked.kind]?.emoji}</div>
            <div className="mt-2 text-[12px] font-bold uppercase tracking-wide text-slate-400">Hay là tới</div>
            <div className="break-words text-xl font-extrabold text-slate-900">{picked.name}</div>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-2 text-sm text-slate-500"><Stars value={picked.rating} />{picked.price > 0 && <span>{fmtPrice(picked.price)}/người</span>}{here && <span>{fmtKm(distanceKm(here, picked))}</span>}</div>
            {(picked.dishes || []).length > 0 && <div className="mt-2 text-sm text-slate-600">{[...picked.dishes].sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3).map((d) => d.name).join(" · ")}</div>}
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => pick(picked.id)} className="rounded-xl border border-slate-200 py-2.5 text-sm font-bold text-slate-700">Quán khác</button>
              <button onClick={() => { setOpenId(picked.id); setPickId(""); }} className="rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white">Đi quán này</button>
            </div>
          </div>
        </div>
      )}
      {open && !form && <PlaceView place={open} onClose={() => setOpenId("")} onEdit={() => setForm(open)} onDelete={() => del(open)} onSave={savePlace} />}
      {form && <PlaceForm initial={form.id ? form : null} here={here} onClose={() => setForm(null)} onSave={save} />}
    </div>
  );
}
