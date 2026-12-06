// 06/12: đọc giá sếp gõ theo kiểu Việt (50.000 · 50.000,5 · 0,128) lẫn kiểu Mỹ (50,000.5 · 0.128).
// Lỗi gốc: Number("50.000") = 50 → app báo "sai phía" và không gửi được lệnh sửa BTC.
// Dấu chấm/phẩy mơ hồ (50.000 = năm mươi nghìn hay 50,0?) → chọn cách đọc GẦN giá hiện tại (ref) nhất.
export function parsePx(input, ref) {
  const s = String(input ?? "").replace(/[\s$₫]/g, "");
  if (!s) return null;
  if (!/^\d[\d.,]*$/.test(s) && !/^[.,]\d+$/.test(s)) return NaN;
  const cand = new Set();
  const dots = (s.match(/\./g) || []).length, commas = (s.match(/,/g) || []).length;
  const toNum = (str, dec) => { const other = dec === "." ? "," : "."; const t = str.split(other).join(""); if ((t.match(new RegExp(`\\${dec}`, "g")) || []).length > 1) return NaN; return Number(t.replace(dec, ".")); };
  if (dots && commas) cand.add(toNum(s, s.lastIndexOf(".") > s.lastIndexOf(",") ? "." : ",")); // có cả 2 → dấu đứng sau là dấu thập phân
  else if (dots || commas) {
    const sep = dots ? "." : ",", n = dots || commas, parts = s.split(sep);
    const groups = parts.slice(1).every((p) => p.length === 3) && parts[0].length >= 1 && parts[0].length <= 3 && parts[0] !== "0";
    if (n > 1) cand.add(groups ? Number(parts.join("")) : NaN); // 1.234.567 → nghìn
    else { cand.add(Number(parts.join("."))); if (groups) cand.add(Number(parts.join(""))); } // 1 dấu: thập phân, hoặc nghìn nếu đúng nhóm 3 số
  } else cand.add(Number(s));
  const ok = [...cand].filter((v) => Number.isFinite(v) && v > 0);
  if (!ok.length) return NaN;
  if (ok.length === 1 || !(ref > 0)) return ok[0];
  return ok.sort((a, b) => Math.abs(Math.log(a / ref)) - Math.abs(Math.log(b / ref)))[0];
}
