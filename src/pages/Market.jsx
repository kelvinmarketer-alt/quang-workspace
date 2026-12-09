// 01/12/2026 sếp chốt: mục "Thị trường" riêng kiểu TradingView — biểu đồ lớn bên trái (dùng lại CoinMarket: vẽ, cảnh báo giá,
// AI, backtest), khung phải: ô tìm mã có gợi ý + danh sách theo dõi Coin (Binance) & Forex (MT5) + chi tiết mã + khung AI.
// Coin và Forex chung 1 danh sách: bấm mã Forex → biểu đồ tự đổi sang nguồn Forex (09/12: Binance/Kraken, mã còn lại MT5). Forex chỉ chủ (giống trước).
import { Suspense, lazy, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Card } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { useOwnerUi } from "../lib/ownerUi.js";
import MarketWatch, { Detail } from "../components/market/MarketWatch.jsx";
import { DEFAULT_WATCH, MAX_WATCH_EXTRA as MAX_EXTRA, ls } from "../components/market/marketUtil.jsx";
import { FX_DEFAULT, useMt5Feed } from "../lib/mt5Source.js";
import { fxQuote, useCoinQuotes, useCoinUniverse } from "../lib/marketFeed.js";
import { FX_PUBLIC, usePubFxQuotes } from "../lib/fxPublic.js";
import MarketNews, { NextEvent } from "../components/market/MarketNews.jsx";

const CoinMarket = lazy(() => import("./CoinMarket.jsx"));
const KEY = { coin: { sym: "qws_mkt_sym", watch: "qws_mkt_watch", def: "BTC" }, forex: { sym: "qws_fx_sym", watch: "qws_fx_watch", def: "XAUUSD" } }; // dùng chung khoá với biểu đồ cũ

function useWide(q = "(min-width: 1280px)") {
  const [on, setOn] = useState(() => { try { return window.matchMedia(q).matches; } catch { return true; } });
  useEffect(() => { let m; try { m = window.matchMedia(q); } catch { return undefined; } const f = () => setOn(m.matches); m.addEventListener?.("change", f); return () => m.removeEventListener?.("change", f); }, [q]);
  return on;
}

export default function Market() {
  const { isOwner: ownerReal, coins = [] } = useData();
  const { ownerUi, pending } = useOwnerUi();
  const canFx = pending ? ownerUi : ownerReal;
  const [sp, setSp] = useSearchParams();
  const wide = useWide();

  // Mã đang xem: link ?v=forex (thông báo cảnh báo giá Forex) → mã Forex lần trước; không thì mã lần trước trên trang này
  const [sel, setSel] = useState(() => {
    const v = sp.get("v") === "forex" ? "forex" : ls.get("qws_tv_v", "coin") === "forex" ? "forex" : "coin";
    return { v, sym: ls.get(KEY[v].sym, KEY[v].def) };
  });
  const v = sel.v === "forex" && !canFx ? "coin" : sel.v;
  const cur = v === sel.v ? sel : { v: "coin", sym: ls.get(KEY.coin.sym, "BTC") };
  useEffect(() => { if (sp.get("v")) { const nx = new URLSearchParams(sp); nx.delete("v"); setSp(nx, { replace: true }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [seen, setSeen] = useState(() => ({ [cur.v]: true }));
  const [picks, setPicks] = useState({ coin: null, forex: null });

  const [coinExtra, setCoinExtra] = useState(() => ls.get(KEY.coin.watch, []));
  const [fxExtra, setFxExtra] = useState(() => ls.get(KEY.forex.watch, []));
  const coinWatch = useMemo(() => [...new Set([...DEFAULT_WATCH, ...coins.map((c) => (c.symbol || "").toUpperCase()), ...coinExtra].filter((s) => s && s !== "USDT"))], [coins, coinExtra]);
  const fxWatch = useMemo(() => (canFx ? [...new Set([...FX_DEFAULT, ...fxExtra])] : []), [canFx, fxExtra]);

  const feed = useMt5Feed(canFx);
  const coinQ = useCoinQuotes(coinWatch, true);
  const universe = useCoinUniverse(true);
  const fxList = useMemo(() => [...new Set([...FX_DEFAULT, ...Object.keys(FX_PUBLIC), ...(feed.ok || []), ...fxExtra])], [feed.ok, fxExtra]);
  // 09/12: mã có nguồn công khai (Binance/Kraken) lấy giá thẳng, không cần máy bàn; mã còn lại vẫn từ MT5
  const pubQ = usePubFxQuotes(fxWatch, canFx);
  const fxQ = useMemo(() => Object.fromEntries(fxWatch.map((s) => [s, pubQ[s] || fxQuote(feed.q, s)])), [fxWatch, feed.q, pubQ]);

  const pick = (pv, sym) => {
    ls.set(KEY[pv].sym, sym); ls.set("qws_tv_v", pv);
    setSel({ v: pv, sym });
    setSeen((x) => (x[pv] ? x : { ...x, [pv]: true }));
    setPicks((p) => ({ ...p, [pv]: { sym } })); // object mới → biểu đồ đổi mã kể cả khi bấm lại đúng mã cũ
  };
  const setExtra = (pv, list) => { ls.set(KEY[pv].watch, list); (pv === "forex" ? setFxExtra : setCoinExtra)(list); };
  const choose = (pv, sym) => {
    const w = pv === "forex" ? fxWatch : coinWatch, ex = pv === "forex" ? fxExtra : coinExtra;
    if (!w.includes(sym)) setExtra(pv, [...ex, sym].slice(-MAX_EXTRA));
    pick(pv, sym);
  };
  const remove = (pv, sym) => setExtra(pv, (pv === "forex" ? fxExtra : coinExtra).filter((x) => x !== sym));
  // Biểu đồ tự đổi mã (chọn trong toàn màn hình, mở bản AI cũ…) → khung phải theo
  const onSym = (pv) => (sym) => { if (sym && (sym !== cur.sym || pv !== cur.v)) { ls.set("qws_tv_v", pv); setSel({ v: pv, sym }); } };

  const [slot, setSlot] = useState(null); // chỗ đặt khung AI ở cột phải (màn rộng)
  const q = cur.v === "forex" ? fxQ[cur.sym] : coinQ[cur.sym];
  const fb = <div className="flex items-center justify-center gap-2 py-24 text-sm text-slate-400"><Loader2 size={16} className="animate-spin" /> Đang mở biểu đồ…</div>;
  const chart = (pv) => (
    <div key={pv} className={cur.v === pv ? "" : "hidden"}>
      <Suspense fallback={fb}>
        <CoinMarket embedded venue={pv} active={cur.v === pv} pick={picks[pv]} onSym={cur.v === pv ? onSym(pv) : null}
          extra={pv === "forex" ? fxExtra : coinExtra} onExtra={(list) => (pv === "forex" ? setFxExtra : setCoinExtra)(list)}
          aiSlot={wide && cur.v === pv ? slot : null} />
      </Suspense>
    </div>
  );
  return (
    <div className="bento p-3 sm:p-5">
      {/* 09/12: lưới 2 cột màn rộng — biểu đồ trái (chiếm 2 hàng), phải: theo dõi + AI rồi Tin tức; điện thoại: theo dõi → biểu đồ → tin */}
      <div className="grid gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(320px,360px)] xl:grid-rows-[auto_1fr] xl:items-start">
        <aside className="min-w-0 space-y-3 xl:col-start-2 xl:row-start-1">
          <Card className="!p-2.5">
            <MarketWatch sel={cur} onPick={pick} onChoose={choose} onRemove={remove} coinWatch={coinWatch} fxWatch={fxWatch} coinExtra={coinExtra} fxExtra={fxExtra}
              coinQ={coinQ} fxQ={fxQ} universe={universe} fxList={fxList} canFx={canFx} feedOnline={feed.online} />
          </Card>
          <Card className="!p-3 max-xl:hidden"><Detail sel={cur} q={q} feedOnline={feed.online} /></Card>
          {wide && <div ref={setSlot} className="min-w-0" />}
        </aside>
        <main className="min-w-0 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          {!pending && <NextEvent v={cur.v} sym={cur.sym} />}
          {pending ? fb : (<>
            {(seen.coin || cur.v === "coin") && chart("coin")}
            {canFx && (seen.forex || cur.v === "forex") && chart("forex")}
          </>)}
        </main>
        <Card className="!p-3 min-w-0 xl:col-start-2 xl:row-start-2"><MarketNews v={cur.v} sym={cur.sym} /></Card>
      </div>
    </div>
  );
}
