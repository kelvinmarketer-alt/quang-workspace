// 11/11: Lãi theo tháng của 1 khách + Đối soát cuối tháng (Dòng tiền).
// CHỈ ĐỌC số — dùng lại công thức trong selectors.js để khớp Kế toán. Không đổi cách tính quỹ.
import { installmentMetrics, projectMetrics, grossProfitToDate, expensesInRange, fundSpends } from "./selectors.js";
import { vnToday } from "./vnTime.js";

const n = (v) => Number(v) || 0;
const pad = (x) => String(x).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "yyyy-mm" → { from, to } (ngày đầu / cuối tháng)
export function monthBounds(key) {
  const [y, m] = key.split("-").map(Number);
  return { from: `${y}-${pad(m)}-01`, to: isoOf(new Date(y, m, 0)) };
}
// Lùi k tháng từ "yyyy-mm"
export function shiftMonth(key, k) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + k, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const monthKeyOf = (iso) => (iso || "").slice(0, 7);

// 03/12: kỳ báo cáo theo GIỜ VIỆT NAM (trước dùng new Date() của máy → máy để múi giờ khác / trước 7h sáng lệch tháng).
// Chỉ làm việc với chuỗi "yyyy-mm-dd" → không phụ thuộc múi giờ máy.
export const addDaysISO = (d, k) => { const [y, m, dd] = d.split("-").map(Number); const t = new Date(Date.UTC(y, m - 1, dd + k)); return t.toISOString().slice(0, 10); };
export function vnPeriod(preset, cf, ct, today = vnToday()) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const mk = (yy, mm) => `${yy}-${pad(mm)}`;
  switch (preset) {
    case "lastMonth": return monthBounds(shiftMonth(mk(y, m), -1));
    case "thisQuarter": { const q0 = Math.floor((m - 1) / 3) * 3 + 1; return { from: monthBounds(mk(y, q0)).from, to: monthBounds(mk(y, q0 + 2)).to }; }
    case "thisYear": return { from: `${y}-01-01`, to: `${y}-12-31` };
    case "lastYear": return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    case "custom": return cf && ct && cf > ct ? { from: ct, to: cf } : { from: cf, to: ct }; // gõ ngược từ/đến → tự đảo
    default: return monthBounds(mk(y, m));
  }
}
// Kỳ liền trước để so sánh (tháng → tháng trước, quý → quý trước, năm → năm trước, tuỳ chọn → cùng số ngày ngay trước)
export function vnPrevPeriod(preset, from, to) {
  if (!from || !to) return { from, to };
  if (preset === "thisMonth" || preset === "lastMonth") return monthBounds(shiftMonth(from.slice(0, 7), -1));
  if (preset === "thisQuarter") { const s = shiftMonth(from.slice(0, 7), -3); return { from: monthBounds(s).from, to: monthBounds(shiftMonth(s, 2)).to }; }
  if (preset === "thisYear" || preset === "lastYear") { const y = Number(from.slice(0, 4)) - 1; return { from: `${y}-01-01`, to: `${y}-12-31` }; }
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86400000) + 1;
  return { from: addDaysISO(from, -days), to: addDaysISO(from, -1) };
}
export const monthName = (key) => { const [y, m] = (key || "").split("-"); return m ? `T${Number(m)}/${y}` : key; };

/**
 * Lãi/lỗ theo tháng của 1 khách (theo NGÀY của từng đợt, giống Kế toán).
 * Đợt ghi ngày sau hôm nay KHÔNG tính (Kế toán cũng chặn ở hôm nay).
 * Trả { rows: [{key, revenue, cost, grossProfit, count}] mới → cũ, đủ `months` tháng; sum: cộng các tháng; all: projectMetrics cộng mọi lúc }
 */
export function customerMonthly(projects, customerId, { months = 12, today } = {}) {
  const t = today || vnToday();
  const end = monthKeyOf(t);
  const start = shiftMonth(end, -(months - 1));
  const map = new Map();
  for (let i = 0; i < months; i++) { const k = shiftMonth(end, -i); map.set(k, { key: k, revenue: 0, cost: 0, grossProfit: 0, count: 0 }); }
  const all = { revenue: 0, cost: 0, grossProfit: 0, debt: 0 };
  for (const p of projects || []) {
    if (p.customerId !== customerId) continue;
    const pm = projectMetrics(p);
    all.revenue += pm.revenue; all.cost += pm.cost; all.grossProfit += pm.grossProfit; all.debt += pm.debt;
    const isAds = p.category === "ADS";
    for (const inst of p.installments || []) {
      if (!inst.date || inst.date > t) continue;
      const k = monthKeyOf(inst.date);
      if (k < start || k > end) continue;
      const m = installmentMetrics(inst, isAds);
      const r = map.get(k);
      r.revenue += m.revenue; r.cost += m.cost; r.grossProfit += m.grossProfit; r.count += 1;
    }
  }
  const rows = [...map.values()];
  const sum = rows.reduce((a, r) => ({ revenue: a.revenue + r.revenue, cost: a.cost + r.cost, grossProfit: a.grossProfit + r.grossProfit, count: a.count + r.count }), { revenue: 0, cost: 0, grossProfit: 0, count: 0 });
  return { rows, sum, all };
}

// Số dư 1 quỹ tính TỚI hết ngày `date` (phiếu không có ngày coi như đã có từ trước)
export function fundBalanceAt(fundTx, fundId, date) {
  return (fundTx || []).reduce((a, t) => {
    if (t.fundId !== fundId) return a;
    if (t.date && date && t.date.slice(0, 10) > date) return a;
    return a + (t.type === "out" ? -n(t.amount) : n(t.amount));
  }, 0);
}
// Quỹ công ty tới ngày `date` = LN gộp − chi vận hành + phiếu quỹ (KHÔNG trừ công nợ chưa thu — giống trang Quỹ)
export function companyBalanceAt({ projects, expenses, fundTx, companyId }, date) {
  return grossProfitToDate(projects, date) - expensesInRange(expenses, "2000-01-01", date).total + fundBalanceAt(fundTx, companyId, date);
}

export const CLOSE_CHECKS = [
  ["receipts", "Đã nhập đủ phiếu thu của tháng"],
  ["bank", "Đã đối chiếu tiền về tài khoản ngân hàng"],
  ["opex", "Đã nhập đủ chi phí vận hành"],
  ["spends", "Đã ghi đủ khoản chi từ các quỹ"],
  ["alloc", "Đã phân bổ lãi ra các quỹ"],
  ["debt", "Đã nhắc khách còn nợ"],
  ["issues", "Đã xử lý hết cảnh báo bên dưới"],
];

/**
 * Đối soát 1 tháng ("yyyy-mm"). Chỉ tổng hợp, không ghi gì.
 * moneyIn = LN gộp tháng (nguồn quỹ công ty) + nạp tay vào quỹ; moneyOut = chi vận hành + chi thật từ quỹ.
 * Chuyển / phân bổ giữa quỹ là tiền NỘI BỘ → không tính vào vào/ra, chỉ hiện riêng "Đã phân bổ".
 */
export function monthRecon({ projects = [], expenses = [], funds = [], fundTx = [], month, today }) {
  const t = today || vnToday();
  const { from, to: to0 } = monthBounds(month);
  const to = to0 > t && from <= t ? t : to0; // tháng đang chạy: tính tới hôm nay
  const dayBefore = addDaysISO(from, -1);
  const inMonth = (d) => !!d && d.slice(0, 10) >= from && d.slice(0, 10) <= to;
  const fundIds = new Set(funds.map((f) => f.id));
  const company = funds.find((f) => f.role === "company");
  const companyId = company?.id;

  // Doanh thu / LN gộp theo ngày đợt trong tháng
  let revenue = 0, grossProfit = 0, debt = 0, debtCount = 0, instCount = 0, collectedPays = 0;
  for (const p of projects) {
    const isAds = p.category === "ADS";
    for (const inst of p.installments || []) {
      for (const pay of Array.isArray(inst.payments) ? inst.payments : []) if (pay && inMonth(pay.date)) collectedPays += n(pay.amount);
      if (!inMonth(inst.date)) continue;
      const m = installmentMetrics(inst, isAds);
      revenue += m.revenue; grossProfit += m.grossProfit; instCount += 1;
      if (m.debt > 0) { debt += m.debt; debtCount += 1; }
    }
  }
  const opex = expensesInRange(expenses, from, to).total;

  const txs = (fundTx || []).filter((x) => inMonth(x.date));
  const outFundByXfer = {};
  for (const x of fundTx || []) if (x.xferId && x.type === "out") outFundByXfer[x.xferId] = x.fundId;
  const manualIn = txs.filter((x) => x.type !== "out" && !x.xferId && !x.alloc).reduce((a, x) => a + n(x.amount), 0);
  const spends = fundSpends(txs).reduce((a, x) => a + x.amount, 0);
  const allocated = txs.filter((x) => x.type !== "out" && x.fundId !== companyId && (x.alloc === true || (x.xferId && outFundByXfer[x.xferId] === companyId))).reduce((a, x) => a + n(x.amount), 0);

  const ctx = { projects, expenses, fundTx, companyId };
  const fundRows = funds.map((f) => {
    const start = f.role === "company" ? companyBalanceAt(ctx, dayBefore) : fundBalanceAt(fundTx, f.id, dayBefore);
    const end = f.role === "company" ? companyBalanceAt(ctx, to) : fundBalanceAt(fundTx, f.id, to);
    return { id: f.id, name: f.name, color: f.color, role: f.role, start, end, change: end - start };
  }).sort((a, b) => (a.role === "company" ? -1 : b.role === "company" ? 1 : 0));

  const net = grossProfit - opex;
  const issues = [];
  const cRow = fundRows.find((r) => r.role === "company");
  if (cRow && cRow.end < 0) issues.push({ level: "error", key: "companyNeg", text: `Quỹ công ty âm ${Math.round(-cRow.end).toLocaleString("vi-VN")} đ — đã chia / chi vượt lợi nhuận` });
  for (const r of fundRows) if (r.role !== "company" && r.end < 0) issues.push({ level: "error", key: "neg_" + r.id, text: `Quỹ "${r.name}" âm ${Math.round(-r.end).toLocaleString("vi-VN")} đ` });
  const orphan = txs.filter((x) => !x.fundId || !fundIds.has(x.fundId));
  if (orphan.length) issues.push({ level: "error", key: "orphan", text: `${orphan.length} giao dịch không thuộc quỹ nào (${orphan.reduce((a, x) => a + n(x.amount), 0).toLocaleString("vi-VN")} đ)` });
  const xferCount = {};
  for (const x of fundTx || []) if (x.xferId) xferCount[x.xferId] = (xferCount[x.xferId] || 0) + 1;
  const broken = txs.filter((x) => x.xferId && xferCount[x.xferId] < 2);
  if (broken.length) issues.push({ level: "warn", key: "xfer", text: `${broken.length} phiếu chuyển quỹ chỉ còn 1 chiều` });
  if (cRow && cRow.end >= 0 && allocated > 0 && allocated > net) issues.push({ level: "warn", key: "overAlloc", text: `Chia ra quỹ ${Math.round(allocated).toLocaleString("vi-VN")} đ, nhiều hơn lãi tháng (dùng tiền tồn tháng trước)` });
  // 03/12: 2 máy cùng bấm "Chuyển ngay" / ghi 1 khoản 2 lần → phiếu giống hệt (cùng quỹ, loại, ngày, số tiền, ghi chú). Chỉ cảnh báo, không tự xoá.
  const dups = duplicateFundTx(txs);
  if (dups.length) issues.push({ level: "warn", key: "dup", text: `${dups.length} nhóm phiếu quỹ giống hệt nhau (cùng quỹ, ngày, số tiền, ghi chú) — có thể bị ghi 2 lần: ${dups.slice(0, 3).map((g) => `${Math.round(g.amount).toLocaleString("vi-VN")} đ ngày ${g.date.slice(8, 10)}/${g.date.slice(5, 7)}`).join(", ")}` });
  const noCat = fundSpends(txs).filter((x) => !x.cat);
  if (noCat.length) issues.push({ level: "info", key: "noCat", text: `${noCat.length} khoản chi từ quỹ chưa có danh mục` });
  if (debtCount) issues.push({ level: "info", key: "debt", text: `${debtCount} đợt của tháng còn nợ ${Math.round(debt).toLocaleString("vi-VN")} đ` });
  if (net > allocated && net - allocated > 0) issues.push({ level: "info", key: "unalloc", text: `Còn ${Math.round(net - allocated).toLocaleString("vi-VN")} đ lãi tháng chưa chia ra quỹ` });

  return {
    month, from, to, revenue, grossProfit, opex, net, debt, debtCount, instCount, collectedPays,
    moneyIn: { grossProfit, manualIn, total: grossProfit + manualIn },
    moneyOut: { opex, spends, total: opex + spends },
    allocated, funds: fundRows, issues,
  };
}

// 03/12: nhóm phiếu quỹ trùng y hệt. Phiếu chuyển (xferId) so theo cặp: 2 cặp chuyển cùng chiều, cùng ngày, cùng số tiền, cùng ghi chú.
export function duplicateFundTx(txs) {
  const groups = new Map();
  for (const x of txs || []) {
    if (!x || !n(x.amount)) continue;
    if (x.xferId && x.type !== "out") continue; // cặp chuyển: chỉ xét đầu RÚT (đầu nạp đi cùng)
    const k = [x.fundId, x.type === "out" ? "out" : "in", (x.date || "").slice(0, 10), n(x.amount), String(x.note || "").trim().toLowerCase(), x.xferId ? "x" : "", x.cat || ""].join("|");
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(x);
  }
  return [...groups.values()].filter((g) => g.length > 1).map((g) => ({ ids: g.map((x) => x.id), fundId: g[0].fundId, date: (g[0].date || "").slice(0, 10), amount: n(g[0].amount), count: g.length }));
}

// Danh sách tháng có thể đối soát (mới → cũ): từ tháng có dữ liệu sớm nhất tới tháng này, tối đa 24
export function reconMonths(projects, fundTx, today) {
  const end = monthKeyOf(today || vnToday());
  let first = end;
  for (const p of projects || []) for (const i of p.installments || []) if (i.date && monthKeyOf(i.date) < first) first = monthKeyOf(i.date);
  for (const x of fundTx || []) if (x.date && monthKeyOf(x.date) < first) first = monthKeyOf(x.date);
  const out = [];
  for (let k = end; k >= first && out.length < 24; k = shiftMonth(k, -1)) out.push(k);
  return out;
}
