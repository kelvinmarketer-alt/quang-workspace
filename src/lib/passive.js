// 02/12/2026: Thu nhập THỤ ĐỘNG — sếp tự thêm nguồn thu (tên, loại tự đặt, tiền dự kiến, kỳ, ngày về, chữ khoá nhận tiền, vốn bỏ ra).
// Dữ liệu trong khối app: state.passive = { sources: [], income: [], txMap: {}, goal: {} } (CHỈ chủ; Văn phòng AI bị chặn đọc).
// Tiền về lấy từ 2 chỗ: (1) giao dịch tiền VÀO ngân hàng (qws_bank_tx) khớp chữ khoá / sếp gắn tay, (2) sếp ghi tay.
// txMap[bankTxId] = sourceId | "none" ("none" = sếp đã bỏ gắn → KHÔNG tự ghép lại theo chữ khoá).
import { vnDay, vnMonth } from "./bank.js";

export const PASSIVE_TYPES = ["Lãi tiết kiệm", "Cho thuê", "App / thuê bao", "Tiếp thị liên kết", "Cổ tức / đầu tư", "Coin", "Bản quyền / nội dung"];
export const EVERY = { month: "Hằng tháng", quarter: "Hằng quý", year: "Hằng năm", irregular: "Không cố định" };
const STEP = { month: 1, quarter: 3, year: 12 };

export const emptyPassive = () => ({ sources: [], income: [], txMap: {}, goal: {} });
export const normPassive = (p) => ({ ...emptyPassive(), ...(p && typeof p === "object" ? p : {}), sources: Array.isArray(p?.sources) ? p.sources : [], income: Array.isArray(p?.income) ? p.income : [], txMap: p?.txMap && typeof p.txMap === "object" ? p.txMap : {}, goal: p?.goal && typeof p.goal === "object" ? p.goal : {} });

const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
export const keywordsOf = (src) => String(src?.keywords || "").split(/[,;\n]/).map(norm).filter((k) => k.length >= 2);
const mIdx = (m) => { const [y, mo] = String(m).split("-").map(Number); return y * 12 + mo - 1; };
export const shiftMonth = (m, d) => { const i = mIdx(m) + d; return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`; };
export const lastMonths = (m, n) => Array.from({ length: n }, (_, i) => shiftMonth(m, i - n + 1));

// Giao dịch tiền vào → nguồn khớp chữ khoá (và đúng tài khoản nếu nguồn có chọn tài khoản nhận)
export function matchSource(tx, sources) {
  if (!(tx?.amount > 0)) return null;
  const c = ` ${norm(tx.content)} `;
  for (const s of sources || []) {
    if (s.active === false) continue;
    if (s.tail && s.tail !== tx.account_tail) continue;
    if (keywordsOf(s).some((k) => c.includes(` ${k} `))) return s; // khớp nguyên từ / cụm từ
  }
  return null;
}

// Mọi lần tiền về của các nguồn: ngân hàng (gắn tay > "none" > chữ khoá) + ghi tay
// internal = id giao dịch chuyển qua lại giữa TK của chính sếp → không phải thu nhập (trừ khi sếp gắn tay).
// Khoản ghi tay bấm "Đã nhận" (quick = tháng) bị bỏ khi tháng đó ngân hàng đã có tiền về của nguồn → không đếm 2 lần.
export function receipts(passive, bankTxs, internal = new Set()) {
  const p = normPassive(passive);
  const ids = new Set(p.sources.map((s) => s.id));
  const out = [];
  for (const t of bankTxs || []) {
    if (!(t.amount > 0)) continue;
    const m = p.txMap[t.id];
    if (internal.has(t.id) && !(m && m !== "none")) continue;
    const sid = m === "none" ? null : m && ids.has(m) ? m : matchSource(t, p.sources)?.id;
    if (sid) out.push({ key: `b${t.id}`, txId: t.id, sourceId: sid, date: vnDay(t.sent_at), amount: t.amount, note: t.content || "", from: "bank", manual: !!m });
  }
  // quickBank = tiền ngân hàng đã về tháng đó LÚC bấm "Đã nhận" → chỉ bỏ khoản ghi tay khi ngân hàng về THÊM sau đó (về thiếu rồi bấm phần còn lại vẫn tính)
  const bankMonth = {};
  for (const r of out) { const k = `${r.sourceId}|${r.date.slice(0, 7)}`; bankMonth[k] = (bankMonth[k] || 0) + r.amount; }
  for (const r of p.income) {
    if (!ids.has(r.sourceId) || !(Number(r.amount) > 0)) continue;
    if (r.quick && (bankMonth[`${r.sourceId}|${r.quick}`] || 0) > (Number(r.quickBank) || 0)) continue;
    out.push({ key: `m${r.id}`, id: r.id, sourceId: r.sourceId, date: r.date, amount: Number(r.amount), note: r.note || "", from: "manual" });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

// Tháng này nguồn có phải về tiền không (theo kỳ, tính từ tháng bắt đầu)
export function dueIn(src, month) {
  if (src.active === false || !STEP[src.every || "month"]) return false;
  const start = src.startMonth || month;
  const d = mIdx(month) - mIdx(start);
  return d >= 0 && d % STEP[src.every || "month"] === 0;
}
const dueDate = (src, month) => { const [y, mo] = month.split("-").map(Number); const last = new Date(Date.UTC(y, mo, 0)).getUTCDate(); return `${month}-${String(Math.min(Math.max(1, Number(src.dueDay) || last), last)).padStart(2, "0")}`; };

// Đối chiếu 1 tháng: dự kiến vs thực về. status: ok | short (về thiếu) | late (quá hẹn chưa về) | upcoming (chưa tới ngày) | extra (không hẹn mà có về)
export function monthStatus(passive, recs, month, today = vnDay(new Date().toISOString()), grace = 3) {
  const p = normPassive(passive);
  return p.sources.map((s) => {
    const got = recs.filter((r) => r.sourceId === s.id && r.date.slice(0, 7) === month);
    const received = got.reduce((a, r) => a + r.amount, 0);
    const due = dueIn(s, month);
    const expected = due ? Number(s.expected) || 0 : 0;
    const dd = due ? dueDate(s, month) : null;
    const lateDays = dd && received === 0 ? Math.floor((new Date(today) - new Date(dd)) / 86400000) : 0;
    let status = "none";
    if (due) {
      if (received >= expected * 0.95 && received > 0) status = "ok";
      else if (received > 0) status = "short";
      else status = lateDays > grace ? "late" : "upcoming";
    } else if (received > 0) status = "extra";
    return { source: s, expected, received, status, dueDate: dd, lateDays, items: got };
  }).filter((r) => r.status !== "none" || r.source.active !== false);
}

// Chuỗi theo tháng: tổng thụ động + theo nguồn
export function monthlyPassive(recs, months) {
  return months.map((m) => {
    const rows = recs.filter((r) => r.date.slice(0, 7) === m);
    const by = {};
    for (const r of rows) by[r.sourceId] = (by[r.sourceId] || 0) + r.amount;
    return { m, total: rows.reduce((a, r) => a + r.amount, 0), by };
  });
}

// Chi tiêu tháng (để tính tỷ lệ trang trải): tiền RA của TK chi tiêu (không có thì mọi TK), bỏ chuyển nội bộ
export function monthlySpend(bankTxs, months, spendTail, internal = new Set()) {
  return Object.fromEntries(months.map((m) => [m, (bankTxs || []).filter((t) => t.amount < 0 && !internal.has(t.id) && (!spendTail || t.account_tail === spendTail) && vnMonth(t.sent_at) === m).reduce((a, t) => a - t.amount, 0)]));
}
export const coverage = (passive, spend) => (spend > 0 ? Math.round((passive / spend) * 100) : null);

// Lợi suất / năm (12 tháng gần nhất ÷ vốn) và số tháng hoàn vốn (vốn ÷ TB tháng)
export function sourceYield(src, recs, month) {
  const from = shiftMonth(month, -11);
  const got = recs.filter((r) => r.sourceId === src.id && r.date.slice(0, 7) >= from && r.date.slice(0, 7) <= month);
  const year = got.reduce((a, r) => a + r.amount, 0);
  // 02/12: chia theo số tháng từ lần về đầu, TỐI THIỂU = 1 kỳ → nguồn quý/năm mới về 1 lần không bị phóng đại ×3/×12
  const firstM = got.length ? got.map((r) => r.date.slice(0, 7)).sort()[0] : month;
  const spanM = Math.min(12, Math.max(STEP[src.every] || 1, mIdx(month) - mIdx(firstM) + 1));
  const avgMonth = year / spanM;
  const cap = Number(src.capital) || 0;
  return { year, avgMonth, yieldPct: cap > 0 && year > 0 ? Math.round((avgMonth * 12 / cap) * 1000) / 10 : null, paybackMonths: cap > 0 && avgMonth > 0 ? Math.ceil(cap / avgMonth) : null };
}

// Mục tiêu: TB 3 tháng gần nhất so với mục tiêu / tháng, còn bao nhiêu tháng, mỗi tháng cần tăng thêm bao nhiêu
export function goalProgress(goal, series, month) {
  const target = Number(goal?.amount) || 0;
  if (!target) return null;
  const last3 = series.filter((x) => x.m <= month).slice(-3);
  const current = last3.length ? Math.round(last3.reduce((a, x) => a + x.total, 0) / last3.length) : 0;
  const monthsLeft = goal.by ? Math.max(0, mIdx(goal.by) - mIdx(month)) : null;
  const gap = Math.max(0, target - current);
  return { target, current, pct: Math.min(100, Math.round((current / target) * 100)), gap, monthsLeft, perMonth: monthsLeft ? Math.ceil(gap / monthsLeft) : null };
}

// Nhắc: nguồn quá hẹn chưa về / về thiếu trong tháng hiện tại (dùng cho chuông)
export function passiveAlerts(passive, bankTxs, today = vnDay(new Date().toISOString()), internal = new Set()) {
  const recs = receipts(passive, bankTxs, internal);
  return monthStatus(passive, recs, today.slice(0, 7), today).filter((r) => r.status === "late" || (r.status === "short" && r.dueDate && today > r.dueDate));
}
