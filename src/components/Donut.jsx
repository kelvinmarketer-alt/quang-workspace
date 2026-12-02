// 02/12: biểu đồ vòng (donut) bằng SVG thuần — thay recharts (~99KB) cho 1 biểu đồ phân bổ ở tab Đầu tư.
// slices: [{ name, value, color }] · chạm/rê 1 lát → giữa vòng hiện tên + %; không có thì hiện `center`.
import { useState } from "react";

const TAU = Math.PI * 2;
const pt = (cx, cy, r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)]; // 0 rad = 12 giờ, theo chiều kim đồng hồ

function arcPath(cx, cy, R, r, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(cx, cy, R, a0), [x1, y1] = pt(cx, cy, R, a1);
  const [x2, y2] = pt(cx, cy, r, a1), [x3, y3] = pt(cx, cy, r, a0);
  return `M${x0} ${y0}A${R} ${R} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r} ${r} 0 ${large} 0 ${x3} ${y3}Z`;
}

export default function Donut({ slices, total, inner = 0.62, gapDeg = 2, fmtValue = String, fmtShare = (p) => `${p.toFixed(1)}%`, center = null, label = "Biểu đồ phân bổ" }) {
  const [hi, setHi] = useState(-1);
  const sum = total > 0 ? total : slices.reduce((s, x) => s + (x.value > 0 ? x.value : 0), 0);
  const list = slices.filter((x) => x.value > 0);
  if (!(sum > 0) || !list.length) return null;
  const S = 100, c = S / 2, R = S / 2 - 1, r = R * inner;
  const gap = list.length > 1 ? (gapDeg * Math.PI) / 180 : 0;
  let a = 0;
  const arcs = list.map((x) => {
    const span = (x.value / sum) * TAU, a0 = a, a1 = a + span;
    a = a1;
    const g = Math.min(gap, span * 0.4) / 2; // lát rất mỏng: khe hẹp lại để vẫn thấy màu
    return { ...x, a0: a0 + g, a1: a1 - g, share: (x.value / sum) * 100 };
  });
  const cur = arcs[hi];
  return (
    <div className="relative h-full w-full">
      <svg viewBox={`0 0 ${S} ${S}`} className="h-full w-full" role="img" aria-label={`${label}: ${arcs.map((x) => `${x.name} ${fmtShare(x.share)}`).join(", ")}`} onMouseLeave={() => setHi(-1)}>
        {arcs.map((x, i) => (
          arcs.length === 1
            ? <circle key={x.name} cx={c} cy={c} r={(R + r) / 2} fill="none" stroke={x.color} strokeWidth={R - r} />
            : <path key={x.name} d={arcPath(c, c, R, r, x.a0, x.a1)} fill={x.color} opacity={hi < 0 || hi === i ? 1 : 0.45}
                onMouseEnter={() => setHi(i)} onClick={() => setHi(hi === i ? -1 : i)} style={{ cursor: "pointer", transition: "opacity .15s" }}>
                <title>{`${x.name}: ${fmtValue(x.value)} · ${fmtShare(x.share)}`}</title>
              </path>
        ))}
      </svg>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        {cur ? (
          <div><div className="max-w-[70px] truncate text-[10px] font-semibold text-slate-500">{cur.name}</div><div className="text-[12px] font-extrabold tabular-nums text-slate-800">{fmtShare(cur.share)}</div></div>
        ) : center}
      </div>
    </div>
  );
}
