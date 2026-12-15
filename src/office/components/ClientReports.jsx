import { useState } from "react";
import { Trash2 } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS } from "../lib/data.jsx";
import { timeAgo } from "../lib/meta.js";
import { Sheet } from "./ui.jsx";
import Md from "./Md.jsx";
import { useLoad, must } from "../lib/useLoad.js";
import { ask } from "./dialog.jsx";
import { LoadErr, Switch, chk, input } from "./conn/shared.jsx";

// Bài báo cáo gửi khách (công bố trên link khách). Trước nằm trong Kết nối → Nâng cao → Cổng khách (cũ); từ 09/11/2026 ở Báo cáo thương hiệu → Cài đặt → bước 5
export default function ClientReports({ clientId }) {
  const [draft, setDraft] = useState(null), [openId, setOpenId] = useState(null);
  const { data: rows, error: loadErr, reload: load } = useLoad(async () => must(await supabase.from("office_client_reports").select("id,title,body,published,created_at,created_by").eq("client_id", clientId).order("created_at", { ascending: false })), { deps: [clientId] });
  const cur = rows?.find((r) => r.id === openId);
  // draft.id = sửa nháp có sẵn; lưu lỗi thì giữ nguyên chữ đã gõ
  const add = async () => {
    if (!draft?.title?.trim()) return;
    const row = { title: draft.title.trim(), body: draft.body || "" };
    const r = chk(await (draft.id ? supabase.from("office_client_reports").update(row).eq("id", draft.id) : supabase.from("office_client_reports").insert({ ...row, owner_id: ACCESS.ownerId, client_id: clientId, created_by: "sếp" })));
    if (r.error) return;
    setDraft(null); load();
  };
  // Công bố chỉ từ khung đọc (đã thấy nội dung), hỏi lại lần nữa. Gỡ xuống: 1 chạm.
  const publish = async (r) => {
    if (!(await ask(`Công bố "${r.title}" cho khách?\n\nKhách mở link báo cáo sẽ đọc được toàn bộ nội dung bạn vừa xem. Gỡ xuống lúc nào cũng được.`, { ok: "Công bố" }))) return;
    const x = chk(await supabase.from("office_client_reports").update({ published: true }).eq("id", r.id), "Đã công bố cho khách ✓");
    if (!x.error) setOpenId(null);
    load();
  };
  const unpublish = async (r) => { chk(await supabase.from("office_client_reports").update({ published: false }).eq("id", r.id), `Đã gỡ công bố "${r.title}"`); load(); };
  const oldDraft = (r) => !r.published && Date.now() - new Date(r.created_at).getTime() > 14 * 864e5;
  const row = (r) => (
        <div key={r.id} className="flex items-center gap-2 text-sm">
          <button onClick={() => setOpenId(r.id)} title="Bấm để đọc báo cáo" className="min-h-[44px] min-w-0 flex-1 text-left hover:text-indigo-600 md:min-h-[36px] sm:truncate">{/* điện thoại: tên 1 dòng đủ chữ, người viết · giờ · trạng thái xuống dòng 2 */}
            <span className="block truncate sm:inline">{r.title}</span> <span className="block truncate text-xs text-slate-400 sm:inline"><span className="hidden sm:inline">· </span>{r.created_by || "NV"} · {timeAgo(r.created_at)}<span className="sm:hidden"> · {r.published ? "Đã công bố" : "Nháp"}</span></span></button>
          <span className="hidden shrink-0 whitespace-nowrap text-xs font-bold text-slate-400 sm:inline">{r.published ? "Đã công bố" : "Nháp"}</span>
          {r.published && <Switch label={`Gỡ công bố báo cáo ${r.title}`} on onClick={() => unpublish(r)} />}
          <button onClick={async () => { if ((await ask(`Xoá báo cáo "${r.title}"?`, { danger: true, ok: "Xoá" }))) { chk(await supabase.from("office_client_reports").delete().eq("id", r.id)); load(); } }} title="Xoá" className="-m-1 grid min-h-[44px] min-w-[44px] place-items-center rounded-lg p-2 text-slate-300 hover:text-rose-600 md:min-h-[36px] md:min-w-[36px]"><Trash2 size={14} /></button>
        </div>);
  return (
    <div className="space-y-1.5 border-t border-slate-100 pt-2">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">Báo cáo gửi khách{rows ? ` · ${rows.length}` : ""}
        <button onClick={() => setDraft({ title: "", body: "" })} className="ml-auto min-h-[44px] px-1 normal-case tracking-normal text-indigo-600 md:min-h-[36px]">+ Viết</button></div>
      {loadErr && <LoadErr error={loadErr} retry={load} stale={!!rows} />}
      {draft && <div className="space-y-1.5"><input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="Tiêu đề" className={input} />
        <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={4} placeholder="Nội dung (markdown)" className={input} />
        <div className="flex justify-end gap-2"><button onClick={() => setDraft(null)} className="text-xs font-bold text-slate-500">Huỷ</button><button onClick={add} className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-bold text-white">Lưu nháp</button></div></div>}
      {/* Nháp quá 14 ngày gập vào "Nháp cũ" (rà UX 10/11/2026: 46/99 bài là nháp tồn) — không xoá, sếp tự xoá nếu muốn */}
      {(rows || []).filter((r) => !oldDraft(r)).map(row)}
      {(rows || []).some(oldDraft) && <details className="group"><summary className="flex min-h-[44px] cursor-pointer list-none items-center gap-2 text-xs font-bold text-slate-500"><span className="transition group-open:rotate-90">▸</span>Nháp cũ hơn 14 ngày · {(rows || []).filter(oldDraft).length}</summary><div className="space-y-0">{(rows || []).filter(oldDraft).map(row)}</div></details>}
      {cur && <Sheet onClose={() => setOpenId(null)}>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 pr-14 sm:p-5 sm:pr-14">
          <div className="text-base font-extrabold text-slate-800">{cur.title}</div>
          <div className="mb-3 text-xs text-slate-400">{cur.created_by || "NV"} · {timeAgo(cur.created_at)} · {cur.published ? "Đã công bố" : "Nháp, khách chưa thấy"}</div>
          {cur.body?.trim() ? <Md text={cur.body} /> : <div className="text-sm text-slate-400">Báo cáo này chưa có nội dung.</div>}
        </div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {!cur.published && <button onClick={() => { setDraft({ id: cur.id, title: cur.title, body: cur.body || "" }); setOpenId(null); }} className="min-h-[44px] rounded-xl px-3.5 text-sm font-bold text-slate-600 hover:bg-slate-100">Sửa nháp</button>}
          {cur.published ? <button onClick={() => unpublish(cur)} className="min-h-[44px] rounded-xl px-3.5 text-sm font-bold text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100">Gỡ công bố</button>
            : <button disabled={!cur.body?.trim()} onClick={() => publish(cur)} className="min-h-[44px] rounded-xl bg-indigo-600 px-3.5 text-sm font-bold text-white disabled:opacity-40">Công bố cho khách</button>}
        </div>
      </Sheet>}
    </div>
  );
}

