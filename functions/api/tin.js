// 09/12/2026 sếp: "phần thị trường tôi muốn tích hợp thêm tin tức tài chính" — máy chủ nhỏ của Cloudflare Pages (chạy cùng web, 0đ):
//   /api/tin?loai=tin   → tiêu đề tin mới từ RSS công khai + thông báo chính chủ Binance (gom, bỏ trùng, gắn mã BTC/ETH/XAU/USD…)
//   /api/tin?loai=lich  → lịch kinh tế tuần này (Forex Factory), chỉ sự kiện ảnh hưởng Cao/Trung bình
// Chỉ lấy tiêu đề + nguồn + giờ + đường dẫn (không chép bài). Nhớ đệm ở Cloudflare: tin 5 phút, lịch 60 phút (Forex Factory chỉ cho ≤ 1 lần/giờ),
// lỗi nguồn → trả bản cũ (tin giữ 12 giờ, lịch 3 ngày), nhớ lỗi 10 phút để không gọi dồn. Không cần khoá API nào. Nguồn đã thử 09/12: CoinDesk hay trả 429 nên để cuối, lỗi thì bỏ qua.
const UA = "Mozilla/5.0 (compatible; QWS-News/1.0; +https://boss.2bkin.io.vn)";
const FEEDS = [
  { src: "Cointelegraph", url: "https://cointelegraph.com/rss", lang: "en" },
  { src: "The Block", url: "https://www.theblock.co/rss.xml", lang: "en" },
  { src: "Decrypt", url: "https://decrypt.co/feed", lang: "en" },
  { src: "Vietstock", url: "https://vietstock.vn/759/hang-hoa/vang-va-kim-loai-quy.rss", lang: "vi" },
  { src: "Vietstock", url: "https://vietstock.vn/4309/tien-ky-thuat-so.rss", lang: "vi" },
  { src: "Vietstock", url: "https://vietstock.vn/772/the-gioi/tai-chinh-quoc-te.rss", lang: "vi" },
  { src: "CafeF", url: "https://cafef.vn/tai-chinh-quoc-te.rss", lang: "vi" },
  { src: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/", lang: "en" },
];
const BINANCE = "https://www.binance.com/bapi/composite/v1/public/cms/article/list/query?type=1&pageNo=1&pageSize=10";
const FF = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
// Forex Factory hay chặn IP Cloudflare (429) → bản GitHub Actions tải hộ 3 giờ/lần (.github/workflows/lich-kinh-te.yml, nhánh data)
const FF_MIRROR = "https://raw.githubusercontent.com/kelvinmarketer-alt/quang-workspace/data/lich.json";

// Gắn mã theo từ khoá trong tiêu đề — app lọc "tin của mã đang xem" bằng các nhãn này
const TAGS = [
  ["BTC", /\b(bitcoin|btc)\b/i], ["ETH", /\b(ethereum|ether|eth)\b/i], ["SOL", /\b(solana|sol)\b/i], ["XRP", /\b(xrp|ripple)\b/i],
  ["BNB", /\b(bnb|binance coin)\b/i], ["DOGE", /\b(dogecoin|doge)\b/i],
  ["XAU", /\b(gold|xau)\b|vàng/i], ["XAG", /\b(silver|xag)\b|\bbạc\b/i], ["OIL", /\b(oil|crude|brent|wti|opec)\b|dầu/i],
  ["USD", /\b(fed|fomc|powell|cpi|ppi|nfp|payrolls?|treasury|dollar|usd|inflation)\b|lãi suất|lạm phát|đô la|đồng usd/i],
  ["EUR", /\b(ecb|euro|eur)\b|châu âu/i], ["GBP", /\b(boe|pound|sterling|gbp)\b|bảng anh/i], ["JPY", /\b(boj|yen|jpy)\b|yên nhật/i],
];
const tagsOf = (t) => TAGS.filter(([, re]) => re.test(t)).map(([k]) => k);

const unx = (s) => String(s || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/<[^>]+>/g, "")
  .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, "\"").replace(/&#0?39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/\s+/g, " ").trim();
const pick = (xml, tag) => { const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i")); return m ? unx(m[1]) : ""; };

async function getText(url, ms = 8000, ttl = 120) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  // cacheTtlByStatus: chỉ nhớ bản 200 ở Cloudflare (dùng chung giữa các lượt), lỗi 429/5xx không nhớ
  try { const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/rss+xml, application/xml, text/xml, application/json, */*" }, signal: ac.signal, cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": ttl, "300-599": 0 } } }); if (!r.ok) throw new Error(r.status === 429 ? "Forex Factory đang giới hạn lượt tải" : `${r.status}`); return await r.text(); }
  finally { clearTimeout(t); }
}

async function rss(f) {
  const xml = await getText(f.url);
  const items = xml.split(/<item[\s>]/i).slice(1, 21);
  return items.map((it) => {
    const t = pick(it, "title"), url = pick(it, "link") || pick(it, "guid"), at = Date.parse(pick(it, "pubDate") || pick(it, "dc:date")) || null;
    return t && /^https?:\/\//.test(url) ? { t, url, at, src: f.src, lang: f.lang, tags: tagsOf(t) } : null;
  }).filter(Boolean);
}
async function binance() {
  const j = JSON.parse(await getText(BINANCE));
  const out = [];
  for (const c of j?.data?.catalogs || []) {
    // Chỉ giữ mục ảnh hưởng giá: niêm yết / huỷ niêm yết / tin chính thức. Bỏ khuyến mãi, airdrop, tiền pháp định.
    if (!/listing|delist|binance news/i.test(c.catalogName || "") || /fiat/i.test(c.catalogName || "")) continue;
    for (const a of c.articles || []) {
    const t = String(a.title || "").trim(); if (!t || !a.code) continue;
    const coins = [...t.matchAll(/\(([A-Z0-9]{2,10})\)/g)].map((m) => m[1]);
    out.push({ t, url: `https://www.binance.com/en/support/announcement/detail/${a.code}`, at: a.releaseDate || null, src: "Binance", lang: "en", cat: c.catalogName || "", hot: /delist/i.test(`${c.catalogName} ${t}`), tags: [...new Set([...tagsOf(t), ...coins])] });
    }
  }
  return out;
}
async function news() {
  const res = await Promise.allSettled([binance(), ...FEEDS.map(rss)]);
  const seen = new Set(), all = [];
  for (const r of res) if (r.status === "fulfilled") for (const x of r.value) {
    const k = x.t.toLowerCase().replace(/[^a-z0-9à-ỹ]+/g, " ").slice(0, 80);
    if (seen.has(k)) continue; seen.add(k); all.push(x);
  }
  const ok = res.map((r, i) => ({ src: i === 0 ? "Binance" : FEEDS[i - 1].src, ok: r.status === "fulfilled" && r.value.length > 0 }));
  all.sort((a, b) => (b.at || 0) - (a.at || 0));
  return { items: all.slice(0, 120), sources: ok };
}
async function calendar() {
  let list;
  try {
    const txt = await getText(FF, 10000, 3600);
    if (!txt.trim().startsWith("[")) throw new Error("Forex Factory tạm khoá (gọi quá nhiều)"); // khoá → trả HTML
    list = JSON.parse(txt);
  } catch (e) {
    const txt = await getText(FF_MIRROR, 8000, 600).catch(() => { throw e; });
    list = JSON.parse(txt);
    // bản sao cũ quá 8 ngày (Actions ngừng chạy) → coi như không có
    const newest = Math.max(...list.map((x) => Date.parse(x.date) || 0));
    if (!(newest > Date.now() - 8 * 864e5)) throw e;
  }
  return { items: list.filter((e) => e.impact === "High" || e.impact === "Medium").map((e) => ({ t: e.title, cur: e.country, at: Date.parse(e.date) || null, impact: e.impact === "High" ? "cao" : "vừa", forecast: e.forecast || "", previous: e.previous || "" })).sort((a, b) => (a.at || 0) - (b.at || 0)) };
}

const json = (obj, status = 200, maxAge = 60) => new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": `public, max-age=${maxAge}` } });

export async function onRequestGet({ request, waitUntil }) {
  const url = new URL(request.url), loai = url.searchParams.get("loai") === "lich" ? "lich" : "tin";
  const ttl = loai === "lich" ? 3600 : 300;
  const cache = caches.default;
  const kFresh = new Request(`${url.origin}/api/tin?loai=${loai}&v=1`), kStale = new Request(`${url.origin}/api/tin?loai=${loai}&v=1&cu=1`);
  const kFail = new Request(`${url.origin}/api/tin?loai=${loai}&v=1&loi=1`);
  const hit = await cache.match(kFresh);
  if (hit) return hit;
  // Vừa lỗi (vd Forex Factory 429) → 10 phút không gọi lại nguồn, trả bản cũ — gọi dồn chỉ làm bị khoá lâu hơn
  const failed = await cache.match(kFail);
  if (failed) { const old = await cache.match(kStale); if (old) { const d = await old.json(); return json({ ...d, stale: true, err: await failed.text() }, 200, 60); } return json({ items: [], err: await failed.text() }, 502, 60); }
  try {
    const data = { ...(loai === "lich" ? await calendar() : await news()), at: Date.now() };
    if (!data.items.length) throw new Error("Không nguồn nào trả dữ liệu");
    const body = JSON.stringify(data), h = { "content-type": "application/json; charset=utf-8" };
    waitUntil(Promise.all([
      cache.put(kFresh, new Response(body, { headers: { ...h, "cache-control": `public, max-age=${ttl}` } })),
      cache.put(kStale, new Response(body, { headers: { ...h, "cache-control": `public, max-age=${loai === "lich" ? 259200 : 43200}` } })), // lịch giữ 3 ngày, tin 12 giờ
    ]));
    return new Response(body, { headers: { ...h, "cache-control": "public, max-age=60" } });
  } catch (e) {
    waitUntil(cache.put(kFail, new Response(String(e.message || e), { headers: { "cache-control": "public, max-age=600" } })));
    const old = await cache.match(kStale);
    if (old) { const d = await old.json(); return json({ ...d, stale: true, err: String(e.message || e) }, 200, 60); }
    return json({ items: [], err: String(e.message || e) }, 502, 30);
  }
}
