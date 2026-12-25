// 25/12: nhãn xám cho cảnh báo không còn đúng ("Đã qua" / "Lần trước" / "Tin cũ" — lib/adsAlerts.js endedNote). Dùng chung Tổng quan + Quảng cáo.
export function EndedTag({ t }) {
  return t ? <span className="mr-1 whitespace-nowrap rounded-full bg-slate-200/70 px-1.5 py-px text-[10.5px] font-bold text-slate-500">{t}</span> : null;
}
