// Vẽ các chỉ báo đang bật (lib/indicators.js) lên lightweight-charts: đường đè lên nến hoặc tầng phụ riêng.
import { HistogramSeries, LineSeries } from "lightweight-charts";
import { IND, indLabel, shiftOf } from "./indicators.js";
import { nameSeries } from "./lineTitles.js";
import { vnNum } from "./format.js";

const CLEAR = "rgba(0,0,0,0)", UP = "rgba(16,185,129,0.55)", DOWN = "rgba(244,63,94,0.55)";
const vn = (v, a, b = a) => vnNum(v, { minimumFractionDigits: a, maximumFractionDigits: b });
// Số kiểu Việt cho trục giá. Đặt theo TỪNG chuỗi (đặt ở localization sẽ đè cả tầng phụ: RSI hiện 4 số lẻ, khối lượng hiện đủ dãy số)
export const priceFormat = (precision) => ({ type: "custom", precision, minMove: 1 / 10 ** precision, formatter: (p) => vn(p, precision) });
export const bigText = (v) => { const a = Math.abs(v); return a >= 1e9 ? `${vn(v / 1e9, 0, 2)}B` : a >= 1e6 ? `${vn(v / 1e6, 0, 2)}M` : a >= 1e3 ? `${vn(v / 1e3, 0, 1)}K` : vn(v, 0, 2); };
const BIG = { type: "custom", precision: 2, minMove: 0.01, formatter: bigText };

// Dựng chuỗi cho từng chỉ báo; pane = số tầng phụ kế tiếp còn trống → { items, pane }
export function addIndicatorSeries(chart, list, pane) {
  const items = [];
  for (const x of list) {
    const def = IND[x.id];
    if (!def) continue;
    const q = def.pane ? pane++ : 0;
    const series = def.lines.map((ln, i) => {
      // Đường đè lên nến không tham gia co giãn trục giá (mốc xa không làm nến bị bẹp)
      const base = { color: ln.color || x.color, priceLineVisible: false, lastValueVisible: def.pane && i === 0, ...(def.pane ? {} : { autoscaleInfoProvider: () => null }) };
      if (ln.hist) return chart.addSeries(HistogramSeries, base, q);
      return chart.addSeries(LineSeries, { ...base, lineWidth: ln.w || 1, lineStyle: ln.dash ?? 0, crosshairMarkerVisible: false, lineVisible: !ln.dots, pointMarkersVisible: !!ln.dots, ...(ln.dots ? { pointMarkersRadius: 1.5 } : {}) }, q);
    });
    const host = series[Math.max(0, def.lines.findIndex((l) => !l.hist))];
    for (const v of def.levels || []) host.createPriceLine({ price: v, color: "rgba(148,163,184,0.75)", lineWidth: 1, lineStyle: 2, axisLabelVisible: false, title: "" });
    if (def.pane) nameSeries(host, indLabel(x), x.color);
    items.push({ x, def, series, fmt: "", vals: [] });
  }
  return { items, pane };
}

export const removeIndicatorSeries = (chart, items) => { for (const it of items || []) for (const s of it.series) chart.removeSeries(s); };

// Đổ số. T = đổi giây UTC sang giờ biểu đồ; feed = makeFeeder() (chỉ cập nhật điểm cuối khi chỉ giá nhảy)
export function feedIndicators(items, list, candles, feed, T, precision) {
  const n = candles.length;
  if (!n || !items?.length) return;
  const step = n > 1 ? candles[n - 1].time - candles[n - 2].time : 60;
  const at = (i) => T(i < n ? candles[i].time : candles[n - 1].time + (i - n + 1) * step); // mây Ichimoku vẽ sang tương lai
  for (const it of items) {
    const x = list.find((v) => v.u === it.x.u) || it.x; // tham số mới nhất
    it.x = x;
    const res = it.def.calc(candles, x.p);
    let fmt = "price";
    if (it.def.pane && !it.def.priceUnit) {
      let max = 0;
      for (const ln of it.def.lines) for (const v of res[ln.k]) if (v != null && Math.abs(v) > max) max = Math.abs(v);
      fmt = max >= 1e4 ? "big" : max < 0.1 ? "tiny" : "two";
    }
    const pf = fmt === "big" ? BIG : priceFormat(fmt === "price" ? precision : fmt === "tiny" ? 5 : 2);
    const sig = fmt === "price" ? `price${precision}` : fmt;
    if (it.fmt !== sig) { it.fmt = sig; if (it.def.pane) it.series.forEach((s) => s.applyOptions({ priceFormat: pf })); }
    it.text = pf.formatter;
    it.vals = it.def.lines.map((ln, k) => {
      const v = res[ln.k], shift = shiftOf(ln, x.p), len = shift > 0 ? n + shift : n;
      const get = (i) => { const j = i - shift; return j >= 0 && j < n ? v[j] : null; };
      const data = [], shown = new Array(n);
      for (let i = 0; i < len; i++) {
        const value = get(i);
        if (i < n) shown[i] = value;
        if (value == null) continue;
        const d = { time: at(i), value };
        if (ln.hist) d.color = ln.k === "vol" ? (candles[i].close >= candles[i].open ? UP : DOWN) : value >= 0 ? UP : DOWN;
        else if (i + 1 < len) { // đoạn từ điểm này sang điểm sau lấy màu của điểm này → để trong suốt ở chỗ đứt
          const next = get(i + 1);
          if (next == null || (ln.step && next !== value)) d.color = CLEAR;
        }
        data.push(d);
      }
      feed(it.series[k], data);
      return shown;
    });
  }
}
