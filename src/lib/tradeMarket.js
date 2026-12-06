// 06/12/2026 (sếp): "lý do đóng lệnh hình như là do phân tích quy tắc chứ không phải đánh giá theo thị trường thực tế".
// → Đọc lại NẾN H4 THẬT của mã + BTC trong lúc lệnh chạy để kể: giá đã đi được bao xa, quay đầu lúc nào, mạnh cỡ nào,
//   có phải cả thị trường (BTC) cùng đảo chiều không, cấu trúc 20 nến / EMA200 có gãy không, và SAU khi đóng giá đi tiếp ra sao.
// Hàm thuần (có kiểm thử). Nến dạng [openMs, o, h, l, c, v] như loadKlines.
const H4 = 4 * 3600000;
const pct = (a, b) => ((a - b) / b) * 100;
const barOf = (K, t) => { // nến chứa thời điểm t (nhị phân)
  let lo = 0, hi = K.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (K[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1; }
  return r; // t sau nến cuối → nến cuối; trước nến đầu → -1
};
const ema = (C, n) => { const k = 2 / (n + 1); let e = C[0]; const out = [e]; for (let i = 1; i < C.length; i++) { e = C[i] * k + e * (1 - k); out.push(e); } return out; };

export function marketWhy(t, K, B = null, now = Date.now()) {
  if (!t || !K?.length || !(t.entry > 0) || !(t.sl > 0) || !t.entryAt) return null;
  const side = t.side, risk = Math.abs(t.entry - t.sl);
  if (!(risk > 0)) return null;
  const open = t.exitAt == null, exitAt = open ? now : t.exitAt, exit = open ? t.last : t.exit;
  if (!(exit > 0)) return null;
  const iE = Math.max(0, barOf(K, t.entryAt)), iX = barOf(K, exitAt - 1);
  if (iX < iE) return null;
  const R = (px) => ((px - t.entry) * side) / risk;
  // 1) Đỉnh lãi: giá đi thuận xa nhất trong lúc giữ lệnh
  let ip = iE, peak = side === 1 ? -Infinity : Infinity;
  for (let i = iE; i <= iX; i++) { const f = side === 1 ? K[i][2] : K[i][3]; if (side === 1 ? f > peak : f < peak) { peak = f; ip = i; } }
  if (side === 1 ? peak < t.entry : peak > t.entry) peak = t.entry; // chưa từng đi thuận
  const peakR = Math.max(0, R(peak)), exitR = R(exit), peakMove = pct(peak, t.entry) * side;
  const back = pct(exit, peak) * -side; // % giá quay ngược từ đỉnh lãi tới lúc đóng (dương = ngược hướng lệnh)
  const backH = Math.max(0, (exitAt - (K[ip][0] + H4 / 2)) / 3600000), heldH = (exitAt - t.entryAt) / 3600000;
  // 2) Lực nhịp quay đầu: khối lượng các nến sau đỉnh so với 20 nến trước đỉnh
  const avg = (a, b) => { let s = 0, n = 0; for (let i = Math.max(0, a); i <= b; i++) { s += K[i][5]; n++; } return n ? s / n : null; };
  const vBase = avg(ip - 20, ip - 1), vRev = ip < iX ? avg(ip + 1, iX) : null, volX = vBase && vRev ? vRev / vBase : null;
  // 3) Cấu trúc lúc đóng: giá có vượt đỉnh (lệnh BÁN) / thủng đáy (lệnh MUA) 20 nến trước đó không; EMA200 H4
  let ext = side === 1 ? Infinity : -Infinity;
  for (let i = Math.max(0, iX - 20); i < iX; i++) ext = side === 1 ? Math.min(ext, K[i][3]) : Math.max(ext, K[i][2]);
  const broke = iX >= 20 && (side === 1 ? K[iX][3] <= ext : K[iX][2] >= ext);
  let emaFlip = null;
  if (iX >= 200) { const e = ema(K.slice(0, iX + 1).map((k) => k[4]), 200); const above = K[iX][4] > e[iX]; emaFlip = side === 1 ? !above : above; }
  // 4) BTC (thị trường chung) trong nhịp quay đầu và cả lệnh
  let btcRev = null, btcAll = null;
  if (B?.length) {
    const bp = barOf(B, K[ip][0]), bx = barOf(B, exitAt - 1), be = barOf(B, t.entryAt);
    if (bp >= 0 && bx >= bp) btcRev = pct(B[bx][4], B[bp][1]);
    if (be >= 0 && bx >= be) btcAll = pct(B[bx][4], B[be][1]);
  }
  // 5) Sau khi đóng (nhìn lại): 6 nến H4 = 24 giờ tiếp theo, và giá hiện tại
  let after = null;
  if (!open && iX + 1 < K.length) {
    const a = iX + 1, b = Math.min(K.length - 1, iX + 6);
    let fav = 0, adv = 0; for (let i = a; i <= b; i++) { fav = Math.max(fav, pct(side === 1 ? K[i][2] : K[i][3], exit) * side); adv = Math.max(adv, pct(side === 1 ? K[i][3] : K[i][2], exit) * -side); }
    const lastC = K[K.length - 1][4];
    after = { hours: (b - a + 1) * 4, fav, adv, favR: (fav / 100) * exit / risk, nowPct: pct(lastC, exit) * side, nowAt: K[K.length - 1][0] + H4 };
  }
  // ---- Kết luận bằng lời ----
  const f1 = (v) => v.toFixed(1).replace(".", ","), f2 = (v) => v.toFixed(2).replace(".", ",");
  const reason = String(t.reason || ""), manual = /tay|tất cả/i.test(reason), dirTxt = side === 1 ? "tăng" : "giảm";
  const pk = side === 1 ? "đỉnh" : "đáy"; // điểm giá đi thuận xa nhất: lệnh MUA = đỉnh, lệnh BÁN = đáy
  let kind, verdict;
  if (open) { kind = "open"; verdict = `Từ lúc vào, giá ${dirTxt} thuận nhiều nhất ${f1(peakMove)}% (+${f2(peakR)}R). Giá hiện ${exitR >= 0 ? "vẫn thuận" : "đang ngược"} ${f2(Math.abs(exitR))}R so với giá vào${back > 0.3 ? `, đã ${side === 1 ? "giảm" : "hồi"} lại ${f1(back)}% tính từ ${pk}` : ""}.`; }
  else if (manual) { kind = "manual"; verdict = `Đóng tay khi lệnh đang ${exitR >= 0 ? "+" : ""}${f2(exitR)}R. Trước đó giá từng đi thuận ${f1(peakMove)}% (+${f2(peakR)}R)${back > 0.3 ? `, rồi đã quay ngược ${f1(back)}% trong ${Math.round(backH)} giờ` : ""}.`; }
  else if (peakR < 0.5 && exitR < 0) { kind = "fakeout"; verdict = `Phá vỡ thất bại: giá chỉ đi đúng hướng tối đa +${f2(peakR)}R rồi quay ngược ngay${volX ? ` với khối lượng ${f1(volX)}× bình thường` : ""} — kiểu phá giả, tiền không theo tiếp sau cú phá.`; }
  else if (exitR < 0.2) { kind = "stall"; verdict = `Có đi đúng hướng ${f1(peakMove)}% (đỉnh lãi +${f2(peakR)}R) nhưng hết lực, không đi tiếp được; trong ${Math.round(backH)} giờ giá ${side === 1 ? "giảm" : "hồi"} ngược lại ${f1(back)}% tính từ ${pk}, trả hết phần lãi về ${exitR > -0.05 ? "giá vào" : "mức cắt lỗ"}.`; }
  else { kind = "trend"; verdict = `Xu hướng chạy được ${f1(peakMove)}% (đỉnh lãi +${f2(peakR)}R), sau đó trong ${Math.round(backH)} giờ giá ${side === 1 ? "giảm" : "hồi"} ngược ${f1(back)}% tính từ ${pk}${broke ? `, ${side === 1 ? "thủng đáy" : "vượt đỉnh"} 20 nến → xu hướng ngắn hạn gãy` : ""}, khoá lời ở +${f2(exitR)}R.`; }
  const notes = [];
  if (!open && volX != null && kind !== "fakeout") notes.push(volX >= 1.3 ? `Nhịp quay đầu có khối lượng ${f1(volX)}× trung bình → có lực ${side === 1 ? "bán" : "mua"} thật, không phải dao động nhẹ.` : volX <= 0.8 ? `Nhịp quay đầu khối lượng thấp (${f1(volX)}×) → quay đầu yếu, có thể chỉ là nhịp nghỉ của xu hướng.` : `Khối lượng nhịp quay đầu ở mức bình thường (${f1(volX)}×).`);
  if (btcRev != null && !open && back > 0.3) {
    const against = btcRev * side < 0; // BTC đi ngược hướng lệnh
    const b = Math.abs(btcRev), bv = btcRev > 0 ? "tăng" : "giảm";
    notes.push(b < 1 ? `BTC gần như đi ngang (${btcRev >= 0 ? "+" : ""}${f1(btcRev)}%) trong nhịp này → do riêng mã này đảo chiều, không phải cả thị trường.` : !against ? `BTC vẫn đi cùng hướng lệnh (${btcRev >= 0 ? "+" : ""}${f1(btcRev)}%) → mã này ${side === 1 ? "yếu" : "mạnh"} riêng, không do thị trường chung.` : b < 2.5 ? `BTC cùng lúc ${bv} nhẹ ${f1(b)}% → thị trường chung ${btcRev > 0 ? "hồi" : "chững"} nhẹ, góp phần đẩy giá ngược.` : `BTC cùng lúc ${bv} mạnh ${f1(b)}% → cả thị trường đảo chiều kéo theo.`);
  }
  if (emaFlip === true) notes.push(`Lúc đóng, giá đã ${side === 1 ? "xuống dưới" : "lên trên"} đường TB 200 nến H4 → xu hướng lớn không còn thuận.`);
  else if (emaFlip === false && !open) notes.push(`Giá vẫn ${side === 1 ? "trên" : "dưới"} đường TB 200 nến H4 → xu hướng lớn chưa gãy, đây là nhịp ${side === 1 ? "điều chỉnh" : "hồi"} ngắn hạn.`);
  let hindsight = null;
  if (after) {
    const cont = after.favR >= 1 && after.fav > after.adv, laterR = ((after.nowPct / 100) * exit) / risk, lost = (t.r ?? exitR) < 0;
    const tail = cont ? "đóng hơi sớm (giá còn chạy tiếp ≥ 1R)"
      : laterR >= 1.5 ? (after.adv > after.fav ? `${after.hours} giờ đầu đóng là đúng, nhưng về sau giá lại đi đúng hướng lệnh${lost ? " — nhận định hướng đúng, chỉ bị quét cắt lỗ trước khi chạy" : " — xu hướng lớn vẫn tiếp diễn"}` : "về sau giá còn chạy tiếp theo hướng lệnh")
      : after.adv > after.fav ? "đóng đúng lúc, tránh được nhịp ngược" : "đóng hợp lý";
    const d = new Date(after.nowAt), dd = `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    hindsight = `${after.hours} giờ sau khi đóng: giá đi tiếp theo hướng lệnh tối đa ${f1(after.fav)}%, ngược lại tối đa ${f1(after.adv)}%. Đến ${dd} giá ${after.nowPct >= 0 ? "đã đi thêm theo hướng lệnh" : "đã đi ngược hướng lệnh"} ${f1(Math.abs(after.nowPct))}% so với giá đóng → ${tail}.`;
  }
  return { kind, verdict, notes, hindsight, peak, peakAt: K[ip][0], peakR, peakMove, back, backH, heldH, exitR, volX, broke, emaFlip, btcRev, btcAll, after };
}
