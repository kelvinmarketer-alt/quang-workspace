// 14/12/2026: sếp tự ghi 1 khoản chi (tiền mặt, thẻ, TK khác…) để vào thống kê "Chi theo loại" của Quỹ công ty.
// Lưu vào qws_bank_tx với mã "tk:" → tính vào chi tháng nhưng KHÔNG làm đổi số dư TPBank (không phải tiền qua ngân hàng này).
import { X } from "lucide-react";
import { useState } from "react";
import { MoneyInput } from "../ui.jsx";
import { guardClose, markDirty } from "../ConfirmDialog.jsx";
import { vnToday } from "../../lib/vnTime.js";
import { inputCls, num } from "./fundUtil.js";
import { SpendCatPicker } from "./FundModals.jsx";

export default function ManualSpendModal({ cats, onManage, onClose, onSave, defaultDate }) {
  const [f, setF] = useState({ amount: "", date: defaultDate || vnToday(), note: "", cat: "" });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const ok = num(f.amount) > 0 && !!f.date;
  const save = async () => {
    if (!ok || busy) return;
    setBusy(true);
    try { await onSave({ amount: num(f.amount), date: f.date, note: f.note.trim(), cat: f.cat }); onClose(); } finally { setBusy(false); }
  };
  return (
    <div className="fixed inset-0 z-[55] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label="Ghi khoản chi" className="relative max-h-[92vh] w-full max-w-sm overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">Ghi khoản chi</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <p className="mb-3 text-[11px] text-slate-400">Tính vào chi tháng và biểu đồ theo loại. Không làm đổi số dư TPBank.</p>
        <label className="mb-3 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Số tiền *</span>
          <MoneyInput value={f.amount} onChange={(v) => set("amount", v)} autoFocus className={inputCls} placeholder="500.000" /></label>
        <label className="mb-3 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Ngày chi</span>
          <input id="tk-date" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} className={inputCls} /></label>
        <label className="mb-3 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Chi cho việc gì</span>
          <input id="tk-note" value={f.note} onChange={(e) => set("note", e.target.value)} className={inputCls} placeholder="VD: Gói ChatGPT, tiền ăn tiếp khách…" /></label>
        <div className="mb-4"><SpendCatPicker cats={cats} value={f.cat} onChange={(v) => set("cat", v)} onManage={onManage} label="Loại chi" /></div>
        <button onClick={save} disabled={!ok || busy} className="w-full rounded-xl bg-rose-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? "Đang lưu…" : "Lưu khoản chi"}</button>
      </div>
    </div>
  );
}
