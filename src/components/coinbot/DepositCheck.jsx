// 18/12 (sếp: "check lại số tiền nạp, tôi thấy đang sai số liệu"): bảng ĐỐI CHIẾU tiền bỏ vào Binance ↔ tài sản hiện có.
// Nguồn: qws-binance (P2P + fiat, Spot/Earn/Futures) + qws-binance-extra (Funding, nạp/rút coin on-chain, mua bằng thẻ). Chỉ đọc.
import { useEffect, useState } from "react";
import { ChevronDown, AlertTriangle } from "lucide-react";
import { Card } from "../ui.jsx";
import { formatVND, fmtUsd, fmtUsdSigned, fmtNum } from "../../lib/format.js";
import { supabase } from "../../lib/supabase.js";

const STABLE = new Set(["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USDP", "DAI"]);
const dShort = (t) => (t ? new Date(t + 7 * 3600000).toISOString().slice(0, 10).split("-").reverse().join("/") : "—");
const Row = ({ k, v, sub, tone, bold }) => (
  <div className="flex items-baseline justify-between gap-3 py-1 text-[12.5px]">
    <span className={`min-w-0 ${bold ? "font-extrabold text-slate-800" : "text-slate-600"}`}>{k}{sub ? <span className="block text-[11px] font-normal text-slate-400">{sub}</span> : null}</span>
    <span className={`shrink-0 text-right font-bold tabular-nums ${tone || "text-slate-800"}`}>{v}</span>
  </div>
);

export default function DepositCheck({ bn, tot, vnd, depVnd, px, fundVal, held = [] }) {
  const [open, setOpen] = useState(false);
  // Lãi/lỗ coin ĐÃ BÁN HẾT (qws-binance chỉ tính coin còn giữ): hỏi hàm phụ 1 lần khi mở bảng, nhớ trong phiên
  const [fut, setFut] = useState(null), [futErr, setFutErr] = useState(""), [ex2, setEx2] = useState(null), [ex2Err, setEx2Err] = useState(""), [ex2Busy, setEx2Busy] = useState(false);
  useEffect(() => {
    if (!open || ex2 || ex2Busy || !bn?.extra) return;
    setEx2Busy(true);
    // Futures: lãi/lỗ đã chốt + phí + funding + chuyển ra/vào (kể cả lệnh tay ngoài bot) — hàm riêng qws-binance-fut
    supabase.functions.invoke("qws-binance-fut").then(({ data, error }) => { if (error || data?.error) setFutErr(String(error?.message || data?.error)); else setFut(data); }).catch((e) => setFutErr(String(e?.message || e)));
    supabase.functions.invoke("qws-binance-extra", { body: { action: "exited", held } })
      .then(({ data, error }) => { if (error || data?.error) setEx2Err(String(error?.message || data?.error)); else setEx2(data?.exited || null); })
      .catch((e) => setEx2Err(String(e?.message || e)))
      .finally(() => setEx2Busy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, !!bn?.extra]);
  const ex = bn?.extra || null;
  const usdOf = (asset, qty) => { const a = String(asset || "").toUpperCase(); if (STABLE.has(a)) return qty; const p = px(a); return p == null ? null : qty * p; };
  const sumItems = (items, f) => { let v = 0, miss = []; for (const x of items || []) { const u = f(x); if (u == null) { miss.push(x.asset || x.crypto); continue; } v += u; } return { v, miss: [...new Set(miss)] }; };

  const dep = sumItems((ex?.deposits?.items || []).filter((x) => !x.internal), (x) => usdOf(x.asset, x.amount));
  const depInt = sumItems((ex?.deposits?.items || []).filter((x) => x.internal), (x) => usdOf(x.asset, x.amount));
  const wd = sumItems(ex?.withdrawals?.items || [], (x) => usdOf(x.asset, x.amount + (x.fee || 0)));
  const cardVnd = (ex?.cardBuys?.items || []).filter((x) => x.fiat === "VND");
  const card = (ex?.cardBuys?.items || []).reduce((s, x) => s + (x.fiat === "USD" ? x.amount : 0), 0); // thẻ VND đã nằm trong sổ nạp VND (depVnd) → không cộng lại
  const cardOther = [...new Set((ex?.cardBuys?.items || []).filter((x) => x.fiat !== "VND" && x.fiat !== "USD").map((x) => x.fiat))];
  const vndUsd = depVnd / vnd;
  const inUsd = vndUsd + card + dep.v - wd.v;
  const now = tot.binance;
  const diff = now - inUsd;
  const exitedTotal = ex2 ? ex2.total : 0;
  const bt = fut?.income?.byType || null;
  const futPnl = bt ? Object.entries(bt).filter(([k]) => k !== "TRANSFER").reduce((s2, [, v]) => s2 + v.sum, 0) : 0; // lãi/lỗ Futures sau phí & funding
  const futTr = bt?.TRANSFER?.sum ?? null; // ròng chuyển vào Futures (+) / ra (−)
  // Ví khác (Margin, COIN-M, Copy trading…) mà tổng ở trên chưa gồm — lấy từ /asset/wallet/balance
  const wl = fut?.wallets?.list || null;
  const otherW = wl ? wl.filter((w) => w.usd > 0.5 && !/^(spot|funding|earn|savings|usd.?s?.?-?m futures|usdⓢ-m futures|usd.-m futures)$/i.test(String(w.wallet).trim()) && !/^usd.{0,3}-m/i.test(String(w.wallet).trim())) : [];
  const otherSum = otherW.reduce((s2, w) => s2 + w.usd, 0);
  const unexplained = diff - tot.upnl - tot.realized - exitedTotal - futPnl;
  const errs = [ex?.funding?.error && "Funding: " + ex.funding.error, ex?.deposits?.error && "Nạp on-chain: " + ex.deposits.error, ex?.withdrawals?.error && "Rút on-chain: " + ex.withdrawals.error, ex?.cardBuys?.error && "Mua bằng thẻ: " + ex.cardBuys.error, bn?.extraError && "Hàm phụ: " + bn.extraError].filter(Boolean);
  const miss = [...new Set([...dep.miss, ...wd.miss])];
  const p2pItems = bn?.deposited?.p2pItems || [];
  const lastP2p = p2pItems.length ? Math.max(...p2pItems.map((x) => Number(x.date) || 0)) : 0;

  return (
    <Card className="!p-3 sm:!p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className="text-[13.5px] font-extrabold text-slate-800">Đối chiếu tiền nạp ↔ tài sản</span>
        <span className="min-w-0 truncate text-[11.5px] font-semibold text-slate-400">bỏ vào {fmtUsd(inUsd)} · còn {fmtUsd(now)} · chênh <span className={diff >= 0 ? "text-emerald-600" : "text-rose-600"}>{fmtUsdSigned(diff)}</span></span>
        <ChevronDown size={16} className={`ml-auto shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 divide-y divide-slate-100">
          {!ex && <div className="py-2 text-[12px] text-amber-700">Chưa đọc được Funding / nạp on-chain{bn?.extraError ? ` (${bn.extraError})` : ""} — bảng dưới chỉ có P2P + fiat.</div>}
          <div className="pb-1">
            <div className="py-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Tiền đã bỏ vào</div>
            <Row k="VND qua P2P + thẻ (đã trừ bán)" v={formatVND(depVnd)} sub={`≈ ${fmtUsd(vndUsd)} theo tỉ giá hiện tại ${fmtNum(vnd, 0)} đ/$ · ${p2pItems.length} lệnh P2P gần nhất${lastP2p ? ` (mới nhất ${dShort(lastP2p)})` : ""}${cardVnd.length ? ` · gồm ${cardVnd.length} lệnh mua bằng thẻ ${formatVND(cardVnd.reduce((s, x) => s + x.amount, 0))}` : ""}`} />
            {ex && card > 0 && <Row k="Mua coin bằng thẻ (USD)" v={fmtUsd(card)} sub={cardOther.length ? `còn tiền ${cardOther.join(", ")} chưa quy đổi` : null} />}
            {ex && <Row k="Coin nạp từ ví ngoài (on-chain)" v={fmtUsd(dep.v)} sub={`${(ex.deposits?.items || []).filter((x) => !x.internal).length} lần · quy theo giá hôm nay (ước tính)`} />}
            {ex && depInt.v > 0 && <Row k="Nhận nội bộ (Binance Pay / tài khoản khác)" v={fmtUsd(depInt.v)} sub="không cộng vào vốn bỏ vào" />}
            {ex && <Row k="Trừ: rút coin ra ví ngoài" v={"−" + fmtUsd(wd.v)} sub={`${(ex.withdrawals?.items || []).length} lần · gồm phí`} />}
            <Row k="Tổng vốn bỏ vào" v={fmtUsd(inUsd)} bold />
          </div>
          <div className="pb-1">
            <div className="py-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Tài sản đang có</div>
            <Row k="Spot" v={fmtUsd(tot.spot)} />
            <Row k="Earn" v={fmtUsd(tot.earn)} />
            <Row k="Futures (ví bot)" v={fmtUsd(tot.fut)} />
            <Row k="Funding" v={ex?.funding?.error ? "không đọc được" : fmtUsd(fundVal)} sub={ex?.funding?.assets?.length ? ex.funding.assets.map((a) => `${fmtNum(a.qty, 4, 0)} ${a.asset}`).join(" · ") : null} />
            <Row k="Tổng" v={fmtUsd(now)} bold />
          </div>
          <div className="pb-1">
            <div className="py-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Chênh lệch</div>
            <Row k="Tài sản − vốn bỏ vào" v={`${fmtUsdSigned(diff)}`} tone={diff >= 0 ? "text-emerald-600" : "text-rose-600"} bold />
            <Row k="Lãi/lỗ đang giữ (Spot, giá nay − giá vốn)" v={fmtUsdSigned(tot.upnl)} tone={tot.upnl >= 0 ? "text-emerald-600" : "text-rose-600"} />
            <Row k="Lãi đã chốt (chỉ coin còn đang giữ)" v={fmtUsdSigned(tot.realized)} tone={tot.realized >= 0 ? "text-emerald-600" : "text-rose-600"} />
            <Row k="Lãi/lỗ coin đã bán hết" v={ex2 ? fmtUsdSigned(exitedTotal) : ex2Err ? "lỗi" : "đang tính…"} tone={ex2 ? (exitedTotal >= 0 ? "text-emerald-600" : "text-rose-600") : "text-slate-400"}
              sub={ex2 ? `${ex2.rows.length} coin có lệnh (quét ${ex2.scanned} mã)${ex2.rows.length ? ": " + ex2.rows.slice(0, 4).map((r) => `${r.asset} ${fmtUsdSigned(r.realized)}`).join(" · ") : ""}` : ex2Err || "quét lịch sử lệnh Spot + Convert của các coin không còn giữ"} />
            <Row k="Lãi/lỗ Futures (đã chốt, sau phí + funding)" v={bt ? fmtUsdSigned(futPnl) : futErr ? "lỗi" : "đang tính…"} tone={bt ? (futPnl >= 0 ? "text-emerald-600" : "text-rose-600") : "text-slate-400"}
              sub={bt ? `${["REALIZED_PNL", "COMMISSION", "FUNDING_FEE"].filter((k) => bt[k]).map((k) => `${{ REALIZED_PNL: "chốt", COMMISSION: "phí", FUNDING_FEE: "funding" }[k]} ${fmtUsdSigned(bt[k].sum)}`).join(" · ")}${futTr != null ? ` · chuyển ròng vào Futures ${fmtUsdSigned(futTr)}` : ""}${fut.income.truncated ? " · có thể thiếu (nhiều lệnh)" : ""}${fut.income.okWins < fut.income.wins ? ` · đọc được ${fut.income.okWins}/${fut.income.wins} tháng` : ""}` : futErr || "đọc lịch sử thu nhập Futures của sàn"} />
            <Row k="Chưa giải thích được" v={ex2 && bt ? fmtUsdSigned(unexplained) : "…"} tone={!ex2 || !bt || Math.abs(unexplained) < 20 ? "text-slate-500" : "text-amber-700"}
              sub="gồm phí Spot, chênh tỉ giá VND lúc nạp, coin nạp/rút on-chain quy theo giá hôm nay, lệnh Spot với cặp BTC/BNB/ETH, coin bán mà không tìm thấy lệnh" />
          </div>
          {wl && (
            <div className="pb-1">
              <div className="py-1 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Mọi ví trên Binance (sàn báo)</div>
              {wl.filter((w) => w.usd > 0.005 || w.active).map((w) => <Row key={w.wallet} k={w.wallet} v={fmtUsd(w.usd)} tone={otherW.includes(w) ? "text-amber-600" : undefined} sub={otherW.includes(w) ? "chưa nằm trong tổng tài sản ở trên" : null} />)}
              {fut.wallets.coinm?.length > 0 && <Row k="COIN-M Futures" v={fut.wallets.coinm.map((c) => `${fmtNum(c.wallet, 4, 0)} ${c.asset}`).join(" · ")} tone="text-amber-600" />}
              {fut.wallets.subAccounts > 0 && <Row k="Tài khoản con" v={String(fut.wallets.subAccounts)} tone="text-amber-600" sub="tiền có thể nằm ở tài khoản con" />}
              {otherSum > 0 && <Row k="Ví khác chưa tính" v={fmtUsd(otherSum)} tone="text-amber-600" bold />}
              {fut.wallets.error && <div className="pt-1 text-[11.5px] text-amber-700">Không đọc được danh sách ví: {fut.wallets.error}</div>}
            </div>
          )}
          {(errs.length > 0 || miss.length > 0) && (
            <div className="space-y-1 pt-2 text-[11.5px] text-amber-700">
              {errs.map((e, i) => <div key={i} className="flex items-start gap-1.5 break-words"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {e}</div>)}
              {miss.length > 0 && <div className="flex items-start gap-1.5"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> Chưa có giá để quy đổi: {miss.join(", ")}</div>}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
