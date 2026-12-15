// Popup xác nhận / nhập chữ / thông báo nhỏ theo giao diện app — thay alert / confirm / prompt của trình duyệt (sếp cấm hộp thoại trình duyệt).
//   if (!(await ask("Xoá việc này?", { danger: true, ok: "Xoá" }))) return;
//   const name = await ask("Tên mới", { input: "giá trị cũ" });   // trả chuỗi, bấm Huỷ = null
//   toast("Đã lưu ✓") · toast("Lỗi: …", "err")
import { useEffect, useRef, useState } from "react";

let setDlg = null, setToasts = null, tid = 0;
const waiting = [];

let showing = false; // đang có popup → popup mới xếp hàng chờ (không thay mất popup trước làm lời gọi trước treo)
export function ask(message, opts = {}) {
  return new Promise((resolve) => {
    const d = { message, ...opts, resolve };
    if (setDlg && !showing) { showing = true; setDlg(d); } else waiting.push(d);
  });
}
export function toast(message, kind = "ok") {
  if (!setToasts) return;
  const id = ++tid;
  setToasts((l) => [...l.slice(-3), { id, message: String(message), kind }]);
  setTimeout(() => setToasts((l) => l.filter((x) => x.id !== id)), kind === "err" ? 6000 : 3500);
}
export const toastErr = (e) => toast(`Lỗi: ${e?.message || e}`, "err");

export function DialogHost() {
  const [d, setD] = useState(null);
  const [list, setList] = useState([]);
  const [val, setVal] = useState("");
  const inp = useRef(null), okBtn = useRef(null);
  useEffect(() => { setDlg = setD; setToasts = setList; if (waiting.length) { showing = true; setD(waiting.shift()); } return () => { setDlg = null; setToasts = null; }; }, []);
  useEffect(() => {
    if (!d) return;
    setVal(typeof d.input === "string" ? d.input : "");
    setTimeout(() => (d.input !== undefined ? inp.current?.select() : okBtn.current?.focus()), 30);
    // Esc chỉ đóng popup xác nhận (bắt ở pha capture + chặn lan) — không đóng luôn popup việc nằm dưới
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); close(false); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [d]);
  const close = (ok) => {
    if (!d) return;
    d.resolve(d.input !== undefined ? (ok ? val : null) : ok);
    const next = waiting.shift() || null;
    showing = !!next;
    setD(next);
  };
  return (
    <>
      {d && (
        <div className="fixed inset-0 z-[200] flex items-end justify-center bg-slate-900/40 p-3 backdrop-blur-[2px] sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
          <div role="dialog" aria-modal="true" aria-labelledby="app-dlg-msg" className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]">
            {d.title && <div className="mb-1 text-base font-extrabold text-slate-900">{d.title}</div>}
            <div id="app-dlg-msg" className="max-h-[56dvh] overflow-y-auto whitespace-pre-line text-[14px] leading-relaxed text-slate-700">{d.message}</div>
            {d.input !== undefined && (
              <input ref={inp} value={val} onChange={(e) => setVal(e.target.value)} onKeyDown={(e) => e.key === "Enter" && close(true)} placeholder={d.placeholder || ""}
                className="mt-3 min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400" />
            )}
            <div className="mt-4 flex justify-end gap-2">
              {!d.alert && <button onClick={() => close(false)} className="min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold text-slate-600 hover:bg-slate-100">{d.cancel || "Huỷ"}</button>}
              <button ref={okBtn} onClick={() => close(true)} className={`min-h-[44px] rounded-xl px-4 py-2 text-sm font-bold text-white ${d.danger ? "bg-rose-600 hover:bg-rose-700" : "bg-indigo-600 hover:bg-indigo-700"}`}>{d.ok || (d.alert ? "Đã hiểu" : "Đồng ý")}</button>
            </div>
          </div>
        </div>
      )}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[210] flex flex-col items-center gap-2 px-3 md:bottom-6">
        {list.map((t) => (
          <div key={t.id} className={`pointer-events-auto max-w-md rounded-2xl px-4 py-2.5 text-sm font-semibold shadow-xl ${t.kind === "err" ? "bg-rose-600 text-white" : "bg-slate-900 text-white"}`}>{t.message}</div>
        ))}
      </div>
    </>
  );
}
