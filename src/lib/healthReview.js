// NHẬT KÝ GIẤC NGỦ + ĐÁNH GIÁ TỔNG THỂ (25/12/2026, sếp: "không thấy nhật ký giấc ngủ, sau đó đánh giá tổng thể để cải thiện sức khoẻ").
// Thuần tính toán. Nguyên tắc: mục nào chưa đủ số thì để trống và nói thiếu gì, KHÔNG chấm bừa. Đây là gợi ý thói quen, không phải chẩn đoán.
import { dayKeyOf, dowOf, lastKeys, DOW, dm, waterTotal, waterGoal, mealTotals, dayTargets, minOfDay, minToHm, hmToMin, weightSeries, weightTrend, trendNote, vnNum } from "./health.js";

const DAY = 86400000;
const n = (v) => Number(v) || 0;
const avg = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
const clamp = (x) => Math.max(0, Math.min(1, x));
export const NIGHT_OK = 420, NIGHT_MAX = 540; // người lớn nên ngủ 7–9 tiếng
export const hm = (min) => { const m = Math.round(min); return m >= 60 ? `${Math.floor(m / 60)}g${String(m % 60).padStart(2, "0")}` : `${m}p`; };
export const nightLabel = (key, todayKey) => (key === todayKey ? "Đêm qua" : `${DOW[dowOf(new Date(key + "T05:00:00Z").getTime())]} ${dm(key)}`);
export const FEELS = [["tot", "Khoẻ"], ["vua", "Tạm"], ["met", "Mệt"]];

// Mỗi đêm 1 dòng, khoá = ngày THỨC DẬY. Có số iPhone/vòng tay thì lấy số đó, không thì lấy giờ ghi tay. Đêm trống vẫn trả về (để ghi bù).
export function nights(days, vit, count = 14, nowMs = Date.now()) {
  return lastKeys(count, nowMs).map((key) => {
    const p = vit?.[key]?.sleep, m = days?.[key]?.sleep;
    if (p?.min) return { key, min: p.min, from: p.start ? minToHm(minOfDay(p.start)) : "", to: p.end ? minToHm(minOfDay(p.end)) : "", deep: p.deep || 0, rem: p.rem || 0, hr: p.hr || 0, feel: m?.feel || "", src: "may" };
    if (m?.min) return { key, min: m.min, from: m.from, to: m.to, feel: m.feel || "", src: "tay" };
    return { key, min: 0, src: "" };
  });
}
export const nightState = (min) => (!min ? null : min < 360 ? ["Thiếu nhiều", "rose"] : min < NIGHT_OK ? ["Hơi thiếu", "amber"] : min <= NIGHT_MAX ? ["Đủ", "emerald"] : ["Ngủ nhiều", "sky"]);

// Giờ lên giường tính theo mốc 12h trưa để 23:50 và 00:10 chỉ lệch 20 phút
const bedOf = (x) => (hmToMin(x.from) + 720) % 1440;
export function sleepStats(list) {
  const have = list.filter((x) => x.min), beds = have.filter((x) => x.from).map(bedOf);
  if (!have.length) return { n: 0 };
  const bed = avg(beds);
  return {
    n: have.length, avg: avg(have.map((x) => x.min)), ok: have.filter((x) => x.min >= NIGHT_OK).length, tired: have.filter((x) => x.feel === "met").length,
    bed: beds.length ? minToHm(Math.round((bed + 720) / 5) * 5) : "", spread: beds.length >= 3 ? Math.round(avg(beds.map((b) => Math.abs(b - bed)))) : null, // lệch trung bình (phút)
    hr: Math.round(avg(have.filter((x) => x.hr).map((x) => x.hr))) || 0,
  };
}

const AREAS = [["ngu", "Giấc ngủ", 25], ["an", "Ăn uống", 20], ["tap", "Tập luyện", 20], ["nuoc", "Uống nước", 15], ["buoc", "Đi bộ", 10], ["can", "Cân nặng", 10]];
export const NEED = 3; // cần ít nhất 3 ngày có ghi trong 7 ngày mới chấm
const trained = (d) => (d?.gym?.ex || []).some((e) => (e.sets || []).length);
export const bmiWord = (b) => (b < 18.5 ? "hơi gầy" : b < 23 ? "bình thường" : b < 25 ? "thừa cân" : "béo phì"); // ngưỡng cho người châu Á

function areas(cfg, days, vit, nowMs) {
  const past = lastKeys(8, nowMs).slice(1), D = (k) => days?.[k] || {}; // 7 ngày TRỌN (hôm nay chưa hết ngày nên không tính)
  const r = {};
  // Ngủ: 70% đủ giờ + 30% đều giờ
  const s = sleepStats(nights(days, vit, 7, nowMs)), got = nights(days, vit, 7, nowMs).filter((x) => x.min);
  const dur = avg(got.map((x) => (x.min > NIGHT_MAX ? 0.8 : clamp((x.min - 240) / (NIGHT_OK - 240)))));
  r.ngu = s.n >= NEED ? { score: s.spread == null ? dur * 100 : dur * 70 + clamp((120 - s.spread) / 90) * 30, sub: `${hm(s.avg)} mỗi đêm`, s } : { score: null, sub: `mới ghi ${s.n}/${NEED} đêm`, n: s.n, s };
  // Nước
  const w = past.filter((k) => waterTotal(D(k)) > 0), wp = avg(w.map((k) => waterTotal(D(k)))), wg = avg(w.map((k) => waterGoal(cfg, D(k))));
  r.nuoc = w.length >= NEED ? { score: avg(w.map((k) => clamp(waterTotal(D(k)) / (waterGoal(cfg, D(k)) || 1)))) * 100, sub: `${vnNum(wp / 1000)}/${vnNum(wg / 1000)} lít`, lack: wg - wp } : { score: null, sub: `mới ghi ${w.length}/${NEED} ngày`, n: w.length };
  // Ăn: chỉ tính ngày ghi từ 2 bữa trở lên (ghi 1 bữa thì tổng kcal không nói lên gì)
  const kgKey = Object.keys(days || {}).filter((k) => days[k]?.weight && k <= dayKeyOf(nowMs)).sort().pop(), kg = kgKey ? n(days[kgKey].weight) : n(cfg.profile?.weightKg);
  const tg = dayTargets(cfg, kg), f = past.filter((k) => (D(k).meals || []).length >= 2 && mealTotals(D(k)).kcal >= 600);
  if (tg && f.length >= NEED) {
    const kc = avg(f.map((k) => mealTotals(D(k)).kcal)), p = avg(f.map((k) => mealTotals(D(k)).p));
    r.an = { score: clamp(1 - (Math.abs(kc / tg.kcal - 1) - 0.1) / 0.4) * 50 + clamp(p / tg.protein) * 50, sub: `${vnNum(kc, 0)} kcal, đạm ${vnNum(p, 0)} g`, kc, p, tg };
  } else r.an = { score: null, sub: `mới đủ bữa ${f.length}/${NEED} ngày`, n: f.length };
  // Tập: cả hôm nay; 30 ngày không ghi buổi nào thì coi như chưa có số
  const plan = Object.values(cfg.plan?.week || {}).filter(Boolean).length || 3, ses = lastKeys(7, nowMs).filter((k) => trained(D(k))).length;
  r.tap = lastKeys(30, nowMs).some((k) => trained(D(k))) ? { score: clamp(ses / plan) * 100, sub: `${ses}/${plan} buổi`, ses, plan } : { score: null, sub: "chưa ghi buổi nào", n: 0 };
  // Bước chân
  const goal = n(cfg.stepsGoal) || 8000, st = past.filter((k) => n(D(k).steps) > 0), sa = avg(st.map((k) => n(D(k).steps)));
  r.buoc = st.length >= NEED ? { score: clamp(sa / goal) * 100, sub: `${vnNum(sa, 0)} bước`, sa, goal } : { score: null, sub: `mới ghi ${st.length}/${NEED} ngày`, n: st.length };
  // Cân: BMI theo ngưỡng châu Á
  const h = n(cfg.profile?.heightCm) / 100, bmi = kg && h ? kg / (h * h) : 0;
  r.can = bmi ? { score: bmi < 18.5 ? clamp(1 - (18.5 - bmi) / 5) * 100 : bmi < 23 ? 100 : clamp(1 - (bmi - 23) / 12) * 100, sub: `BMI ${vnNum(bmi)}, ${bmiWord(bmi)}`, bmi, kg, h, kgKey } : { score: null, sub: "chưa có số cân", n: 0 };
  return r;
}
const total = (r, ids) => { const l = AREAS.filter(([id]) => ids.includes(id)); const w = l.reduce((s, x) => s + x[2], 0); return w ? l.reduce((s, x) => s + r[x[0]].score * x[2], 0) / w : 0; };

// Việc cần làm, xếp theo mục kéo điểm nhiều nhất. { id, text, go: [tab, focus] }
function tipOf(id, a, cfg, trend) {
  const s = a.s;
  if (id === "ngu" && a.score == null) return { text: s.n ? `Ghi thêm ${NEED - s.n} đêm nữa để chấm được giấc ngủ.` : "Ghi giờ ngủ, giờ dậy đêm qua. Đủ 3 đêm là app chấm được giấc ngủ.", go: ["ngu"], cta: "Ghi giấc ngủ" };
  if (id === "ngu") {
    if (s.avg < NIGHT_OK) { const early = Math.min(30, Math.ceil((NIGHT_OK - s.avg) / 5) * 5); return { text: `Ngủ thiếu ${hm(NIGHT_OK - s.avg)} mỗi đêm nên dễ đói, chậm lên cơ. ${s.bed ? `Tối nay lên giường lúc ${minToHm(Math.round((hmToMin(s.bed) - early) / 5) * 5)}, sớm hơn khoảng ${early} phút.` : `Tối nay lên giường sớm hơn ${early} phút.`}`, go: ["ngu"], cta: "Xem nhật ký" }; }
    if (s.spread > 45) return { text: `Giờ đi ngủ lệch nhau khoảng ${hm(s.spread)}. Chọn một giờ cố định gần ${s.bed}, cả cuối tuần.`, go: ["ngu"], cta: "Xem nhật ký" };
    return { text: "Có đêm ngủ quá 9 tiếng hoặc dưới 7 tiếng. Giữ đều 7 đến 9 tiếng mỗi đêm.", go: ["ngu"], cta: "Xem nhật ký" };
  }
  if (id === "nuoc") return a.score == null ? { text: "Uống ly nào bấm “Uống 1 ly” ly đó, cần ít nhất 3 ngày có ghi." } : { text: `Uống thiếu ${vnNum(a.lack / 1000)} lít mỗi ngày. Thêm ${Math.max(1, Math.round(a.lack / 250))} ly, một ly ngay khi ngủ dậy.` };
  if (id === "an") {
    if (a.score == null) return { text: "Ghi đủ các bữa trong 3 ngày để biết đang ăn thừa hay thiếu.", go: ["an"], cta: "Ghi bữa ăn" };
    const dk = a.kc - a.tg.kcal, dp = a.tg.protein - a.p;
    if (dp > a.tg.protein * 0.15) return { text: `Thiếu ${vnNum(dp, 0)} g đạm mỗi ngày. Thêm khoảng ${vnNum(Math.max(50, Math.round(dp / 0.25 / 50) * 50), 0)} g thịt nạc hoặc cá.`, go: ["an"], cta: "Xem bữa ăn" };
    return dk > 0 ? { text: `Ăn vượt ${vnNum(dk, 0)} kcal mỗi ngày. Bớt cơm, nước ngọt ở bữa tối trước.`, go: ["an"], cta: "Xem bữa ăn" } : { text: `Ăn thiếu ${vnNum(-dk, 0)} kcal mỗi ngày, dễ mất cơ. Thêm một bữa phụ có đạm.`, go: ["an"], cta: "Xem bữa ăn" };
  }
  if (id === "tap") return a.score == null ? { text: "Bắt đầu 1 buổi tập ngắn trong tuần này, ghi lại từng hiệp.", go: ["gym"], cta: "Mở lịch tập" } : { text: `Tuần này tập ${a.ses}/${a.plan} buổi. Còn thiếu ${a.plan - a.ses} buổi, xếp luôn ngày tập.`, go: ["gym"], cta: "Mở lịch tập" };
  if (id === "buoc") return a.score == null ? { text: "Nối iPhone để tự lấy số bước, giấc ngủ, nhịp tim. Làm một lần.", go: ["caidat", "iphone"], cta: "Kết nối iPhone" } : { text: `Đi ${vnNum(a.sa, 0)} bước mỗi ngày. Thêm ${Math.max(5, Math.round((a.goal - a.sa) / 100 / 5) * 5)} phút đi bộ sau bữa ăn.` };
  if (a.score == null) return { text: "Cân một lần vào buổi sáng để tính đúng lượng ăn, nước.", go: ["an", "can"], cta: "Nhập số cân" };
  if (trend != null) return { text: trendNote(trend, a.kg, cfg.profile?.goal), go: ["an", "can"], cta: "Xem cân nặng" };
  if (a.bmi < 18.5) return { text: `Cần khoảng ${vnNum(18.5 * a.h * a.h - a.kg)} kg nữa để về mức bình thường. Mỗi sáng cân một lần để theo dõi.`, go: ["an", "can"], cta: "Nhập số cân" };
  return { text: `Hơn mức bình thường khoảng ${vnNum(a.kg - 22.9 * a.h * a.h)} kg. Mỗi sáng cân một lần để biết ăn tập có hiệu quả.`, go: ["an", "can"], cta: "Nhập số cân" };
}

export function healthReview(cfg, days, vit, nowMs = Date.now()) {
  const r = areas(cfg, days, vit, nowMs);
  const have = AREAS.map(([id]) => id).filter((id) => r[id].score != null);
  const list = AREAS.map(([id, label]) => ({ id, label, score: r[id].score == null ? null : Math.round(r[id].score), sub: r[id].sub }));
  const score = have.length >= 3 ? Math.round(total(r, have)) : null; // dưới 3 mục có số thì chưa ra điểm chung
  // so tuần trước: chỉ so những mục CẢ HAI tuần đều có số
  const old = areas(cfg, days, vit, nowMs - 7 * DAY), both = have.filter((id) => id !== "can" && old[id].score != null);
  const delta = score != null && both.length >= 2 ? Math.round(total(r, both) - total(old, both)) : null;
  const trend = weightTrend(weightSeries(days, 30, nowMs));
  const wt = Object.fromEntries(AREAS.map(([id, , w]) => [id, w]));
  const low = have.filter((id) => r[id].score < 85).sort((a, b) => wt[b] * (100 - r[b].score) - wt[a] * (100 - r[a].score));
  const miss = AREAS.map(([id]) => id).filter((id) => r[id].score == null);
  const tips = [];
  const s = r.ngu.s;
  if (s.hr >= 90) tips.push({ id: "tim", label: "Nhịp tim", text: `Nhịp tim lúc ngủ trung bình ${s.hr}, cao hơn bình thường. Nên đi khám để kiểm tra.` });
  if (s.n >= NEED && s.avg >= NIGHT_OK && s.tired >= 3) tips.push({ id: "met", label: "Giấc ngủ", text: `Ngủ đủ giờ nhưng ${s.tired} đêm dậy vẫn mệt. Bỏ cà phê sau 14 giờ; vẫn vậy sau 2 tuần thì nên đi khám.`, go: ["ngu"], cta: "Xem nhật ký" });
  // giấc ngủ chưa có số thì nhắc trước tiên (mục nặng nhất mà nhập nhanh nhất), rồi tới mục đang kém, cuối cùng là các mục thiếu số
  for (const id of [...miss.filter((x) => x === "ngu"), ...low, ...miss.filter((x) => x !== "ngu")]) tips.push({ id, label: list.find((x) => x.id === id).label, ...tipOf(id, r[id], cfg, trend) });
  return { score, word: score == null ? "" : score >= 85 ? "Tốt" : score >= 70 ? "Khá" : score >= 50 ? "Trung bình" : "Cần cải thiện", delta, have: have.length, all: AREAS.length, areas: list, tips: tips.slice(0, 3), sleep: s };
}
