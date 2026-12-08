// BOT GIAO DỊCH FUTURES theo đúng bộ luật tab "Demo tự động" của Quang Workspace (lib/paperBot.js chép từ app).
// - Tín hiệu tính trên GIÁ THẬT (fapi.binance.com), lệnh đặt lên MODE=testnet (tiền ảo) hoặc live (tiền thật).
// - Mỗi tín hiệu = LỆNH CHỜ (limit) ở giá đóng nến tín hiệu, hết hạn 3 nến chưa khớp → huỷ. Khớp → đặt SL (Stop-Market) + TP (Take-Profit-Market) đóng toàn bộ vị thế.
// - Quản lý rủi ro: % vốn/lệnh, tối đa N vị thế, 1 vị thế/cặp, đòn bẩy trần, dừng ngày khi lỗ X%, đóng khi giữ quá lâu (time stop).
// - Dừng khẩn: tạo file data/STOP (hoặc lệnh "Dừng" từ app) → huỷ lệnh chờ, không mở lệnh mới (vị thế đang mở giữ nguyên SL/TP).
// - "Đóng / huỷ từng lệnh" từ app (command.manual[id].close): đóng MARKET đúng KL trên sàn hoặc huỷ lệnh chờ (manualClose).
// - "Đóng tất cả" từ app (command.closeAllAt): huỷ mọi lệnh + đóng vị thế các cặp của bot trong ví Futures (KHÔNG đụng Spot).
// - Báo về app: trạng thái (dòng 'status'), lịch sử lệnh đã đóng (dòng 'history'), thông báo đẩy về điện thoại (qws-send-push).
// Chạy: npm start · thử không đặt lệnh: npm run dry · 1 vòng: npm run once
import fs from "node:fs";
import { checkManual } from "./manual.js";
import { fillText, pendingText, partialText, closeText } from "./pushText.js";
import crypto from "node:crypto";
import { makeClient, MAIN, sleep, noteBan, banLeft, banReason, isBanMsg } from "./binance.js";
import { runSession, cfgOf, SYMBOLS, TFS, symOf, finalize, statsOf } from "./paperBot.js";
import { pushStatus, pushAlive, readCommand, readDemoSession, readRulesLog, readStatus, pushHistory, notify, lastPush_, commandStamp } from "./report.js";
import { checkUpdate, markHealthy, updateInfo, rolledBack } from "./updater.js";

const DRY = process.argv.includes("--dry"), ONCE = process.argv.includes("--once");
const ENV = (k, d) => (process.env[k] && process.env[k].trim() !== "" ? Number(process.env[k]) : d);
const num = (v, d) => (v === undefined || v === null || v === "" || !isFinite(Number(v)) ? d : Number(v));
// Cài đặt chạy: ƯU TIÊN cài đặt trong app (Coin → Bot thật → Cài đặt), không có thì lấy .env
let MODE = (process.env.MODE || "testnet").trim(), RISK = ENV("RISK_PCT", 2), MAX_OPEN = ENV("MAX_OPEN", 3), DAILY_STOP = ENV("DAILY_STOP_PCT", 6), MAX_LEV = ENV("MAX_LEV", 20), CAP = ENV("CAPITAL_CAP", 0);
const STATE_F = "data/state.json", LOG_F = "data/trades.jsonl", STOP_F = "data/STOP", KEY_F = "data/bot-key.json";
const VN = 7 * 3600000;
const now = () => Date.now();
const stamp = (t = now()) => new Date(t + VN).toISOString().slice(0, 19).replace("T", " ");
const log = (...a) => console.log(`[${stamp()}]`, ...a);
fs.mkdirSync("data", { recursive: true });
// Định dạng số kiểu Việt Nam (1.234,56) cho thông báo
const vn = (v, d) => Number(v).toLocaleString("vi-VN", { minimumFractionDigits: d, maximumFractionDigits: d });
const px = (v) => Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 8 });
const sgn = (v, d) => `${v > 0 ? "+" : ""}${vn(v, d)}`;
const dur = (ms) => { const m = Math.round(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d} ngày ${h % 24} giờ` : h ? `${h} giờ ${m % 60} phút` : `${m} phút`; };
const dirStr = (s) => (s === 1 ? "LONG" : "SHORT");
const modeLbl = (m) => ((m || MODE) === "live" ? "Tiền thật" : "Testnet");
// Mã luật đang chạy (12 ký tự đầu sha256 của lib/paperBot.js) → app so với luật Demo hiện tại
const RULES_HASH = (() => { try { return crypto.createHash("sha256").update(fs.readFileSync(new URL("./paperBot.js", import.meta.url))).digest("hex").slice(0, 12); } catch { return null; } })();

// Cặp khoá mã hoá RIÊNG của máy này: app mã hoá khoá API bằng khoá CÔNG KHAI, chỉ máy này (khoá bí mật) giải được
function machineKeys() {
  try { return JSON.parse(fs.readFileSync(KEY_F, "utf8")); } catch { /* tạo mới */ }
  const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const k = { pub: publicKey.export({ type: "spki", format: "der" }).toString("base64"), priv: privateKey.export({ type: "pkcs8", format: "pem" }) };
  fs.writeFileSync(KEY_F, JSON.stringify(k)); return k;
}
const MK = machineKeys(), PUB_FP = crypto.createHash("sha256").update(MK.pub).digest("hex").slice(0, 16);
const decrypt = (b64) => crypto.privateDecrypt({ key: MK.priv, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(b64, "base64")).toString("utf8");

// Thông báo đẩy về điện thoại: tắt được trong app (config.notify = false); chống gửi trùng theo tag; chế độ thử chỉ ghi log
const sentTags = new Set();
function note(title, body, tag, url) {
  if (appCfg.notify === false || (tag && sentTags.has(tag))) return;
  if (tag) { if (sentTags.size > 2000) sentTags.clear(); sentTags.add(tag); }
  if (DRY) { log(`🔔 [thử, không gửi] ${title} — ${body}`); return; }
  notify(title, body, tag, url).catch(() => {});
}

// 01/12: khoá API / tài khoản sàn không dùng được (vd IP nhà mạng máy bot đổi → Binance -2015) → bot im lặng không vào lệnh cả tuần.
// Nay báo điện thoại: lỗi kéo dài ≥ 3 phút mới báo (bỏ qua mạng chập chờn), còn lỗi thì nhắc lại mỗi 6 giờ; dùng lại được → báo "đã kết nối lại".
const KEY_ALERT_AFTER = 180000, KEY_ALERT_EVERY = 6 * 3600000;
const isKeyErr = (m) => /Invalid API-key|\((-2015|-2014|-2008|-1022)\)/i.test(String(m || ""));
const vnTime = (t) => new Date(t).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
let keyBad = null; // { since, sentAt, msg } — đang chờ vì khoá/tài khoản lỗi
function watchKey() {
  if (DRY) return;
  if (waiting) {
    if (!keyBad) keyBad = { since: now(), sentAt: 0 };
    keyBad.msg = waiting;
    const due = keyBad.sentAt ? now() - keyBad.sentAt >= KEY_ALERT_EVERY : now() - keyBad.since >= KEY_ALERT_AFTER;
    if (!due) return;
    keyBad.sentAt = now();
    const ip = isKeyErr(waiting) && String(waiting).match(/request ip:\s*([0-9a-f.:]+)/i)?.[1];
    const title = /khoá api/i.test(waiting) ? "⚠ Bot coin không vào lệnh được: khoá API lỗi" : "⚠ Bot coin đang chờ, chưa vào lệnh được";
    const body = ip
      ? `Binance từ chối khoá API của bot. IP máy bot hiện là ${ip} → vào Binance › Quản lý API › khoá của bot › thêm IP này. Lỗi từ ${vnTime(keyBad.since)}, bot tự thử lại.`
      : `${String(waiting).slice(0, 150)} · từ ${vnTime(keyBad.since)}`;
    log(`🔔 Báo điện thoại: ${title} — ${body}`);
    note(title, body, `qws-bot-key-${keyBad.since}-${keyBad.sentAt}`);
  } else if (ex && keyBad) {
    if (keyBad.sentAt) note("✅ Bot coin đã kết nối lại sàn", `Khoá API dùng được, bot quét và vào lệnh bình thường (lỗi kéo dài ${dur(now() - keyBad.since)}).`, `qws-bot-keyok-${keyBad.since}`);
    keyBad = null;
  }
}

let ghToken = null, healthy = false, lastForce = 0, posPnl = {}, wallet = null;
let ex = DRY ? makeClient({ mode: MODE }) : null, curKey = "", waiting = null, keySrc = null, appCfg = {}, lastCmd = null;
// Đọc lệnh + cài đặt từ app → áp dụng; đổi chế độ testnet↔thật thì THOÁT để vòng chạy khởi động lại sạch
async function resolveRun(first) {
  const cmd = await readCommand().catch(() => null); lastCmd = cmd;
  const c = (appCfg = cmd?.config || {});
  const mode = c.mode === "live" || c.mode === "testnet" ? c.mode : (process.env.MODE || "testnet").trim();
  if (!first && mode !== MODE) { log(`🔁 App đổi chế độ ${MODE} → ${mode}: khởi động lại bot`); await pushStatus({ mode: MODE, at: now(), waiting: "Đang khởi động lại để đổi chế độ…", pubKey: MK.pub, pubFp: PUB_FP }, true).catch(() => {}); process.exit(0); }
  MODE = mode;
  riskFrom(c); CAP = num(c.capitalCap, ENV("CAPITAL_CAP", 0));
  // token GitHub (chỉ đọc) cho tự cập nhật: từ app (mã hoá) hoặc GITHUB_TOKEN trong .env
  ghToken = process.env.GITHUB_TOKEN?.trim() || null;
  const g = cmd?.keys?.github; if (g?.token && (!g.pubFp || g.pubFp === PUB_FP)) { try { ghToken = decrypt(g.token); } catch { /* bỏ qua */ } }
  if (DRY) { waiting = null; return cmd; }
  let key = null, secret = null, src = null; waiting = null;
  const k = cmd?.keys?.[MODE];
  if (k?.key && k?.secret) {
    if (k.pubFp && k.pubFp !== PUB_FP) waiting = "Khoá API trong app được mã hoá cho MÁY KHÁC (máy bot đã cài lại) — nhập lại khoá trong app";
    else { try { key = decrypt(k.key); secret = decrypt(k.secret); src = "app"; } catch { waiting = "Không giải mã được khoá API — nhập lại khoá trong app"; } }
  } else if (process.env.BINANCE_KEY && process.env.BINANCE_SECRET && (process.env.MODE || "testnet").trim() === MODE) { key = process.env.BINANCE_KEY.trim(); secret = process.env.BINANCE_SECRET.trim(); src = ".env"; }
  if (MODE === "live" && !(c.liveConfirmedAt || process.env.I_UNDERSTAND_REAL_MONEY)) waiting = "Chưa xác nhận chạy TIỀN THẬT trong app";
  if (!key && !waiting) waiting = `Chưa có khoá API ${MODE === "live" ? "THẬT" : "Testnet"} — nhập trong app: Coin → Bot thật → Cài đặt`;
  if (waiting) { if (ex) log(`⏸ ${waiting}`); ex = null; curKey = ""; return cmd; }
  if (key + secret !== curKey) { // khoá mới → kết nối + kiểm tra
    const cli = makeClient({ mode: MODE, key, secret });
    try {
      await cli.syncTime(); await cli.balance();
      const dual = await cli.positionMode();
      if (dual.dualSidePosition) { waiting = "Tài khoản đang ở chế độ Hedge (2 chiều) — vào Binance Futures → Cài đặt → Chế độ vị thế → Một chiều"; ex = null; curKey = ""; return cmd; }
      ex = cli; curKey = key + secret; keySrc = src;
      log(`🔑 Đã kết nối ${MODE === "live" ? "SÀN THẬT" : "Testnet"} bằng khoá từ ${src === "app" ? "app" : ".env"} (…${key.slice(-4)}) · vốn tính khối lượng ${(await equityUsd()).toFixed(2)} USDT`);
    } catch (e) { waiting = `Khoá API ${MODE === "live" ? "thật" : "Testnet"} không dùng được: ${e.message}`; ex = null; curKey = ""; }
  }
  return cmd;
}

// Trạng thái lưu đĩa: không mất khi khởi động lại máy
let S = { handled: {}, active: {} };
function initState() {
  try { S = JSON.parse(fs.readFileSync(STATE_F, "utf8")); } catch { S = { handled: {}, active: {}, startedAt: now() }; }
  // Đổi chế độ (testnet ↔ tiền thật) → cất trạng thái cũ, bắt đầu sạch (không đem lệnh testnet sang sàn thật)
  if (S.mode && S.mode !== MODE) { const old = S.mode; fs.renameSync(STATE_F, `data/state-${old}-${Date.now()}.json`); S = { handled: {}, active: {}, startedAt: Date.now() }; console.log(`Đổi chế độ ${old} → ${MODE}: đã cất trạng thái cũ, bắt đầu sạch`); }
  S.mode = MODE;
  // Lệnh "Đóng tất cả" đã có từ trước khi bot có trạng thái này (cài mới/đổi chế độ/bản cũ) mà đã quá 10 phút → coi như đã xử lý, không chạy lại
  if (S.closeAllHandled == null) { const c = Number(lastCmd?.closeAllAt) || 0; S.closeAllHandled = c && now() - c > 600000 ? c : 0; }
  if (S.testHandled == null) { const c = Number(lastCmd?.testTradeAt) || 0; S.testHandled = c && now() - c > 1800000 ? c : 0; } // lệnh thử cũ (>30 phút) → không chạy lại
}
const save = () => fs.writeFileSync(STATE_F, JSON.stringify(S, null, 2));
const journal = (o) => { const e = { at: stamp(), ...o }; fs.appendFileSync(LOG_F, JSON.stringify(e) + "\n"); S.events = [e, ...(S.events || [])].slice(0, 60); };

// Lịch sử lệnh ĐÃ ĐÓNG (mới nhất trước, tối đa 1000) → dòng 'history' trên Supabase. Khởi động: dựng lại từ data/trades.jsonl
const HIST_MAX = 1000;
let HIST = [], histDirty = true, histTry = 0;
const vnMs = (s) => { const t = Date.parse(`${String(s).replace(" ", "T")}Z`); return isFinite(t) ? t - VN : null; }; // "2026-10-20 23:58:01" (giờ VN) → ms
const r4 = (v, d = 4) => (v == null || !isFinite(Number(v)) ? null : Number(Number(v).toFixed(d)));
const histRow = (e, exitAt) => ({ id: e.id, coin: e.coin, tf: e.tf, setup: e.setup, side: e.side, lim: e.lim, exit: e.exit ?? null, sl: e.sl, tp: e.tp, qty: e.filledQty || e.qty, riskUsd: r4(e.riskUsd), openedAt: e.openedAt || null, exitAt, pnl: r4(e.pnl), R: r4(e.R, 3), reason: e.reason || null, mode: e.mode || null, why3: e.why3 || null, sl0: e.dist > 0 && e.lim > 0 ? r4(e.lim - e.side * e.dist, 8) : null }); // 09/12: lý do vào + SL gốc → popup "vì sao vào" không cần Demo
function loadHistory() {
  let txt = ""; try { txt = fs.readFileSync(LOG_F, "utf8"); } catch { return; }
  const out = [];
  for (const l of txt.split("\n")) {
    if (!l.includes('"ev":"close"')) continue;
    try { const e = JSON.parse(l); if (e.ev === "close") out.push(histRow(e, e.exitAt || vnMs(e.at))); } catch { /* dòng hỏng → bỏ */ }
  }
  HIST = out.sort((a, b) => (b.exitAt || 0) - (a.exitAt || 0)).slice(0, HIST_MAX);
}
const addHist = (row) => { HIST = [row, ...HIST].slice(0, HIST_MAX); histDirty = true; };
async function syncHistory() { // chỉ ghi khi có thay đổi; lỗi → thử lại sau ≥ 60 giây. Chế độ thử không ghi (tránh đè lịch sử thật)
  if (DRY || !histDirty || now() - histTry < 60000) return;
  histTry = now();
  if (await pushHistory(HIST)) { histDirty = false; histTry = 0; if (S.test?.closed && !S.test.doneAt) testStep("Đã ghi lệnh vào lịch sử trên app — lệnh thử XONG", true, true); }
}

// Luật = cấu hình phiên Demo trong app (đọc lại mỗi lần quét ≈5 phút); vốn/rủi ro/giới hạn lấy từ .env (an toàn tiền thật)
let cfg = { ...cfgOf({ cfg: {} }), riskPct: RISK, maxOpen: MAX_OPEN, dailyStopPct: DAILY_STOP, maxLev: MAX_LEV }, cfgAt = 0, cfgSrc = "mặc định";
// ĐỒNG BỘ VỚI DEMO: luật (bộ lọc, cặp, setup, khung) + mốc dữ liệu học (startAt phiên Demo) + rủi ro & giới hạn (khi app bật "theo Demo" — mặc định bật)
let demoCfg = null, demoStart = null, rulesLog = [], rulesAt = 0;
const clamp = (v, lo, hi, d) => (isFinite(Number(v)) && v !== null && v !== "" ? Math.min(hi, Math.max(lo, Number(v))) : d); // chặn giá trị lạ (an toàn tiền thật)
function riskFrom(c) {
  const f = demoCfg && (c.rules?.cfg || c.followDemo !== false); // có cấu hình riêng → rủi ro/giới hạn luôn lấy từ đó
  RISK = clamp(f ? demoCfg.riskPct : num(c.riskPct, ENV("RISK_PCT", 2)), 0.1, 5, 2);
  MAX_OPEN = Math.round(clamp(f ? demoCfg.maxOpen : num(c.maxOpen, ENV("MAX_OPEN", 3)), 1, 20, 3)); // 25/11 phương án B+: tối đa 15 lệnh (trần an toàn 20; D cũ 10)
  DAILY_STOP = clamp(f ? demoCfg.dailyStopPct : num(c.dailyStopPct, ENV("DAILY_STOP_PCT", 6)), 0, 20, 6); // 0 = không dừng ngày (SW3)
  MAX_LEV = Math.round(clamp(f ? demoCfg.maxLev : num(c.maxLev, ENV("MAX_LEV", 20)), 1, 125, 20)); // 14/11: cho tới 125x như Demo (chỉ là trần khối lượng)
}
// 14/11: đòn bẩy ĐẶT TRÊN SÀN tính theo từng lệnh để giá thanh lý (ký quỹ riêng) luôn nằm XA HƠN SL → lệnh chỉ ra ở SL như Demo, không bị thanh lý sớm.
// Ký quỹ = giá trị lệnh / đòn bẩy phải > lỗ tại SL (dist/giá) × 1,3 + 1% (ký quỹ duy trì + phí). Trần = MAX_LEV (theo Demo, vd 100x).
const safeLev = (dist, price) => { const d = Math.abs(dist) / price; return Math.max(1, Math.min(MAX_LEV, Math.floor(1 / (d * 1.3 + 0.01)) || 1)); };
const setLev = async (symbol, dist, price) => { const lv = safeLev(dist, price); await ex.setLeverage(symbol, lv).catch(() => ex.setLeverage(symbol, Math.min(lv, 20)).catch(() => {})); return lv; };
async function refreshCfg() {
  const rk = appCfg.rules?.at || 0; if (rk !== rulesAt) { rulesAt = rk; cfgAt = 0; } // app vừa sửa luật/mã → áp dụng ngay, không đợi 4 phút
  if (Date.now() - cfgAt < 240000) return; cfgAt = Date.now(); // đọc cấu hình mỗi lần quét (≈5 phút)
  // 09/12/2026 (sếp: "bỏ phần demo tự động hẳn đi, chỉ để nguyên phần tiền thật"): luật + danh sách mã + rủi ro lưu RIÊNG cho bot thật
  // ở command.config.rules ({ startAt, cfg }) — app Bot thật → "Luật & danh sách mã". Chưa có (bản app cũ) → đọc phiên Demo như trước.
  const own = appCfg.rules?.cfg ? appCfg.rules : null;
  const demo = own || await readDemoSession().catch(() => null);
  rulesLog = await readRulesLog().catch(() => rulesLog);
  if (!demo) return;
  demoCfg = cfgOf(demo); demoStart = Number(demo.startAt) > 0 ? Number(demo.startAt) : null; riskFrom(appCfg);
  const next = { ...demoCfg, riskPct: RISK, maxOpen: MAX_OPEN, dailyStopPct: DAILY_STOP, maxLev: MAX_LEV };
  cfgSrc = own ? "cấu hình bot thật" : "phiên Demo trong app"; // app so chữ này để biết bot đã chạy bằng cấu hình riêng chưa
  if (JSON.stringify(next) !== JSON.stringify(cfg)) { cfg = next; if (cfg.strategy === "sw3") { console.log(`[cấu hình] Dùng luật ${cfg.sw?.entry === "lim" ? "phương án D (SW3 + lệnh chờ M15)" : "SW3"} theo phiên Demo: ${cfg.coins.join("/")} H4 · rủi ro ${RISK}%${Object.keys(cfg.riskByCoin || {}).length ? ` (${Object.keys(cfg.riskByCoin).length} mã ${Object.values(cfg.riskByCoin)[0]}%)` : ""} · tối đa ${MAX_OPEN} lệnh`); return; } console.log(`[cấu hình] Dùng luật theo phiên Demo trong app: ${cfg.coins.join("/")} ${cfg.tfs.map((t) => TFS[t].label).join(" ")} · Key Volume ${cfg.keyVolume} · thuận D1 ${cfg.d1Bias ? "bật" : "tắt"} · tối ưu ${cfg.adaptive ? "bật" : "tắt"}${cfg.offStreams?.length ? ` · tắt riêng ${cfg.offStreams.join(", ")}` : ""}`); }
}
const symCoin = (s) => Object.entries(SYMBOLS).find(([, v]) => v === s)?.[0] || String(s).replace(/USDT$/, "");
// Cặp của bot = cặp trong luật Demo (user thêm/sửa/xoá trong app) + cặp mặc định + cặp còn lệnh/vị thế bot đang giữ (vd cặp vừa bị xoá khỏi danh sách)
const botSymbols = () => [...new Set([...cfg.coins.map(symOf), ...Object.values(SYMBOLS), ...Object.keys(S.active)])];
const sideStr = (s) => (s === 1 ? "BUY" : "SELL"), closeSide = (s) => (s === 1 ? "SELL" : "BUY");
const cid = (p, kind) => `qws${kind}${Math.floor(p.signalAt / 1000).toString(36)}${p.coin}${p.tf}`.slice(0, 36);

async function equityUsd() {
  if (DRY) return CAP || 1000;
  const b = await ex.balance(); const u = b.find((x) => x.asset === "USDT") || {};
  const eq = Number(u.balance || 0) + Number(u.crossUnPnl || 0);
  return CAP > 0 ? CAP : eq; // 14/11 (sếp): có "Vốn tính lệnh tối đa" → rủi ro/lệnh tính theo ĐÚNG số vốn đó (kể cả khi ví ít hơn)
}
// Lãi/lỗ đã chốt hôm nay (giờ VN) — phục vụ "dừng ngày"
async function todayPnl() {
  if (DRY) return 0;
  const d = new Date(now() + VN); d.setUTCHours(0, 0, 0, 0); const from = d.getTime() - VN;
  const rows = await ex.income({ startTime: from, limit: 1000 });
  return rows.filter((r) => ["REALIZED_PNL", "COMMISSION", "FUNDING_FEE"].includes(r.incomeType)).reduce((s, r) => s + Number(r.income), 0);
}

// 09/11: sửa lệnh phương án D đã lỡ đặt bằng luật cũ (place()) — không có cờ sw3, TP = NaN → báo "Lỗi đặt SL/TP … triggerPrice"
//  · lệnh chờ chưa khớp: huỷ + bỏ dấu "đã xử lý" → lần quét sau đặt lại ĐÚNG (SW3-D, rủi ro riêng theo mã)
//  · đã khớp (một phần) / đang mở: chuyển tại chỗ thành lệnh SW3-D (SL 2 ATR giữ nguyên, đặt lại SL + chốt một phần)
async function fixLegacyD(posMap) {
  for (const [symbol, a] of Object.entries(S.active)) {
    if (a.sw3 || a.test || a.tf !== "4h" || !a.signalAt || DRY) continue;
    try {
      const amt = Math.abs(posMap[symbol] || 0);
      const o = a.stage === "entry" ? await ex.order(symbol, a.entryCid).catch(() => null) : null;
      if (a.stage === "entry" && !(Number(o?.executedQty) > 0) && !amt) {
        await ex.cancel(symbol, a.entryCid).catch(() => {});
        delete S.active[symbol]; delete S.handled[a.id];
        log(`🔧 ${a.coin} lệnh chờ đặt nhầm luật cũ → huỷ, đặt lại đúng phương án D`); journal({ ev: "skip", why: "đặt lại đúng phương án D", id: a.id, coin: a.coin, tf: a.tf, setup: a.setup, side: a.side });
        continue;
      }
      const info = await ex.symbolInfo(symbol), cs = cfg.sw || {}, partR = cs.partR ?? 0.75, partFrac = cs.partFrac ?? 1 / 3;
      let k = 1;
      if (MODE === "testnet") { const [t, m] = await Promise.all([ex.markPrice(symbol), fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json())]); k = Number(t.markPrice) / Number(m.markPrice); if (!(k > 0.9 && k < 1.1)) k = 1; }
      const dist = Math.abs(a.lim - a.sl), fb = a.until - 3600000;
      Object.assign(a, { sw3: true, limEntry: true, setup: "SW3", k, dist, partR, partFrac, tp: ex.roundTo(a.lim + a.side * partR * dist, info.tick), fallbackAt: fb, entryBarAt: a.signalAt + TFS["4h"].ms, slSeq: 0 });
      log(`🔧 ${a.coin} chuyển sang luật phương án D tại chỗ (SL ${a.sl}, chốt ${pctLbl(a)} ${a.tp})`);
      if (a.stage === "open" && amt > 0) {
        await ex.cancelAll(symbol).catch(() => {});
        for (const x of await ex.openAlgo(symbol)) await ex.cancelAlgo(x.algoId).catch(() => {});
        a.filledQty = amt; a.q1 = partQty(amt, partFrac, info.step); a.partDone = false; a.riskUsd = amt * dist;
        await protectSW3(symbol, a);
        note(`🔧 Sửa lệnh ${dirStr(a.side)} ${a.coin} H4`, `Đã đặt lại SL ${px(a.sl)} + chốt ${pctLbl(a)} ở ${px(a.tp)} theo đúng phương án D · ${modeLbl(a.mode)}`, `qws-bot-fix-${a.id}`);
      }
      save();
    } catch (e) { log(`Lỗi sửa lệnh cũ ${symbol}:`, e.message); }
  }
}

// ---------- 1) Quản lý lệnh đang chờ / vị thế đang mở ----------
async function manage(posMap) {
  await fixLegacyD(posMap);
  for (const [symbol, a] of Object.entries(S.active)) {
    try {
      const amt = posMap[symbol] || 0;
      if (a.stage === "entry") {
        if (DRY) { if (now() > a.until) { log(`⌛ [thử] ${a.coin} ${a.tf} lệnh chờ hết hạn`); delete S.active[symbol]; } continue; }
        const o = await ex.order(symbol, a.entryCid).catch(() => null);
        const filled = Number(o?.executedQty || 0);
        if (a.sw3 && a.limEntry && !(o && o.status === "FILLED") && now() > a.fallbackAt) { await fallbackSW3(symbol, a); continue; } // D: hết 4 giờ chưa khớp → vào thị trường
        if (o && o.status === "FILLED") await protect(symbol, a, Math.abs(amt) || filled, a.limEntry ? "khớp lệnh chờ M15" : "khớp đủ", a.sw3 ? o : null);
        else if (o && ["CANCELED", "EXPIRED", "REJECTED"].includes(o.status)) { log(`✖ ${a.coin} ${a.tf} lệnh chờ ${o.status}`); delete S.active[symbol]; }
        else if (now() > a.until) {
          await ex.cancel(symbol, a.entryCid).catch(() => {});
          if (filled > 0) await protect(symbol, a, Math.abs(amt) || filled, "khớp một phần, huỷ phần còn lại");
          else { log(`⌛ ${a.coin} ${a.tf} giá không về điểm vào — huỷ lệnh chờ`); journal({ ev: "expired", ...a }); delete S.active[symbol]; if (a.test) testStep("Lệnh thử không khớp sau 10 phút — đã huỷ", false, true); }
        }
      } else if (a.stage === "open") {
        if (amt === 0) { await closed(symbol, a); continue; }
        // lệnh thử: giữ 1 phút rồi đóng theo giá thị trường (kiểm tra đường đóng lệnh)
        if (a.test && !a.closeWhy && now() - a.openedAt > 60000) {
          a.closeWhy = "Lệnh thử";
          await ex.marketClose({ symbol, side: closeSide(a.side), quantity: Math.abs(amt) });
          testStep(`Đóng vị thế thử theo giá thị trường`);
          continue;
        }
        if (a.sw3) { await manageSW3(symbol, a, amt); continue; }
        // giữ lệnh quá lâu (time stop như demo) → đóng theo giá thị trường
        if (now() - a.openedAt > cfg.timeStopBars * TFS[a.tf].ms) {
          log(`⏱ ${a.coin} ${a.tf} giữ quá ${cfg.timeStopBars} nến → đóng thị trường`);
          a.closeWhy = "Hết giờ";
          await ex.marketClose({ symbol, side: closeSide(a.side), quantity: Math.abs(amt) });
          continue;
        }
        // bảo đảm luôn có SL (bị huỷ/thiếu → đặt lại)
        const oo = await ex.openOrders(symbol), algo = await ex.openAlgo(symbol);
        const hasSl = [...oo, ...algo].some((x) => /STOP/.test(x.type || x.orderType || "") && !/TAKE/.test(x.type || x.orderType || ""));
        if (!hasSl) { log(`⚠ ${a.coin} thiếu SL → đặt lại`); await placeProtection(symbol, a); }
      }
    } catch (e) { log(`Lỗi quản lý ${symbol}:`, e.message); }
  }
  save();
}
async function placeProtection(symbol, a) {
  if (a.sw3) return protectSW3(symbol, a);
  const sl = await ex.conditional({ symbol, side: closeSide(a.side), type: "STOP_MARKET", stopPrice: a.sl, clientId: a.entryCid.replace("qwsE", "qwsS") });
  const tp = await ex.conditional({ symbol, side: closeSide(a.side), type: "TAKE_PROFIT_MARKET", stopPrice: a.tp, clientId: a.entryCid.replace("qwsE", "qwsT") });
  a.slRef = sl.algoId || sl.orderId; a.tpRef = tp.algoId || tp.orderId; a.protKind = sl.kind;
}
async function protect(symbol, a, qty, why, o = null) {
  if (a.sw3) return fillSW3(symbol, a, qty, why, o);
  a.stage = "open"; a.openedAt = now(); a.filledQty = qty;
  { const t = fillText(a, why); note(t.title, t.body, `qws-bot-fill-${a.id}`); }
  if (a.test) testStep(`Lệnh khớp @ ${px(a.lim)} · KL ${px(qty)}`);
  try { await placeProtection(symbol, a); } catch (e) { note(`⚠ Lỗi đặt SL/TP ${a.coin} ${TFS[a.tf].label}`, `${e.message} — bot thử lại ở vòng sau`, `qws-bot-prot-${a.id}`); if (a.test) testStep(`Lỗi đặt SL/TP: ${e.message} (bot thử lại)`, false); throw e; }
  if (a.test) testStep(`Đã đặt SL ${px(a.sl)} + TP ${px(a.tp)} trên sàn (${a.protKind === "algo" ? "lệnh Algo" : "lệnh điều kiện"})`);
  log(`✅ ${a.coin} ${a.tf} ${a.side === 1 ? "LONG" : "SHORT"} ${why} @ ${a.lim} · KL ${qty} · SL ${a.sl} · TP ${a.tp}`);
  journal({ ev: "open", ...a });
}
async function closed(symbol, a, why = null) {
  // Vị thế đã đóng (chạm SL/TP/đóng tay) → dọn lệnh còn treo + ghi kết quả
  const clean = (async () => { await ex.cancelAll(symbol).catch(() => {}); for (const x of await ex.openAlgo(symbol)) await ex.cancelAlgo(x.algoId).catch(() => {}); })();
  const trP = ex.userTrades(symbol, { startTime: a.openedAt - 60000 }); trP.catch(() => {}); // đọc lãi/lỗ song song với dọn lệnh (nhanh hơn ~0,5 giây/lệnh)
  await clean;
  let pnl = 0, fee = 0, exit = null;
  try {
    const tr = await trP;
    for (const t of tr) { pnl += Number(t.realizedPnl); fee += Number(t.commission); }
    const last = tr.filter((t) => Number(t.realizedPnl) !== 0).pop(); exit = last ? Number(last.price) : null;
  } catch { /* bỏ qua */ }
  const net = pnl - fee, R = a.riskUsd ? net / a.riskUsd : null, exitAt = now(), d = Math.abs(a.lim - a.sl);
  // lý do đóng: biết trước (hết giờ / đóng tất cả) hoặc đoán theo giá thoát gần TP hay SL (±0,25R)
  const reason = why || a.closeWhy || (a.tpMan && exit != null && Math.abs(exit - a.tpMan) <= 0.25 * (a.dist || d) ? "Chốt lời đặt tay" : null) || (a.sw3 ? (a.partDone ? (exit != null && (exit - a.lim) * a.side > 0.05 * (a.dist || d) ? (a.beOnly ? "Dời SL khoá lời (lệnh nhỏ, không chốt được)" : `Chốt ${pctLbl(a)} + dời SL khoá lời`) : (a.beOnly ? "Hoà vốn (lệnh nhỏ, không chốt được)" : `Chốt ${pctLbl(a)} + hoà vốn`)) : a.slSeq ? "Dời SL theo đáy/đỉnh 20 nến (giảm lỗ)" : "Cắt lỗ") : exit == null || !d ? null : Math.abs(exit - a.tp) <= 0.25 * d ? "TP" : Math.abs(exit - a.sl) <= 0.25 * d ? "SL" : "Khác");
  log(`🏁 ${a.coin} ${a.tf} đóng${exit ? ` @ ${exit}` : ""}${reason ? ` (${reason})` : ""} · lãi/lỗ ${net.toFixed(2)} USDT${R != null ? ` (${R.toFixed(2)}R)` : ""}`);
  journal({ ev: "close", ...a, exit, pnl: net, R, reason, exitAt });
  addHist(histRow({ ...a, exit, pnl: net, R, reason }, exitAt));
  const { title: cT, body: cB } = closeText(a, { net, R, exit, reason });
  if (a.test) { // lệnh thử: gửi thông báo NGAY (kể cả khi tắt thông báo) và ghi kết quả gửi
    testStep(`Vị thế đã đóng · lãi/lỗ ${sgn(net, 2)}$ (đã trừ phí)`);
    const ok = DRY ? false : await notify(`🧪 ${cT}`, `Lệnh THỬ · ${cB}`, `qws-bot-test-${a.id}`);
    testStep(ok ? "Gửi thông báo về điện thoại: OK" : `Gửi thông báo về điện thoại LỖI (${lastPush_?.status ?? "?"}) — kiểm tra SUPABASE_SERVICE_KEY / hàm qws-send-push`, ok);
    if (S.test) S.test.closed = true;
  } else note(cT, cB, `qws-bot-close-${a.id}`);
  noFollow(a.id);
  delete S.active[symbol];
}

// ---------- 2) Tìm tín hiệu mới + đặt lệnh chờ ----------
async function scan(posMap, halted) {
  const raw = await runSession({ startAt: demoStart || now() - 90 * 86400000, cfg }, () => {}); // cùng mốc học với phiên Demo → tối ưu + bài học giống Demo
  const fresh = (raw.pending || []).filter((p) => !S.handled[p.id] && now() < p.until);
  // THỬ QUY TRÌNH (chỉ testnet/thử): FAKE_SIGNAL=BTC → 1 lệnh LONG giả sát giá hiện tại để kiểm tra đặt lệnh → khớp → SL/TP → đóng
  const fc = (process.env.FAKE_SIGNAL || "").trim().toUpperCase();
  if (fc && MODE !== "live" && !S.fakeDone) {
    const m = await fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symOf(fc)}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
    const px = Number(m.markPrice), lim = px * 0.9995;
    fresh.push({ id: `fake-${now()}`, coin: fc, tf: "5m", setup: "TEST", side: 1, lim, sl: lim * 0.995, signalAt: now(), until: now() + 15 * 60000 });
    S.fakeDone = true;
    log(`🧪 Tạo tín hiệu GIẢ để thử quy trình: ${fc} LONG @ ~${lim.toFixed(2)} (SL -0,5%)`);
  }
  for (const p of fresh) {
    // 06/11: đang DỪNG / chạm dừng ngày → KHÔNG đánh dấu đã xử lý: bấm "Chạy lại" khi tín hiệu còn hạn thì vẫn vào (trước đây bỏ luôn — lỡ lệnh XRP 06/11)
    if (halted) { if (!S.haltSeen?.[p.id]) { S.haltSeen = { ...(S.haltSeen || {}), [p.id]: now() }; log(`· Tạm giữ tín hiệu ${p.coin} ${TFS[p.tf].label} ${dirStr(p.side)}: ${halted} — chạy lại trước ${stamp(p.until)} thì vẫn vào`); journal({ ev: "skip", why: `${halted} (giữ tới ${stamp(p.until)})`, ...p, tags: undefined }); note(`⏸ Có tín hiệu ${dirStr(p.side)} ${p.coin} ${TFS[p.tf].label} nhưng bot đang dừng`, `${halted} — bấm "Chạy lại" trước ${stamp(p.until)} thì vẫn vào · ${modeLbl()}`, `qws-bot-halt-${p.id}`); } continue; }
    S.handled[p.id] = now();
    const symbol = symOf(p.coin);
    if (p.blocked) { log(`· Bỏ tín hiệu ${p.coin} ${TFS[p.tf].label}: ${p.blocked} (giống Demo)`); journal({ ev: "skip", why: p.blocked, ...p, tags: undefined }); continue; }
    const why = (S.active[symbol] || posMap[symbol] ? `đã có lệnh/vị thế ${p.coin}` : Object.keys(S.active).length >= MAX_OPEN ? `đủ ${MAX_OPEN} lệnh` : null);
    if (why) { log(`· Bỏ tín hiệu ${p.coin} ${TFS[p.tf].label} ${p.side === 1 ? "LONG" : "SHORT"}: ${why}`); journal({ ev: "skip", why, ...p, tags: undefined }); continue; }
    try { await (p.market || p.limEntry ? placeSW3(p, symbol) : place(p, symbol)); } catch (e) { log(`Lỗi đặt lệnh ${p.coin}:`, e.message); journal({ ev: "error", msg: e.message, ...p }); note(`⚠ Lỗi đặt lệnh ${p.coin} ${TFS[p.tf].label} ${dirStr(p.side)}`, `${e.message} · ${modeLbl()}`, `qws-bot-err-${p.id}`); }
  }
  if (!halted && cfg.strategy === "sw3" && appCfg.followOpen !== false) await followDemoOpen(raw, posMap);
  // dọn danh sách đã xử lý (> 2 ngày)
  for (const [k, t] of Object.entries(S.handled)) if (now() - t > 2 * 86400000) delete S.handled[k];
  for (const [k, t] of Object.entries(S.haltSeen || {})) if (now() - t > 2 * 86400000) delete S.haltSeen[k];
  for (const [k, t] of Object.entries(S.traded || {})) if (now() - t > 60 * 86400000) delete S.traded[k]; // lệnh Demo SW3 hiếm khi giữ > 60 ngày
  save();
  return raw;
}
async function place(p, symbol) {
  const info = DRY ? { tick: 0.01, step: 0.001, minNotional: 5 } : await ex.symbolInfo(symbol);
  // Testnet giá lệch nhẹ với sàn thật → quy đổi theo tỉ lệ giá mark hiện tại (giữ đúng khoảng cách SL/TP)
  let k = 1;
  if (MODE === "testnet" && !DRY) {
    const [t, m] = await Promise.all([ex.markPrice(symbol), fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json())]);
    k = Number(t.markPrice) / Number(m.markPrice); if (!(k > 0.9 && k < 1.1)) k = 1;
  }
  const lim = ex.roundTo(p.lim * k, info.tick), sl = ex.roundTo(p.sl * k, info.tick);
  const risk = Math.abs(lim - sl), tp = ex.roundTo(lim + p.side * (p.rr || cfg.rr) * risk, info.tick);
  const rs = cfg.riskBySetup?.[p.setup], rp = p.riskPct ?? Math.min(riskNow(), rs ?? Infinity), eq = await equityUsd(), riskUsd = (eq * rp) / 100; // lệnh thử: rủi ro nhỏ riêng · chuỗi thua: rủi ro giảm · v12: rủi ro riêng theo setup (BREAKOUT/SFP 1%)
  let qty = riskUsd / risk; const maxQty = (MAX_LEV * eq) / lim; if (qty > maxQty) qty = maxQty;
  qty = ex.roundTo(qty, info.step, "floor");
  if (!(qty > 0) || qty * lim < info.minNotional) { log(`· Bỏ ${p.coin}: khối lượng ${qty} quá nhỏ (tối thiểu ${info.minNotional} USDT)`); journal({ ev: "skip", why: "khối lượng nhỏ", ...p }); return; }
  const a = { id: p.id, coin: p.coin, tf: p.tf, setup: p.setup, side: p.side, lim, sl, tp, qty, riskUsd: qty * risk, until: p.until, signalAt: p.signalAt, entryCid: cid(p, "E"), stage: "entry", placedAt: now(), mode: MODE, ...(p.test ? { test: true } : {}) };
  if (!DRY) {
    await ex.setMarginType(symbol, "ISOLATED").catch(() => {});
    await setLev(symbol, risk, lim);
    await ex.placeLimit({ symbol, side: sideStr(p.side), quantity: qty, price: lim, clientId: a.entryCid });
  }
  S.active[symbol] = a;
  if (rp < RISK && !p.test) log(rs != null && rp === rs ? `↓ Setup ${p.setup}: rủi ro riêng ${rp}% (thay vì ${RISK}%)` : `↓ Đang chuỗi thua ${lossRun()} lệnh → rủi ro lệnh này ${rp}% (thay vì ${RISK}%)`);
  log(`📌 ${DRY ? "[thử] " : ""}Lệnh chờ ${p.coin} ${TFS[p.tf].label} ${p.side === 1 ? "LONG" : "SHORT"} @ ${lim} · SL ${sl} · TP ${tp} · KL ${qty} · rủi ro ${(qty * risk).toFixed(2)}$ · huỷ lúc ${stamp(p.until)}`);
  journal({ ev: "placed", ...a });
  // Báo điện thoại khi ĐẶT lệnh chờ (21/10) — tắt riêng được bằng config.notifyPending = false; lệnh thử đã có báo riêng
  if (!p.test && appCfg.notifyPending !== false) { const t = pendingText({ ...a, mode: MODE }, stamp); note(t.title, t.body, `qws-bot-place-${p.id}`); }
}

// ---------- SW3 (sếp duyệt 06/11): vào lệnh thị trường → SL 2 ATR + lệnh giới hạn chốt một phần (B+ 25/11: 20%, trước 1/3) ở +0,75R → hoà vốn → dời theo đáy/đỉnh 20 nến H4 ----------
// Khoảng cách SL (2 ATR) lấy từ tín hiệu Demo (giá thật); Testnet quy đổi theo tỉ lệ giá mark. Mức dời SL lấy từ lần quét Demo gần nhất (raw.sw3Levels).
async function placeSW3(p, symbol) {
  if (DRY) { log(`📌 [thử] SW3 ${p.coin} ${dirStr(p.side)} — vào lệnh thị trường · ${p.why3}`); journal({ ev: "placed", dry: true, ...p, tags: undefined }); return; }
  const info = await ex.symbolInfo(symbol);
  const real = await fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
  let k = 1, mark = Number(real.markPrice);
  if (MODE === "testnet") { const t = await ex.markPrice(symbol); k = Number(t.markPrice) / mark; if (!(k > 0.9 && k < 1.1)) k = 1; mark = Number(t.markPrice); }
  const dist = p.risk * k, rp = Math.min(riskNow(), cfg.riskByCoin?.[p.coin] ?? Infinity), eq = await equityUsd(), riskUsd = (eq * rp) / 100; // D: 10 mã mới rủi ro riêng 0,45%
  let qty = riskUsd / dist; const maxQty = (MAX_LEV * eq) / mark; if (qty > maxQty) qty = maxQty;
  qty = ex.roundTo(qty, info.step, "floor");
  if (!(qty > 0) || qty * mark < info.minNotional) { log(`· Bỏ ${p.coin}: khối lượng ${qty} quá nhỏ (tối thiểu ${info.minNotional} USDT)`); journal({ ev: "skip", why: "khối lượng nhỏ", ...p, tags: undefined }); return; }
  const a = { id: p.id, coin: p.coin, tf: p.tf, setup: "SW3", sw3: true, side: p.side, k, dist, partR: p.partR, partFrac: p.partFrac, lim: mark, sl: ex.roundTo(mark - p.side * dist, info.tick), tp: ex.roundTo(mark + p.side * p.partR * dist, info.tick), qty, riskUsd: qty * dist, until: p.until, signalAt: p.signalAt, entryBarAt: p.signalAt + TFS["4h"].ms, entryCid: cid(p, "E"), stage: "entry", placedAt: now(), mode: MODE, slSeq: 0, why3: p.why3 };
  await ex.setMarginType(symbol, "ISOLATED").catch(() => {});
  await setLev(symbol, dist, mark);
  if (p.limEntry) { // phương án D: lệnh chờ cách giá đóng nến 0,25 ATR (giá thật → quy đổi testnet); hết 4 giờ chưa khớp → vào thị trường (fallbackSW3)
    const lp = ex.roundTo(p.lim * k, info.tick);
    qty = ex.roundTo(Math.min(riskUsd / dist, (MAX_LEV * eq) / lp), info.step, "floor");
    if (!(qty > 0) || qty * lp < info.minNotional) { log(`· Bỏ ${p.coin}: khối lượng ${qty} quá nhỏ (tối thiểu ${info.minNotional} USDT)`); journal({ ev: "skip", why: "khối lượng nhỏ", ...p, tags: undefined }); return; }
    // dời SL theo 20 nến H4 tính cả nến tín hiệu (như bộ kiểm thử phương án D)
    Object.assign(a, { limEntry: true, lim: lp, qty, riskUsd: qty * dist, sl: ex.roundTo(lp - p.side * dist, info.tick), tp: ex.roundTo(lp + p.side * p.partR * dist, info.tick), fallbackAt: p.fallbackAt, entryBarAt: p.signalAt });
    await ex.placeLimit({ symbol, side: sideStr(p.side), quantity: qty, price: lp, clientId: a.entryCid });
    S.active[symbol] = a;
    log(`📌 D ${p.coin} ${dirStr(p.side)} lệnh chờ @ ${lp} · KL ${qty} · rủi ro ${(qty * dist).toFixed(2)}$ (${rp}%) · chưa khớp thì vào thị trường lúc ${stamp(p.fallbackAt)} · ${p.why3}`);
    journal({ ev: "placed", ...a });
    if (appCfg.notifyPending !== false) { const t = pendingText({ ...a, mode: MODE }, stamp); note(t.title, t.body, `qws-bot-place-${p.id}`); }
    save(); return;
  }
  await ex.placeMarket({ symbol, side: sideStr(p.side), quantity: qty, clientId: a.entryCid });
  S.active[symbol] = a;
  log(`📌 SW3 ${p.coin} ${dirStr(p.side)} lệnh thị trường KL ${qty} · rủi ro ${(qty * dist).toFixed(2)}$ (${rp}%) · ${p.why3}`);
  journal({ ev: "placed", ...a });
  await sleep(1200);
  const o = await ex.order(symbol, a.entryCid).catch(() => null);
  if (o?.status === "FILLED") await protect(symbol, a, Number(o.executedQty), "khớp lệnh thị trường", o); // chưa khớp → vòng quản lý kiểm tra tiếp
  save();
}
// 07/11 (sếp: "Demo chạy thì testnet cũng phải có lệnh"): lệnh Demo ĐANG MỞ mà bot chưa có (tín hiệu trước lúc bật bot / bot tắt lúc tín hiệu)
// → vào thị trường theo, SL = SL hiện tại của Demo, mức chốt một phần = cùng mức giá Demo. Bỏ nếu giá đã tới mức chốt hoặc còn cách SL < 0,3R gốc.
// Mỗi lệnh Demo chỉ theo 1 lần (S.traded); tắt bằng config.followOpen = false.
// 06/12/2026: lệnh bot thật ĐÃ ĐÓNG (chạm SL/TP, đóng tay, đóng tất cả) hoặc lệnh chờ bị huỷ tay → đánh dấu để "theo lệnh Demo đang mở"
// KHÔNG mở lại chính lệnh đó khi Demo vẫn còn giữ (trước: đóng tay xong ~5 phút sau có thể bị mở lại nếu bật followOpen).
function noFollow(id) { if (id) (S.traded ||= {})[id] = now(); }
async function followDemoOpen(raw, posMap) {
  S.traded ||= {}; S.followSkip ||= {};
  const open = (raw.trades || []).filter((t) => t.setup === "SW3" && t.entryAt && t.exitAt == null);
  const ids = new Set(open.map((t) => t.id));
  for (const k of Object.keys(S.followSkip)) if (!ids.has(k)) delete S.followSkip[k];
  for (const t of open) {
    const symbol = symOf(t.coin);
    if (S.traded[t.id] || S.active[symbol] || posMap[symbol]) continue;
    const skip = (why) => { if (S.followSkip[t.id] !== why) { S.followSkip[t.id] = why; log(`· Không theo lệnh Demo ${t.coin} ${dirStr(t.side)}: ${why}`); journal({ ev: "skip", why: `theo Demo: ${why}`, id: t.id, coin: t.coin, tf: t.tf, setup: t.setup, side: t.side }); } };
    if (Object.keys(S.active).length >= MAX_OPEN) { skip(`đủ ${MAX_OPEN} lệnh`); continue; }
    const real = await fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symbol}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
    const m = Number(real.markPrice), sl = t.curSl ?? t.sl, partDone = !!(t.be || t.part > 0);
    if (!(m > 0) || !((m - sl) * t.side > 0)) { skip("giá đã qua SL của Demo"); continue; }
    if (!partDone && !((t.tp - m) * t.side > 0)) { skip(`giá đã tới mức chốt ${pctLbl(t)} của Demo`); continue; }
    if (Math.abs(m - sl) < 0.3 * t.risk) { skip("giá còn quá sát SL (< 0,3R)"); continue; }
    if (DRY) { log(`📌 [thử] theo lệnh Demo ${t.coin} ${dirStr(t.side)} @ ~${m} · SL ${sl}`); S.traded[t.id] = now(); continue; }
    try { await adoptSW3(t, symbol, m, sl, partDone); } catch (e) { log(`Lỗi theo lệnh Demo ${t.coin}:`, e.message); journal({ ev: "error", msg: e.message, id: t.id, coin: t.coin }); }
  }
}
async function adoptSW3(t, symbol, realMark, sl0, partDone) {
  const info = await ex.symbolInfo(symbol);
  let k = 1, mark = realMark;
  if (MODE === "testnet") { const x = await ex.markPrice(symbol); k = Number(x.markPrice) / realMark; if (!(k > 0.9 && k < 1.1)) k = 1; mark = Number(x.markPrice); }
  const sl = ex.roundTo(sl0 * k, info.tick), tp = ex.roundTo(t.tp * k, info.tick), dist = Math.abs(mark - sl);
  const rp = Math.min(riskNow(), cfg.riskByCoin?.[t.coin] ?? Infinity), eq = await equityUsd(), riskUsd = (eq * rp) / 100;
  const qty = ex.roundTo(Math.min(riskUsd / dist, (MAX_LEV * eq) / mark), info.step, "floor");
  if (!(qty > 0) || qty * mark < info.minNotional) { log(`· Bỏ theo lệnh Demo ${t.coin}: khối lượng ${qty} quá nhỏ`); S.traded[t.id] = now(); return; }
  const a = { id: t.id, coin: t.coin, tf: t.tf, setup: "SW3", sw3: true, adopt: true, adoptSl: sl, adoptTp: tp, side: t.side, k, dist, partR: Math.abs(tp - mark) / dist, partFrac: t.pf || 1 / 3, lim: mark, sl, tp, qty, riskUsd: qty * dist, until: now() + 3600000, signalAt: t.signalAt, entryBarAt: t.signalAt, entryCid: cid({ ...t, signalAt: t.signalAt + 1000 }, "E"), stage: "entry", placedAt: now(), mode: MODE, slSeq: 0, partDone, why3: `theo lệnh Demo đang mở (Demo vào ${stamp(t.entryAt)} @ ${px(t.entry)})` };
  await ex.setMarginType(symbol, "ISOLATED").catch(() => {});
  await setLev(symbol, dist, mark);
  S.traded[t.id] = now();
  await ex.placeMarket({ symbol, side: sideStr(t.side), quantity: qty, clientId: a.entryCid });
  S.active[symbol] = a;
  log(`📌 Theo lệnh Demo ${t.coin} ${dirStr(t.side)} thị trường KL ${qty} · SL ${sl} · chốt ${pctLbl(a)} ở ${partDone ? "(Demo đã chốt)" : tp} · rủi ro ${(qty * dist).toFixed(2)}$ (${rp}%)`);
  journal({ ev: "placed", ...a });
  note(`📌 Theo lệnh Demo: ${dirStr(t.side)} ${t.coin} H4 @ ~${px(mark)}`, `Vào thị trường (Demo vào ${stamp(t.entryAt)} @ ${px(t.entry)}) · SL ${px(sl)} · rủi ro ${vn(qty * dist, 2)}$ · ${modeLbl()}`, `qws-bot-adopt-${t.id}`); // 08/11: trước không báo điện thoại
  await sleep(1200);
  const o = await ex.order(symbol, a.entryCid).catch(() => null);
  if (o?.status === "FILLED") await protect(symbol, a, Number(o.executedQty), "theo lệnh Demo đang mở", o);
  save();
}
// D: hết 4 giờ lệnh chờ chưa khớp (đủ) → huỷ, vào phần còn lại bằng lệnh thị trường; giá vào = giá khớp bình quân. Bot tắt quá 1 giờ sau mốc → bỏ (Demo đã vào lúc khác)
async function fallbackSW3(symbol, a) {
  await ex.cancel(symbol, a.entryCid).catch(() => {});
  const o = await ex.order(symbol, a.entryCid).catch(() => null), f1 = Number(o?.executedQty || 0), p1 = Number(o?.avgPrice || 0);
  if (!f1 && now() > a.until) { log(`⌛ ${a.coin} quá hạn vào thị trường (bot tắt lúc ${stamp(a.fallbackAt)}) — bỏ`); journal({ ev: "expired", ...a }); delete S.active[symbol]; return; }
  const info = await ex.symbolInfo(symbol), rem = ex.roundTo(a.qty - f1, info.step, "floor");
  let f2 = 0, p2 = 0;
  if (rem > 0 && rem * (p1 || a.lim) >= info.minNotional) {
    const mc = a.entryCid.replace("qwsE", "qwsM");
    await ex.placeMarket({ symbol, side: sideStr(a.side), quantity: rem, clientId: mc });
    await sleep(1200);
    const m = await ex.order(symbol, mc).catch(() => null); f2 = Number(m?.executedQty || 0); p2 = Number(m?.avgPrice || 0);
  }
  const tot = f1 + f2;
  if (!tot) { log(`✖ ${a.coin} không vào được lệnh thị trường`); delete S.active[symbol]; return; }
  a.fallback = f2 > 0;
  await protect(symbol, a, tot, f1 ? (f2 ? "khớp một phần lệnh chờ + vào thị trường phần còn lại" : "khớp một phần lệnh chờ") : "không hồi sau 4 giờ → vào thị trường", { avgPrice: (f1 * p1 + f2 * p2) / tot, executedQty: tot });
  save();
}
// Nhãn % chốt một phần theo đúng luật đang chạy (B+ 25/11: 20%; lệnh cũ SW3: 1/3 → 33%)
const pctLbl = (a) => `${Math.round((a?.partFrac || a?.pf || 0.2) * 100)}%`;
// KL chốt một phần: làm tròn xuống theo bước KL; lệnh nhỏ làm tròn ra 0 mà còn ≥ 3 bước → chốt 1 bước (≤ 1/3) (04/12: BTC 0,003 → 20% = 0,0006 → 0, lệnh không chốt được gì)
// 1–2 bước KL → 0: không chốt được, manageSW3 sẽ dời SL về hoà vốn khi giá chạm mức chốt
const partQty = (qty, frac, step) => { const q = ex.roundTo(qty * frac, step, "floor"); return q > 0 ? q : qty >= 3 * step - 1e-12 ? ex.roundTo(step, step) : 0; };
async function fillSW3(symbol, a, qty, why, o) {
  const info = await ex.symbolInfo(symbol);
  if (!o) o = await ex.order(symbol, a.entryCid).catch(() => null);
  const en = Number(o?.avgPrice) > 0 ? Number(o.avgPrice) : a.lim;
  if (a.adopt) Object.assign(a, { stage: "open", openedAt: now(), filledQty: qty, lim: en, sl: a.adoptSl, tp: a.adoptTp, dist: Math.abs(en - a.adoptSl), riskUsd: qty * Math.abs(en - a.adoptSl), q1: a.partDone ? 0 : partQty(qty, a.partFrac, info.step) }); // theo lệnh Demo: giữ đúng SL / mức chốt của Demo
  else Object.assign(a, { stage: "open", openedAt: now(), filledQty: qty, lim: en, sl: ex.roundTo(en - a.side * a.dist, info.tick), tp: ex.roundTo(en + a.side * a.partR * a.dist, info.tick), riskUsd: qty * a.dist, q1: partQty(qty, a.partFrac, info.step), partDone: false });
  try { await protectSW3(symbol, a); } catch (e) { note(`⚠ Lỗi đặt SL/chốt ${pctLbl(a)} ${a.coin}`, `${e.message} — bot thử lại ở vòng sau`, `qws-bot-prot-${a.id}`); throw e; }
  log(`✅ SW3 ${a.coin} ${dirStr(a.side)} ${why} @ ${en} · KL ${qty} · SL ${a.sl} · ${a.q1 > 0 ? `chốt ${pctLbl(a)} (${a.q1})` : "lệnh nhỏ không chốt được, tới mức này dời SL hoà vốn"} ở ${a.tp}`);
  { const t = fillText(a, a.limEntry ? why : "vào theo giá thị trường"); note(t.title, t.body, `qws-bot-fill-${a.id}`); }
  journal({ ev: "open", ...a });
}
const slCid = (a) => a.entryCid.replace("qwsE", `qwsS${a.slSeq || 0}`).slice(0, 36);
async function placeSl(symbol, a) {
  const r = await ex.conditional({ symbol, side: closeSide(a.side), type: "STOP_MARKET", stopPrice: a.sl, clientId: slCid(a) });
  a.slRef = r.algoId || r.orderId; a.slCidNow = slCid(a); a.protKind = r.kind;
}
async function protectSW3(symbol, a) {
  await placeSl(symbol, a);
  if (!a.partDone && a.q1 > 0) { a.tp1Cid = a.entryCid.replace("qwsE", "qwsP"); await ex.placeLimit({ symbol, side: closeSide(a.side), quantity: a.q1, price: a.tp, clientId: a.tp1Cid, reduceOnly: true }); }
}
async function moveSl(symbol, a, price, why) {
  const info = await ex.symbolInfo(symbol), ns = ex.roundTo(price, info.tick);
  if ((ns - a.sl) * a.side <= 0) return false; // chỉ dời theo hướng có lợi
  if (a.protKind === "algo" && a.slRef) await ex.cancelAlgo(a.slRef).catch(() => {}); else if (a.slCidNow) await ex.cancel(symbol, a.slCidNow).catch(() => {});
  const old = a.sl; a.sl = ns; a.slSeq = (a.slSeq || 0) + 1;
  try { await placeSl(symbol, a); }
  catch (e) {
    if (e.code === -2021) { // giá đã vượt qua mức SL mới → đóng ngay như SL bị chạm
      const amt = Math.abs((await ex.positions()).find((x) => x.symbol === symbol)?.positionAmt || 0);
      if (amt) { a.closeWhy = a.partDone ? (a.beOnly ? "Chạm SL dời (lệnh nhỏ, không chốt được)" : `Chốt ${pctLbl(a)} + chạm SL dời`) : "Chạm SL dời"; await ex.marketClose({ symbol, side: closeSide(a.side), quantity: amt }); }
      log(`⚠ ${a.coin} giá đã qua mức SL mới ${ns} → đóng thị trường`); return true;
    }
    a.sl = old; a.slSeq++; await placeSl(symbol, a).catch(() => {}); throw e; // không đặt được → giữ SL cũ
  }
  log(`↗ ${a.coin} dời SL ${old} → ${ns} (${why})`);
  journal({ ev: "moveSl", id: a.id, coin: a.coin, from: old, to: ns, why });
  return true;
}
async function manageSW3(symbol, a, amt) {
  const left = Math.abs(amt);
  if (!a.partDone && a.filledQty && a.q1 > 0 && left <= a.filledQty - a.q1 * 0.5) { // lệnh chốt một phần đã khớp → dời SL về giá vào
    a.partDone = true;
    log(`💰 ${a.coin} đã chốt ${pctLbl(a)} ở ${a.tp}`); journal({ ev: "partial", id: a.id, coin: a.coin, price: a.tp, qty: a.filledQty - left }); // "price" (không dùng "at" — trùng mốc giờ của journal → app hiện 01/01)
    { const t = partialText(a); note(t.title, t.body, `qws-bot-part-${a.id}`); }
    await moveSl(symbol, a, a.lim, `hoà vốn sau khi chốt ${pctLbl(a)}`);
  } else if (!a.partDone && a.filledQty && !(a.q1 > 0)) { // lệnh quá nhỏ, không chốt được → giá chạm mức chốt thì dời SL về giá vào (không ghi là đã chốt)
    const mk = posPnl?.[symbol]?.mark;
    if (mk > 0 && (mk - a.tp) * a.side >= 0) {
      a.partDone = true; a.beOnly = true;
      log(`🛡 ${a.coin} chạm mức chốt ${a.tp} nhưng KL ${left} quá nhỏ để chốt ${pctLbl(a)} → chỉ dời SL về hoà vốn`);
      journal({ ev: "be", id: a.id, coin: a.coin, price: mk, why: "lệnh nhỏ, không chốt được" });
      note(`🛡 ${a.coin}: dời cắt lỗ về hoà vốn`, `Giá chạm mức chốt ${px(a.tp)} nhưng khối lượng ${left} quá nhỏ để chốt ${pctLbl(a)} → dời cắt lỗ về giá vào ${px(a.lim)}, cả lệnh chạy tiếp · ${modeLbl(a.mode)}`, `qws-bot-be-${a.id}`);
      await moveSl(symbol, a, a.lim, "hoà vốn (lệnh nhỏ, không chốt được)");
    }
  }
  const lv = lastRaw?.sw3Levels?.[a.coin];
  if (lv && !a.slLock && lv.barAt >= a.entryBarAt && lv.barAt !== a.trailBarAt) { // mỗi nến H4 đóng (kể từ nến vào lệnh) → dời theo đáy/đỉnh 20 nến
    a.trailBarAt = lv.barAt;
    const lvl = (a.side === 1 ? lv.lo : lv.hi) * (a.k || 1);
    if (isFinite(lvl) && (lvl - a.sl) * a.side > 0) await moveSl(symbol, a, lvl, "dời theo đáy/đỉnh 20 nến H4");
  }
  const oo = await ex.openOrders(symbol), algo = await ex.openAlgo(symbol);
  const hasSl = [...oo, ...algo].some((x) => /STOP/.test(x.type || x.orderType || "") && !/TAKE/.test(x.type || x.orderType || ""));
  if (!hasSl) { log(`⚠ ${a.coin} thiếu SL → đặt lại ở ${a.sl}`); a.slSeq = (a.slSeq || 0) + 1; await placeSl(symbol, a); }
  if (a.tpMan && ![...oo, ...algo].some((x) => /TAKE_PROFIT/.test(x.type || x.orderType || ""))) { log(`⚠ ${a.coin} thiếu chốt lời đặt tay → đặt lại ở ${a.tpMan}`); await placeTpMan(symbol, a).catch((e) => log(`Lỗi đặt lại chốt lời tay ${a.coin}:`, e.message)); }
  if (!a.partDone && a.q1 > 0 && a.tp1Cid && !oo.some((o) => o.clientOrderId === a.tp1Cid) && left >= a.filledQty * 0.999) { log(`⚠ ${a.coin} thiếu lệnh chốt ${pctLbl(a)} → đặt lại`); await ex.placeLimit({ symbol, side: closeSide(a.side), quantity: a.q1, price: a.tp, clientId: a.tp1Cid, reduceOnly: true }).catch((e) => log(`Lỗi đặt lại chốt ${pctLbl(a)} ${a.coin}:`, e.message)); }
}

// ---------- Sửa SL/TP thủ công từ app (06/12 sếp duyệt) ----------
// App ghi command.manual = { [id lệnh]: { at, sl?, tp1?, tp? (0 = bỏ), lock? } }. Bot kiểm tra an toàn rồi đặt lại lệnh trên sàn,
// báo kết quả vào a.manAck { at, ok, msg } (app đọc qua status.active). Không đặt được → GIỮ lệnh cũ, KHÔNG bao giờ tự đóng vị thế.
async function setSlExact(symbol, a, price) { // đặt SL đúng mức (kể cả nới ra) — lỗi thì đặt lại SL cũ
  if (a.protKind === "algo" && a.slRef) await ex.cancelAlgo(a.slRef).catch(() => {}); else if (a.slCidNow) await ex.cancel(symbol, a.slCidNow).catch(() => {});
  const old = a.sl; a.sl = price; a.slSeq = (a.slSeq || 0) + 1;
  try { await placeSl(symbol, a); }
  catch (e) { a.sl = old; a.slSeq++; await placeSl(symbol, a).catch((e2) => log(`⚠ ${a.coin} đặt lại SL cũ lỗi: ${e2.message} — vòng sau tự đặt lại`)); throw e; }
  return old;
}
const tpCid = (a) => a.entryCid.replace("qwsE", `qwsM${a.tpSeq || 0}`).slice(0, 36);
async function cancelTpMan(symbol, a) { if (!a.tpManRef) return; if (a.tpManKind === "algo") await ex.cancelAlgo(a.tpManRef).catch(() => {}); else await ex.cancel(symbol, a.tpManCid).catch(() => {}); a.tpManRef = null; }
async function placeTpMan(symbol, a) {
  a.tpSeq = (a.tpSeq || 0) + 1; a.tpManCid = tpCid(a);
  const r = await ex.conditional({ symbol, side: closeSide(a.side), type: "TAKE_PROFIT_MARKET", stopPrice: a.tpMan, clientId: a.tpManCid });
  a.tpManRef = r.algoId || r.orderId; a.tpManKind = r.kind;
}
// 06/12: ĐÓNG / HUỶ TỪNG LỆNH từ app (command.manual[id] = { at, close: true }).
// Vị thế đang mở → đóng MARKET reduceOnly đúng khối lượng trên sàn rồi dọn SL/TP (closed). Lệnh chờ vào → huỷ (khớp một phần thì đóng luôn phần đã khớp).
// Lệnh gửi > 10 phút (máy bot tắt/mất mạng) → bỏ qua cho an toàn. Sàn từ chối → giữ nguyên SL/TP, KHÔNG bỏ trống bảo vệ.
const posAmt = async (symbol) => Number((await ex.positions()).find((p) => p.symbol === symbol)?.positionAmt) || 0;
async function manualClose(symbol, a, m, posMap, ack) {
  if (now() - Number(m.at) > 10 * 60000) return ack(false, "Lệnh đóng gửi từ hơn 10 phút trước (máy bot tắt / mất mạng?) — bỏ qua cho an toàn, bấm lại nếu vẫn muốn đóng");
  const what = a.stage === "open" ? "đóng vị thế" : "huỷ lệnh chờ";
  if (DRY) { ack(true, `[thử] đã ${what}`); journal({ ev: a.stage === "open" ? "close" : "cancel", ...a, reason: "Đóng tay từ app", why: "Huỷ tay từ app" }); delete S.active[symbol]; delete posMap[symbol]; return; }
  if (a.stage !== "open") await ex.cancel(symbol, a.entryCid).catch(() => {}); // huỷ lệnh chờ trước để không khớp thêm
  const amt = await posAmt(symbol);
  if (amt) {
    a.closeWhy = "Đóng tay từ app";
    try { await ex.marketClose({ symbol, side: amt > 0 ? "SELL" : "BUY", quantity: Math.abs(amt) }); }
    catch (e) {
      delete a.closeWhy;
      if (a.stage !== "open") await protect(symbol, a, Math.abs(amt), "khớp một phần, huỷ tay").catch(() => {}); // phần đã khớp vẫn phải có SL
      return ack(false, `Sàn từ chối lệnh đóng: ${e.message} — vị thế vẫn mở, SL/TP giữ nguyên`);
    }
    const left = await waitFlat([symbol], [symbol], 3000).then((l) => l[symbol] || 0).catch(() => null); // dò 0,3 giây/lần thay vì chờ cứng 1,5 giây
    if (left) { delete a.closeWhy; if (a.stage !== "open") await protect(symbol, a, Math.abs(left), "khớp một phần, huỷ tay").catch(() => {}); return ack(false, `Đã gửi lệnh đóng nhưng sàn vẫn còn vị thế ${left} — bot giữ SL/TP, bấm đóng lại hoặc kiểm tra Binance`); }
    if (!a.openedAt) a.openedAt = a.placedAt || now();
    ack(true, `Đã đóng vị thế ${Math.abs(amt)} ${a.coin} theo giá thị trường`);
    delete posMap[symbol];
    await closed(symbol, a, "Đóng tay từ app").catch((e) => log(`Lỗi ghi kết quả ${a.coin}: ${e.message} — vòng sau ghi lại`));
    return;
  }
  if (a.stage === "open") { ack(true, "Vị thế đã đóng trên sàn từ trước (chạm SL/TP) — bot ghi kết quả"); delete posMap[symbol]; await closed(symbol, a).catch((e) => log(`Lỗi ghi kết quả ${a.coin}: ${e.message}`)); return; }
  await ex.cancelAll(symbol).catch(() => {});
  for (const x of await ex.openAlgo(symbol).catch(() => [])) await ex.cancelAlgo(x.algoId).catch(() => {});
  ack(true, "Đã huỷ lệnh chờ vào");
  journal({ ev: "cancel", ...a, why: "Huỷ tay từ app" });
  note(`✖ ${a.coin}: đã huỷ lệnh chờ`, `Huỷ tay từ app · ${modeLbl(a.mode)}`, `qws-bot-cancel-${a.id}`);
  noFollow(a.id);
  delete S.active[symbol];
}
async function applyManual(cmd, posMap = {}) {
  const M = cmd?.manual; if (!M || typeof M !== "object") return false;
  let did = false;
  for (const [symbol, a] of Object.entries(S.active)) {
    const m = M[a.id]; if (!m || !(Number(m.at) > (a.manualAt || 0))) continue;
    a.manualAt = Number(m.at); did = true;
    const ack = (ok, msg) => {
      a.manAck = { at: a.manualAt, ok, msg, doneAt: now(), close: !!m.close };
      S.manDone = Object.fromEntries([...Object.entries(S.manDone || {}), [a.id, { ...a.manAck, coin: a.coin }]].slice(-20)); // lệnh đã đóng thì a bị xoá → app đọc kết quả ở đây
      log(`${ok ? "✍" : "✖"} ${a.coin} ${m.close ? "đóng tay" : "sửa tay"}: ${msg}`);
    };
    if (m.close) { try { await manualClose(symbol, a, m, posMap, ack); } catch (e) { ack(false, `Lỗi khi đóng: ${e.message} — kiểm tra Binance`); } continue; }
    if (a.stage !== "open") { ack(false, "Lệnh chưa khớp — chỉ sửa được lệnh đang mở"); continue; }
    if (!a.sw3) { ack(false, "Lệnh kiểu cũ (không phải SW3) — chưa hỗ trợ sửa tay"); continue; }
    try {
      const mark = DRY ? Number(m.mark) || posPnl?.[symbol]?.mark : posPnl?.[symbol]?.mark || Number((await ex.markPrice(symbol))?.markPrice) || 0;
      const tick = DRY ? 0 : (await ex.symbolInfo(symbol)).tick;
      const c = checkManual(a, m, mark, tick);
      if (!c.ok) { ack(false, c.errs.join(" · ")); continue; }
      const done = [];
      if (c.out.sl != null && c.out.sl !== a.sl) { const old = DRY ? a.sl : await setSlExact(symbol, a, c.out.sl); if (DRY) a.sl = c.out.sl; a.slMan = true; done.push(`cắt lỗ ${old} → ${a.sl}`); journal({ ev: "moveSl", id: a.id, coin: a.coin, from: old, to: a.sl, why: "sửa tay trong app" }); }
      if (c.out.tp1 != null && c.out.tp1 !== a.tp) {
        const old = a.tp;
        if (!DRY) { await ex.cancel(symbol, a.tp1Cid).catch(() => {}); a.tp1Cid = a.entryCid.replace("qwsE", `qwsP${(a.tp1Seq = (a.tp1Seq || 0) + 1)}`).slice(0, 36); a.tp = c.out.tp1; try { await ex.placeLimit({ symbol, side: closeSide(a.side), quantity: a.q1, price: a.tp, clientId: a.tp1Cid, reduceOnly: true }); } catch (e) { a.tp = old; a.tp1Cid = a.entryCid.replace("qwsE", `qwsP${++a.tp1Seq}`).slice(0, 36); await ex.placeLimit({ symbol, side: closeSide(a.side), quantity: a.q1, price: a.tp, clientId: a.tp1Cid, reduceOnly: true }).catch(() => {}); throw e; } }
        else a.tp = c.out.tp1;
        done.push(`mức chốt ${pctLbl(a)} ${old} → ${a.tp}`);
      }
      if (c.out.tp != null && c.out.tp !== (a.tpMan || 0)) {
        const old = a.tpMan || 0;
        if (!DRY) await cancelTpMan(symbol, a);
        a.tpMan = c.out.tp || null;
        if (a.tpMan && !DRY) { try { await placeTpMan(symbol, a); } catch (e) { a.tpMan = null; throw e; } }
        done.push(a.tpMan ? `chốt lời toàn bộ ở ${a.tpMan}` : `bỏ chốt lời đặt tay (${old})`);
      }
      if (c.out.lock != null && c.out.lock !== !!a.slLock) { a.slLock = c.out.lock; done.push(a.slLock ? "khoá SL (bot không tự dời theo 20 nến)" : "mở khoá SL (bot tự dời lại)"); }
      ack(true, done.length ? done.join(" · ") : "không có gì thay đổi");
      if (done.length) { journal({ ev: "manual", id: a.id, coin: a.coin, msg: done.join(" · ") }); note(`✍ ${a.coin}: đã sửa tay`, `${done.join(" · ")} · ${modeLbl(a.mode)}`, `qws-bot-man-${a.id}-${a.manualAt}`); }
    } catch (e) { ack(false, `Sàn từ chối: ${e.message} — giữ nguyên lệnh cũ`); }
  }
  if (did) save();
  return did;
}

// ---------- Lệnh thử (chỉ Testnet) từ app (command.testTradeAt) ----------
// Kiểm tra trọn quy trình mà không cần ngồi trước máy: đặt lệnh chờ LONG sát giá (khớp ngay) → SL/TP → giữ 1 phút → đóng thị trường
// → ghi lịch sử → gửi thông báo về điện thoại. Rủi ro 0,1% vốn. Từng bước báo về app qua status.test.
function testStep(msg, ok = true, done = false) {
  if (!S.test) return;
  S.test.steps = [...(S.test.steps || []), { t: now(), msg, ok }].slice(-20);
  if (!ok) S.test.ok = false;
  if (done) { S.test.doneAt = now(); if (S.test.ok !== false) S.test.ok = ok; }
  log(`🧪 ${ok ? "" : "✖ "}${msg}`); save();
}
async function startTest(at, posMap, stop) {
  S.testHandled = at; S.test = { at, steps: [], ok: null, doneAt: null };
  const fail = (m) => testStep(m, false, true);
  if (now() - at > 30 * 60000) return fail("Lệnh thử gửi từ hơn 30 phút trước — bỏ qua, bấm lại trong app");
  if (MODE !== "testnet") return fail("Lệnh thử chỉ chạy ở Testnet");
  if (stop) return fail("Bot đang DỪNG — bấm “Chạy lại” rồi thử lại");
  if (Object.keys(S.active).length >= MAX_OPEN) return fail(`Đang đủ ${MAX_OPEN} lệnh — thử lại sau`);
  const coin = ["BTC", "ETH"].find((c) => !S.active[symOf(c)] && !posMap[symOf(c)]);
  if (!coin) return fail("BTC và ETH đều đang có lệnh — thử lại sau");
  try {
    const m = await fetch(`${MAIN}/fapi/v1/premiumIndex?symbol=${symOf(coin)}`, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
    const lim = Number(m.markPrice) * 1.001; // LONG cao hơn giá 0,1% → khớp ngay
    if (!(lim > 0)) return fail("Không lấy được giá");
    const p = { id: `test-${at}`, coin, tf: "5m", setup: "TEST", side: 1, lim, sl: lim * 0.996, rr: 1.5, riskPct: 0.1, test: true, signalAt: now(), until: now() + 10 * 60000 };
    Object.assign(S.test, { id: p.id, coin });
    testStep(`Bắt đầu: LONG ${coin} sát giá, rủi ro 0,1% vốn (Testnet)`);
    await place(p, symOf(coin));
    const a = S.active[symOf(coin)];
    if (a?.test) testStep(`Đã đặt lệnh chờ ${coin} @ ${px(a.lim)} · KL ${px(a.qty)} · SL ${px(a.sl)} · TP ${px(a.tp)}`);
    else fail("Không đặt được lệnh (khối lượng dưới mức tối thiểu của sàn)");
  } catch (e) { fail(`Lỗi đặt lệnh: ${e.message}`); }
}

// ---------- 3) "Đóng tất cả" từ app ----------
// CHỈ các cặp của bot (botSymbols: cặp trong luật + mặc định + cặp còn lệnh bot) trong ví Futures. Đóng vị thế bằng MARKET reduceOnly rồi huỷ mọi lệnh (thường + algo/điều kiện).
// Cặp nào đóng không được → giữ SL/TP + theo dõi tiếp, chỉ huỷ lệnh chờ vào; thử lại tối đa 5 vòng rồi báo lỗi.
// chạy fn cho từng phần tử, tối đa n việc cùng lúc (không dồn quá nhiều lệnh gọi sàn một lúc)
async function pool(items, n, fn) { const q = [...items]; await Promise.all(Array.from({ length: Math.min(n, q.length) }, async () => { while (q.length) await fn(q.shift()); })); }
// dò vị thế trên sàn 0,3 giây/lần tới khi các cặp `wait` về 0 (tối đa ms) → trả các vị thế còn lại trong `syms`
async function waitFlat(syms, wait, ms) {
  const end = now() + ms;
  for (;;) {
    const left = {};
    for (const p of await ex.positions()) if (Number(p.positionAmt) !== 0 && syms.includes(p.symbol)) left[p.symbol] = Number(p.positionAmt);
    if (!wait.some((x) => left[x]) || now() >= end) return left;
    await sleep(300);
  }
}
const CA = { tries: 0, done: [] };
async function closeAll(at, posMap) {
  if (!CA.tries) log("🧹 Nhận lệnh ĐÓNG TẤT CẢ từ app — đóng vị thế + huỷ mọi lệnh của bot (các cặp của bot, ví Futures; không đụng Spot)");
  CA.tries++;
  const errs = [];
  if (!DRY) {
    const mine = botSymbols(), failed = new Set();
    // 06/12 (sếp thấy chậm ~13–16 giây): trước đây đóng + huỷ LẦN LƯỢT từng cặp (~20 cặp × 2–3 lần gọi sàn) rồi chờ cứng 1,5 giây.
    // Giờ: (1) bắn lệnh đóng MARKET mọi vị thế CÙNG LÚC → (2) huỷ lệnh treo song song (6 cặp/lần) → (3) dò vị thế 0,3 giây/lần → (4) ghi kết quả song song.
    await Promise.all(mine.filter((symbol) => posMap[symbol]).map(async (symbol) => {
      const amt = posMap[symbol], coin = symCoin(symbol);
      try { await ex.marketClose({ symbol, side: amt > 0 ? "SELL" : "BUY", quantity: Math.abs(amt) }); if (!CA.done.includes(coin)) CA.done.push(coin); }
      catch (e) { // đóng không được → GIỮ SL/TP, chỉ huỷ lệnh chờ vào
        failed.add(symbol); errs.push(`${coin}: ${e.message}`);
        for (const o of await ex.openOrders(symbol).catch(() => [])) if (!o.reduceOnly && !o.closePosition) await ex.cancel(symbol, o.clientOrderId).catch(() => {});
      }
    }));
    await pool(mine.filter((symbol) => !failed.has(symbol)), 6, async (symbol) => {
      try { await ex.cancelAll(symbol); for (const x of await ex.openAlgo(symbol)) await ex.cancelAlgo(x.algoId); }
      catch (e) { errs.push(`${symCoin(symbol)}: ${e.message}`); }
    });
    const shut = mine.filter((symbol) => posMap[symbol] && !failed.has(symbol));
    const left = await waitFlat(mine, shut, shut.length ? 3000 : 0); // chờ sàn chốt khớp lệnh đóng (thường < 1 giây)
    await Promise.all(Object.entries(S.active).map(async ([symbol, a]) => {
      if (left[symbol]) return; // còn vị thế → giữ để bot tiếp tục bảo vệ SL/TP
      if (a.stage === "open" || posMap[symbol]) { if (!a.openedAt) a.openedAt = a.placedAt || now(); await closed(symbol, a, "Đóng tất cả").catch((e) => log(`Lỗi ghi kết quả ${symbol}:`, e.message)); }
      noFollow(a.id);
      delete S.active[symbol];
    }));
    for (const symbol of Object.keys(left)) if (!errs.some((e) => e.startsWith(`${symCoin(symbol)}:`))) errs.push(`${symCoin(symbol)}: vẫn còn vị thế ${left[symbol]}`);
  } else S.active = {};
  if (errs.length && CA.tries < 5) { log(`⚠ Đóng tất cả chưa xong (lần ${CA.tries}/5): ${errs.join("; ")} — thử lại vòng sau`); save(); return false; }
  S.closeAllHandled = at;
  journal({ ev: "closeAll", closed: CA.done, errors: errs, mode: MODE });
  if (errs.length) { log(`⚠ Đóng tất cả XONG MỘT PHẦN: ${errs.join("; ")} — kiểm tra trên Binance`); note("⚠ Đóng tất cả chưa xong", `${errs.join("; ")} — kiểm tra trên Binance · ${modeLbl()}`, `qws-bot-closeall-${at}`); }
  else { log(`🧹 Đã đóng tất cả${CA.done.length ? `: ${CA.done.join(", ")}` : " (không có vị thế mở)"} · đã huỷ mọi lệnh chờ/SL/TP`); note("🧹 Đã đóng tất cả lệnh của bot", `${CA.done.length ? `Đóng ${CA.done.join(", ")} theo giá thị trường` : "Không có vị thế mở"} · đã huỷ mọi lệnh chờ/SL/TP · ${modeLbl()}${lastCmd?.stop ? " · Bot đang DỪNG, bấm “Chạy lại” trong app để chạy tiếp" : ""}`, `qws-bot-closeall-${at}`); }
  CA.tries = 0; CA.done = [];
  save();
  return true;
}
const cfgSummary = () => { const { strategy, sw, coins, tfs, setups, keyVolume, d1Bias, sigVol, noEngulf, maxExtAtr, minSlAtr, adaptive, learnLoss, rr, streakN, streakRiskPct, riskBySetup, riskByCoin, cfgVer } = cfg; return { strategy, sw, coins, tfs, setups, keyVolume, d1Bias, sigVol, noEngulf, maxExtAtr, minSlAtr, adaptive, learnLoss, rr, streakN, streakRiskPct, riskBySetup, riskByCoin, cfgVer }; };
// Chuỗi thua (luật Demo v9): số lệnh THUA liền gần nhất của chế độ đang chạy (bỏ lệnh thử) → đủ streakN thì rủi ro = streakRiskPct (≤ rủi ro cài đặt) tới khi thắng lại
function lossRun() { let n = 0; for (const t of HIST) { if (t.setup === "TEST" || (t.mode && t.mode !== MODE)) continue; if (Number(t.pnl) < 0) n++; else if (Number(t.pnl) > 0) break; } return n; }
const riskNow = () => (cfg.streakN > 0 && lossRun() >= cfg.streakN ? Math.min(RISK, cfg.streakRiskPct ?? RISK / 2) : RISK);

// ---------- Báo cáo tuần (tối Chủ nhật ≥ 20:00 giờ VN; máy tắt lúc đó thì gửi bù trong 16 giờ sau) ----------
// Demo (chạy lại cùng luật/mốc học như tab Demo) + lệnh thật của bot trong 7 ngày, kèm tiến độ tháng so với mục tiêu 10 lệnh
let lastRaw = null;
// Cảnh báo cặp × khung đang âm 30 ngày (≥ 10 lệnh Demo, R TB < 0) — mỗi cặp × khung tối đa 1 lần / tuần; mở thẳng bảng "nên giữ hay tắt".
// CHỈ báo — không tự tắt (sếp quyết ở Demo → Thống kê). Tắt riêng: config.notifyWeak = false.
function weakAlert() {
  if (DRY || ONCE || !lastRaw || appCfg.notifyWeak === false) return;
  const since = now() - 30 * 86400000, off = new Set(cfg.offStreams || []), wk = Math.floor((now() + VN) / (7 * 86400000));
  const T = finalize(lastRaw, null).portfolio.trades.filter((t) => t.status === "done" && t.r != null && t.entryAt >= since);
  S.weakSent ||= {};
  for (const [k, t] of Object.entries(S.weakSent)) if (now() - t > 35 * 86400000) delete S.weakSent[k];
  for (const coin of cfg.coins) for (const tf of cfg.tfs) {
    if (off.has(`${coin}|${tf}`)) continue;
    const L = T.filter((t) => t.coin === coin && t.tf === tf);
    if (L.length < 10) continue;
    const avg = L.reduce((a, t) => a + t.r, 0) / L.length;
    if (avg >= 0) continue;
    const tag = `qws-bot-weak-${coin}-${tf}-${wk}`;
    if (S.weakSent[tag]) continue;
    S.weakSent[tag] = now(); save();
    const win = (L.filter((t) => t.r > 0.05).length / L.length) * 100;
    log(`⚠ ${coin} ${TFS[tf].label} âm 30 ngày: ${L.length} lệnh, TB ${avg.toFixed(2)}R`);
    note(`⚠ ${coin} ${TFS[tf].label} đang âm 30 ngày qua`, `${L.length} lệnh Demo · thắng ${vn(win, 0)}% · TB ${avg.toFixed(2).replace(".", ",")}R. Mở Demo → Thống kê để xem nên giữ hay "Tắt khung" (bot không tự tắt).`, tag, "/coin?tab=bot");
  }
}
// Báo khi TESTNET đạt đủ 6/6 điều kiện bật tiền thật (giống danh sách trong app → Bot thật → Cài đặt bot). CHỈ báo — bot không tự chuyển tiền thật.
// Đạt lại sau khi từng tụt → báo lại, tối đa 1 lần / 3 ngày.
function readyAlert() {
  if (DRY || ONCE || MODE !== "testnet" || !lastRaw) return;
  const tn = HIST.filter((t) => t.setup !== "TEST" && t.mode === "testnet" && t.exitAt);
  const first = tn.length ? Math.min(...tn.map((t) => Number(t.exitAt))) : null, pnl = tn.reduce((x, t) => x + (Number(t.pnl) || 0), 0);
  const D = new Map(finalize(lastRaw, null).portfolio.trades.filter((t) => t.status === "done" && t.r != null).map((t) => [t.id, t]));
  const pairs = tn.map((t) => [t, D.get(t.id)]).filter(([t, d]) => d && t.R != null && isFinite(Number(t.R)));
  const diff = pairs.length ? pairs.reduce((x, [t, d]) => x + (Number(t.R) - d.r), 0) / pairs.length : null;
  const ok = [!!first && now() - first >= 14 * 86400000, tn.length >= 20, tn.length > 0 && pnl > 0, S.test?.ok === true, !!demoCfg && appCfg.followDemo !== false, pairs.length >= 10 && diff != null && diff >= -0.15];
  const ready = ok.every(Boolean), was = !!S.liveReady;
  if (ready !== was) { S.liveReady = ready; save(); }
  if (!ready || was || now() - (S.liveReadyAt || 0) < 3 * 86400000) return;
  S.liveReadyAt = now(); save();
  log(`✅ Testnet đạt đủ 6/6 điều kiện bật tiền thật (${tn.length} lệnh, ${sgn(pnl, 2)}$, ${pairs.length} lệnh khớp Demo)`);
  note("✅ Testnet đạt đủ 6/6 điều kiện tiền thật", `${tn.length} lệnh · ${sgn(pnl, 2)}$ · ${pairs.length} lệnh trùng Demo, chênh ${diff >= 0 ? "+" : ""}${diff.toFixed(2).replace(".", ",")}R. Bật tiền thật hay chưa là sếp quyết (Bot thật → Cài đặt bot) — bot không tự chuyển. Không phải tư vấn đầu tư.`, `qws-bot-ready-${Math.floor(now() / 86400000)}`, "/coin?tab=live");
}
function weeklyReport() {
  if (DRY || ONCE || !lastRaw) return;
  const vnNow = new Date(now() + VN), sun = new Date(vnNow); sun.setUTCHours(20, 0, 0, 0); sun.setUTCDate(sun.getUTCDate() - sun.getUTCDay()); // Chủ nhật gần nhất 20:00 (giờ VN, dạng UTC giả)
  if (sun > vnNow) sun.setUTCDate(sun.getUTCDate() - 7);
  const at = sun.getTime() - VN, key = sun.toISOString().slice(0, 10);
  if (now() - at > 16 * 3600000 || S.weeklySent === key) return;
  S.weeklySent = key; save();
  const from = at - 7 * 86400000, mon = new Date(vnNow).toISOString().slice(0, 7), inMon = (t) => new Date(Number(t) + VN).toISOString().slice(0, 7) === mon;
  const P = finalize(lastRaw, null).portfolio.trades.filter((t) => t.status === "done" || t.status === "open");
  const dW = P.filter((t) => t.entryAt >= from && t.entryAt < at), dWs = statsOf(dW.filter((t) => t.status === "done")), dPnl = dW.reduce((x, t) => x + (t.pnl || 0), 0);
  const L = HIST.filter((t) => t.setup !== "TEST" && (!t.mode || t.mode === MODE)), lW = L.filter((t) => t.exitAt >= from && t.exitAt < at), lPnl = lW.reduce((x, t) => x + (Number(t.pnl) || 0), 0);
  const d2 = (t) => new Date(t + VN).toISOString().slice(5, 10).split("-").reverse().join("/");
  const title = `📅 Tuần ${d2(from)}–${d2(at - 1)}: Demo ${dW.length} lệnh ${sgn(dPnl, 2)}$ · Bot ${lW.length} lệnh ${sgn(lPnl, 2)}$`;
  // Cặp × khung đang yếu 30 ngày (≥ 5 lệnh, R TB < 0) — giống cảnh báo trong app
  const d30 = P.filter((t) => t.status === "done" && t.r != null && t.entryAt >= at - 30 * 86400000), off = new Set(cfg.offStreams || []), weak = [];
  for (const c of cfg.coins) for (const tf of cfg.tfs) {
    if (off.has(`${c}|${tf}`)) continue;
    const X = d30.filter((t) => t.coin === c && t.tf === tf);
    if (X.length >= 5) { const a = X.reduce((x, t) => x + t.r, 0) / X.length; if (a < 0) weak.push({ k: `${c} ${TFS[tf].label}`, a, n: X.length }); }
  }
  weak.sort((x, y) => x.a - y.a);
  const r2 = (v) => `${v >= 0 ? "+" : ""}${v.toFixed(2).replace(".", ",")}R`;
  // Thay đổi luật trong tuần + kết quả từ lúc đổi (lệnh Demo đã đóng)
  const chg = (rulesLog || []).filter((x) => x.at >= from && x.at < at).slice(0, 3).map((x) => {
    const A = P.filter((t) => t.status === "done" && t.entryAt >= x.at), a = A.length ? A.reduce((s, t) => s + t.r, 0) / A.length : null;
    return `${String(x.what || "").slice(0, 40)} (${d2(x.at)}) → ${A.length ? `${A.length} lệnh ${r2(a)}` : "chưa có lệnh"}`;
  });
  const body = `Demo: thắng ${dWs.n ? vn(dWs.winRate, 0) : "—"}% · tháng này ${P.filter((t) => inMon(t.entryAt)).length}/10 lệnh. Bot ${modeLbl()}: ${lW.filter((t) => Number(t.pnl) > 0).length} thắng · tháng này ${L.filter((t) => t.exitAt && inMon(t.exitAt)).length}/10 lệnh.`
    + (weak.length ? ` ⚠ Yếu 30 ngày: ${weak.slice(0, 3).map((w) => `${w.k} ${r2(w.a)} (${w.n})`).join(", ")}.` : " Không cặp nào âm 30 ngày.")
    + (chg.length ? ` Đổi luật tuần này: ${chg.join("; ")}.` : "") + " Không phải tư vấn đầu tư.";
  log(`📅 Báo cáo tuần: ${title}`);
  note(title, body, `qws-bot-week-${key}`, "/coin?tab=overview"); // mở thẳng thẻ "Tuần này" ở Tổng quan Coin
}

// ---------- Vòng lặp ----------
async function cycle(state) {
  const cmd = await resolveRun(false);
  watchKey();
  if (!DRY && !ex) await refreshCfg().catch(() => {}); // 14/11: đang chờ vẫn đọc luật Demo → app không báo "khác Demo" sai
  const stop = fs.existsSync(STOP_F) || cmd?.stop;
  const base = { mode: MODE, dry: DRY, at: now(), pubKey: MK.pub, pubFp: PUB_FP, keys: { testnet: !!cmd?.keys?.testnet, live: !!cmd?.keys?.live }, keySrc, settings: { riskPct: RISK, maxOpen: MAX_OPEN, dailyStopPct: DAILY_STOP, maxLev: MAX_LEV, capitalCap: CAP }, version: updateInfo(), github: !!ghToken, cfgSummary: cfgSummary(), rulesHash: RULES_HASH, closeAllHandled: S.closeAllHandled || 0, notify: appCfg.notify !== false, histCount: HIST.length };
  if (!DRY && !ex) { await pushStatus({ ...base, waiting, stopped: !!stop, risk: RISK, maxOpen: MAX_OPEN, dailyStop: DAILY_STOP, active: S.active, events: (S.events || []).slice(0, 40) }, true).catch(() => {}); await syncHistory(); await maybeUpdate(cmd); return; } // chờ khoá / cài đặt từ app
  let posMap = {};
  const readPos = async () => { posMap = {}; posPnl = {}; if (!DRY) for (const p of await ex.positions()) if (Number(p.positionAmt) !== 0) { posMap[p.symbol] = Number(p.positionAmt); posPnl[p.symbol] = { uPnl: Number(p.unRealizedProfit) || 0, mark: Number(p.markPrice) || null, entry: Number(p.entryPrice) || null }; } };
  await readPos();
  // 23/10: số dư ví Futures (USDT) cho app — số dư, lãi/lỗ đang mở, khả dụng (vốn tính lệnh có thể bị giới hạn bởi "Vốn tính lệnh tối đa")
  if (!DRY) try { const u = (await ex.balance()).find((x) => x.asset === "USDT") || {}; wallet = { balance: Number(u.balance) || 0, uPnl: Number(u.crossUnPnl) || 0, avail: Number(u.availableBalance) || 0, at: now() }; } catch { /* giữ số cũ */ }
  let urgent = false;
  if (Number(cmd?.closeAllAt) > (S.closeAllHandled || 0)) { await closeAll(Number(cmd.closeAllAt), posMap); await readPos(); urgent = true; }
  if (!!stop !== !!state.stopped) urgent = true;
  if (stop && !state.stopped) { // dừng khẩn: huỷ lệnh CHỜ vào, giữ SL/TP của vị thế đang mở
    log("🛑 Nhận lệnh DỪNG — huỷ các lệnh chờ, không mở lệnh mới");
    for (const [symbol, a] of Object.entries(S.active)) if (a.stage === "entry") { if (!DRY) await ex.cancel(symbol, a.entryCid).catch(() => {}); delete S.active[symbol]; }
    save();
  }
  state.stopped = !!stop;
  const sendStatus = (f) => pushStatus({ ...base, cfgSummary: cfgSummary(), closeAllHandled: S.closeAllHandled || 0, histCount: HIST.length, waiting: null, rules: cfgSrc, stopped: !!stop, risk: RISK, maxOpen: MAX_OPEN, dailyStop: DAILY_STOP, active: S.active, lastScan: state.lastScan || null, lossRun: lossRun(), riskNow: riskNow(), learnFrom: demoStart, followDemo: appCfg.followDemo !== false, positions: posMap, events: (S.events || []).slice(0, 40), test: S.test || null, wallet, posPnl, push: lastPush_, manDone: S.manDone || {} }, f).catch(() => {});
  if (urgent) await sendStatus("now"); // 14/11: vừa xử lý Dừng / Chạy lại / Đóng hết → báo app NGAY (không đợi quét tín hiệu + giới hạn 30 giây)
  if (!DRY && Number(cmd?.testTradeAt) > (S.testHandled || 0)) await startTest(Number(cmd.testTradeAt), posMap, stop);
  if (await applyManual(cmd, posMap).catch((e) => { log("Lỗi sửa tay:", e.message); return false; })) await sendStatus("now"); // sửa SL/TP / đóng từng lệnh từ app → báo kết quả ngay
  await manage(posMap);
  const closedBar = Math.floor(now() / 300000); // mỗi nến M5 đóng (+8s cho sàn chốt nến) → quét tín hiệu
  let raw = null;
  if (closedBar !== state.lastBar && (ONCE || now() % 300000 > 8000)) {
    state.lastBar = closedBar;
    const eq = await equityUsd(), pnl = await todayPnl();
    const dayHalt = DAILY_STOP > 0 && pnl <= -(DAILY_STOP / 100) * eq ? `đã lỗ ${pnl.toFixed(2)}$ hôm nay (chạm dừng ngày -${DAILY_STOP}%)` : null;
    const day = stamp().slice(0, 10);
    if (dayHalt && S.dayStopNoted !== day) { S.dayStopNoted = day; save(); log(`⛔ Chạm dừng ngày: ${dayHalt} — không mở lệnh mới đến 0h (giờ VN)`); note(`⛔ Chạm dừng ngày -${DAILY_STOP}%`, `Đã lỗ ${vn(-pnl, 2)}$ hôm nay — bot không mở lệnh mới đến 0h (giờ VN) · ${modeLbl()}`, `qws-bot-daystop-${day}`); }
    const halted = stop ? "đang DỪNG" : dayHalt;
    await refreshCfg();
    raw = await scan(posMap, halted);
    state.lastScan = { at: now(), eq, pnl, halted, pending: (raw.pending || []).length };
    lastRaw = raw;
  }
  await sendStatus();
  await syncHistory();
  try { weeklyReport(); } catch (e) { log("Lỗi báo cáo tuần:", e.message); }
  try { weakAlert(); } catch (e) { log("Lỗi cảnh báo cặp yếu:", e.message); }
  try { readyAlert(); } catch (e) { log("Lỗi kiểm điều kiện tiền thật:", e.message); }
}

// Tự cập nhật: 5 phút/lần hoặc khi bấm "Cập nhật ngay" trong app; có bản mới → thoát để vòng chạy bật bản mới
async function maybeUpdate(cmd) {
  if (DRY || ONCE) return;
  if (!healthy) {
    healthy = true;
    const p = markHealthy(log);
    if (p) note(`⬆ Bot đã cập nhật bản ${p.sha.slice(0, 7)}`, `${p.msg || updateInfo().msg || ""} · tải từ ${p.source === "github" ? "GitHub" : "web"} · đang chạy tốt`, `qws-bot-update-${p.sha.slice(0, 7)}`);
    if (rolledBack) note(`⚠ Bản cập nhật ${rolledBack.sha.slice(0, 7)} lỗi — đã quay về bản cũ`, "Bản mới khởi động lỗi 3 lần liên tiếp nên bot tự dùng lại bản trước", `qws-bot-rollback-${rolledBack.sha.slice(0, 7)}`);
  }
  const force = (cmd?.updateNow || 0) > lastForce; if (force) lastForce = cmd.updateNow;
  if (await checkUpdate(ghToken, { force, log, intervalMs: 300000 })) { save(); await pushStatus({ mode: MODE, at: now(), waiting: "Đang cài bản cập nhật mới…", pubKey: MK.pub, pubFp: PUB_FP, version: updateInfo() }, true).catch(() => {}); process.exit(0); }
}

async function main() {
  await resolveRun(true);
  const prev = await readStatus(); // trạng thái lần trước → bot đã im lặng bao lâu
  initState();
  loadHistory();
  log(`Bot khởi động · chế độ ${DRY ? "THỬ (không đặt lệnh)" : MODE.toUpperCase()} · rủi ro ${RISK}%/lệnh · tối đa ${MAX_OPEN} lệnh · dừng ngày -${DAILY_STOP}% · đòn bẩy ≤ ${MAX_LEV}x · luật: ${cfg.coins.join("/")} ${cfg.tfs.map((t) => TFS[t].label).join(" ")}`);
  if (!DRY && !ex) log(`⏸ ${waiting}`);
  if (HIST.length) log(`Lịch sử: ${HIST.length} lệnh đã đóng (dựng lại từ ${LOG_F})`);
  if (prev?.at && now() - prev.at > 600000) note(`▶ Bot chạy lại sau ${dur(now() - prev.at)} im lặng`, `Máy chạy bot đã hoạt động trở lại · ${modeLbl()}${waiting && !DRY ? ` · ${waiting}` : ""}`, "qws-bot-start");
  const state = { lastBar: null };
  // Canh treo: 1 vòng chạy quá 10 phút (mạng/sàn treo) → thoát để run-bot.cmd khởi động lại sạch (vị thế vẫn có SL/TP trên sàn)
  let beat = now();
  if (!ONCE) setInterval(() => { if (now() - beat > 600000) { log("⚠ Vòng chạy treo quá 10 phút → khởi động lại bot"); process.exit(1); } }, 60000).unref();
  let errRun = 0;
  for (;;) {
    if (banLeft() > 0) { // 26/11: Binance đang chặn IP → nghỉ hẳn, không gọi sàn; vẫn báo app bot còn sống + giờ chạy lại
      const until = new Date(now() + banLeft()).toLocaleTimeString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" });
      await pushAlive({ waiting: `${banReason() || "Binance tạm chặn IP mạng này"} — bot nghỉ, không gọi sàn đến ${until} rồi tự chạy lại (lệnh đang mở vẫn có SL/TP trên sàn)` }).catch(() => {});
      await maybeUpdate(lastCmd).catch(() => {});
    } else {
      try { await cycle(state); await maybeUpdate(lastCmd); errRun = 0; } catch (e) {
        errRun++;
        log("Lỗi vòng lặp:", e.message);
        if (isBanMsg(e.message)) noteBan(120000, "Binance tạm chặn IP mạng này"); // lỗi chặn từ phần tải nến (paperBot) → cũng nghỉ
        if (!DRY && ex && isKeyErr(e.message)) { ex = null; curKey = ""; log("🔑 Sàn từ chối khoá API giữa chừng → vòng sau kiểm lại khoá (báo điện thoại nếu còn lỗi ≥ 3 phút)"); }
        if (errRun === 3) note("⚠ Bot gặp lỗi liên tục", `${String(e.message).slice(0, 140)} · bot vẫn chạy và tự thử lại`, "qws-bot-errloop");
        await pushAlive({ waiting: banLeft() > 0 ? null : `Vòng quét lỗi (${errRun} lần liền): ${String(e.message).slice(0, 160)} — bot vẫn chạy, tự thử lại`, lastError: { at: now(), msg: String(e.message).slice(0, 300), run: errRun } }).catch(() => {});
      }
    }
    beat = now();
    if (ONCE) { log("Xong 1 vòng (--once)."); break; }
    await waitCmd(15000);
  }
}
// 14/11: nghỉ giữa 2 vòng nhưng cứ 3 giây dò mốc sửa lệnh trong app — có thay đổi (Dừng / Chạy lại / Đóng hết / cài đặt) thì chạy vòng mới ngay
let cmdStamp = null;
async function waitCmd(ms) {
  const end = now() + ms;
  if (cmdStamp == null) cmdStamp = await commandStamp().catch(() => null);
  while (now() < end) {
    await sleep(Math.min(3000, Math.max(0, end - now())));
    const st = await commandStamp().catch(() => null);
    if (st && cmdStamp && st !== cmdStamp) { cmdStamp = st; return; }
    if (st) cmdStamp = st;
  }
}
main();
