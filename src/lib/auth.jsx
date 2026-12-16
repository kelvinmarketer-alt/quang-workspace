import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "./supabase.js";

const AuthCtx = createContext(null);

// Xoá mọi bản nhớ dữ liệu trên máy (khoá cache của store.jsx + bản sửa chờ lưu + cache báo cáo trong phiên + 02/12: số liệu quảng cáo qws_ads_*)
function clearLocalData() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith("qws-cache:") || k.startsWith("qws-report-") || k.startsWith("qws-swr:") || k.startsWith("qws_ads_") || k.startsWith("qws_bank_snap_") || k === "quang-workspace-v4" || k === "quang-workspace-pending") localStorage.removeItem(k);
    sessionStorage.clear();
  } catch { /* chế độ riêng tư */ }
}

// 04/12 (đo 4G yếu): phiên quá 1 giờ thì supabase phải gia hạn qua mạng xong getSession mới trả → mở app chỉ thấy vòng xoay
// thêm 0,6–3 giây. Có phiên lưu trên máy → vẽ app NGAY bằng phiên đó; gia hạn chạy ngầm (mọi truy vấn dữ liệu vẫn tự chờ
// supabase gia hạn xong mới gửi, nên không lộ gì thêm). Gia hạn thất bại (đã đăng xuất nơi khác) → onAuthStateChange trả null → về màn đăng nhập.
function storedSession() {
  try {
    const key = supabase.auth.storageKey || "sb-dbfffwtnxhytcoczhxhf-auth-token";
    const s = JSON.parse(localStorage.getItem(key) || "null");
    return s?.user?.id && s.refresh_token ? s : undefined;
  } catch { return undefined; }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(storedSession); // undefined = đang tải

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const api = {
    session,
    user: session?.user || null,
    loading: session === undefined,
    signIn: (email, password) => supabase.auth.signInWithPassword({ email, password }),
    signUp: (email, password) => supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } }), // link xác nhận email quay về đúng app (cần có trong Redirect URLs của Supabase)
    changePassword: (password) => supabase.auth.updateUser({ password }),
    // Đăng xuất = xoá luôn bản nhớ dữ liệu trên máy (máy dùng chung không còn số của người trước)
    signOut: async () => { const r = await supabase.auth.signOut(); clearLocalData(); return r; },
  };
  return <AuthCtx.Provider value={api}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
