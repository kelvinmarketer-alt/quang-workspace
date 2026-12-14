// 12/12/2026: nối SePay ngay trong app (sếp: "bạn làm cho tôi đi") — máy chủ qws-sepay tự tạo khoá, ở đây hiện URL + khoá để sếp dán vào SePay.
// Không cần tạo secret tay trên Supabase. Chỉ chủ workspace lấy được khoá.
import { useState } from "react";
import { Copy, Link2, Loader2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { fnErrorMessage } from "../../lib/fnError.js";

function CopyRow({ label, value, secret, onCopied }) {
  const [show, setShow] = useState(!secret);
  const copy = async () => { try { await navigator.clipboard.writeText(value); onCopied?.(`Đã chép ${label.toLowerCase()}`); } catch { setShow(true); onCopied?.("Máy không cho chép tự động — bôi đen để chép"); } };
  return (
    <div>
      <div className="text-[10px] font-bold uppercase text-amber-900">{label}</div>
      <div className="mt-0.5 flex items-center gap-1.5">
        <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-white px-2 py-1.5 text-[11.5px] text-slate-800">{show ? value : "•".repeat(24)}</code>
        {secret && <button type="button" onClick={() => setShow((v) => !v)} className="shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-white">{show ? "Ẩn" : "Hiện"}</button>}
        <button type="button" onClick={copy} aria-label={`Chép ${label}`} className="flex shrink-0 items-center gap-1 rounded-lg bg-amber-600 px-2 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700"><Copy size={12} /> Chép</button>
      </div>
    </div>
  );
}

export default function SePayConnect({ setToast, hasTx = false }) {
  const [st, setSt] = useState({ busy: false, info: null, err: "" });
  const [open, setOpen] = useState(!hasTx);
  const get = async () => {
    setSt({ busy: true, info: null, err: "" });
    const { data, error } = await supabase.functions.invoke("qws-sepay", { body: { mode: "key" } });
    if (error || !data?.key) { setSt({ busy: false, info: null, err: error ? await fnErrorMessage(error) : data?.error || "Không lấy được khoá" }); return; }
    setSt({ busy: false, info: data, err: "" });
  };
  const toast = (text) => setToast?.({ text });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-3 text-[11px] font-bold text-indigo-600 hover:underline">+ Nối thêm tài khoản SePay (BIDV, MB, Vietinbank, TPBank khác…)</button>;
  return (
    <div className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
      <div>{hasTx ? "Nối thêm tài khoản: gắn tài khoản đó vào webhook SePay, giao dịch tự về đây và tự hiện thành 1 tài khoản mới." : "Chưa nhận giao dịch nào từ SePay. Nối 1 lần là tiền vào / ra của các tài khoản ngân hàng tự ghi ở đây."}</div>
      {!st.info && (
        <button type="button" onClick={get} disabled={st.busy} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-amber-700 disabled:opacity-60">
          {st.busy ? <Loader2 size={13} className="animate-spin" /> : <Link2 size={13} />} Lấy thông tin nối SePay
        </button>
      )}
      {st.err && <div role="alert" className="mt-2 text-rose-700">Chưa lấy được: {st.err}</div>}
      {st.info && (
        <div className="mt-2 space-y-2">
          <CopyRow label="Gọi đến URL" value={st.info.url} onCopied={toast} />
          <CopyRow label="API Key" value={st.info.key} secret onCopied={toast} />
          <ol className="list-decimal space-y-0.5 pl-4 text-[11.5px] leading-snug">
            <li>Mở my.sepay.vn → <b>Tích hợp WebHooks</b> → <b>Thêm webhooks</b>.</li>
            <li>Bắt sự kiện: chọn <b>cả tiền vào và tiền ra</b>. Tài khoản: tick <b>mọi tài khoản muốn theo dõi</b> (TPBank, BIDV, MB, Vietinbank…). Đã có webhook rồi thì chỉ cần mở nó ra, tick thêm tài khoản.</li>
            <li>Bỏ qua nếu nội dung không có code thanh toán: chọn <b>Không</b>.</li>
            <li>Dán <b>Gọi đến URL</b>. Kiểu chứng thực: <b>API Key</b>, dán <b>API Key</b> ở trên. Lưu.</li>
          </ol>
          <div className="text-[11px] text-amber-800">Giao dịch trước lúc nối: mở giao dịch đó trong SePay, nếu có nút gửi lại webhook thì bấm để app nhận bù.</div>
        </div>
      )}
    </div>
  );
}
