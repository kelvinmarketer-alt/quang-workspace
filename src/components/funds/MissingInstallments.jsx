// 22/12 (sếp duyệt): tiền đã về TPBank và đã gán job, nhưng tháng đó job chưa ghi đợt thu nào → app tự báo, có nút tạo đợt.
// Không tự tạo: tiền có thể là tiền chạy ads hộ khách hoặc trả cho tháng trước → sếp xem số rồi bấm, hoặc bấm "Bỏ qua".
import { useState } from "react";
import { Link } from "react-router-dom";
import { X } from "lucide-react";
import { Card, DateField, MoneyInput, formatShort, formatVND } from "../ui.jsx";
import { useData } from "../../lib/store.jsx";
import { jobCat, missingInstallments, receiptInstallment } from "../../lib/tpbank.js";
import { guardClose, markDirty } from "../ConfirmDialog.jsx";

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2";

export default function MissingInstallments({ book, month, jobLabel, onPick }) {
  const { projects = [], settings, setSettings, addInstallment, setToast, canEdit } = useData();
  const [form, setForm] = useState(null);
  const skip = settings?.noInstallment || {};
  const list = missingInstallments(book, projects, month).filter((x) => !skip[`${x.id}:${month}`]);
  const canW = canEdit ? canEdit("customers") : true;
  if (!canW || (!list.length && !form)) return null;

  const dismiss = (x) => setSettings?.({ noInstallment: { ...skip, [`${x.id}:${month}`]: 1 } });
  const save = () => {
    const amount = Number(form.amount) || 0;
    if (!amount) return setForm({ ...form, err: "Nhập số tiền của đợt" });
    addInstallment(form.id, receiptInstallment(amount, form.date, form.note));
    for (const t of form.autoTxs) onPick(t, jobCat(form.id)); // khoản đang tự gán → ghi hẳn vào job để lần sau không lệch
    setToast?.({ text: `Đã tạo đợt ${formatShort(amount)} cho ${jobLabel(form.id)}` });
    setForm(null);
  };

  return (
    <>
      {list.length > 0 && (
        <Card className="border-sky-200 bg-sky-50/50">
          <div className="text-sm font-extrabold text-sky-900">Tiền về chưa ghi đợt · {list.length} job</div>
          <div className="mt-1.5 divide-y divide-sky-100">
            {list.map((x) => (
              <div key={x.id} className="flex items-center gap-2 py-2">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-[13px] font-bold leading-snug text-slate-800 sm:text-xs">{jobLabel(x.id)}</div>
                  <div className="text-xs font-extrabold tabular-nums text-emerald-600">{formatVND(x.amount)}{x.debt > 0 && <span className="ml-1.5 font-semibold text-rose-600">còn nợ đợt cũ {formatShort(x.debt)}</span>}</div>
                </div>
                <button type="button" onClick={() => setForm({ id: x.id, amount: String(x.amount), date: x.date, note: "", debt: x.debt, autoTxs: x.autoTxs })} className="shrink-0 whitespace-nowrap rounded-lg bg-sky-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-sky-700">Tạo đợt</button>
                <button type="button" onClick={() => dismiss(x)} aria-label={`Bỏ qua ${jobLabel(x.id)}`} title="Không phải thu nhập: thôi nhắc tháng này" className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-white hover:text-rose-600"><X size={15} /></button>
              </div>
            ))}
          </div>
        </Card>
      )}
      {form && (
        <div className="fixed inset-0 z-[60] grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
          <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(() => setForm(null))} />
          <div role="dialog" aria-modal="true" aria-label="Tạo đợt từ tiền đã về" className="relative max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-extrabold leading-snug">{jobLabel(form.id)}</h3>
              <button type="button" aria-label="Đóng" title="Đóng" onClick={() => setForm(null)} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
            </div>
            <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Số tiền của đợt (đã nhận đủ)</span><MoneyInput value={form.amount} onChange={(v) => setForm({ ...form, amount: v, err: "" })} className={inputCls} placeholder="0" /></label>
            <div className="text-sm"><span className="mb-1 block font-semibold text-slate-600">Ngày nhận</span><DateField value={form.date} onChange={(v) => setForm({ ...form, date: v })} className={inputCls} /></div>
            <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Ghi chú</span><input value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={inputCls} /></label>
            {form.debt > 0 && <div className="rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-800">Job còn đợt cũ chưa thu {formatVND(form.debt)}. Nếu tiền này trả đợt cũ thì ghi thu ở <Link to={`/khach-hang?project=${form.id}`} className="font-bold text-indigo-600">đợt đó</Link>, đừng tạo đợt mới.</div>}
            {form.err && <div role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{form.err}</div>}
            <button type="button" onClick={save} className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white">Tạo đợt</button>
          </div>
        </div>
      )}
    </>
  );
}
