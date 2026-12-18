// Edge Function: qws-binance-extra — phần Binance mà qws-binance chưa đọc (chỉ ĐỌC, ký HMAC, chỉ CHỦ).
// 18/12 (sếp: "hiển thị cả số dư spot / funding và check lại số tiền nạp"):
//  • mặc định: funding (ví Funding) + deposits/withdrawals (nạp/rút coin ON-CHAIN, quét lùi ~2 năm) + cardBuys (mua bằng thẻ)
//  • action:"exited" (gọi khi mở bảng Đối chiếu): lãi/lỗ đã chốt của coin ĐÃ BÁN HẾT (qws-binance chỉ tính coin còn giữ) — body.held = coin đang giữ để loại trứng
//    body.since (ms, tuỳ chọn) = mốc "tính từ ngày" của sổ nạp: chỉ cộng lãi/lỗ của lệnh BÁN từ mốc đó (lệnh mua cũ vẫn dùng để tính giá vốn TB)
// Dùng chung secrets BINANCE_KEY, BINANCE_SECRET, OWNER_EMAIL với qws-binance. Mỗi phần tự bắt lỗi.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createHmac } from "node:crypto";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const SPOT = "https://api.binance.com";
const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const STABLE = new Set(["USDT", "USDC", "FDUSD", "BUSD", "TUSD", "USDP", "DAI"]);
const QUOTES = ["USDT", "FDUSD", "USDC", "BUSD"];

async function signed(method: string, path: string, params: string, KEY: string, SECRET: string) {
  const q = (params ? params + "&" : "") + "recvWindow=10000&timestamp=" + Date.now();
  const sig = createHmac("sha256", SECRET).update(q).digest("hex");
  const r = await fetch(SPOT + path + "?" + q + "&signature=" + sig, { method, headers: { "X-MBX-APIKEY": KEY } });
  let data: any = {};
  try { data = await r.json(); } catch (_) { data = {}; }
  return { ok: r.ok, status: r.status, data };
}
const bErr = (r: any) => (r && r.data && (r.data.msg || r.data.message)) || ("HTTP " + (r ? r.status : "?"));

async function pool<T, R>(items: T[], n: number, fn: (x: T, i: number) => Promise<R>) {
  const out: (R | undefined)[] = new Array(items.length);
  let i = 0;
  const worker = async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (_) { out[k] = undefined; } } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, worker));
  return out;
}

const DAY = 86400000;
const windows = (n: number) => Array.from({ length: n }, (_, i) => { const end = Date.now() - i * 90 * DAY; return [end - 90 * DAY + 1, end] as [number, number]; });

async function funding(KEY: string, SECRET: string) {
  const r = await signed("POST", "/sapi/v1/asset/get-funding-asset", "needBtcValuation=false", KEY, SECRET);
  if (!r.ok || !Array.isArray(r.data)) return { error: bErr(r), assets: [] };
  const assets = r.data.map((a: any) => ({ asset: a.asset, free: num(a.free), locked: num(a.locked), freeze: num(a.freeze), withdrawing: num(a.withdrawing) }))
    .map((a: any) => ({ ...a, qty: a.free + a.locked + a.freeze + a.withdrawing })).filter((a: any) => a.qty > 0);
  return { error: null, assets };
}

async function onchain(kind: "dep" | "wd", KEY: string, SECRET: string) {
  const path = kind === "dep" ? "/sapi/v1/capital/deposit/hisrec" : "/sapi/v1/capital/withdraw/history";
  const status = kind === "dep" ? "status=1" : "status=6"; // 1 = nạp thành công, 6 = rút hoàn tất
  let err: string | null = null, ok = 0;
  const lists = await pool(windows(9), 3, async ([s, e]) => {
    const r = await signed("GET", path, status + "&startTime=" + s + "&endTime=" + e + "&limit=1000", KEY, SECRET);
    if (!r.ok || !Array.isArray(r.data)) { err = bErr(r); return []; }
    ok++;
    return r.data;
  });
  const seen = new Set<string>(), items: any[] = [];
  for (const o of lists.flat() as any[]) {
    if (!o) continue;
    const t = kind === "dep" ? num(o.insertTime) : (Date.parse(String(o.applyTime || "").replace(" ", "T") + "Z") || 0);
    const id = String(o.txId || o.id || (o.coin + "|" + t + "|" + o.amount));
    if (seen.has(id)) continue; seen.add(id);
    items.push({ asset: o.coin, amount: num(o.amount), fee: kind === "wd" ? num(o.transactionFee) : 0, time: t, network: o.network || null, internal: !!o.transferType });
  }
  items.sort((a, b) => b.time - a.time);
  return { error: ok ? null : err, items: items.slice(0, 400) };
}

async function cardBuys(KEY: string, SECRET: string) {
  let err: string | null = null, ok = 0;
  const lists = await pool(windows(9), 3, async ([s, e]) => {
    const r = await signed("GET", "/sapi/v1/fiat/payments", "transactionType=0&beginTime=" + s + "&endTime=" + e + "&rows=500", KEY, SECRET);
    if (!r.ok) { err = bErr(r); return []; }
    ok++;
    return r.data && Array.isArray(r.data.data) ? r.data.data : [];
  });
  const items: any[] = [];
  for (const o of lists.flat() as any[]) {
    if (!o || String(o.status || "").toLowerCase() !== "completed") continue;
    items.push({ fiat: o.fiatCurrency, amount: num(o.sourceAmount || o.amount), crypto: o.cryptoCurrency, got: num(o.obtainAmount), time: num(o.createTime) });
  }
  items.sort((a, b) => b.time - a.time);
  return { error: ok ? null : err, items: items.slice(0, 200) };
}

// ===== Coin ĐÃ BÁN HẾT: lãi/lỗ đã chốt (giá vốn TB gia quyền theo thời gian, giống qws-binance) =====
const COMMON = ["BTC", "ETH", "BNB", "SOL", "XRP", "ADA", "DOGE", "TRX", "AVAX", "LINK", "DOT", "MATIC", "POL", "LTC", "BCH", "ATOM", "UNI", "NEAR", "APT", "ARB", "OP", "INJ", "SUI", "FIL", "ETC", "XLM", "HBAR", "ICP", "AAVE", "MKR", "SAND", "MANA", "AXS", "GALA", "EGLD", "THETA", "GRT", "CRV", "LDO", "RUNE", "VET", "ALGO", "FTM", "SHIB", "PEPE", "WLD", "TIA", "SEI", "JUP", "ENA", "TON", "FET", "RNDR", "RENDER", "IMX", "STX", "PENDLE", "WIF", "BONK", "FLOKI", "EDU", "ZEC", "DASH", "XMR", "EOS", "NEO", "ONT", "QTUM", "ZIL", "ENJ", "CHZ", "1INCH", "COMP", "SNX", "YFI", "SUSHI", "BAL", "KAVA", "ROSE", "ONE", "CELO", "KSM", "FLOW", "MINA", "CFX", "OCEAN", "BLUR", "PYTH", "STRK", "DYDX", "GMT", "APE", "LUNC", "LUNA", "FTT", "TWT", "CAKE", "ARKM", "ORDI", "NOT", "DOGS", "PEOPLE", "JASMY", "ANKR", "BAND", "BAT", "ZRX", "LRC", "ICX", "IOTA", "IOST", "WAVES", "XTZ", "RVN", "SC", "FXS", "CVX", "SSV", "API3", "MASK", "JTO", "W", "ETHFI", "ZK", "IO", "ZRO", "OM", "PENGU", "TRUMP", "VIRTUAL", "PNUT", "TURBO", "BOME", "MEME", "ONDO", "HYPE", "S", "GRASS", "KAITO"];

function costBasis(asset: string, events: any[], since = 0) {
  events.sort((a, b) => a.time - b.time || (a.id || 0) - (b.id || 0));
  let q = 0, cost = 0, realized = 0, fees = 0, unmatched = 0, buyUsd = 0, sellUsd = 0, trades = 0;
  for (const e of events) {
    const inR = e.time >= since; // chỉ cộng kết quả của lệnh từ mốc "tính từ ngày"; lệnh cũ vẫn dùng để tính giá vốn
    const feeQuote = e.fee && e.feeAsset === e.quoteAsset ? e.fee : 0;
    const feeBase = e.fee && e.feeAsset === asset ? e.fee : 0;
    if (inR) { fees += feeQuote + feeBase * e.price; trades++; }
    if (e.side === "BUY") {
      q += Math.max(0, e.qty - feeBase); cost += e.quote + feeQuote; if (inR) buyUsd += e.quote;
    } else {
      const avg = q > 0 ? cost / q : 0, m = Math.min(e.qty, q);
      if (inR) realized += (e.price - avg) * m - feeQuote;
      cost -= avg * m; q -= m; if (inR) sellUsd += e.quote;
      if (e.qty > m && inR) unmatched += e.qty - m;
      if (feeBase > 0 && q > 0) { const f = Math.min(feeBase, q); if (inR) realized -= avg * f; cost -= avg * f; q -= f; }
    }
    if (q < 1e-12) { q = 0; cost = 0; }
  }
  return { realized, fees, unmatched, buyUsd, sellUsd, leftQty: q, trades };
}

async function pairTrades(asset: string, quote: string, KEY: string, SECRET: string) {
  const sym = asset + quote, all: any[] = [];
  let fromId = 0, truncated = false, err: string | null = null;
  for (let page = 0; page < 5; page++) {
    const r = await signed("GET", "/api/v3/myTrades", "symbol=" + sym + "&fromId=" + fromId + "&limit=1000", KEY, SECRET);
    if (!r.ok || !Array.isArray(r.data)) { if (!(r.data && r.data.code === -1121)) err = sym + ": " + bErr(r); break; }
    for (const tr of r.data) all.push({ time: num(tr.time), side: tr.isBuyer ? "BUY" : "SELL", qty: num(tr.qty), price: num(tr.price), quote: num(tr.quoteQty), fee: num(tr.commission), feeAsset: tr.commissionAsset || null, quoteAsset: quote, id: num(tr.id) });
    if (r.data.length < 1000) break;
    fromId = num(r.data[r.data.length - 1].id) + 1;
    if (page === 4) truncated = true;
  }
  return { list: all, truncated, err };
}

async function convertEvents(KEY: string, SECRET: string) {
  const now = Date.now(), byAsset: Record<string, any[]> = {}, seen = new Set<string>();
  const wins = Array.from({ length: 13 }, (_, i) => { const end = now - i * 30 * DAY; return [end - 30 * DAY + 1, end] as [number, number]; });
  const lists = await pool(wins, 4, async ([s, e]) => {
    const r = await signed("GET", "/sapi/v1/convert/tradeFlow", "startTime=" + s + "&endTime=" + e + "&limit=1000", KEY, SECRET);
    return r.ok && r.data && Array.isArray(r.data.list) ? r.data.list : [];
  });
  const push = (a: string, ev: any) => { (byAsset[a] ||= []).push(ev); };
  for (const o of lists.flat() as any[]) {
    if (!o || (o.orderStatus && o.orderStatus !== "SUCCESS")) continue;
    const id = String(o.orderId || o.quoteId || "");
    if (id) { if (seen.has(id)) continue; seen.add(id); }
    const fa = o.fromAsset, ta = o.toAsset, fx = num(o.fromAmount), tx = num(o.toAmount), t = num(o.createTime);
    if (!(fx > 0) || !(tx > 0)) continue;
    if (QUOTES.includes(fa) && !STABLE.has(ta)) push(ta, { time: t, side: "BUY", qty: tx, price: fx / tx, quote: fx, fee: 0, feeAsset: null, quoteAsset: fa });
    else if (QUOTES.includes(ta) && !STABLE.has(fa)) push(fa, { time: t, side: "SELL", qty: fx, price: tx / fx, quote: tx, fee: 0, feeAsset: null, quoteAsset: ta });
  }
  return byAsset;
}

async function exited(held: string[], since: number, KEY: string, SECRET: string) {
  const heldSet = new Set(held.map((x) => String(x).toUpperCase()));
  const [dep, wd, card, conv] = await Promise.all([onchain("dep", KEY, SECRET).catch(() => ({ items: [] })), onchain("wd", KEY, SECRET).catch(() => ({ items: [] })), cardBuys(KEY, SECRET).catch(() => ({ items: [] })), convertEvents(KEY, SECRET).catch(() => ({}))]);
  const known = new Set<string>([...(dep.items || []).map((x: any) => x.asset), ...(wd.items || []).map((x: any) => x.asset), ...(card.items || []).map((x: any) => x.crypto), ...Object.keys(conv)]);
  const strong = [...known].filter((a) => a && !STABLE.has(a) && !heldSet.has(a)).slice(0, 40);
  const weak = COMMON.filter((a) => !STABLE.has(a) && !heldSet.has(a) && !known.has(a));
  const errors: string[] = [];
  const jobs = [...strong.map((a) => [a, QUOTES] as [string, string[]]), ...weak.map((a) => [a, ["USDT"]] as [string, string[]])];
  const rows: any[] = [];
  await pool(jobs, 6, async ([asset, quotes]) => {
    const events: any[] = [...((conv as any)[asset] || [])];
    const per = await Promise.all(quotes.map((q) => pairTrades(asset, q, KEY, SECRET)));
    let trunc = false;
    for (const t of per) { events.push(...t.list); if (t.truncated) trunc = true; if (t.err && errors.length < 5) errors.push(t.err); }
    if (!events.length) return;
    const cb = costBasis(asset, events, since);
    if (since && !cb.trades) return; // không có lệnh nào từ mốc → bỏ khỏi danh sách
    rows.push({ asset, realized: cb.realized, fees: cb.fees, trades: cb.trades, buyUsd: cb.buyUsd, sellUsd: cb.sellUsd, leftQty: cb.leftQty, unmatched: cb.unmatched, truncated: trunc });
  });
  rows.sort((a, b) => a.realized - b.realized);
  return { rows, total: rows.reduce((s, r) => s + r.realized, 0), scanned: jobs.length, since: since || null, errors, updatedAt: Date.now() };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const KEY = Deno.env.get("BINANCE_KEY"), SECRET = Deno.env.get("BINANCE_SECRET");
  const OWNER = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (!KEY || !SECRET) return json({ error: "Chua cau hinh BINANCE_KEY/SECRET" }, 500);
  let email = "";
  try {
    const ur = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { Authorization: req.headers.get("Authorization") || "", apikey: Deno.env.get("SUPABASE_ANON_KEY") || "" } });
    email = ur.ok ? String((await ur.json()).email || "").toLowerCase() : "";
  } catch (_) { email = ""; }
  if (!email) return json({ error: "Chua dang nhap" }, 401);
  if (!OWNER || email !== OWNER) return json({ error: "Chi chu workspace duoc xem vi" }, 403);
  let body: any = null;
  try { body = req.method === "POST" ? await req.clone().json() : null; } catch (_) { body = null; }
  try {
    if (body && body.action === "exited") {
      const held = Array.isArray(body.held) ? body.held.filter((x: unknown) => typeof x === "string" && /^[A-Za-z0-9]{1,20}$/.test(x)).slice(0, 200) : [];
      const since = Number.isFinite(Number(body.since)) && Number(body.since) > 0 ? Number(body.since) : 0;
      return json({ exited: await exited(held, since, KEY, SECRET) });
    }
    const safe = <T,>(p: Promise<T>, fb: (e: string) => T) => p.catch((e) => fb(String(e)));
    const [fund, dep, wd, card] = await Promise.all([
      safe(funding(KEY, SECRET), (e) => ({ error: e, assets: [] })),
      safe(onchain("dep", KEY, SECRET), (e) => ({ error: e, items: [] })),
      safe(onchain("wd", KEY, SECRET), (e) => ({ error: e, items: [] })),
      safe(cardBuys(KEY, SECRET), (e) => ({ error: e, items: [] })),
    ]);
    return json({ version: 1, funding: fund, deposits: dep, withdrawals: wd, cardBuys: card, updatedAt: Date.now() });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
