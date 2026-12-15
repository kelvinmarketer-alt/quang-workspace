import { TrendingUp, TrendingDown } from "lucide-react";

// MŨI TÊN SO KỲ TRƯỚC dùng chung mọi báo cáo: 1 kiểu hiển thị. Tăng tốt xanh, giảm xấu đỏ; lower = càng thấp càng tốt; flat = chi tiêu, màu trung tính.
// Truyền cur + prev, hoặc x = mức đổi sẵn (0,12 = +12%). abs = so số tuyệt đối (vd vị trí Google).
const nf = (n, d = 0) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: d }).format(n);
export default function Delta({ cur, prev, x, lower, flat, abs, className = "" }) {
  let d = x;
  if (x === undefined) {
    if (cur == null || prev == null || !isFinite(cur) || !isFinite(prev)) return null;
    if (!prev && !abs) return cur > 0 ? <span className={`rounded bg-indigo-50 px-1 text-xs font-bold text-indigo-600 ${className}`}>mới</span> : null;
    d = abs ? cur - prev : (cur - prev) / Math.abs(prev);
  }
  if (d == null || !isFinite(d)) return null;
  if (Math.abs(d) < (abs ? 0.05 : 0.005)) return <span className={`text-xs font-bold text-slate-400 ${className}`}>≈</span>;
  const tone = flat ? "text-slate-500" : (lower ? d < 0 : d > 0) ? "text-emerald-600" : "text-rose-600", I = d > 0 ? TrendingUp : TrendingDown;
  return <span className={`inline-flex items-center gap-0.5 text-xs font-bold ${tone} ${className}`}><I size={11} />{abs ? nf(Math.abs(d), 1) : `${nf(Math.abs(d) * 100)}%`}</span>;
}
