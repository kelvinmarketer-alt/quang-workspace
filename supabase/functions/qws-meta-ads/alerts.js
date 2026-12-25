// 25/12: LUẬT CẢNH BÁO QUẢNG CÁO (thuần, dùng chung máy chủ + app qua src/lib/adsAlerts.js)
// Sếp duyệt: chỉ báo khi có lỗi MỚI hoặc NẶNG HƠN, lỗi cũ nhắc mỗi tuần một lần; danh sách trong app vẫn đủ mọi lỗi đang có.
// Khoá cảnh báo = "ngày|tài khoản|loại".
const H = 3600000;
export const alertParts = (key) => { const [day = "", acc = "", type = ""] = String(key || "").split("|"); return { day, acc, type }; };
// Các loại cùng một chuyện → chung 1 nhóm (nhẹ → nặng là "nặng hơn", không phải lỗi mới)
const FAMILY = { balance0: "money", balance: "money", budget10: "money", cap: "cap", cap_days: "cap", cpr: "cost", noresult: "cost" };
export const alertId = (key) => { const { acc, type } = alertParts(key); return `${acc}|${FAMILY[type] || type}`; };
// Thứ tự gấp: số nhỏ = gấp hơn (quảng cáo đang ngừng → sắp ngừng → hỏng một phần → giá tăng)
const RANK = { balance0: 0, status: 1, balance: 2, tokexp: 3, cap: 4, cap_days: 5, issues: 6, stale: 7, budget10: 8, noresult: 9 };
export const alertRank = (key) => RANK[alertParts(key).type] ?? 10;
export const byRank = (a, b) => alertRank(a.key) - alertRank(b.key);
const isCost = (type) => /^(cpr|noresult)/.test(type); // giá lên xuống trong ngày
// Mức nặng trong nhóm, đọc từ chính câu cảnh báo
export function alertLevel(type, text = "") {
  const pct = Number((String(text).match(/(\d+)%/) || [])[1]) || 0;
  if (type === "balance0") return 3;
  if (type === "balance") return 2;
  if (type === "cap") return pct >= 98 ? 3 : 2;
  if (type === "issues") return Number((String(text).match(/: (\d+) quảng cáo/) || [])[1]) || 1;
  if (type === "tokexp") return /đã hỏng/.test(text) ? 3 : /còn [01] ngày/.test(text) ? 2 : 1;
  if (isCost(type)) return pct >= 300 ? 3 : pct >= 100 || !pct ? 2 : 1;
  return 1;
}
// 25/12: số dư Google do script đẩy mỗi giờ. Thẻ vừa trả Google SAU lần đẩy gần nhất → số dư đang cũ, khoan báo hết tiền
// (chờ số mới; quá 3 giờ mà số chưa về thì báo bình thường). sync = { "g<mã>": giờ số về }, topup = { at, amount } | null
export const isMoneyAlert = (key) => alertParts(key).acc.startsWith("g") && FAMILY[alertParts(key).type] === "money";
export const topupPending = (syncAt, topup, now = Date.now()) => !!(topup?.at && syncAt) && Date.parse(topup.at) > Date.parse(syncAt) && now - Date.parse(topup.at) < 3 * H;
export const holdTopup = (found, sync, topup, now = Date.now()) => (found || []).filter((f) => !(isMoneyAlert(f.key) && topupPending(sync?.[alertParts(f.key).acc], topup, now)));
// 25/12 trưa: GIÁ TĂNG chỉ báo khi đủ số để tin (30 ngày trước: 50 tin giá Google, chỉ 14 tin đúng khi hết ngày).
// Đủ = có ít nhất `min` kết quả, hoặc đã chi bằng `min` lần giá thường ngày (tiêu nhiều mà ra ít). Trong ngày min = 5, ngày đã trọn min = 3.
// cur, base = { spend, n } → "zero" (chi đáng kể mà chưa có gì) | "up" (giá cao hơn 30%) | null
export const FEW_TODAY = 5, FEW_FULL = 3;
export function costVerdict(cur, base, min = FEW_TODAY) {
  if (!(base?.n >= 3) || !(base.spend > 0)) return null;
  const avg = base.spend / base.n;
  if (!cur.n) return cur.spend >= Math.max(100000, avg * 1.5) ? "zero" : null;
  return cur.spend >= 50000 && cur.spend / cur.n > avg * 1.3 && (cur.n >= min || cur.spend >= avg * min) ? "up" : null;
}
// Google ghi chuyển đổi trễ nhiều giờ → trong ngày chỉ báo khi chưa có gì mà đã chi gấp 5 lần giá thường ngày; giá thì chấm theo HÔM QUA
export const googleSilent = (t, base) => !t.results && t.spend >= Math.max(100000, base?.n >= 3 && base.spend > 0 ? (base.spend / base.n) * 5 : 0);

const GONE = (type) => (isCost(type) ? 36 : 12) * H; // không thấy lâu hơn mức này = lỗi đã hết, gặp lại là lỗi mới (12 giờ > khoảng nghỉ đêm)
const WEEK = 7 * 24 * H;

// state = { at, items: { "tk|nhóm": { type, lv: mức đang có, plv: mức lúc báo gần nhất, at: lúc báo, seen: lúc thấy } } }
export function decideAlerts(found, state, now = Date.now()) {
  const items = {}, push = [], done = new Set();
  for (const [id, it] of Object.entries(state?.items || {})) if (now - it.seen < 8 * 24 * H) items[id] = it;
  for (const f of [...(found || [])].sort(byRank)) {
    const { type } = alertParts(f.key), id = alertId(f.key), lv = alertLevel(type, f.text), cur = items[id];
    if (done.has(id)) continue; // cùng nhóm, đã xét cái gấp hơn
    done.add(id);
    const isNew = !cur || now - cur.seen > GONE(type);
    // giá: so với mức đã báo (trong ngày lên xuống liên tục) · lỗi khác: so với mức vừa thấy, cùng mức thì 24 giờ mới báo lại
    const higher = !!cur && lv > (isCost(type) ? cur.plv : cur.lv), held = higher && !isCost(type) && cur.plv >= lv && now - cur.at < 24 * H;
    const weekly = !!cur && now - cur.at >= WEEK;
    if (isNew || weekly || (higher && !held)) {
      push.push(!isNew && !higher && !isCost(type) ? { ...f, text: `${f.text} · vẫn chưa xử lý` } : f);
      items[id] = { type, lv, plv: lv, at: now, seen: now };
    } else items[id] = { ...cur, type, lv: held ? cur.lv : lv, seen: now };
  }
  return { push, state: { at: now, items } };
}

const vnDay = (ms) => new Date(ms + 7 * H).toISOString().slice(0, 10);
// Lần chạy đầu: dựng từ các dòng đã gửi trước đây → không báo lại loạt lỗi cũ
export function seedState(rows, now = Date.now()) {
  const items = {};
  for (const r of [...(rows || [])].sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at))) {
    const { type } = alertParts(r.key), at = Date.parse(r.sent_at), id = alertId(r.key), lv = alertLevel(type, r.text), cur = items[id];
    if (!type || !at) continue;
    items[id] = { type, lv, plv: Math.max(lv, isCost(type) ? cur?.plv || 0 : 0), at, seen: vnDay(at) === vnDay(now) ? now : at };
  }
  return { at: now, items };
}
// 25/12: dòng cần ghi vào danh sách trong app = dòng mới + dòng đã có mà câu chữ (số dư, giá, số tin) đã khác → app luôn hiện số của lần soát gần nhất
export function alertRows(found, saved) {
  const old = new Map((saved || []).map((r) => [r.key, r.text])), rows = new Map();
  for (const f of found || []) if (old.get(f.key) !== f.text) rows.set(f.key, { key: f.key, text: f.text, account_id: alertParts(f.key).acc || null });
  return { rows: [...rows.values()], fresh: [...rows.keys()].filter((k) => !old.has(k)) };
}
// Dòng này còn đúng ở lần soát gần nhất không (đã nạp tiền thì không còn). Chưa có sổ theo dõi → null (không biết)
export function alertActive(key, state) {
  if (!state?.at) return null;
  const { day, type } = alertParts(key), it = state.items?.[alertId(key)];
  return !!it && it.type === type && vnDay(it.seen) === day && it.seen >= state.at - 100 * 60000; // giá/SĐT chỉ soát mỗi giờ
}
// Lần soát gần nhất còn thấy lỗi này (giờ của số đang hiện); lỗi đã hết → null
export const alertSeen = (key, state) => (alertActive(key, state) ? new Date(state.items[alertId(key)].seen).toISOString() : null);
