// 03/12: tiện ích tiền dùng chung cho các trang Tài chính (Tài sản, Chi phí, Quỹ, Thụ động). Hàm thuần — có test ở tests/finance0312.test.js.

// Chỉ gửi TRƯỜNG ĐÃ ĐỔI khi lưu popup sửa. Trước gửi cả bản ghi lúc mở popup → máy khác vừa sửa trường khác
// (đồng bộ về trong lúc popup mở) bị ghi đè bằng số cũ. Gộp 3 chiều (merge.js) giữ được thay đổi của cả 2 máy khi patch chỉ có trường đổi.
const same = (a, b) => (a ?? "") === (b ?? "") || JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
export function diffPatch(initial, next) {
  const out = {};
  for (const k of Object.keys(next || {})) if (!same(initial?.[k], next[k])) out[k] = next[k];
  return out;
}

// Chia % cho các phần sao cho TỔNG ĐÚNG 100 (cách "dư lớn nhất") — làm tròn từng phần riêng lẻ hay ra 99% / 101%.
export function pctParts(values) {
  const v = (values || []).map((x) => Math.max(0, Number(x) || 0));
  const total = v.reduce((a, b) => a + b, 0);
  if (!total) return v.map(() => 0);
  const raw = v.map((x) => (x / total) * 100);
  const out = raw.map(Math.floor);
  let left = 100 - out.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; j < order.length && left > 0; j++, left--) out[order[j][1]] += 1;
  return out;
}

// Chia 1 số tiền theo % các quỹ, tổng LUÔN khớp `total` (đồng chẵn). Tổng % ≠ 100 → chia theo tỷ lệ % (trước quỹ CUỐI nhận hết phần dư,
// kể cả quỹ đặt 0% — VD 30/30/0 chia 10tr thì quỹ 0% nhận 4tr). Không quỹ nào có % → chia đều.
export function splitByPct(total, funds) {
  const t = Math.max(0, Math.round(Number(total) || 0));
  const list = funds || [];
  if (!list.length) return {};
  const pcts = list.map((f) => Math.max(0, Number(f.percent) || 0));
  const sum = pcts.reduce((a, b) => a + b, 0);
  const w = sum > 0 ? pcts : list.map(() => 1);
  const ws = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (t * x) / ws);
  const base = raw.map(Math.floor);
  let left = t - base.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let j = 0; left > 0; j = (j + 1) % order.length, left--) base[order[j][1]] += 1;
  return Object.fromEntries(list.map((f, i) => [f.id, base[i]]));
}

// Đọc số tiền từ dữ liệu cũ: số, chuỗi "100.000.000" / "100,000,000 đ" → số; rỗng / lỗi → 0. Âm giữ dấu.
export function toAmount(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : 0;
  const s = String(v ?? "").trim();
  if (!s) return 0;
  const neg = /^[-−]/.test(s);
  const d = Number(s.replace(/[^\d]/g, "")) || 0;
  return neg ? -d : d;
}
