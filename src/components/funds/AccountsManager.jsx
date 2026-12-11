// 11/12/2026: Tài khoản & quỹ khác — sếp chốt MỌI quỹ / tiết kiệm / ngân hàng / MoMo đều sửa + xoá được.
// Quỹ không có tin báo biến động → số dư sếp nhập tay (ghi 1 mốc số dư như trước). Loại quỹ lưu ở cột bank (xem lib/bank.js FUND_TYPES).
import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Card, MoneyInput, formatVND } from "../ui.jsx";
import { ask, guardClose, markDirty } from "../ConfirmDialog.jsx";
import { FUND_TYPES, bankName, deleteAccount, nextTail, saveAccount, saveBalanceSnapshot, typeCode, typeOf } from "../../lib/bank.js";
import { num } from "./fundUtil.js";

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
const TYPE_LABEL = Object.fromEntries(FUND_TYPES);
const timeVN = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "");

function FundEditModal({ acc, isTotal, onClose, onSave }) {
  const [name, setName] = useState(acc?.name || "");
  const [type, setType] = useState(acc ? typeOf(acc) : "bank");
  const [bank, setBank] = useState(acc && typeOf(acc) === "bank" ? bankName(acc) : "");
  const [bal, setBal] = useState(acc?.balance ?? "");
  const [tried, setTried] = useState(false);
  const ok = name.trim() && (bal === "" || num(bal) >= 0);
  const save = () => { if (!ok) return setTried(true); onSave({ name: name.trim(), type, bank, balance: bal === "" ? null : num(bal) }); onClose(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <form onSubmit={(e) => { e.preventDefault(); save(); }} className="relative max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{acc ? "Sửa quỹ / tài khoản" : "Thêm quỹ / tài khoản"}</h3>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Tên</span><input id="quy-ten" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: Tiết kiệm 6 tháng, Tiền mặt, MoMo cá nhân" className={inputCls} />{tried && !name.trim() && <span className="mt-1 block text-[11px] font-bold text-rose-600">Nhập tên quỹ</span>}</label>
        {!isTotal && (
          <div>
            <span className="mb-1 block text-xs font-bold text-slate-600">Loại</span>
            <div className="grid grid-cols-4 gap-1.5">
              {FUND_TYPES.map(([k, l]) => <button type="button" key={k} onClick={() => setType(k)} aria-pressed={type === k} className={`rounded-xl px-2 py-2 text-xs font-bold ${type === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</button>)}
            </div>
          </div>
        )}
        {!isTotal && type === "bank" && <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Ngân hàng</span><input id="quy-nganhang" value={bank} onChange={(e) => setBank(e.target.value)} placeholder="VD: Techcombank, VCB" className={inputCls} /></label>}
        <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Số dư hiện tại</span><MoneyInput value={bal} onChange={setBal} placeholder="Để trống nếu chưa biết" className={inputCls} />
          <span className="mt-1 block text-[11px] text-slate-400">{isTotal ? "TPBank tự cập nhật số dư theo giao dịch; chỉ sửa khi số trên app lệch với ngân hàng." : "Quỹ này không có tin báo từ ngân hàng nên số dư nhập tay, đổi lúc nào sửa lúc đó."}</span></label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100">Huỷ</button>
          <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700">Lưu</button>
        </div>
      </form>
    </div>
  );
}

export default function AccountsManager({ total, others, accounts, onChanged, setToast }) {
  const [edit, setEdit] = useState(null); // { acc?, isTotal? } | { new: true }
  const all = [...(total ? [{ ...total, isTotal: true }] : []), ...others];
  const sumOthers = others.reduce((s, a) => s + (a.balance || 0), 0);

  const save = async (acc, isTotal, f) => {
    const at = new Date().toISOString();
    try {
      if (!acc) {
        const tail = nextTail(accounts, f.type);
        const extra = { name: f.name, bank: typeCode(f.type, f.bank), kind: "main", sort: 40 + accounts.length };
        if (f.balance != null) await saveBalanceSnapshot(tail, f.balance, at, "nhập tay", extra, null);
        else await saveAccount(tail, extra);
        setToast?.({ text: `Đã thêm "${f.name}"` });
      } else {
        const patch = { name: f.name, ...(isTotal ? {} : { bank: typeCode(f.type, f.bank) }) };
        await saveAccount(acc.tail, patch);
        if (f.balance != null && f.balance !== acc.balance) await saveBalanceSnapshot(acc.tail, f.balance, at, "sửa tay", {}, accounts.find((a) => a.tail === acc.tail) || null);
        setToast?.({ text: `Đã lưu "${f.name}"` });
      }
    } catch (e) { setToast?.({ text: "Chưa lưu được: " + e.message }); }
    onChanged();
  };
  const del = async (a) => {
    const warn = a.isTotal ? " Đây là tài khoản tổng — các giao dịch TPBank đã ghi sẽ mất (giao dịch mới vẫn tự vào lại)." : "";
    if (!(await ask(`Xoá "${a.name}" và toàn bộ giao dịch, mốc số dư của nó?${warn} Không hoàn tác được.`, { danger: true, ok: "Xoá" }))) return;
    try { await deleteAccount(a.tail); setToast?.({ text: `Đã xoá "${a.name}"` }); } catch (e) { setToast?.({ text: "Chưa xoá được: " + e.message }); }
    onChanged();
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><div className="text-sm font-extrabold text-slate-900">Tài khoản &amp; quỹ khác</div><div className="text-[11px] text-slate-400">Ngân hàng, tiết kiệm, MoMo, quỹ tự đặt · tự cộng vào Tài sản{others.length ? ` · tổng ngoài TPBank ${formatVND(sumOthers)}` : ""}</div></div>
        <button onClick={() => setEdit({ new: true })} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-100"><Plus size={13} /> Thêm quỹ / tài khoản</button>
      </div>
      <div className="mt-2 divide-y divide-slate-50">
        {all.length === 0 && <div className="py-5 text-center text-xs text-slate-400">Chưa có quỹ nào. Bấm <b>Thêm quỹ / tài khoản</b> để thêm tiết kiệm, MoMo, tiền mặt…</div>}
        {all.map((a) => (
          <div key={a.tail} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-bold text-slate-800">{a.name}{a.isTotal && <span className="ml-1.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600">Quỹ công ty</span>}</div>
              <div className="text-[11px] text-slate-400">{TYPE_LABEL[typeOf(a)]}{typeOf(a) === "bank" ? ` · ${bankName(a)} ••${a.tail}` : ""}{a.balanceAt ? ` · cập nhật ${timeVN(a.balanceAt)}` : ""}</div>
            </div>
            <div className="shrink-0 text-right text-sm font-extrabold tabular-nums text-slate-900">{a.balance != null ? formatVND(a.balance) : <span className="text-xs font-bold text-slate-400">Chưa có số dư</span>}</div>
            <button onClick={() => setEdit({ acc: a, isTotal: !!a.isTotal })} aria-label={`Sửa ${a.name}`} title="Sửa" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Pencil size={14} /></button>
            <button onClick={() => del(a)} aria-label={`Xoá ${a.name}`} title="Xoá" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {edit && <FundEditModal acc={edit.acc} isTotal={edit.isTotal} onClose={() => setEdit(null)} onSave={(f) => save(edit.acc, edit.isTotal, f)} />}
    </Card>
  );
}
