import { useEffect, useState } from "react";
import { Copy, Check, Download, RefreshCw } from "lucide-react";
import { useAuth } from "../../lib/auth.jsx";
import { supabase } from "../../lib/supabase.js";
import { dayKeyOf, dm } from "../../lib/health.js";
import { btnGhost, btnPrimary, inputCls } from "./bits.jsx";

// Nối iPhone + vòng tay (24/12/2026): mã riêng nằm ở dòng qws_health k='key'; Phím tắt gửi mã này kèm số liệu lên hàm qws-health-ingest.
const newToken = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export const SHORTCUT_URL = "/health/qws-suc-khoe.shortcut";

export default function PhoneSync({ vit }) {
  const { user } = useAuth();
  const [token, setToken] = useState(null), [err, setErr] = useState(""), [copied, setCopied] = useState(false), [ask, setAsk] = useState(false), [busy, setBusy] = useState(false);
  const save = async () => {
    const t = newToken();
    const { error } = await supabase.from("qws_health").upsert([{ user_id: user.id, k: "key", data: { token: t }, updated_at: new Date().toISOString() }]);
    if (error) throw error;
    return t;
  };
  const load = async () => {
    setErr("");
    try {
      const { data, error } = await supabase.from("qws_health").select("data").eq("user_id", user.id).in("k", ["key"]);
      if (error) throw error;
      setToken(data?.[0]?.data?.token || (await save()));
    } catch { setErr("Chưa lấy được mã, kiểm tra mạng rồi thử lại."); }
  };
  useEffect(() => { if (user?.id) load(); }, [user?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = async () => {
    try { await navigator.clipboard.writeText(token); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setErr("Không sao chép được, anh bấm giữ vào ô mã để chép."); }
  };
  const renew = async () => {
    if (!ask) { setAsk(true); return; }
    setBusy(true);
    try { setToken(await save()); setAsk(false); } catch { setErr("Chưa đổi được mã, thử lại sau."); }
    setBusy(false);
  };
  const last = Math.max(0, ...Object.values(vit || {}).map((v) => v?.at || 0));
  return (
    <div className="space-y-3 text-[13px] leading-relaxed text-slate-600">
      <p className="font-semibold text-slate-900">{last ? `Lần nhận gần nhất: ${new Date(last).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ngày ${dm(dayKeyOf(last))}` : "Chưa nhận lần nào"}</p>
      <ol className="list-decimal space-y-2.5 pl-5">
        <li>Mi Fitness → Hồ sơ → dữ liệu bên thứ ba → <b>Apple Health</b>, bật hết.</li>
        <li>
          Sao chép mã riêng của anh (đừng gửi cho ai):
          <div className="mt-1 flex gap-2">
            <input readOnly aria-label="Mã riêng" value={token || ""} placeholder="Đang lấy mã…" onFocus={(e) => e.target.select()} className={inputCls + " min-w-0 flex-1 font-mono text-[12px]"} />
            <button onClick={copy} disabled={!token} className={btnPrimary + " shrink-0"}>{copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Đã chép" : "Chép"}</button>
          </div>
        </li>
        <li>
          Trên iPhone bấm nút dưới, mở file vừa tải, chọn <b>Thêm phím tắt</b> rồi dán mã.
          <div className="mt-1"><a href={SHORTCUT_URL} download="Sức khoẻ QWS.shortcut" className={btnGhost + " inline-flex items-center gap-1.5"}><Download size={15} /> Tải phím tắt</a></div>
        </li>
        <li>Cài đặt → Ứng dụng → Phím tắt → Nâng cao → bật <b>Cho phép chia sẻ lượng lớn dữ liệu</b>.</li>
        <li>Mở phím tắt <b>Sức khoẻ QWS</b> bấm chạy một lần, cho phép đọc dữ liệu.</li>
        <li>Phím tắt → Tự động hoá → + → <b>Ứng dụng</b> → chọn Mi Fitness, chỉ tích <b>Đã đóng</b> → <b>Chạy ngay</b> → Sức khoẻ QWS.</li>
      </ol>
      {token && <button onClick={renew} disabled={busy} className="inline-flex items-center gap-1 text-[12px] font-semibold text-slate-400 hover:text-slate-700"><RefreshCw size={12} /> {ask ? "Bấm lần nữa để đổi (phím tắt phải dán lại mã)" : "Đổi mã"}</button>}
      {err && <p className="font-semibold text-rose-600">{err} <button onClick={load} className="underline">Thử lại</button></p>}
    </div>
  );
}
