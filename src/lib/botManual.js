// CHÉP từ qws-live-bot/lib/manual.js (06/12) — app kiểm trước khi gửi, bot kiểm lại lần nữa. Sửa luật thì sửa CẢ HAI file.
export function checkManual(a, m, mark, tick = 0) {
  const s = a.side, out = {}, errs = [], d = a.dist || Math.abs(a.lim - a.sl), qty = a.filledQty || a.qty || 0;
  const near = (p) => mark > 0 && Math.abs(p - mark) / mark < 0.001; // sát giá hiện tại < 0,1% → dễ khớp ngay
  if (m.sl != null) {
    const v = Number(m.sl);
    if (!(v > 0)) errs.push("Cắt lỗ phải là số dương");
    else if (!(mark > 0)) errs.push("Chưa có giá hiện tại của sàn — thử lại sau vài giây");
    else if ((mark - v) * s <= 0 || near(v)) errs.push(`Cắt lỗ phải nằm ${s === 1 ? "DƯỚI" : "TRÊN"} giá hiện tại ${mark} ít nhất 0,1% (đặt sai phía sẽ khớp ngay)`);
    else {
      const loss = (a.lim - v) * s * qty; // lỗ nếu chạm (âm = khoá lời)
      if (a.riskUsd > 0 && loss > 2 * a.riskUsd + 1e-9) errs.push(`Cắt lỗ này nếu chạm lỗ ~${loss.toFixed(2)}$, quá 2 lần rủi ro ban đầu (${(2 * a.riskUsd).toFixed(2)}$) — bot không nhận`);
      else out.sl = v;
    }
  }
  if (m.tp != null && Number(m.tp) !== 0) {
    const v = Number(m.tp);
    if (!(v > 0)) errs.push("Chốt lời phải là số dương");
    else if (!(mark > 0)) errs.push("Chưa có giá hiện tại của sàn — thử lại sau vài giây");
    else if ((v - mark) * s <= 0 || near(v)) errs.push(`Chốt lời phải nằm ${s === 1 ? "TRÊN" : "DƯỚI"} giá hiện tại ${mark} ít nhất 0,1%`);
    else out.tp = v;
  } else if (m.tp != null) out.tp = 0; // bỏ chốt lời đặt tay
  if (m.tp1 != null) {
    const v = Number(m.tp1);
    if (a.partDone || !(a.q1 > 0)) errs.push(a.partDone ? "Đã chốt 20% rồi — không sửa mức chốt 20% được nữa" : "Lệnh nhỏ không có lệnh chốt 20% để sửa");
    else if (!(v > 0) || !(mark > 0) || (v - mark) * s <= 0 || near(v)) errs.push(`Mức chốt 20% phải nằm ${s === 1 ? "TRÊN" : "DƯỚI"} giá hiện tại ${mark || "?"} ít nhất 0,1%`);
    else out.tp1 = v;
  }
  if (m.lock != null) out.lock = !!m.lock;
  if (tick > 0) for (const k of ["sl", "tp", "tp1"]) if (out[k]) out[k] = Number((Math.round(out[k] / tick) * tick).toFixed(Math.max(0, Math.round(-Math.log10(tick)))));
  return { ok: !errs.length, errs, out, d };
}
