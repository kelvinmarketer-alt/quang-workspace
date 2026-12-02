// 02/12: lỗi từ supabase.functions.invoke — hàm máy chủ trả 4xx/5xx thì supabase-js chỉ báo chung chung
// "Edge Function returned a non-2xx status code"; câu báo thật (vd "Token hết hạn") nằm trong error.context (Response).
import { supabase } from "./supabase.js";

export async function fnErrorMessage(error) {
  if (!error) return "";
  const res = error.context;
  if (res && typeof res === "object") {
    try {
      const r = typeof res.clone === "function" ? res.clone() : res;
      if (typeof r.json === "function") {
        const j = await r.json();
        const m = j && (j.error?.message || j.error || j.message || j.msg);
        if (m) return typeof m === "string" ? m : JSON.stringify(m);
      }
    } catch { /* không phải JSON → thử đọc chữ */ }
    try {
      if (typeof res.text === "function") { const t = (await res.text()).trim(); if (t) return t.slice(0, 300); }
    } catch { /* đã đọc rồi / không đọc được */ }
  }
  return error.message || String(error);
}

// Gọi hàm máy chủ; lỗi (HTTP hoặc { error } trong dữ liệu) → ném Error với câu báo thật
export async function invokeFn(name, body) {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw new Error(await fnErrorMessage(error));
  if (data?.error) throw new Error(typeof data.error === "string" ? data.error : data.error.message || JSON.stringify(data.error));
  return data;
}
