// 03/12: tách từ pages/CoinBot.jsx và TẢI LƯỜI — chỉ di chuyển phần hiển thị, logic bot giữ nguyên.
// Đường vốn + lãi/lỗ theo ngày (recharts nặng ~100KB nén) → tải sau khi phần chính của Demo đã hiện; memo + cha chỉ đưa dữ liệu mới
// mỗi ~5 giây (trước vẽ lại cả biểu đồ mỗi giây theo nhịp giá).
import { memo } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "../ui.jsx";
import { Title, dt, usd } from "./botShared.jsx";

function BotEquity({ cfg, curveA, curveB, P, pnl, active }) {
  return (
    <Card className="!p-3 xl:col-span-2">
      <Title right={<span className="text-[11px] text-slate-400">vốn đầu {usd(cfg.capital, 0)}</span>}>Đường vốn{active ? " · nhảy theo giá realtime" : ""}</Title>
      <div className="h-60">
        <ResponsiveContainer>
          <LineChart>
            <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
            <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => dt(t).slice(0, 5)} tick={{ fontSize: 10 }} minTickGap={30} allowDuplicatedCategory={false} />
            <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} width={50} />
            <Tooltip formatter={(v) => usd(v)} labelFormatter={(t) => dt(t)} />
            <ReferenceLine y={cfg.capital} stroke="#94a3b8" strokeDasharray="4 4" />
            {cfg.adaptive && <Legend wrapperStyle={{ fontSize: 11 }} />}
            {cfg.adaptive && <Line data={curveB} dataKey="eq" name="Luật gốc" stroke="#94a3b8" strokeWidth={1.5} dot={false} isAnimationActive={false} />}
            <Line data={cfg.adaptive ? curveA : curveB} dataKey="eq" name={cfg.adaptive ? "Tự tối ưu" : "Vốn"} stroke={cfg.adaptive ? "#8b5cf6" : pnl >= 0 ? "#10b981" : "#f43f5e"} strokeWidth={2} dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      {P.days.length > 1 && (<>
        <div className="mt-2 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Lãi/lỗ theo ngày · {P.days.filter((d) => d.v > 0).length}/{P.days.length} ngày lãi</div>
        <div className="h-24">
          <ResponsiveContainer>
            <BarChart data={P.days}>
              <XAxis dataKey="d" tickFormatter={(d) => d.slice(8, 10) + "/" + d.slice(5, 7)} tick={{ fontSize: 10 }} minTickGap={20} />
              <Tooltip formatter={(v) => usd(v)} />
              <ReferenceLine y={0} stroke="#cbd5e1" />
              <Bar dataKey="v" name="Lãi/lỗ" isAnimationActive={false}>{P.days.map((d) => <Cell key={d.d} fill={d.v >= 0 ? "#10b981" : "#f43f5e"} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </>)}
    </Card>
  );
}
export default memo(BotEquity);
