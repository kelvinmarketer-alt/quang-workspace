// 11/12/2026: Tài khoản & quỹ khác — sếp chốt MỌI quỹ / tiết kiệm / ngân hàng / MoMo đều sửa + xoá được.
// Quỹ không có tin báo biến động → số dư sếp nhập tay (ghi 1 mốc số dư như trước). Loại quỹ lưu ở cột bank (xem lib/bank.js FUND_TYPES).
import { useState } from "react";
import { ChevronDown, Landmark, Pencil, Plus, Trash2, X } from "lucide-react";
import { Card, MoneyInput, formatVND } from "../ui.jsx";
import { gioNgay } from "../../lib/format.js";
import { ask, guardClose, markDirty } from "../ConfirmDialog.jsx";
import { FUND_TYPES, bankName, bankTail, deleteAccount, nextTail, saveAccount, saveBalanceSnapshot, typeCode, typeOf } from "../../lib/bank.js";
import { num } from "./fundUtil.js";

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
const TYPE_LABEL = Object.fromEntries(FUND_TYPES);
const timeVN = (iso) => (iso ? gioNgay(iso) : "");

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
      <form role="dialog" aria-modal="true" aria-label={acc ? "Sửa quỹ / tài khoản" : "Thêm quỹ / tài khoản"} onSubmit={(e) => { e.preventDefault(); save(); }} className="relative max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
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

// 14/12: ngân hàng nối SePay — mã khớp với hàm qws-sepay (bankCode) để tài khoản tạo trước ở đây = tài khoản giao dịch về sau
export const SEPAY_BANKS = [["TPB", "TPBank"], ["BIDV", "BIDV"], ["MB", "MB"], ["CTG", "VietinBank"], ["TCB", "Techcombank"], ["VCB", "Vietcombank"], ["ACB", "ACB"], ["VPB", "VPBank"]];
// Đuôi tài khoản: 4 số cuối; trùng đuôi với tài khoản của ngân hàng khác → "<NH><4 số>" (cùng luật hàm qws-sepay)
export function sepayTail(accounts, bank, last4) {
  const same = (accounts || []).find((a) => a.tail === last4);
  return same && same.bank && same.bank !== bank ? `${bank.replace(/[^A-Za-z0-9]/g, "").slice(0, 6)}${last4}` : last4;
}

function SePayAddModal({ onClose, onSave }) {
  const [bank, setBank] = useState("BIDV");
  const [last4, setLast4] = useState("");
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const okTail = /^\d{4}$/.test(last4);
  const save = () => { if (!okTail || !name.trim()) return setTried(true); onSave({ bank, last4, name: name.trim() }); onClose(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <form role="dialog" aria-modal="true" aria-label="Thêm tài khoản SePay" onSubmit={(e) => { e.preventDefault(); save(); }} className="relative max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-extrabold">Thêm tài khoản SePay</h3>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div>
          <span className="mb-1 block text-xs font-bold text-slate-600">Ngân hàng</span>
          <div className="flex flex-wrap gap-1.5">
            {SEPAY_BANKS.map(([k, l]) => <button type="button" key={k} onClick={() => setBank(k)} aria-pressed={bank === k} className={`rounded-xl px-3 py-1.5 text-xs font-bold ${bank === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>{l}</button>)}
          </div>
        </div>
        <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">4 số cuối số tài khoản *</span>
          <input id="sepay-last4" inputMode="numeric" maxLength={4} autoFocus value={last4} onChange={(e) => setLast4(e.target.value.replace(/\D/g, ""))} placeholder="VD: 4158" className={`${inputCls}${tried && !okTail ? " !border-rose-400" : ""}`} />
          <span className="mt-1 block text-[11px] text-slate-400">Số cuối của số tài khoản SePay đang theo dõi (xem ở my.sepay.vn → Tài khoản ngân hàng).</span></label>
        <label className="block"><span className="mb-1 block text-xs font-bold text-slate-600">Tên / mục đích *</span>
          <input id="sepay-ten" value={name} onChange={(e) => setName(e.target.value)} placeholder="VD: BIDV · Tiền vào extension" className={`${inputCls}${tried && !name.trim() ? " !border-rose-400" : ""}`} /></label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100">Huỷ</button>
          <button type="submit" className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white hover:bg-indigo-700">Lưu</button>
        </div>
      </form>
    </div>
  );
}

function SePayGuide() {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-left font-bold text-slate-700"><span className="inline-flex items-center gap-1.5"><Landmark size={13} /> Cách thêm 1 tài khoản ngân hàng mới</span><ChevronDown size={14} className={open ? "rotate-180" : ""} /></button>
      {open && (
        <ol className="mt-2 list-decimal space-y-1.5 pl-4 leading-snug">
          <li>Ở SePay (my.sepay.vn) thêm tài khoản ngân hàng đó vào SePay trước, nếu chưa có.</li>
          <li>Vào <b>Tích hợp WebHooks</b>, mở webhook của QWS, tick thêm tài khoản mới, kiểm vẫn chọn cả <b>tiền vào và tiền ra</b>, rồi <b>Lưu</b>. URL và khoá giữ nguyên.</li>
          <li>Ở đây bấm <b>Thêm tài khoản SePay</b>: chọn ngân hàng, nhập 4 số cuối, đặt tên mục đích (VD "MB · SOYAM"). Làm bước này trước hoặc sau đều được; đặt trước thì tên đúng ngay từ giao dịch đầu.</li>
          <li>Có giao dịch đầu tiên là tài khoản tự có số dư, thu chi và biểu đồ. Chuyển giữa các tài khoản của mình tự nhận là "Nội bộ".</li>
          <li>Đổi tên, xoá: dùng nút bút chì / thùng rác bên cạnh tài khoản. Muốn thêm TPBank thứ hai hay Vietinbank cũng làm đúng các bước trên.</li>
        </ol>
      )}
    </div>
  );
}

export default function AccountsManager({ total, others, accounts, onChanged, setToast, collapsible = false, extra = null }) {
  const [open, setOpen] = useState(!collapsible); // trang Thu chi: gập lại 1 dòng cho gọn
  const [edit, setEdit] = useState(null); // { acc?, isTotal? } | { new: true }
  const [addBank, setAddBank] = useState(false);
  const addSepay = async ({ bank, last4, name }) => {
    try {
      const tail = sepayTail(accounts, bank, last4);
      const exists = (accounts || []).some((a) => a.tail === tail);
      await saveAccount(tail, exists ? { name } : { name, bank, kind: "main", sort: 10 + (accounts || []).length });
      setToast?.({ text: exists ? `Đã đổi tên tài khoản ••${last4}` : `Đã thêm "${name}" — gắn tài khoản này vào webhook SePay để giao dịch về` });
    } catch (e) { setToast?.({ text: "Chưa lưu được: " + e.message }); }
    onChanged();
  };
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

  const head = (
    <div className="min-w-0"><div className="text-sm font-extrabold text-slate-900">Tài khoản &amp; quỹ khác</div><div className="text-[11px] text-slate-400">{others.length ? `Ngoài TPBank ${formatVND(sumOthers)}` : "Ngân hàng, tiết kiệm, MoMo"}</div></div>
  );

  if (!open) return (
    <Card>
      <button type="button" onClick={() => setOpen(true)} aria-expanded={false} className="flex w-full items-center justify-between gap-2 text-left">{head}<ChevronDown size={16} className="shrink-0 text-slate-400" /></button>
    </Card>
  );

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        {collapsible ? <button type="button" onClick={() => setOpen(false)} aria-expanded className="flex items-center gap-2 text-left">{head}<ChevronDown size={16} className="shrink-0 rotate-180 text-slate-400" /></button> : head}
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setAddBank(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-indigo-700"><Plus size={13} /> Thêm tài khoản SePay</button>
          <button onClick={() => setEdit({ new: true })} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-100"><Plus size={13} /> Thêm quỹ / tài khoản</button>
        </div>
      </div>
      <SePayGuide />
      {extra}
      <div className="mt-2 divide-y divide-slate-50">
        {all.length === 0 && <div className="py-5 text-center text-xs text-slate-400">Chưa có quỹ nào. Bấm <b>Thêm quỹ / tài khoản</b> để thêm tiết kiệm, MoMo, tiền mặt…</div>}
        {all.map((a) => (
          <div key={a.tail} className="flex items-center gap-3 py-2.5">
            <div className="min-w-0 flex-1">
              <div className="break-words text-sm font-bold leading-snug text-slate-800">{a.name}{a.isTotal && <span className="ml-1.5 rounded-full bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-600">Quỹ công ty</span>}</div>
              <div className="text-[11px] text-slate-400">{TYPE_LABEL[typeOf(a)]}{typeOf(a) === "bank" ? ` · ${bankTail(a)}` : ""}{a.balanceAt ? ` · cập nhật ${timeVN(a.balanceAt)}` : ""}</div>
            </div>
            <div className="shrink-0 text-right text-sm font-extrabold tabular-nums text-slate-900">{a.balance != null ? formatVND(a.balance) : <span className="text-xs font-bold text-slate-400">Chưa có số dư</span>}</div>
            <button onClick={() => setEdit({ acc: a, isTotal: !!a.isTotal })} aria-label={`Sửa ${a.name}`} title="Sửa" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Pencil size={14} /></button>
            <button onClick={() => del(a)} aria-label={`Xoá ${a.name}`} title="Xoá" className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
          </div>
        ))}
      </div>
      {addBank && <SePayAddModal onClose={() => setAddBank(false)} onSave={addSepay} />}
      {edit && <FundEditModal acc={edit.acc} isTotal={edit.isTotal} onClose={() => setEdit(null)} onSave={(f) => save(edit.acc, edit.isTotal, f)} />}
    </Card>
  );
}
