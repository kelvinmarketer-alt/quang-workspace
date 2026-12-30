// Chọn chỉ báo (30/12): tìm theo tên, bấm để thêm; mỗi chỉ báo đang bật chỉnh tham số, màu hoặc gỡ.
import { useState } from "react";
import { Plus, Search, X } from "lucide-react";
import { savePrefs } from "../lib/chartPrefs.js";
import { IND, IND_COLORS, INDICATORS, MAX_IND, addInd, cleanInd, indLabel } from "../lib/indicators.js";

const fold = (s) => String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

export default function IndicatorPicker({ prefs }) {
  const [q, setQ] = useState("");
  const [draft, setDraft] = useState({}); // đang gõ dở (ô trống / "0,") thì chưa ép về khoảng hợp lệ
  const on = cleanInd(prefs.ind);
  const k = fold(q.trim());
  const list = INDICATORS.filter((d) => !k || fold(`${d.name} ${d.note} ${d.group}`).includes(k));
  const groups = [...new Set(list.map((d) => d.group))];
  const put = (ind) => savePrefs({ ind });
  const patch = (u, o) => put(on.map((x) => (x.u === u ? { ...x, ...o } : x)));
  const commit = (x, key) => {
    const id = `${x.u}.${key}`, v = draft[id];
    if (v === undefined) return;
    setDraft((d) => { const n = { ...d }; delete n[id]; return n; });
    patch(x.u, { p: { ...x.p, [key]: String(v).replace(",", ".") } });
  };
  return (
    <div className="mt-1 border-t border-slate-100 pt-2">
      <label className="mx-1 flex items-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5">
        <Search size={13} className="shrink-0 text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && list[0]) { put(addInd(on, list[0].id)); setQ(""); } }} placeholder={`Tìm trong ${INDICATORS.length} chỉ báo`} aria-label="Tìm chỉ báo" className="w-full min-w-0 bg-transparent outline-none" />
      </label>
      {!k && on.length > 0 && (<>
        <div className="flex items-center justify-between px-2 pb-1 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400">
          <span>Đang bật {on.length}/{MAX_IND}</span>
          <button type="button" onClick={() => put([])} className="normal-case tracking-normal text-rose-600">Gỡ hết</button>
        </div>
        <ul className="mb-2 space-y-1">
          {on.map((x) => (
            <li key={x.u} className="rounded-lg bg-slate-50 px-2 py-1.5">
              <div className="flex items-center gap-1.5">
                <button type="button" aria-label={`Đổi màu ${IND[x.id].name}`} title="Đổi màu" onClick={() => patch(x.u, { color: IND_COLORS[(IND_COLORS.indexOf(x.color) + 1) % IND_COLORS.length] })} className="h-3.5 w-3.5 shrink-0 rounded-full" style={{ background: x.color }} />
                <span className="min-w-0 flex-1 truncate font-bold">{IND[x.id].name}</span>
                <button type="button" aria-label={`Gỡ ${indLabel(x)}`} title="Gỡ" onClick={() => put(on.filter((y) => y.u !== x.u))} className="rounded p-0.5 text-slate-400 hover:text-rose-600"><X size={13} /></button>
              </div>
              {IND[x.id].params.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
                  {IND[x.id].params.map((pm) => (
                    <label key={pm.k} className="flex items-center gap-1 text-[11px] font-semibold text-slate-500">{pm.label}
                      <input inputMode="decimal" value={draft[`${x.u}.${pm.k}`] ?? String(x.p[pm.k]).replace(".", ",")} aria-label={`${IND[x.id].name}: ${pm.label}`}
                        onChange={(e) => setDraft((d) => ({ ...d, [`${x.u}.${pm.k}`]: e.target.value }))} onBlur={() => commit(x, pm.k)} onKeyDown={(e) => { if (e.key === "Enter") commit(x, pm.k); }}
                        className="w-14 rounded-md border border-slate-200 bg-white px-1 py-0.5 text-right tabular-nums text-slate-700" />
                    </label>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      </>)}
      <div className="mt-1">
        {groups.map((g) => (
          <div key={g}>
            <div className="px-2 pb-0.5 pt-1.5 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-400">{g}</div>
            {list.filter((d) => d.group === g).map((d) => (
              <button key={d.id} type="button" disabled={on.length >= MAX_IND} onClick={() => put(addInd(on, d.id))} title={d.note} aria-label={`Thêm ${d.name}`}
                className="flex w-full items-center gap-2 rounded-md px-2 py-1 text-left hover:bg-slate-50 disabled:opacity-40">
                <span className="min-w-0 flex-1"><span className="block truncate font-bold">{d.name}</span><span className="block truncate text-[10.5px] font-normal text-slate-400">{d.note}</span></span>
                {on.some((x) => x.id === d.id) && <span className="text-[10.5px] font-bold text-indigo-600">×{on.filter((x) => x.id === d.id).length}</span>}
                <Plus size={13} className="shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        ))}
        {!list.length && <div className="px-2 py-2 text-slate-500">Không có chỉ báo khớp “{q}”.</div>}
      </div>
    </div>
  );
}
