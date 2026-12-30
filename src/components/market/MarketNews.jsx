// 09/12/2026 — khung "Tin tức · Lịch kinh tế" trang Thị trường + dải "Sắp tới" trên biểu đồ.
// Chỉ hiện tiêu đề + nguồn + giờ + link mở bài gốc (không chép nội dung). Lọc theo mã đang xem hoặc xem tất cả.
import { useEffect, useMemo, useState } from "react";
import { CalendarClock, ExternalLink, Loader2, Newspaper } from "lucide-react";
import { symCurrencies, symTags, useFeed } from "../../lib/newsFeed.js";
import { ls } from "./marketUtil.jsx";

const ago = (t, now) => {
  if (!t) return "";
  const m = Math.max(0, Math.round((now - t) / 60e3));
  return m < 1 ? "vừa xong" : m < 60 ? `${m} phút trước` : m < 1440 ? `${Math.floor(m / 60)} giờ trước` : `${Math.floor(m / 1440)} ngày trước`;
};
export const left = (ms) => {
  const m = Math.max(0, Math.round(ms / 60e3));
  return m < 60 ? `${m} phút` : m < 1440 ? `${Math.floor(m / 60)} giờ ${m % 60 ? `${m % 60} phút` : ""}`.trim() : `${Math.floor(m / 1440)} ngày ${Math.floor((m % 1440) / 60)} giờ`;
};
const hhmm = (t) => new Date(t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
const dayLbl = (t, now) => {
  const d = new Date(t), n = new Date(now), k = (x) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
  const tm = new Date(now + 864e5);
  if (k(d) === k(n)) return "Hôm nay";
  if (k(d) === k(tm)) return "Ngày mai";
  return d.toLocaleDateString("vi-VN", { weekday: "long", day: "2-digit", month: "2-digit" }).replace(/^./, (c) => c.toUpperCase());
};
const CUR_VI = { USD: "Mỹ", EUR: "châu Âu", GBP: "Anh", JPY: "Nhật", AUD: "Úc", CAD: "Canada", CHF: "Thuỵ Sĩ", NZD: "New Zealand", CNY: "Trung Quốc" };

function useNow(ms = 30e3) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
  return now;
}

// Dải nhỏ trên biểu đồ: sự kiện ảnh hưởng CAO kế tiếp (trong 24 giờ) của đồng tiền liên quan mã đang xem
export function NextEvent({ v, sym }) {
  const { data } = useFeed("lich");
  const now = useNow();
  const cur = symCurrencies(v, sym);
  const e = (data?.items || []).find((x) => x.impact === "cao" && x.at && x.at > now - 15 * 60e3 && x.at - now < 864e5 && cur.includes(x.cur));
  if (!e) return null;
  const live = e.at <= now;
  return (
    <div title="Giá thường giật mạnh lúc ra tin — nới cắt lỗ hoặc đứng ngoài" className={`mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-xl px-3 py-1.5 text-[12.5px] sm:mb-1.5 sm:flex-nowrap sm:py-1 sm:text-[12px] ${live ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"}`} role="status">
      <CalendarClock size={14} className="shrink-0" />
      <b>{live ? "Đang ra tin:" : "Sắp tới:"}</b>
      <span className="min-w-0 sm:truncate">{e.t} <span className="opacity-70">({e.cur}{CUR_VI[e.cur] ? ` · ${CUR_VI[e.cur]}` : ""})</span></span>
      <span className="shrink-0 font-bold tabular-nums">{live ? `lúc ${hhmm(e.at)}` : `còn ${left(e.at - now)} · ${hhmm(e.at)}`}</span>
      <span className="min-w-0 truncate opacity-70 max-sm:hidden">— giá thường giật mạnh, nới cắt lỗ hoặc đứng ngoài</span>
    </div>
  );
}

function NewsList({ v, sym, only }) {
  const { data, err, loading } = useFeed("tin");
  const now = useNow(60e3);
  const [more, setMore] = useState(false);
  const tags = symTags(v, sym);
  const list = useMemo(() => (data?.items || []).filter((x) => !only || x.tags?.some((t) => tags.includes(t))), [data, only, tags.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <p className="flex items-center gap-2 py-6 text-[12.5px] text-slate-400"><Loader2 size={14} className="animate-spin" /> Đang tải tin…</p>;
  if (!data) return <p className="py-4 text-[12.5px] text-slate-500">Chưa tải được tin ({err || "lỗi mạng"}). Tự thử lại sau 1 phút.</p>;
  if (!list.length) return <p className="py-4 text-[12.5px] text-slate-500">24 giờ qua chưa có tin nhắc tới {sym}. Bấm “Tất cả” để xem tin chung.</p>;
  const shown = list.slice(0, more ? 25 : 6);
  return (
    <>
      <ul className="divide-y divide-slate-100">
        {shown.map((x) => (
          <li key={x.url} className="py-2">
            <a href={x.url} target="_blank" rel="noopener noreferrer" className="group block text-[13px] font-semibold leading-snug text-slate-800 hover:text-indigo-600">
              {x.hot && <span className="mr-1 rounded bg-rose-50 px-1 py-px text-[10px] font-extrabold text-rose-600">HUỶ NIÊM YẾT</span>}
              {x.t}<ExternalLink size={11} className="ml-1 inline opacity-0 group-hover:opacity-60" />
            </a>
            <p className="mt-0.5 flex flex-wrap gap-x-1.5 text-[11px] text-slate-400">
              <span className="font-bold text-slate-500">{x.src}</span><span>·</span><span>{ago(x.at, now)}</span>
              {x.tags?.slice(0, 3).map((t) => <span key={t} className={`rounded px-1 font-bold ${tags.includes(t) ? "bg-indigo-50 text-indigo-600" : "bg-slate-100 text-slate-500"}`}>{t}</span>)}
            </p>
          </li>
        ))}
      </ul>
      {list.length > 6 && <button onClick={() => setMore((m) => !m)} className="mt-1 w-full rounded-lg py-1.5 text-[12px] font-bold text-indigo-600 hover:bg-indigo-50">{more ? "Thu gọn" : `Xem thêm ${Math.min(list.length, 25) - 6} tin`}</button>}
      {data.stale && <p className="mt-1 text-[11px] text-amber-600">Nguồn tin đang chậm — đang hiện bản lưu gần nhất.</p>}
    </>
  );
}

function CalendarList({ v, sym, only }) {
  const { data, err, loading } = useFeed("lich");
  const now = useNow();
  const cur = symCurrencies(v, sym);
  const [past, setPast] = useState(false);
  if (loading) return <p className="flex items-center gap-2 py-6 text-[12.5px] text-slate-400"><Loader2 size={14} className="animate-spin" /> Đang tải lịch…</p>;
  if (!data) return <p className="py-4 text-[12.5px] text-slate-500">Chưa tải được lịch kinh tế ({err || "lỗi mạng"}).</p>;
  const all = data.items.filter((e) => e.at && (!only || cur.includes(e.cur)));
  const list = all.filter((e) => past || e.at > now - 2 * 36e5);
  const nextAt = list.find((e) => e.at > now)?.at;
  let lastDay = "";
  return (
    <>
      {!list.length && <p className="py-4 text-[12.5px] text-slate-500">Tuần này không còn sự kiện {only ? cur.join("/") : ""} ảnh hưởng cao/vừa.</p>}
      <ul>
        {list.map((e) => {
          const d = dayLbl(e.at, now), head = d !== lastDay; lastDay = d;
          const done = e.at < now, next = e.at === nextAt;
          return (
            <li key={`${e.at}-${e.cur}-${e.t}`}>
              {head && <p className="mt-2 mb-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-400">{d}</p>}
              <div className={`flex items-start gap-2 rounded-lg px-1.5 py-1.5 text-[12.5px] ${next ? "bg-amber-50" : ""} ${done ? "opacity-50" : ""}`}>
                <span className="w-10 shrink-0 font-bold tabular-nums text-slate-600">{hhmm(e.at)}</span>
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${e.impact === "cao" ? "bg-rose-500" : "bg-amber-400"}`} title={`Ảnh hưởng ${e.impact}`} />
                <span className="w-8 shrink-0 font-extrabold text-slate-500">{e.cur}</span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-slate-800">{e.t}</span>
                  {(e.forecast || e.previous) && <span className="block text-[11px] text-slate-400">{e.forecast ? `Dự báo ${e.forecast}` : ""}{e.forecast && e.previous ? " · " : ""}{e.previous ? `Kỳ trước ${e.previous}` : ""}</span>}
                  {next && <span className="block text-[11px] font-bold text-amber-700">Còn {left(e.at - now)}</span>}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-2"><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-rose-500" />Cao</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-400" />Vừa</span> · giờ Việt Nam</span>
        {all.length > list.length || past ? <button onClick={() => setPast((p) => !p)} className="font-bold text-indigo-600">{past ? "Ẩn tin đã qua" : "Hiện tin đã qua"}</button> : null}
      </div>
    </>
  );
}

export default function MarketNews({ v, sym }) {
  const [tab, setTab] = useState(() => ls.get("qws_news_tab", "tin"));
  const [only, setOnly] = useState(() => ls.get("qws_news_only", true));
  const pickTab = (k) => { setTab(k); ls.set("qws_news_tab", k); };
  const pickOnly = (o) => { setOnly(o); ls.set("qws_news_only", o); };
  const label = v === "forex" && tab === "lich" ? symCurrencies(v, sym).join("/") : tab === "lich" ? "USD" : sym;
  return (
    <section aria-label="Tin tức và lịch kinh tế">
      <div className="flex items-center gap-2">
        <div role="tablist" aria-label="Tin tức thị trường" className="flex flex-1 gap-1 rounded-xl bg-slate-100 p-1">
          {[["tin", "Tin tức", Newspaper], ["lich", "Lịch kinh tế", CalendarClock]].map(([k, l, I]) => (
            <button key={k} role="tab" aria-selected={tab === k} onClick={() => pickTab(k)}
              className={`flex min-h-[32px] flex-1 items-center justify-center gap-1.5 rounded-lg text-[12.5px] font-bold ${tab === k ? "bg-white text-indigo-600 shadow" : "text-slate-500 hover:text-slate-800"}`}><I size={13} />{l}</button>
          ))}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-1 text-[11.5px]">
        <span className="text-slate-400">Lọc:</span>
        {[[true, `Liên quan ${label}`], [false, "Tất cả"]].map(([o, l]) => (
          <button key={String(o)} aria-pressed={only === o} onClick={() => pickOnly(o)} className={`rounded-full px-2 py-0.5 font-bold ${only === o ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500 hover:text-slate-800"}`}>{l}</button>
        ))}
      </div>
      <div role="tabpanel" className="mt-1">
        {tab === "tin" ? <NewsList v={v} sym={sym} only={only} /> : <CalendarList v={v} sym={sym} only={only} />}
      </div>
      <p className="mt-2 border-t border-slate-100 pt-1.5 text-[10.5px] leading-snug text-slate-400">
        {tab === "tin" ? "Nguồn: Binance, Cointelegraph, The Block, Decrypt, Vietstock, CafeF. Bấm tiêu đề để đọc bài gốc." : "Nguồn: Forex Factory, cập nhật mỗi giờ."}
      </p>
    </section>
  );
}
