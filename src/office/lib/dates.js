// NGÀY THEO GIỜ VIỆT NAM + KỲ XEM DÙNG CHUNG mọi trang (báo cáo thương hiệu, link khách, chi phí, đánh giá AI, bảng việc)
export const todayVN = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);
export const vnDay = (n = 0) => new Date(Date.now() + 7 * 3600_000 - n * 86400_000).toISOString().slice(0, 10); // ngày VN cách hôm nay n ngày
export const vnDate = (iso) => new Date(new Date(iso).getTime() + 7 * 3600_000).toISOString().slice(0, 10); // mốc thời gian → ngày VN
export const vnStart = (d) => new Date(Date.parse(`${d}T00:00:00+07:00`)).toISOString(); // 0h ngày VN → ISO (lọc created_at)
export const addD = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
export const monthAdd = (ms, n) => { const d = new Date(`${ms}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export const nDays = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400_000) + 1;
export const dmy = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "");

// Bộ kỳ chuẩn (sếp chốt: mọi báo cáo đều có Hôm nay · Hôm qua · Tháng này · Tháng trước · Tự chọn)
export const PRESETS = [["today", "Hôm nay"], ["yesterday", "Hôm qua"], ["7", "7 ngày"], ["28", "28 ngày"], ["90", "90 ngày"], ["this_month", "Tháng này"], ["last_month", "Tháng trước"], ["custom", "Tự chọn"]];

// Kỳ xem: 7 / 28 / 90 ngày · tháng này (so cùng số ngày đầu tháng trước) · tháng trước (so tháng trước nữa) · tự chọn (so kỳ liền trước cùng độ dài)
export function rangeOf(per) {
  const today = todayVN(), ms = today.slice(0, 8) + "01";
  let from, to, prevFrom, prevTo, dkey, label;
  if (per.key === "today") { from = to = today; prevFrom = prevTo = addD(today, -1); dkey = "today"; label = "Hôm nay"; }
  else if (per.key === "yesterday") { from = to = addD(today, -1); prevFrom = prevTo = addD(today, -2); dkey = "yesterday"; label = "Hôm qua"; }
  else if (per.key === "this_month") { from = ms; to = today; prevFrom = monthAdd(ms, -1); prevTo = addD(prevFrom, nDays(from, to) - 1); if (prevTo >= ms) prevTo = addD(ms, -1); dkey = "this_month"; /* ngày 29–31: kỳ so sánh không tràn sang tháng này */ label = "Tháng này"; }
  else if (per.key === "last_month") { from = monthAdd(ms, -1); to = addD(ms, -1); prevFrom = monthAdd(ms, -2); prevTo = addD(from, -1); dkey = "last_month"; label = "Tháng trước"; }
  else if (per.key === "custom" && per.from && per.to && per.from <= per.to) { from = per.from; to = per.to; const n = nDays(from, to); prevTo = addD(from, -1); prevFrom = addD(from, -n); dkey = n === 1 && from === today ? "today" : n === 1 && from === addD(today, -1) ? "yesterday" : n <= 7 ? "7" : n <= 28 ? "28" : "90"; label = "Tự chọn"; }
  else { const n = +per.key || 28; from = addD(today, -(n - 1)); to = today; prevTo = addD(from, -1); prevFrom = addD(from, -n); dkey = String(n); label = `${n} ngày`; }
  return { from, to, prevFrom, prevTo, dkey, label, len: nDays(from, to), approx: per.key === "custom" && !(nDays(from, to) === 1 && (from === today || from === addD(today, -1))) };
}

// NGUỒN TRỄ SỐ (Google tìm kiếm, GA4, Google Ads, YouTube, Google Maps): kỳ hiện tại có ngày chưa có số mà kỳ trước đủ ngày → so sánh lệch.
// Cắt CẢ 2 kỳ về ngày cuối có số, kỳ trước giữ cùng số ngày. maxLag: trễ hơn mức này coi là nguồn đã dừng (số 0 là thật) → giữ nguyên kỳ.
export function trimToData(R, last, maxLag = 4, today = todayVN()) {
  if (!last || last >= R.to || nDays(last, today) - 1 > maxLag) return R;
  if (last < R.from) return { ...R, to: addD(R.from, -1), prevTo: addD(R.prevFrom, -1), asOf: last }; // kỳ này chưa có ngày nào có số (Hôm nay / Hôm qua)
  const p = addD(R.prevFrom, nDays(R.from, last) - 1);
  return { ...R, to: last, prevTo: p < R.prevTo ? p : R.prevTo, asOf: last };
}
// ngày cuối có số thật của 1 nguồn (bỏ dòng toàn số 0)
export const lastDataDate = (rows) => rows.reduce((a, r) => (r.date > (a || "") && Object.values(r.m || {}).some((v) => +v) ? r.date : a), null);
