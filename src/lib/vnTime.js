// Ngày / tháng theo GIỜ VIỆT NAM (UTC+7, không đổi giờ mùa hè).
// Thay cho new Date().toISOString().slice(0, 10) — cách đó lấy ngày UTC nên trước 7h sáng VN vẫn ra NGÀY HÔM QUA.
const VN_OFFSET = 7 * 3600e3;

// 'YYYY-MM-DD' của thời điểm `at` (mặc định bây giờ) theo giờ VN
export const vnToday = (at = Date.now()) => new Date(new Date(at).getTime() + VN_OFFSET).toISOString().slice(0, 10);
// 'YYYY-MM' theo giờ VN
export const vnMonth = (at = Date.now()) => vnToday(at).slice(0, 7);
// Ngày VN cách hôm nay n ngày (n âm = lùi lại) — 'YYYY-MM-DD'
export const vnDaysAgo = (n, at = Date.now()) => vnToday(new Date(at).getTime() - n * 86400e3);
