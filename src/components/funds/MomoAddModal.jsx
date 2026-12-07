// 07/12/2026: thêm quỹ MoMo (quỹ cá nhân sếp là chủ quỹ). MoMo không gửi tin biến động → nhập tên + số dư hiện tại, sau đó cập nhật bằng tay.
import { useState } from "react";
import { X } from "lucide-react";
import { MoneyInput } from "../ui.jsx";
import { num } from "./fundUtil.js";
import { markDirty, guardClose } from "../ConfirmDialog.jsx";

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

export default function MomoAddModal({ existing = [], onClose, onSave }) {
  const [name, setName] = useState("");
  const [bal, setBal] = useState("");
  const [tried, setTried] = useState(false);
  const clean = name.trim();
  const dup = !!clean && existing.some((n) => String(n || "").trim().toLowerCase() === clean.toLowerCase());
  const ok = !!clean && bal !== "" && num(bal) >= 0;
  const save = () => { if (!ok) return setTried(true); onSave({ name: clean, balance: num(bal) }); onClose(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">Thêm quỹ MoMo</h3>
          <button aria-label="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Tên quỹ</span>
            <input id="momo-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls + (tried && !clean ? " !border-rose-400 bg-rose-50/40" : "")} placeholder="VD: Tiết kiệm 2" autoFocus />
            {tried && !clean && <span className="mt-1 block text-[11px] font-semibold text-rose-600">Nhập tên quỹ</span>}
            {dup && <span className="mt-1 block text-[11px] font-semibold text-amber-600">Đã có quỹ MoMo cùng tên — kiểm tra kẻo cộng 2 lần</span>}
          </label>
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Số dư hiện tại (đồng)</span>
            <MoneyInput value={bal} onChange={setBal} className={inputCls + (tried && bal === "" ? " !border-rose-400 bg-rose-50/40" : "")} placeholder="85.329.739" />
            {tried && bal === "" && <span className="mt-1 block text-[11px] font-semibold text-rose-600">Nhập số dư (quỹ trống thì nhập 0)</span>}
          </label>
          <p className="text-[11px] leading-relaxed text-slate-400">MoMo không gửi tin biến động số dư nên sếp cập nhật số dư bằng nút <b>Cập nhật số dư</b> trên thẻ quỹ. Số dư này tự cộng vào trang Tài sản.</p>
        </div>
        <button onClick={save} aria-disabled={!ok} className={`mt-4 w-full rounded-xl bg-gradient-to-r from-fuchsia-500 to-pink-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-pink-500/30 ${ok ? "" : "opacity-50"}`}>Thêm quỹ</button>
      </div>
    </div>
  );
}
