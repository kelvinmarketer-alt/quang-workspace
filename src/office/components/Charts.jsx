import { useState } from "react";
import { ResponsiveContainer, ComposedChart, Bar, Line, Area, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, BarChart } from "recharts";

// Biểu đồ dùng chung cho báo cáo thương hiệu (tự co giãn theo khung, máy tính lẫn điện thoại)
export const COLORS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => `var(--chart-${i})`); // màu ở index.css: nền sáng giữ nguyên, nền tối chuyển neon
export const short = (n) => { const a = Math.abs(n || 0); return a >= 1e9 ? `${(n / 1e9).toFixed(1)}tỷ` : a >= 1e6 ? `${(n / 1e6).toFixed(1)}tr` : a >= 1e3 ? `${Math.round(n / 1e3)}k` : `${Math.round((n || 0) * 100) / 100}`; };
const full = (n, d = 0) => (n == null || !isFinite(n) ? "—" : new Intl.NumberFormat("vi-VN", { maximumFractionDigits: d }).format(n));
const dm = (d) => (d && d.length >= 10 ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : d);

export function ChartCard({ title, sub, children, action, className = "" }) {
  return (
    <section className={`card min-w-0 p-4 ${className}`}>
      {(title || action) && <div className="mb-2 flex flex-wrap items-baseline gap-x-2"><h3 className="text-[14px] font-extrabold text-slate-800">{title}</h3>{sub && <span className="text-xs text-slate-400">{sub}</span>}{action && <span className="ml-auto">{action}</span>}</div>}
      {children}
    </section>
  );
}

function Tip({ active, payload, label, series }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-100 bg-white/95 px-3 py-2 text-[12px] shadow-lg">
      <div className="mb-1 font-bold text-slate-700">{dm(label)}</div>
      {payload.map((p) => { const s = series.find((x) => x.key === p.dataKey); return <div key={p.dataKey} className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: p.color }} /><span className="text-slate-500">{s?.label}</span><b className="ml-auto pl-3 tabular-nums">{s?.fmt ? s.fmt(p.value) : full(p.value, 2)}</b></div>; })}
    </div>
  );
}

// Biểu đồ theo ngày nhiều chuỗi: cột / đường / vùng, trục phải cho số tiền. Bấm chú thích để ẩn / hiện chuỗi.
export function Trend({ data, series, height = 260 }) {
  const [hide, setHide] = useState({});
  const vis = series.filter((s) => !hide[s.key]);
  const hasRight = vis.some((s) => s.right);
  if (!data?.length) return <div className="grid h-40 place-items-center text-xs text-slate-400">Chưa có số theo ngày trong kỳ</div>;
  return (
    <div>
      <div className="mb-1 flex flex-wrap gap-1.5">{series.map((s, i) => <button key={s.key} onClick={() => setHide({ ...hide, [s.key]: !hide[s.key] })} className={`flex min-h-[44px] md:min-h-[36px] items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${hide[s.key] ? "bg-slate-50 text-slate-300" : "bg-slate-100 text-slate-600"}`}><i className="h-2 w-2 rounded-full" style={{ background: hide[s.key] ? "#cbd5e1" : s.color || COLORS[i] }} />{s.label}</button>)}</div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ top: 6, right: hasRight ? 4 : 8, left: -6, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
            <XAxis dataKey="date" tickFormatter={dm} tick={{ fontSize: 12, fill: "#94a3b8" }} minTickGap={18} tickLine={false} axisLine={false} />
            <YAxis yAxisId="l" tickFormatter={short} tick={{ fontSize: 12, fill: "#94a3b8" }} width={44} tickLine={false} axisLine={false} />
            {hasRight && <YAxis yAxisId="r" orientation="right" tickFormatter={short} tick={{ fontSize: 12, fill: "#94a3b8" }} width={44} tickLine={false} axisLine={false} />}
            <Tooltip content={<Tip series={series} />} />
            {vis.map((s) => { const i = series.indexOf(s), c = s.color || COLORS[i], ax = s.right ? "r" : "l";
              return s.type === "bar" ? <Bar key={s.key} yAxisId={ax} dataKey={s.key} fill={c} fillOpacity={0.85} radius={[3, 3, 0, 0]} maxBarSize={28} />
                : s.type === "area" ? <Area key={s.key} yAxisId={ax} dataKey={s.key} stroke={c} fill={c} fillOpacity={0.12} strokeWidth={2} dot={false} />
                : <Line key={s.key} yAxisId={ax} dataKey={s.key} stroke={c} strokeWidth={2} dot={false} connectNulls />; })}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

// Thanh ngang top N (chiến dịch, bài viết, nguồn…)
// scale: mốc cố định của thanh (100 với số %): 20% chỉ dài 1/5 thanh. Bỏ trống: so với dòng lớn nhất, chỉ dùng cho số tuyệt đối
export function HBars({ data, label, value, fmt = full, color = COLORS[0], height, max = 10, scale }) {
  const rows = (data || []).filter((r) => +value(r) > 0).slice(0, max);
  if (!rows.length) return <div className="grid h-24 place-items-center text-xs text-slate-400">Chưa có dữ liệu</div>;
  const top = scale || Math.max(...rows.map((r) => +value(r)));
  return (
    <div className="space-y-1.5" style={height ? { height, overflow: "auto" } : undefined}>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 text-[12px]">
          <div className="min-w-0"><div className="truncate font-semibold text-slate-700" title={label(r)}>{label(r)}</div>
            <div className="mt-0.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full" style={{ width: `${Math.min(100, (value(r) / top) * 100)}%`, background: typeof color === "function" ? color(r, i) : color }} /></div></div>
          <b className="tabular-nums text-slate-700">{fmt(value(r))}</b>
        </div>
      ))}
    </div>
  );
}

// Biểu đồ tròn + chú thích %
export function Donut({ data, label, value, fmt = full, height = 180 }) {
  const rows = (data || []).filter((r) => +value(r) > 0);
  const total = rows.reduce((s, r) => s + +value(r), 0);
  if (!rows.length) return <div className="grid h-24 place-items-center text-xs text-slate-400">Chưa có dữ liệu</div>;
  return (
    <div className="grid items-center gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
      <div style={{ height }}><ResponsiveContainer><PieChart><Pie data={rows} dataKey={value} nameKey={label} innerRadius="58%" outerRadius="95%" paddingAngle={1} stroke="none">{rows.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip formatter={(v, n) => [fmt(v), n]} /></PieChart></ResponsiveContainer></div>
      <div className="space-y-1">{rows.slice(0, 8).map((r, i) => <div key={i} className="flex items-center gap-2 text-[12px]"><i className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORS[i % COLORS.length] }} /><span className="min-w-0 flex-1 truncate text-slate-600">{label(r)}</span><b className="tabular-nums">{Math.round((value(r) / total) * 100)}%</b></div>)}</div>
    </div>
  );
}

// Cột nhóm (vd theo giờ / theo thứ / độ tuổi)
export function Bars({ data, xKey, series, height = 200, interval = 0 }) {
  if (!data?.length) return <div className="grid h-24 place-items-center text-xs text-slate-400">Chưa có dữ liệu</div>;
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 6, right: 6, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" vertical={false} />
          <XAxis dataKey={xKey} tick={{ fontSize: 12, fill: "#94a3b8" }} tickLine={false} axisLine={false} interval={interval} minTickGap={interval === 0 ? 0 : 14} />
          <YAxis tickFormatter={short} tick={{ fontSize: 12, fill: "#94a3b8" }} width={40} tickLine={false} axisLine={false} />
          <Tooltip content={<Tip series={series} />} />
          {series.map((s, i) => <Bar key={s.key} dataKey={s.key} stackId={s.stack} fill={s.color || COLORS[i]} radius={s.stack ? 0 : [3, 3, 0, 0]} maxBarSize={36} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
