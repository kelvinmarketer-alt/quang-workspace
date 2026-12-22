import { vnToday } from "./vnTime.js";
const n = (v) => Number(v) || 0;

/**
 * Tài chính 1 ĐỢT (installment) theo loại dịch vụ.
 * - ADS: doanh thu = ngân sách đợt − tiền chạy thật. chiết khấu = ngân sách − phí DV − tiền chạy.
 * - Khác: doanh thu = số tiền đợt (phí).
 * - Khách phải trả đợt = amount. Công nợ đợt = amount − đã thu.
 * - Lợi nhuận gộp = doanh thu − CTV − chi phí khác.
 */
export function installmentMetrics(inst, isAds) {
  const amount = n(inst.amount);
  const serviceFee = n(inst.serviceFee);
  const spend = n(inst.spend);
  const refund = n(inst.refund); // hoàn lại khách
  const carry = n(inst.carry);   // chuyển sang đợt sau (giữ tiền khách)
  const ctv = n(inst.ctv);
  const other = Array.isArray(inst.costs) ? inst.costs.reduce((a, c) => a + n(c.amount), 0) : n(inst.otherCost);
  const collected = n(inst.collected);

  const contractValue = amount;
  const platformDiscount = isAds ? Math.max(0, amount - serviceFee - spend - refund - carry) : 0;
  // Doanh thu = số tiền nhận (trừ phần hoàn khách / chuyển đợt sau)
  const revenue = amount - refund - carry;
  const cost = ctv + other;
  // Lợi nhuận: ADS = chiết khấu nền tảng + phí chạy − chi phí ; khác = doanh thu − chi phí
  const grossProfit = (isAds ? serviceFee + platformDiscount : revenue) - cost;
  const debt = Math.max(0, amount - collected);
  const cashIn = inst.carried ? 0 : collected; // đợt nối (carried) không phải tiền mới
  return { contractValue, collected, cashIn, debt, platformDiscount, revenue, cost, grossProfit, spend, refund, carry, ctv, other };
}

// 13/11/2026 sếp chốt: bỏ doanh thu trong dự án — mọi dự án thành loại "Lương", mỗi đợt chỉ còn 1 số tiền = LN gộp cũ
// (bỏ ngân sách ADS, tiền chạy, CTV, chi phí). Đã thu = LN gộp × tỷ lệ đã thu cũ. Loại việc gốc giữ ở `service`
// để báo cáo khách / đo lường vẫn biết job ADS hay Seo/Web. Dự án đã là Lương → giữ nguyên (chạy lại không đổi gì).
export const jobKind = (p) => p?.service || p?.category || "Khác";
export function toLuongProject(p) {
  if (!p || p.category === "Lương") return p;
  const isAds = p.category === "ADS";
  const installments = (p.installments || []).map((inst) => {
    const m = installmentMetrics(inst, isAds);
    const amount = Math.round(m.grossProfit);
    const old = n(inst.amount);
    const ratio = old > 0 ? Math.min(1, Math.max(0, n(inst.collected) / old)) : n(inst.collected) > 0 ? 1 : 0;
    const collected = amount > 0 ? Math.round(amount * ratio) : amount; // LN âm (lỗ) → không tính nợ
    const keep = {};
    for (const k of ["id", "date", "note", "carried", "label"]) if (inst[k] !== undefined) keep[k] = inst[k];
    return { ...keep, amount, feeRate: 0, serviceFee: 0, spend: 0, refund: 0, carry: 0, ctv: 0, costs: [], collected };
  });
  const { feeRate, ...rest } = p; // eslint-disable-line no-unused-vars
  return { ...rest, service: p.service || p.category || "Khác", category: "Lương", installments };
}

/** Tổng hợp 1 dự án = cộng các đợt. */
export function projectMetrics(p) {
  const isAds = p.category === "ADS";
  return (p.installments || []).reduce(
    (a, inst) => {
      const m = installmentMetrics(inst, isAds);
      a.contractValue += m.contractValue;
      a.collected += m.collected;
      a.debt += m.debt;
      a.platformDiscount += m.platformDiscount;
      a.revenue += m.revenue;
      a.cost += m.cost;
      a.grossProfit += m.grossProfit;
      return a;
    },
    { contractValue: 0, collected: 0, debt: 0, platformDiscount: 0, revenue: 0, cost: 0, grossProfit: 0 }
  );
}

export function projectsSummary(projects) {
  return projects.reduce(
    (a, p) => {
      const m = projectMetrics(p);
      a.contractValue += m.contractValue;
      a.collected += m.collected;
      a.revenue += m.revenue;
      a.discount += m.platformDiscount;
      a.grossProfit += m.grossProfit;
      a.debt += m.debt;
      return a;
    },
    { contractValue: 0, collected: 0, revenue: 0, discount: 0, grossProfit: 0, debt: 0 }
  );
}

// Tổng hợp theo tháng trong 1 năm — tính theo NGÀY của từng đợt (revenue ghi nhận theo đợt).
export function projectsMonthly(projects, year) {
  const out = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, revenue: 0, discount: 0, grossProfit: 0, debt: 0, count: 0 }));
  for (const p of projects) {
    const isAds = p.category === "ADS";
    for (const inst of p.installments || []) {
      const d = inst.date ? new Date(inst.date) : null;
      if (!d || d.getFullYear() !== year) continue;
      const m = out[d.getMonth()];
      const x = installmentMetrics(inst, isAds);
      m.revenue += x.revenue;
      m.discount += x.platformDiscount;
      m.grossProfit += x.grossProfit;
      m.debt += x.debt;
      m.count += 1;
    }
  }
  return out;
}

// Các năm có dữ liệu đợt
export function projectYears(projects) {
  const ys = new Set();
  for (const p of projects) for (const inst of p.installments || []) if (inst.date) ys.add(new Date(inst.date).getFullYear());
  return [...ys].sort((a, b) => b - a);
}

// Tổng hợp dự án theo khách
export function customerProjectSummary(projects, customerId) {
  const list = projects.filter((p) => p.customerId === customerId);
  const s = projectsSummary(list);
  return { count: list.length, debt: s.debt, revenue: s.revenue, grossProfit: s.grossProfit, list };
}

// Tổng công nợ toàn bộ
export function totalDebt(projects) {
  return projects.reduce((a, p) => a + projectMetrics(p).debt, 0);
}

export const fmtMoney = (v) => (Number(v) || 0).toLocaleString("vi-VN") + " đ";

// Ngày thu tiền gần nhất của 1 khách (đợt có collected > 0). Trả ISO yyyy-mm-dd hoặc null.
export function customerLastIncome(projects, customerId) {
  let last = null;
  for (const p of projects) {
    if (p.customerId !== customerId) continue;
    for (const inst of p.installments || []) {
      if (n(inst.collected) > 0 && inst.date && (!last || inst.date > last)) last = inst.date;
    }
  }
  return last;
}

// Số ngày từ 1 ngày ISO đến hôm nay
export function daysSince(isoDate) {
  if (!isoDate) return null;
  const a = new Date(new Date(isoDate).toDateString());
  const b = new Date(new Date().toDateString());
  return Math.max(0, Math.round((b - a) / 86400000));
}

// ===== KẾ TOÁN: làm phẳng tất cả ĐỢT thành "giao dịch" có ngữ cảnh =====
export function allInstallments(projects) {
  const out = [];
  for (const p of projects) {
    const isAds = p.category === "ADS";
    (p.installments || []).forEach((inst, idx) => {
      out.push({
        ...inst, isAds,
        // 03/12: khoá ỔN ĐỊNH cho danh sách — đợt cũ thiếu id trước dùng x.id (undefined) làm key → trùng key, React vẽ lẫn dòng
        key: `${p.id}:${inst.id != null && inst.id !== "" ? inst.id : `#${idx}`}`,
        projectId: p.id, projectName: p.name, customerId: p.customerId, customerName: p.customerName, category: p.category, service: jobKind(p),
        ...installmentMetrics(inst, isAds), // contractValue, revenue, platformDiscount, cost, grossProfit, debt, collected, spend
        serviceFee: isAds ? n(inst.serviceFee) : 0,
      });
    });
  }
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

// Các lần thu THẬT của 1 đợt: mỗi lần thu trong payments[] là 1 dòng; đợt cũ chưa có payments mà "Đã thu" > tổng các lần thu
// → 1 dòng phần chênh (legacy), lấy ngày của đợt. Đợt chưa thu → không có dòng nào.
export function receiptsOf(x) {
  const pays = Array.isArray(x?.payments) ? x.payments.filter((p) => p && Number(p.amount) > 0) : [];
  const base = x?.key || `${x?.projectId}:${x?.id}`; // 03/12: đợt thiếu id → dùng khoá ổn định của allInstallments
  const out = pays.map((p, i) => [p, i]).filter(([p]) => p.date).map(([p, i]) => ({ key: `${base}:${p.id || `${p.date}#${i}`}`, date: p.date, amount: Number(p.amount) }));
  const rest = (Number(x?.collected) || 0) - pays.reduce((a, p) => a + Number(p.amount), 0);
  if (rest > 0 && x.date) out.push({ key: `${base}:_legacy`, date: x.date, amount: rest, legacy: true });
  return out;
}

// Phiếu thu gần đây = TIỀN ĐÃ THU THẬT, ngày ≤ hôm nay (giờ VN). Đợt ghi ngày tương lai / chưa thu → không hiện.
export function recentReceipts(installments, { today = vnToday(), limit = 5, customerId = null } = {}) {
  const out = [];
  for (const x of installments || []) {
    if (customerId && x.customerId !== customerId) continue;
    for (const r of receiptsOf(x)) if (r.date <= today) out.push({ ...x, ...r });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

// Thực thu trong kỳ [from, to] = tổng các lần thu có NGÀY THU trong kỳ (không theo ngày của đợt)
export function collectedInRange(installments, from, to) {
  let sum = 0;
  for (const x of installments || []) for (const r of receiptsOf(x)) if ((!from || r.date >= from) && (!to || r.date <= to)) sum += r.amount;
  return sum;
}

// Lọc đợt theo khoảng [from, to] (ISO yyyy-mm-dd, bao gồm 2 đầu)
export function installmentsInRange(projects, from, to) {
  return allInstallments(projects).filter((x) => x.date && (!from || x.date >= from) && (!to || x.date <= to));
}

// Cộng dồn 1 danh sách đợt
export function sumInstallments(list) {
  return list.reduce(
    (a, x) => {
      a.received += x.contractValue;
      a.revenue += x.revenue;
      a.discount += x.platformDiscount;
      a.serviceFee += x.serviceFee || 0;
      a.spend += n(x.spend);
      a.refund += n(x.refund);
      a.carry += n(x.carry);
      a.grossProfit += x.grossProfit;
      a.collected += x.collected;
      a.cashIn += x.cashIn;
      a.debt += x.debt;
      a.count += 1;
      return a;
    },
    { received: 0, revenue: 0, discount: 0, serviceFee: 0, spend: 0, refund: 0, carry: 0, grossProfit: 0, collected: 0, cashIn: 0, debt: 0, count: 0 }
  );
}

// Chuỗi theo tháng giữa from..to (cho biểu đồ)
export function monthlySeriesInRange(projects, from, to) {
  const list = installmentsInRange(projects, from, to);
  const map = new Map();
  for (const x of list) {
    const key = x.date.slice(0, 7); // yyyy-mm
    if (!map.has(key)) map.set(key, { key, revenue: 0, grossProfit: 0, collected: 0, debt: 0 });
    const m = map.get(key);
    m.revenue += x.revenue; m.grossProfit += x.grossProfit; m.collected += x.collected; m.debt += x.debt;
  }
  return [...map.values()].sort((a, b) => a.key.localeCompare(b.key));
}

// ===== CHI PHÍ VẬN HÀNH CÔNG TY =====
function expenseCharges(ex, from, to) {
  if (!ex.date) return [];
  // 02/12: tạm dừng / "đã dừng" chỉ NGỪNG TÍNH TỪ ngày dừng (endDate) — trước trả [] làm mất luôn chi phí các tháng đã chi.
  // Không có ngày dừng (dữ liệu cũ) → không tính như trước.
  // Tạm dừng kiểu cũ (active=false, không có pausedAt) → không tính như trước; "gia hạn đến" của dòng cũ không phải ngày dừng.
  if (ex.active === false && !ex.pausedAt) return [];
  const stopped = ex.active === false || ex.recurring === "stopped";
  if (stopped && !ex.endDate) return [];
  const start = new Date(ex.date + "T00:00:00");
  const end = ex.endDate ? new Date(ex.endDate + "T23:59:59") : null; // "gia hạn đến": ngừng tính sau ngày này (đổi gói / huỷ)
  const out = [];
  const ok = (d) => d >= from && d <= to && d >= start && (!end || d <= end);
  const rec = ["once", "yearly", "monthly"].includes(ex.recurring) ? ex.recurring : ex.recurring === "stopped" ? ex.recurringWas || "monthly" : "monthly";
  if (rec === "once") {
    if (ok(start)) out.push(start);
  } else if (rec === "yearly") {
    for (let y = from.getFullYear() - 1; y <= to.getFullYear() + 1; y++) {
      const d = new Date(y, start.getMonth(), Math.min(start.getDate(), new Date(y, start.getMonth() + 1, 0).getDate())); // 29/2 → 28/2 năm thường
      if (ok(d)) out.push(d);
    }
  } else { // monthly — đếm theo SỐ THÁNG kể từ ngày bắt đầu, ngày 29–31 kẹp về cuối tháng (01/11: trước 31/1 → 3/3 → mất kỳ)
    const at = (k) => { const y = start.getFullYear(), m = start.getMonth() + k; return new Date(y, m, Math.min(start.getDate(), new Date(y, m + 1, 0).getDate())); };
    let k = Math.max(0, (from.getFullYear() - start.getFullYear()) * 12 + from.getMonth() - start.getMonth() - 1);
    for (let d = at(k); d <= to && (!end || d <= end); d = at(++k)) if (d >= start && d >= from) out.push(d);
  }
  return out;
}

// Tổng chi phí THỰC phát sinh trong kỳ [from,to] (ISO) + chi tiết từng khoản.
// CHẶN ở hôm nay: không tính kỳ chi TƯƠNG LAI (chưa thực chi) → khớp doanh thu thực.
export function expensesInRange(expenses, from, to) {
  const f = new Date(from + "T00:00:00");
  const t = new Date(Math.min(new Date(to + "T23:59:59").getTime(), Date.now()));
  let total = 0; const items = [];
  for (const ex of expenses || []) {
    const charges = expenseCharges(ex, f, t);
    if (charges.length) {
      const amt = n(ex.amount) * charges.length;
      total += amt;
      items.push({ ...ex, count: charges.length, total: amt, lastCharge: charges[charges.length - 1] });
    }
  }
  return { total, items: items.sort((a, b) => b.total - a.total) };
}

// ===== QUỸ / PHÂN BỔ DÒNG TIỀN =====
// Số dư 1 quỹ = tổng nạp − tổng rút (toàn thời gian).
export function fundBalance(fundTx, fundId) {
  return (fundTx || []).reduce((a, t) => a + (t.fundId === fundId ? (t.type === "out" ? -n(t.amount) : n(t.amount)) : 0), 0);
}

// Giao dịch CHI THẬT của quỹ (type=out, KHÔNG phải phiếu chuyển/phân bổ nội bộ có xferId).
// = tiền thực sự tiêu ra khỏi hệ thống. Dùng cho thống kê chi tiêu.
export function fundSpends(fundTx) {
  return (fundTx || [])
    .filter((t) => t && t.type === "out" && !t.xferId)
    .map((t) => ({ id: t.id, fundId: t.fundId, date: (t.date || "").slice(0, 10), amount: n(t.amount), cat: t.cat || "", note: t.note || "" }))
    .filter((t) => t.amount > 0 && t.date);
}

// 1 phiếu "in" được tính là CẤP VỐN cho quỹ (nạp tay hoặc phân bổ từ quỹ công ty)?
// Tiền PHÂN BỔ vào từng quỹ theo 12 tháng của 1 năm. Trả { byFund: {fundId: number[12]}, total: number[12] }
// "Đã phân bổ" = tiền ĐI TỪ QUỸ CÔNG TY ra quỹ cá nhân: phiếu in alloc=true (nút Phân bổ)
// HOẶC phiếu in của 1 cặp chuyển mà đầu RÚT là quỹ công ty (nút Chuyển quỹ từ công ty).
// KHÔNG tính: nạp tay (không xferId, không alloc) và chuyển giữa 2 quỹ cá nhân.
export function monthlyFundInflow(fundTx, year, companyId) {
  const txs = fundTx || [];
  const outFundByXfer = {}; // xferId → fundId của đầu RÚT
  for (const t of txs) if (t.xferId && t.type === "out") outFundByXfer[t.xferId] = t.fundId;
  const fromCompany = (t) =>
    t.type !== "out" && t.fundId !== companyId &&
    (t.alloc === true || (t.xferId && outFundByXfer[t.xferId] === companyId));
  const byFund = {}; const total = Array.from({ length: 12 }, () => 0);
  for (const t of txs) {
    if (!t.date || !fromCompany(t)) continue;
    const d = new Date(t.date);
    if (d.getFullYear() !== year) continue;
    (byFund[t.fundId] ||= Array.from({ length: 12 }, () => 0))[d.getMonth()] += n(t.amount);
    total[d.getMonth()] += n(t.amount);
  }
  return { byFund, total };
}

// Lợi nhuận gộp ĐÃ phát sinh tới hôm nay (các đợt có ngày ≤ today). = nguồn của Quỹ công ty.
export function grossProfitToDate(projects, today) {
  let g = 0;
  for (const x of allInstallments(projects)) {
    if (!x.date) continue;
    if (today && x.date > today) continue;
    g += x.grossProfit;
  }
  return g;
}

// Công nợ chưa thu của các đợt ĐÃ tới ngày (≤ today) = phần LN gộp đã ghi nhận nhưng CHƯA vào tiền mặt.
// Trừ khỏi quỹ công ty để quỹ = TIỀN THỰC THU (không phân bổ tiền chưa cầm).
export function debtToDate(projects, today) {
  let d = 0;
  for (const x of allInstallments(projects)) {
    if (!x.date) continue;
    if (today && x.date > today) continue;
    d += x.debt; // = max(0, amount − collected)
  }
  return d;
}

// Lợi nhuận gộp theo 12 tháng của 1 năm (cho biểu đồ / bảng quỹ).
export function monthlyGrossProfit(projects, year) {
  const out = Array.from({ length: 12 }, () => 0);
  for (const x of allInstallments(projects)) {
    if (!x.date) continue;
    const d = new Date(x.date);
    if (d.getFullYear() === year) out[d.getMonth()] += x.grossProfit;
  }
  return out;
}

// Chi phí vận hành THỰC phát sinh theo từng tháng của 1 năm (chặn ở hôm nay — không tính kỳ tương lai).
export function monthlyOpex(expenses, year) {
  const out = Array.from({ length: 12 }, () => 0);
  const now = Date.now();
  for (let m = 0; m < 12; m++) {
    if (new Date(year, m, 1).getTime() > now) break; // tháng tương lai: chưa phát sinh
    const lastDay = new Date(year, m + 1, 0).getDate();
    const mm = String(m + 1).padStart(2, "0");
    out[m] = expensesInRange(expenses, `${year}-${mm}-01`, `${year}-${mm}-${String(lastDay).padStart(2, "0")}`).total;
  }
  return out;
}

// "Burn rate" — chi phí cố định quy ra mỗi tháng (monthly=amount, yearly=amount/12, once bỏ qua)
export function monthlyOperatingCost(expenses, today = vnToday()) { // 03/12: hôm nay theo giờ VN
  return (expenses || []).filter((e) => e.active !== false && (!e.endDate || e.endDate >= today)).reduce((a, e) => {
    const amt = n(e.amount);
    if ((e.recurring || "monthly") === "monthly") return a + amt;
    if (e.recurring === "yearly") return a + amt / 12;
    return a;
  }, 0);
}

// 22/12: nhiều đợt nợ của cùng 1 khách + 1 dự án → gộp thành 1 dòng nhắc (cộng tiền, lấy ngày cũ nhất)
export function groupReceivables(list) {
  const m = new Map();
  for (const x of list || []) {
    const k = `${x.customerName || ""}|${x.projectName || ""}`;
    const g = m.get(k);
    if (!g) m.set(k, { ...x, count: 1 });
    else { g.debt += x.debt; g.count += 1; if (x.date && x.date < g.date) g.date = x.date; }
  }
  return [...m.values()];
}
