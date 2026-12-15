// 15/12/2026 sếp chốt bỏ Văn phòng AI, mang Thương hiệu / Tiến độ / Kết nối vào QWS: dùng CHUNG client Supabase của QWS (1 phiên đăng nhập)
export { supabase } from "../../lib/supabase.js";
export const QWS_URL = "/";

// Supabase trả tối đa 1.000 dòng / lần → đọc từng trang tới hết, trả { data, error } như Supabase
export async function pageAll(mk, max = 50) {
  const out = [];
  for (let i = 0; i < max; i++) {
    const { data, error } = await mk().range(i * 1000, i * 1000 + 999);
    if (error) return { data: out, error };
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return { data: out, error: null };
}
