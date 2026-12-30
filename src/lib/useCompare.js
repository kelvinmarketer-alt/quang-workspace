// Tải nến của mã đang so sánh: đủ dài bằng biểu đồ chính (kéo về quá khứ thì tải thêm), làm mới 15 giây/lần khi trang đang xem
import { useEffect, useRef, useState } from "react";
import { fetchKlines, fetchOlder, prependOlder, FIRST_BARS } from "./ta.js";
import { mergeBars } from "./compare.js";

export function useCompare(pick, interval, firstTime, active = true) {
  const [st, setSt] = useState({ key: "", candles: [], err: "" });
  const key = pick ? `${pick.market}|${pick.sym}|${interval}` : "";
  const busy = useRef(false), done = useRef("");
  useEffect(() => {
    if (!key || !active) return undefined;
    let off = false;
    const load = async (limit) => {
      try {
        let market = pick.market, c;
        try { c = await fetchKlines(pick.sym, interval, limit, { market }); }
        catch (e) { if (market !== "futures" || !e.badSymbol) throw e; market = "spot"; c = await fetchKlines(pick.sym, interval, limit, { market }); }
        if (!off) setSt((s) => ({ key, market, err: "", candles: s.key === key ? mergeBars(s.candles, c) : c }));
      } catch (e) { if (!off) setSt((s) => (s.key === key && s.candles.length ? s : { key, market: pick.market, candles: [], err: e.message || "Không tải được mã so sánh" })); }
    };
    load(FIRST_BARS);
    const t = setInterval(() => { if (!document.hidden) load(3); }, 15000);
    return () => { off = true; clearInterval(t); };
  }, [key, active]); // eslint-disable-line react-hooks/exhaustive-deps
  const first = st.key === key ? st.candles[0]?.time : undefined;
  useEffect(() => {
    if (!key || !firstTime || !first || first <= firstTime || busy.current || done.current === `${key}|${first}`) return;
    busy.current = true; done.current = `${key}|${first}`;
    fetchOlder(pick.sym, interval, first, { market: st.market })
      .then((older) => { if (older.length) setSt((s) => (s.key === key ? { ...s, candles: prependOlder(older, s.candles) } : s)); })
      .catch(() => {})
      .finally(() => { busy.current = false; });
  }, [key, firstTime, first]); // eslint-disable-line react-hooks/exhaustive-deps
  return st.key === key ? st : { key, candles: [], err: "" };
}
