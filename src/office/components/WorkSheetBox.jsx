import { useEffect, useState } from "react";
import { FileSpreadsheet, Save, ExternalLink, Unlink, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { timeAgo } from "../lib/meta.js";
import { chOf } from "../lib/kpi.js";
import { ask, toast } from "./dialog.jsx";

// GOOGLE SHEET THEO DÕI TIẾN ĐỘ của thương hiệu (sếp chốt 14/10/2026) — 2 cách:
//  • "plan": ĐỌC THẲNG SHEET KẾ HOẠCH CÓ SẴN (vd Divi: tab 05 lịch ngày × kênh, tab 07 danh sách nội dung có cột Trạng thái).
//    NV đánh dấu xong ngay trên kế hoạch: dán link bài vào ô / ✓ đầu ô / gạch ngang chữ (lịch); cột Trạng thái "Đã đăng / Xong" (danh sách).
//    Lần đầu máy XEM TRƯỚC mọi tab → sếp chọn tab, "Ngày 01 =", chỉ tiêu cho từng cột / định dạng → máy mới ghi tiến độ (1 giờ / lần).
//  • "log": Sheet nhật ký mới — máy tự kẻ tab mẫu "Nhật ký công việc" (cần quyền Người chỉnh sửa).
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const sheetId = (u) => String(u || "").match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/)?.[1];
const LAYOUT = { grid: "Lịch ngày × kênh (mỗi ô 1 bài)", list: "Danh sách (mỗi dòng 1 việc)" };

export default function WorkSheetBox({ brand, cats = [], onSaved }) {
  const ws = brand.work_sheet || {}, info = ws.info || {};
  const [mode, setMode] = useState(ws.mode || (ws.url ? "log" : "plan"));
  const [url, setUrl] = useState(ws.url || ""), [sa, setSa] = useState(""), [open, setOpen] = useState(!!info.probe), [busy, setBusy] = useState(false);
  // cấu hình từng tab: { tab, start, map: { nhóm: cat_id | "skip" } }
  const [tabs, setTabs] = useState(() => ws.tabs || []);
  useEffect(() => { supabase.from("office_google").select("sa_email").maybeSingle().then(({ data }) => setSa(data?.sa_email || "")); }, []);
  useEffect(() => { setTabs(ws.tabs || []); }, [brand.work_sheet]);
  const reads = info.read || [], readOf = (t) => reads.find((r) => r.tab === t);
  const qty = cats.filter((c) => c.kind !== "metric");
  const save = async (u = url, cfg = tabs) => {
    if (u && !sheetId(u)) return toast("Dán link Google Sheet (dạng docs.google.com/spreadsheets/d/…)", "err");
    setBusy(true);
    const same = u && u.trim() === ws.url;
    const next = u ? { ...(same ? ws : {}), url: u.trim(), mode, tabs: mode === "plan" ? cfg : undefined, requested_at: new Date().toISOString() } : null;
    const { error } = await supabase.from("office_brands").update({ work_sheet: next }).eq("id", brand.id);
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast(!u ? "Đã gỡ Sheet" : mode === "plan" && !cfg.length ? "Đã lưu ✓ — ~2 phút máy đọc thử các tab, rồi chọn tab bên dưới" : "Đã lưu ✓ — máy đọc lại trong ~2 phút"); onSaved?.();
  };
  const toggleTab = (t) => setTabs((x) => (x.some((y) => y.tab === t) ? x.filter((y) => y.tab !== t) : [...x, { tab: t, map: {} }]));
  const setTab = (t, patch) => setTabs((x) => x.map((y) => (y.tab === t ? { ...y, ...patch } : y)));
  const status = ws.error && !ws.synced_at ? ["Lỗi", "bg-rose-50 text-rose-700"] : info.probe ? ["Chọn tab", "bg-amber-50 text-amber-800"] : ws.synced_at ? [`${ws.rows ?? 0} việc · ${ws.done ?? 0} xong · ${timeAgo(ws.synced_at)}`, ws.error ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-700"] : ws.url ? ["Chờ máy đọc", "bg-amber-50 text-amber-800"] : ["Chưa nối", "bg-slate-100 text-slate-500"];
  const suggested = reads.filter((r) => !r.error && r.total > 0 || (r.groups?.length && !r.skip));

  return (
    <section className="card p-4">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-[44px] md:min-h-[40px] w-full flex-wrap items-center gap-2 text-left md:flex-nowrap">
        <FileSpreadsheet size={17} className="shrink-0 text-emerald-600" />
        <span className="text-[14px] font-extrabold text-slate-800">Google Sheet theo dõi tiến độ</span>
        <span className={`min-w-0 break-words rounded-full px-2 py-0.5 md:truncate text-xs font-bold ${status[1]}`}>{status[0]}</span>
        <span className="ml-auto shrink-0 text-xs font-bold text-indigo-600">{open ? "Thu gọn ▲" : "Mở ▼"}</span>
      </button>
      {open && <div className="mt-2 space-y-3 text-[13px] text-slate-600">
        <div className="flex flex-wrap gap-1.5">
          {[["plan", "📋 Sheet kế hoạch có sẵn"], ["log", "🆕 Sheet trống (máy điền theo chỉ tiêu)"]].map(([k, l]) => <button key={k} onClick={() => setMode(k)} aria-pressed={mode === k}
            className={`min-h-[44px] md:min-h-[40px] rounded-full px-3.5 text-[13px] font-bold ${mode === k ? "bg-slate-900 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"}`}>{l}</button>)}
        </div>
        {mode === "plan" ? <ol className="list-decimal space-y-1 pl-5">
          <li>Mở Sheet kế hoạch → <b>Chia sẻ</b> → thêm <b className="select-all break-all font-mono text-[12px]">{sa || "(kết nối Google ở Kết nối → Google trước)"}</b> quyền <b>Người chỉnh sửa</b> (để máy điền checklist).</li>
          <li>Dán link → Lưu. ~2 phút máy đọc thử mọi tab, gợi ý tab nào là bảng việc → bạn chọn tab, "Ngày 01 =", chỉ tiêu cho từng cột.</li>
          <li>Máy tạo tab <b>✅ Checklist tiến độ</b> ngay trong Sheet, <b>điền sẵn mọi việc của tháng</b> (từ lịch kế hoạch + chỉ tiêu như báo cáo tuần, chuyến quay…). Nhân viên chỉ <b>tick ô Xong</b> + dán link.</li>
          <li><b>Máy tự đếm & tự tick</b> bài Facebook / Instagram đăng đúng lịch; việc xong trên app cũng tự tick lên Sheet. Đọc & cập nhật 1 giờ / lần.</li>
        </ol> : <ol className="list-decimal space-y-1 pl-5">
          <li>Tạo 1 Google Sheet trống (<a href="https://sheets.new" target="_blank" rel="noreferrer" className="font-bold text-indigo-600">sheets.new</a>), chia sẻ <b className="select-all break-all font-mono text-[12px]">{sa || "(kết nối Google trước)"}</b> quyền <b>Người chỉnh sửa</b>.</li>
          <li>Dán link → Lưu. Máy tạo tab <b>✅ Checklist tiến độ</b>, điền sẵn việc của tháng theo chỉ tiêu (vd 4 báo cáo tuần → 4 dòng). Nhân viên tick ô <b>Xong</b> + dán link; dòng tự thêm cuối bảng (chọn Hạng mục) cũng được tính.</li>
          <li>Chỉ tiêu máy tự đếm được (bài fanpage, bài web, mẫu quảng cáo) không cần tick — máy tự cộng. 1 giờ / lần.</li>
        </ol>}
        <div className="flex flex-wrap gap-2">
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={mode === "plan" ? "Link Google Sheet kế hoạch" : "Link Google Sheet trống"} aria-label="Link Google Sheet" className={`${input} min-w-0 flex-[1_1_260px]`} />
          <button disabled={busy} onClick={() => save()} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />Lưu</button>
          {ws.url && <a href={ws.url} target="_blank" rel="noreferrer" className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-sm font-bold text-slate-700 ring-1 ring-slate-200"><ExternalLink size={15} />Mở</a>}
          {ws.url && <button onClick={async () => { if (await ask("Gỡ Sheet? Việc đã đọc từ Sheet vẫn giữ.", { danger: true, ok: "Gỡ" })) { setUrl(""); save("", []); } }} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-rose-600 hover:bg-rose-50"><Unlink size={15} />Gỡ</button>}
        </div>
        {ws.error && <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{ws.error}</div>}
        {ws.checklist && <div className={`flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-[12.5px] ${ws.checklist.error ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-800"}`}>
          {ws.checklist.error ? <span>Tab Checklist: {ws.checklist.error}</span> : <span>✅ Tab <b>Checklist tiến độ</b>: {ws.checklist.rows} việc tháng này · <b>{ws.checklist.done} xong</b> · cập nhật {timeAgo(ws.checklist.at)}</span>}
          {ws.checklist.gid != null && <a href={`${ws.url.split("#")[0].replace(/\?.*$/, "")}#gid=${ws.checklist.gid}`} target="_blank" rel="noreferrer" className="ml-auto font-bold text-indigo-600">Mở tab Checklist ↗</a>}
        </div>}

        {mode === "plan" && ws.url && ws.mode === "plan" && info.tabs?.length > 0 && <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Tab theo dõi tiến độ{info.title ? ` · ${info.title}` : ""}</div>
          <div className="flex flex-wrap gap-1.5">{info.tabs.map((t) => { const on = tabs.some((y) => y.tab === t), r = readOf(t), ok = r && !r.skip && r.groups?.length;
            return <button key={t} onClick={() => toggleTab(t)} aria-pressed={on} title={r?.error || (r ? `${LAYOUT[r.layout] || ""} · ${r.groups?.reduce((s, g) => s + g.n, 0) || 0} việc` : "")}
              className={`min-h-[44px] md:min-h-[36px] rounded-full px-3 text-[12px] font-bold ${on ? "bg-indigo-600 text-white" : ok ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200" : "bg-white text-slate-400 ring-1 ring-slate-200"}`}>{on ? "✓ " : ok ? "★ " : ""}{t}</button>; })}</div>
          {info.probe && suggested.length > 0 && !tabs.length && <div className="text-[12px] text-emerald-700">★ = máy thấy giống bảng việc: {suggested.map((r) => r.tab).join(", ")}. Bấm chọn rồi Lưu.</div>}
          {tabs.map((t) => { const r = readOf(t.tab) || {};
            return (
              <div key={t.tab} className="space-y-2 rounded-xl bg-slate-50 p-3">
                <div className="flex flex-wrap items-baseline gap-2"><b className="text-slate-800">{t.tab}</b><span className="text-[12px] text-slate-500">{r.layout ? `${LAYOUT[r.layout]} · dòng tiêu đề ${r.header_row}` : "chưa đọc — bấm Lưu để máy đọc"}{r.groups ? ` · ${r.groups.reduce((s, g) => s + g.n, 0)} việc, ${r.groups.reduce((s, g) => s + g.done, 0)} xong` : ""}</span></div>
                {(r.layout === "grid" || r.need_start || t.start) && <label className="flex flex-wrap items-center gap-2 text-[12px] font-bold text-slate-600">Ngày 01 =
                  <input type="date" value={t.start || ""} onChange={(e) => setTab(t.tab, { start: e.target.value })} className="w-44 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm outline-none focus:border-indigo-400" />
                  {r.need_start && !t.start && <span className="font-semibold text-amber-700">cần chọn — lịch đánh số ngày 01, 02…</span>}</label>}
                {r.groups?.length > 0 && <div className="space-y-1.5">{r.groups.map((g) => { const guess = Object.entries(g.cats || {}).map(([id, n]) => `${qty.find((c) => c.id === id)?.name || "?"}${Object.keys(g.cats).length > 1 ? ` (${n})` : ""}`).join(" + ");
                  return (
                    <div key={g.key} className="flex flex-wrap items-center gap-2">
                      <span className="min-w-0 flex-[1_1_160px] truncate text-[12.5px] font-bold text-slate-700" title={g.key}>{g.key} <span className="font-semibold text-slate-400">· {g.n} việc · {g.done} xong</span></span>
                      <select value={t.map?.[g.key] || ""} onChange={(e) => setTab(t.tab, { map: { ...(t.map || {}), [g.key]: e.target.value || undefined } })} className={`${input} min-w-0 flex-[2_1_240px] py-1.5 text-[12.5px]`}>
                        <option value="">{guess ? `Tự đoán theo từng ô → ${guess}` : "Tự đoán (chưa khớp chỉ tiêu nào)"}</option>
                        {qty.map((c) => <option key={c.id} value={c.id}>{chOf(c.channel).l} · {c.name}{c.approved === false ? " (chờ duyệt)" : ""}</option>)}
                        <option value="skip">— Không tính —</option>
                      </select>
                    </div>); })}</div>}
                {r.error && <div className="text-[12px] text-amber-700">{r.error}</div>}
              </div>); })}
          <div className="flex justify-end"><button disabled={busy} onClick={() => save(url, tabs)} className="flex min-h-[44px] md:min-h-[40px] items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 text-sm font-bold text-white disabled:opacity-50"><RefreshCw size={15} />Lưu cấu hình & đọc lại</button></div>
        </div>}
        <div className="text-xs text-slate-400">Việc trong Sheet hiện với nhãn 📄 trong checklist, tính vào chỉ tiêu và hiện trên link khách. Sheet kế hoạch là bản gốc: lịch AI lập trùng chỉ tiêu sẽ được thay bằng lịch trong Sheet. Sửa / xoá trên Sheet → lần đọc sau checklist đổi theo.</div>
      </div>}
    </section>
  );
}
