// Khung nhúng trang quản trị của công cụ 2BKIN trong QWS (2bkin Automation, 2bkin Edit): tự đăng nhập bằng phiên QWS của chủ rồi mở iframe cùng tên miền.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ExternalLink, RotateCw } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { useData } from "../lib/store.jsx";

export default function QuanTriNhung({ goc, ten, moTa, icon: Icon, nenKhung, ghiLoi, duPhong }) {
  const { isOwner, ownerId } = useData();
  const [st, setSt] = useState({ ok: false, err: "" });
  const [nonce, setNonce] = useState(0);
  const khungRef = useRef(null);
  const [cao, setCao] = useState(0);

  // Khung vừa đúng phần còn lại của màn hình (không phải cuộn cả trang): đo vị trí khung rồi trừ phần lề dưới.
  useLayoutEffect(() => {
    const tinh = () => {
      const el = khungRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      setCao(Math.max(420, Math.round(window.innerHeight - top - 12)));
    };
    tinh();
    window.addEventListener("resize", tinh);
    return () => window.removeEventListener("resize", tinh);
  }, [st.ok, st.err, nonce]);

  useEffect(() => {
    if (!isOwner) return;
    let huy = false;
    (async () => {
      setSt({ ok: false, err: "" });
      try {
        const { data } = await supabase.auth.getSession();
        const tk = data?.session?.access_token;
        if (!tk) throw new Error("Chưa đăng nhập QWS");
        const r = await fetch(goc + "/api/quan-tri/dang-nhap-qws", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: tk, apikey: supabase.supabaseKey }),
        });
        const j = await r.json().catch(() => ({}));
        if (!j.ok) throw new Error(j.error || `Máy chủ ${ten} không trả lời`);
        if (!huy) setSt({ ok: true, err: "" });
      } catch (e) {
        // Không đăng nhập tự động được → vẫn mở trang, trang quản trị tự hiện ô đăng nhập email + mật khẩu
        if (!huy) setSt({ ok: true, err: e.message });
      }
    })();
    return () => { huy = true; };
  }, [isOwner, nonce, goc, ten]);

  if (!ownerId) return null;
  if (!isOwner) return <div className="m-4 rounded-2xl bg-white p-6 text-sm text-slate-500">Trang này chỉ chủ tài khoản dùng.</div>;

  return (
    <div className="flex flex-col gap-2 px-3 pt-3 pb-0 sm:px-5 sm:pt-4">
      <div className="flex flex-wrap items-center gap-2">
        <Icon size={20} className="text-amber-500" />
        <h1 className="text-lg font-extrabold text-slate-800">{ten}</h1>
        <span className="text-xs text-slate-500">{moTa}</span>
        <div className="ml-auto flex gap-2">
          <button onClick={() => setNonce((n) => n + 1)} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            <RotateCw size={13} /> Tải lại
          </button>
          <a href={duPhong || goc + "/quan-tri"} target="_blank" rel="noopener" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            <ExternalLink size={13} /> Mở toàn màn hình
          </a>
        </div>
      </div>
      {st.err && <p className="text-xs text-amber-700">Chưa tự đăng nhập được ({st.err}) — {ghiLoi}</p>}
      {st.ok ? (
        <iframe ref={khungRef} key={nonce} src={goc + "/quan-tri?nhung=1"} title={"Quản trị " + ten} className="w-full rounded-2xl border border-slate-200" style={{ height: cao || "70dvh", background: nenKhung }} />
      ) : (
        <div className="flex flex-1 items-center justify-center py-24"><div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-amber-500" /></div>
      )}
    </div>
  );
}
