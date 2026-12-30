// Parse "21.762.249 đ" -> 21762249 ; format number -> "21.762.249 đ"
export function parseVND(str) {
  if (typeof str === "number") return str;
  if (!str) return 0;
  const cleaned = String(str).replace(/[^\d-]/g, "");
  if (!cleaned || cleaned === "-") return 0;
  return parseInt(cleaned, 10) || 0;
}

export function formatVND(n) {
  const v = Math.round(Number(n) || 0);
  return v.toLocaleString("vi-VN") + " đ";
}

// 01/11: số thập phân kiểu Việt (dấu phẩy) ở MỌI nơi — trước chỗ "891.9 tr", chỗ "891,9 tr"
export function formatShort(n) {
  const v = Number(n) || 0;
  if (Math.abs(v) >= 1_000_000_000) return (v / 1_000_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " tỷ";
  if (Math.abs(v) >= 1_000_000) return (v / 1_000_000).toFixed(1).replace(/\.0$/, "").replace(".", ",") + " tr";
  if (Math.abs(v) >= 1_000) return (v / 1_000).toFixed(0) + "k";
  return String(Math.round(v)); // 09/12: số dưới 1.000 phải làm tròn (trước hiện "899.2979838522339/KQ")
}

// Số thập phân kiểu Việt (dấu phẩy): fmtNum(2.5, 2) → "2,50" · fmtNum(2.5, 2, 0) → "2,5"
// Số kiểu Việt, dùng lại bộ định dạng đã tạo: toLocaleString tạo bộ mới MỖI LẦN gọi, riêng trục giá biểu đồ gọi hàng trăm lần
// mỗi khung hình → kéo biểu đồ bị khựng (đo 30/12: chiếm hơn nửa thời gian vẽ).
const NF = new Map(), DONE = new Map(); // DONE: chữ đã định dạng — trục giá vẽ lại đúng những số đó ở khung sau
export function vnNum(v, opt) {
  const k = `${opt.minimumFractionDigits ?? ""}|${opt.maximumFractionDigits ?? ""}|${opt.maximumSignificantDigits ?? ""}`;
  let f = NF.get(k);
  if (!f) NF.set(k, (f = new Intl.NumberFormat("vi-VN", opt)));
  const n = Number(v), id = `${k}|${n}`;
  let s = DONE.get(id);
  if (s === undefined) { if (DONE.size >= 4000) DONE.clear(); DONE.set(id, (s = f.format(n))); }
  return s;
}
export function fmtNum(v, digits = 0, minDigits = digits) {
  if (v == null || v === "" || !isFinite(Number(v))) return "—";
  return vnNum(v, { minimumFractionDigits: minDigits, maximumFractionDigits: digits });
}
export const fmtPct = (v, digits = 1) => (v == null || v === "" || !isFinite(Number(v)) ? "—" : fmtNum(v, digits) + "%");
// formatShort nhưng dấu phẩy thập phân ("1,5 tr")
export const fmtShort = (n) => formatShort(n).replace(".", ",");

// Xuất CSV (UTF-8 có BOM để Excel hiện đúng tiếng Việt). rows = [[ô, ô…], …], dòng đầu là tiêu đề
export function downloadCSV(name, rows) {
  const cell = (v) => {
    if (v == null) return "";
    const s = typeof v === "number" ? (isFinite(v) ? String(Math.round(v * 100) / 100) : "") : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url; a.download = String(name || "bang").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 120) + ".csv";
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const MONTHS_VI = [
  "Th 1", "Th 2", "Th 3", "Th 4", "Th 5", "Th 6",
  "Th 7", "Th 8", "Th 9", "Th 10", "Th 11", "Th 12",
];

export function todayISO() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function fmtDateVI(d) {
  const dt = typeof d === "string" ? new Date(d) : d;
  return `${dt.getDate()}/${dt.getMonth() + 1}/${dt.getFullYear()}`;
}

// 09/12: hạn đã qua → "quá hạn 138 ngày (24/7/2026)" thay cho chỉ "hạn 24/7/2026" (sếp phải tự trừ ngày)
export function dueText(date, today) {
  if (!date) return "";
  const n = Math.round((Date.parse(today + "T00:00:00") - Date.parse(date + "T00:00:00")) / 86400000);
  if (n > 0) return `quá hạn ${n} ngày (${fmtDateVI(date)})`;
  if (n === 0) return "hạn hôm nay";
  return `hạn ${fmtDateVI(date)}`;
}

// Parse "9/1", "15/04", "13/1" -> Date trong năm cho trước
export function parsePayDate(str, year) {
  if (!str) return null;
  const m = String(str).trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return null;
  const day = parseInt(m[1], 10);
  const mon = parseInt(m[2], 10);
  if (mon < 1 || mon > 12 || day < 1 || day > 31) return null;
  return new Date(year, mon - 1, day);
}

// ===== Tiền USD & giá coin — MỘT kiểu chung cho cả module Coin (Đầu tư · Thị trường · Demo · Bot thật) =====
// "$1.234,56" (âm: "-$1.234,56") · giá coin tự chọn số lẻ theo độ lớn: 82.799,7 · 2.454,61 · 0,2235
export const fmtUsd = (v, d = 2) => (v == null || !isFinite(Number(v)) ? "—" : `${Number(v) < 0 ? "-" : ""}$${Math.abs(Number(v)).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const fmtUsdSigned = (v, d = 2) => (v == null || !isFinite(Number(v)) ? "—" : `${Math.abs(Number(v)) < 0.5 / 10 ** d ? "" : Number(v) >= 0 ? "+" : "-"}$${Math.abs(Number(v)).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d })}`);
export const fmtPx = (v) => { if (v == null || !isFinite(Number(v))) return "—"; const n = Number(v), a = Math.abs(n); return vnNum(n, { maximumFractionDigits: a >= 1000 ? 1 : a >= 10 ? 2 : a >= 1 ? 4 : 6 }); };
// Số lượng coin trên điện thoại: đủ dùng để đọc, không dài tới mức đè cột tiền (2.844,64 · 1,30807 · 0,0119381)
export const fmtQtyShort = (v) => { const n = Number(v), a = Math.abs(n); return v == null || !isFinite(n) ? "—" : a >= 1000 ? n.toLocaleString("vi-VN", { maximumFractionDigits: 2 }) : n.toLocaleString("vi-VN", { maximumSignificantDigits: 6 }); };
export const fmtQty = (v) => (v == null || !isFinite(Number(v)) ? "—" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 8 }));

// 10/11: thời gian còn lại tới mốc (ms) — "còn 2 giờ 15 phút", "còn 12 phút", "sắp huỷ" (lệnh chờ hết hạn)
export function timeLeft(until, now = Date.now()) {
  const m = Math.floor((Number(until) - now) / 60000);
  if (!Number.isFinite(m)) return "";
  if (m < 1) return "sắp hết hạn";
  if (m < 60) return `còn ${m} phút`;
  const h = Math.floor(m / 60), r = m % 60;
  if (h < 24) return `còn ${h} giờ${r ? ` ${r} phút` : ""}`;
  const d = Math.floor(h / 24), rh = h % 24;
  return `còn ${d} ngày${rh ? ` ${rh} giờ` : ""}`;
}
// 25/12: giờ + ngày cùng một kiểu "11:30 24/12" (trình duyệt tự ra "11:30 24-12", lẫn với ngày kiểu 24/12 ở chỗ khác)
export function gioNgay(t) {
  const d = new Date(t); if (!t || isNaN(d)) return "—";
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hour12: false }).formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
}
