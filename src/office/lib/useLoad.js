import { useCallback, useEffect, useRef, useState } from "react";

// Tải dữ liệu dùng chung: lỗi mạng KHÔNG được trông như "chưa có gì / chưa kết nối".
//   const { data, error, loading, reload } = useLoad(async () => must(await supabase.from("x").select("*")), { every: 60_000 });
// data = null tới khi tải được lần đầu; tải lại lỗi thì GIỮ dữ liệu cũ + trả error để hiện "Chưa tải được · Thử lại". reload() không bao giờ throw.
export const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// cache = tên bộ nhớ tạm: quay lại trang thấy ngay số lần trước, đồng thời tải lại ngầm. Chỉ dùng cho hàm không phụ thuộc tham số
const MEM = new Map();
export const clearLoadCache = () => MEM.clear();
export function useLoad(fn, { every, deps = [], cache } = {}) {
  const [data, setData] = useState(() => (cache ? MEM.get(cache) ?? null : null)), [error, setError] = useState(""), [loading, setLoading] = useState(true);
  const fnRef = useRef(fn), seq = useRef(0); // seq: chỉ nhận kết quả của lần gọi mới nhất
  fnRef.current = fn;
  const reload = useCallback(async () => {
    const my = ++seq.current;
    setLoading(true);
    try {
      const d = await fnRef.current();
      if (my === seq.current) { setData(d); setError(""); if (cache) MEM.set(cache, d); }
    } catch (e) {
      if (my === seq.current) setError(e?.message || String(e));
    }
    if (my === seq.current) setLoading(false);
  }, []);
  useEffect(() => {
    reload();
    const t = every ? setInterval(reload, every) : null;
    return () => { seq.current++; if (t) clearInterval(t); }; // rời trang: bỏ kết quả đang chờ
  }, [every, ...deps]);
  return { data, error, loading, reload };
}
