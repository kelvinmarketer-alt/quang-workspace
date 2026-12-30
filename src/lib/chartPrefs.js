// 28/11 (sếp: "làm tất cả bỏ số 3"): cài đặt hiển thị biểu đồ DÙNG CHUNG mọi chart (1 ô, lưới, tua lại, backtest),
// nhớ trên máy này — chỉ báo tầng riêng RSI / MACD, thang giá log, kiểu nến (nến thường / Heikin Ashi / đường).
import { useEffect, useState } from "react";

const KEY = "qws_chart_prefs", EV = "qws-chart-prefs";
export const PREF_DEF = { rsi: false, rsiN: 14, macd: false, log: false, style: "candle" };
export const STYLES = [["candle", "Nến"], ["ha", "Heikin Ashi"], ["line", "Đường"]];

// 30/12 (sếp: "mặc định phải là biểu đồ trống trơn như TradingView"): mọi lớp tắt sẵn, muốn gì tự bật.
// Máy đã lưu lựa chọn cũ → dọn đúng 1 lần, sau đó lại theo người dùng (hình vẽ, cảnh báo giá, kiểu nến giữ nguyên).
export function cleanOnce() {
  try {
    if (localStorage.getItem("qws_chart_clean_v1")) return;
    localStorage.setItem("qws_chart_clean_v1", "1");
    for (const k of ["qws_mkt_tags", "qws_mkt_flow", "qws_mkt_bot", "qws_fx_ea"]) localStorage.removeItem(k);
    const v = JSON.parse(localStorage.getItem(KEY) || "null");
    if (v && typeof v === "object") localStorage.setItem(KEY, JSON.stringify({ ...v, rsi: false, macd: false }));
  } catch { /* bỏ qua */ }
}

export function loadPrefs() {
  try { const v = JSON.parse(localStorage.getItem(KEY) || "{}"); return { ...PREF_DEF, ...(v && typeof v === "object" ? v : {}) }; } catch { return { ...PREF_DEF }; }
}
export function savePrefs(patch) {
  const next = { ...loadPrefs(), ...patch };
  next.rsiN = Math.min(50, Math.max(2, Math.round(Number(next.rsiN) || 14)));
  if (!STYLES.some(([k]) => k === next.style)) next.style = "candle";
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* bỏ qua */ }
  window.dispatchEvent(new CustomEvent(EV, { detail: next }));
  return next;
}
export function useChartPrefs() {
  const [p, setP] = useState(loadPrefs);
  useEffect(() => { const f = (e) => setP(e.detail || loadPrefs()); window.addEventListener(EV, f); return () => window.removeEventListener(EV, f); }, []);
  return p;
}

// Nến Heikin Ashi (chỉ để XEM — lọc nhiễu, dễ thấy xu hướng; mọi tính toán, cảnh báo, hình vẽ vẫn theo giá thật)
export function heikinAshi(c) {
  const out = []; let po = null, pc = null;
  for (const x of c) {
    const close = (x.open + x.high + x.low + x.close) / 4;
    const open = po == null ? (x.open + x.close) / 2 : (po + pc) / 2;
    out.push({ time: x.time, open, high: Math.max(x.high, open, close), low: Math.min(x.low, open, close), close });
    po = open; pc = close;
  }
  return out;
}
