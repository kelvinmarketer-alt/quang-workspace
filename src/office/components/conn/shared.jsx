import { useEffect, useState } from "react";
import { humanErr } from "../../lib/human.js";
import { ask, toast } from "../dialog.jsx";

// Phần dùng chung của trang Kết nối (tách khỏi Connections.jsx 1.182 dòng, đợt 3 rà giao diện 09/11/2026)
// Ghi dữ liệu lỗi → báo ngay (trước đây công tắc lỗi im lặng, giao diện lặng lẽ quay về trạng thái cũ); okMsg = báo khi thành công
export const chk = (r, okMsg) => { if (r?.error) toast(`Không lưu được: ${r.error.message}`, "err"); else if (okMsg) toast(okMsg); return r; };
// Lỗi tải ≠ chưa kết nối: hiện rõ + Thử lại. stale = đang hiện dữ liệu lần tải trước
export function LoadErr({ error, retry, stale }) {
  return <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Chưa tải được: {humanErr(error)}{stale ? " · đang hiện dữ liệu lần tải trước" : ""} <button onClick={() => retry()} className="ml-1 py-1 font-bold underline">Thử lại</button></div>;
}
// Bật / tắt hết 1 thương hiệu = đổi hàng loạt → hỏi lại, nói rõ hậu quả
export async function bulkSet(brand, list, on, what, effect, onSet) {
  if (!list.length) return toast(`${brand}: ${on ? "đã bật hết rồi" : "không có mục nào đang bật"}`);
  if (await ask(`${on ? "Bật" : "Tắt"} ${list.length} ${what} của "${brand}"?\n\n${effect}`, { ok: on ? "Bật hết" : "Tắt hết" })) return onSet(list, on);
}
export const doneMsg = (list, on, what) => `${on ? "Đã bật" : "Đã tắt"} ${list.length === 1 ? list[0].name : `${list.length} ${what}`}`;
// Ô dán khoá: che mặc định, bấm Hiện mới thấy. rows = ô nhiều dòng (JSON): textarea không có type=password nên che bằng CSS
export const MASK_OK = typeof CSS !== "undefined" && CSS.supports?.("-webkit-text-security", "disc");
export function SecretInput({ value, onChange, placeholder, rows, className = "" }) {
  const [show, setShow] = useState(false);
  useEffect(() => { if (!value) setShow(false); }, [value]); // lưu xong ô trống → che lại
  const cls = `${input} pr-14 font-mono ${className}`;
  return (
    <div className="relative">
      {rows ? <textarea value={value} onChange={onChange} rows={rows} placeholder={placeholder} autoComplete="off" spellCheck={false} style={show ? undefined : { WebkitTextSecurity: "disc" }} className={`${cls} ${!show && !MASK_OK ? "blur-sm focus:blur-none" : ""}`} />
        : <input type={show ? "text" : "password"} value={value} onChange={onChange} placeholder={placeholder} autoComplete="new-password" spellCheck={false} className={cls} />}
      <button type="button" onClick={() => setShow(!show)} className="absolute right-1.5 top-1 min-h-8 rounded-lg px-2 text-xs before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-[''] font-bold text-slate-500 hover:bg-slate-100">{show ? "Ẩn" : "Hiện"}</button>
    </div>
  );
}

// Trang "Kết nối" (chỉ chủ): bật/tắt nghe từng nhóm Zalo (danh sách do bộ nghe trên máy Windows tự quét 5 phút/lần)
// + thêm page Pancake (mỗi page 1 token) ngay trên web, không phải mở file .env.
export { foldVi as norm } from "../../lib/text.js"; // bỏ dấu dùng chung
// Gom nhóm theo thương hiệu: danh sách + từ khoá lấy từ Kho thương hiệu (lib/brands.js) — thêm dự án mới ở Kiến thức → Kho thương hiệu
export const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";

export function Switch({ on, onClick, disabled, label }) {
  return (
    <button onClick={onClick} disabled={disabled} role="switch" aria-checked={on} aria-label={label} title={label}
      className={`relative h-6 w-11 shrink-0 rounded-full transition after:absolute after:-inset-3 after:content-[''] ${on ? "bg-emerald-500" : "bg-slate-300"} disabled:opacity-40`}>
      <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

