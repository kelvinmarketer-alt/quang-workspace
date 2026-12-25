// 25/12: bộ nhớ phiên 10 phút cho số fanpage — tách khỏi Fanpage.jsx để Tổng quan (lib/reports.js) dùng chung, không gọi Facebook 2 lần.
// Nhớ cả lệnh ĐANG tải (không chỉ kết quả) → 2 nơi cùng hỏi 1 khoá chỉ gọi 1 lần. Lỗi thì không giữ.
const CACHE = new Map();
export const pageCached = (key, fn) => {
  const c = CACHE.get(key);
  if (c && Date.now() - c.at < 600000) return c.p;
  const p = fn();
  CACHE.set(key, { at: Date.now(), p });
  p.catch(() => CACHE.delete(key));
  return p;
};
export const clearPageCache = () => CACHE.clear();
// Khoá số tổng 1 page trong 1 kỳ (n = lượt làm mới)
export const pageSumKey = (id, R, n = 0) => `sum|${id}|${R.key}|${n}`;
