import { useRef, useState } from "react";
import { Paperclip, X, FileText, Loader2 } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useAuth } from "../lib/auth.jsx";
import { ACCESS } from "../lib/data.jsx";

// Tệp đính kèm khi giao việc / nhắn tin: tải lên kho riêng (office-files/<owner>/inbox/…) ngay khi chọn,
// rồi gắn vào nội dung dạng markdown office-file:// để web hiển thị và nhân viên tải về đọc.
const MAX = 50 * 1024 * 1024;
const slug = (s) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").replace(/[^A-Za-z0-9._-]+/g, "-").slice(-60);
const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)}MB` : `${Math.max(1, Math.round(n / 1024))}KB`);

export function useAttachments() {
  const { user } = useAuth();
  const [items, setItems] = useState([]); // {id,name,size,type,path,status,err,preview}

  const add = (files) => {
    for (const f of files) {
      const id = Math.random().toString(36).slice(2);
      if (f.size > MAX) { setItems((x) => [...x, { id, name: f.name, size: f.size, status: "err", err: "quá 50MB" }]); continue; }
      const name = f.name || `anh-dan-${Date.now()}.png`;
      const preview = f.type?.startsWith("image/") ? URL.createObjectURL(f) : null;
      setItems((x) => [...x, { id, name, size: f.size, type: f.type, status: "up", preview }]);
      const path = ACCESS.role === "member" ? `${ACCESS.ownerId}/m-${user.id}/${Date.now()}-${slug(name)}` : `${user.id}/inbox/${Date.now()}-${slug(name)}`;
      supabase.storage.from("office-files").upload(path, f, { contentType: f.type || "application/octet-stream" }).then(({ error }) =>
        setItems((x) => x.map((i) => (i.id === id ? (error ? { ...i, status: "err", err: error.message } : { ...i, status: "ok", path }) : i))));
    }
  };
  const remove = (id) => {
    setItems((x) => {
      const it = x.find((i) => i.id === id);
      if (it?.path) supabase.storage.from("office-files").remove([it.path]);
      if (it?.preview) URL.revokeObjectURL(it.preview); // giải phóng bộ nhớ ảnh xem trước
      return x.filter((i) => i.id !== id);
    });
  };
  const clear = () => setItems((x) => { x.forEach((i) => i.preview && URL.revokeObjectURL(i.preview)); return []; });
  // Bỏ file chưa gửi (đổi sang việc khác, đóng popup): xoá luôn bản đã tải lên kho. clear() thì giữ, vì file đã gắn vào tin / phản hồi.
  const now = useRef(items); now.current = items;
  const discard = () => {
    if (!now.current.length) return;
    const paths = now.current.filter((i) => i.path).map((i) => i.path);
    if (paths.length) supabase.storage.from("office-files").remove(paths);
    clear();
  };
  const uploading = items.some((i) => i.status === "up");
  const markdown = () => {
    const ok = items.filter((i) => i.status === "ok");
    if (!ok.length) return "";
    return "\n\n**Tệp đính kèm:**\n" + ok.map((i) => `- ${i.type?.startsWith("image/") ? "!" : ""}[${i.name}](office-file://${i.path})`).join("\n");
  };
  // Gắn vào ô nhập: dán ảnh (Ctrl/Cmd+V) và kéo thả file
  const bind = {
    onPaste: (e) => { const fs = [...(e.clipboardData?.files || [])]; if (fs.length) { e.preventDefault(); add(fs); } },
    onDrop: (e) => { const fs = [...(e.dataTransfer?.files || [])]; if (fs.length) { e.preventDefault(); add(fs); } },
    onDragOver: (e) => e.preventDefault(),
  };
  return { items, add, remove, clear, discard, uploading, markdown, bind };
}

export function AttachButton({ att, compact }) {
  const ref = useRef(null);
  return (
    <>
      <input ref={ref} type="file" multiple hidden onChange={(e) => { att.add([...e.target.files]); e.target.value = ""; }} />
      <button type="button" onClick={() => ref.current?.click()} title="Đính kèm file (hoặc kéo thả / dán ảnh vào ô nhập)"
        className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-600 hover:border-indigo-300 hover:text-indigo-600 ${compact ? "min-w-[44px] p-3" : "px-2.5 py-2"}`}>
        <Paperclip size={16} />{!compact && "Đính kèm"}
      </button>
    </>
  );
}

export function AttachList({ att }) {
  if (!att.items.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {att.items.map((i) => (
        <div key={i.id} className={`flex max-w-[220px] items-center gap-2 rounded-xl border px-2 py-1.5 text-xs ${i.status === "err" ? "border-rose-200 bg-rose-50 text-rose-700" : "border-slate-200 bg-white text-slate-600"}`}>
          {i.preview ? <img src={i.preview} alt="" className="h-8 w-8 rounded-lg object-cover" /> : <FileText size={16} className="shrink-0 text-slate-400" />}
          <div className="min-w-0">
            <div className="truncate font-semibold">{i.name}</div>
            <div className="text-xs text-slate-400">{i.status === "up" ? "Đang tải lên…" : i.status === "err" ? `Lỗi: ${i.err}` : fmtSize(i.size)}</div>
          </div>
          {i.status === "up" ? <Loader2 size={14} className="shrink-0 animate-spin text-indigo-500" />
            : <button type="button" onClick={() => att.remove(i.id)} className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"><X size={14} /></button>}
        </div>
      ))}
    </div>
  );
}
