// 26/12 (sếp: "hiển thị luôn phần ngân sách còn lại của từng tài khoản"): 1 tài khoản quảng cáo còn bao nhiêu tiền.
// Thứ tự tin: số dư (Google tự đẩy / sổ nạp tay) → giới hạn chi tiêu Meta → Meta trả sau (đang nợ) → không có.
// kind: balance | cap | owed | none · low: "out" (hết) | "soon" (sắp hết) | null
const num = (v) => Number(v) || 0;

export function budgetLeft(a) {
  const b = a?.bal;
  const floor = a?.currency && a.currency !== "VND" ? 0.01 : 1000; // ngoại tệ: chỉ coi là hết khi về 0
  if (b && b.balance != null) {
    const amount = num(b.balance);
    const daysLeft = b.daysLeft ?? null;
    const low = amount < floor ? "out" : daysLeft != null && daysLeft < 3 ? "soon" : null;
    return { kind: "balance", amount: Math.max(0, amount), daysLeft, low };
  }
  if (a?.platform !== "google") {
    if (num(a?.spendCap) > 0) {
      const amount = Math.max(0, num(a.spendCap) - num(a.amountSpent));
      return { kind: "cap", amount, daysLeft: null, low: amount < floor ? "out" : amount / num(a.spendCap) < 0.1 ? "soon" : null };
    }
    if (a?.prepay === false) return { kind: "owed", amount: num(a.owed), daysLeft: null, low: null };
  }
  return { kind: "none", amount: null, daysLeft: null, low: null };
}

// Câu hiện trên bảng xếp hạng. money = hàm rút gọn số (fmtShort), one = hàm số lẻ 1 chữ số.
export function budgetText(x, money, one) {
  if (x.kind === "none") return "Chưa nhập số dư";
  if (x.kind === "owed") return x.amount < 1000 ? "Trả thẻ · không nợ" : `Trả thẻ · đang nợ ${money(x.amount)}`;
  if (x.low === "out") return x.kind === "cap" ? "Hết hạn mức" : "Hết tiền";
  const days = x.daysLeft != null ? ` · ~${one(x.daysLeft)} ngày` : "";
  return `${x.kind === "cap" ? "Hạn mức còn" : "Còn"} ${money(x.amount)}${days}`;
}
