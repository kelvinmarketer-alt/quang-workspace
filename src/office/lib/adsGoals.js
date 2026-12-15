// KẾT QUẢ QUẢNG CÁO META THEO MỤC TIÊU CHIẾN DỊCH (cùng logic Quang Workspace src/lib/adsGoals.js, sếp yêu cầu 09/10/2026):
// chạy Tiếp cận đo chi phí / 1.000 người, chạy Video đo ThruPlay, chạy Tin nhắn đo chi phí / tin nhắn… — KHÔNG chia mọi chiến dịch cho tin nhắn.
// Mục tiêu = optimization_goal của các nhóm QC (đa số), thiếu thì theo objective của chiến dịch. Runner (clients.mjs) cũng dùng file này.
// Tên chỉ số theo bộ số Văn phòng (runner adsRow): messages, leads, reach, thruplay, video3s, engagement, follows, link_clicks, purchases.

// bench = mức tham khảo thị trường VN [rẻ, đắt] cho chi phí / 1 kết quả — chỉ dùng khi chưa có mốc so sánh nội bộ.
export const GOALS = {
  msg: { label: "Tin nhắn", unit: "tin nhắn", costLabel: "Chi phí/tin nhắn", val: (m) => +m.messages || 0, bench: [20000, 60000] },
  lead: { label: "Khách tiềm năng", unit: "lead", costLabel: "Chi phí/lead", val: (m) => (+m.leads || 0) || (+m.messages || 0), bench: [30000, 100000] },
  reach: { label: "Tiếp cận", unit: "người", costLabel: "Chi phí/1.000 người", per: 1000, val: (m) => (+m.reach || 0) / 1000, bench: [8000, 25000] },
  video: { label: "Xem video", unit: "ThruPlay", costLabel: "Chi phí/ThruPlay", val: (m) => (+m.thruplay || 0) || (+m.video3s || 0), bench: [100, 400] },
  engage: { label: "Tương tác", unit: "tương tác", costLabel: "Chi phí/tương tác", val: (m) => +m.engagement || 0, bench: [100, 500] },
  like: { label: "Thích trang", unit: "lượt thích", costLabel: "Chi phí/lượt thích", val: (m) => +m.follows || 0, bench: [1000, 4000] },
  traffic: { label: "Click link", unit: "click", costLabel: "Chi phí/click", val: (m) => +m.link_clicks || 0, bench: [1000, 4000] },
  sales: { label: "Chuyển đổi", unit: "đơn", costLabel: "Chi phí/đơn", val: (m) => (+m.purchases || 0) || (+m.leads || 0), bench: null },
};

const BY_OPT = {
  CONVERSATIONS: "msg", MESSAGING_PURCHASE_CONVERSION: "msg", MESSAGING_APPOINTMENT_CONVERSION: "msg", REPLIES: "msg",
  LEAD_GENERATION: "lead", QUALITY_LEAD: "lead",
  REACH: "reach", IMPRESSIONS: "reach", AD_RECALL_LIFT: "reach",
  THRUPLAY: "video", VIDEO_VIEWS: "video", TWO_SECOND_CONTINUOUS_VIDEO_VIEWS: "video",
  POST_ENGAGEMENT: "engage", EVENT_RESPONSES: "engage",
  PAGE_LIKES: "like",
  LINK_CLICKS: "traffic", LANDING_PAGE_VIEWS: "traffic", PROFILE_VISIT: "traffic",
  OFFSITE_CONVERSIONS: "sales", VALUE: "sales", CONVERSIONS: "sales",
};
const BY_OBJ = {
  OUTCOME_AWARENESS: "reach", REACH: "reach", BRAND_AWARENESS: "reach",
  OUTCOME_TRAFFIC: "traffic", LINK_CLICKS: "traffic",
  OUTCOME_LEADS: "lead", LEAD_GENERATION: "lead",
  OUTCOME_SALES: "sales", CONVERSIONS: "sales",
  MESSAGES: "msg", VIDEO_VIEWS: "video", POST_ENGAGEMENT: "engage", PAGE_LIKES: "like",
  OUTCOME_ENGAGEMENT: "engage",
};

// optimization_goal của các nhóm QC (mảng) + objective → khoá mục tiêu
export function goalOf(objective, optGoals = []) {
  const counts = {};
  for (const g of optGoals) { const k = BY_OPT[g]; if (k) counts[k] = (counts[k] || 0) + 1; }
  const best = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : BY_OBJ[objective] || "msg";
}
export const goalOfOpt = (opt) => BY_OPT[opt] || null;

// Số cũ chưa có mục tiêu (trước khi runner lấy optimization_goal): đoán theo objective; "Tương tác" thì theo chỉ số nổi bật (ThruPlay → video, thích trang → like, tin nhắn → tin nhắn)
export function guessGoal(r, objective) {
  if (r.goal) return r.goal;
  const g = BY_OBJ[objective] || "msg";
  if (g !== "engage") return g;
  if ((+r.thruplay || 0) >= 100) return "video";
  if ((+r.follows || 0) >= 5 && !(+r.messages > 0)) return "like";
  return (+r.messages || 0) > 0 ? "msg" : "engage";
}

// Gắn kết quả theo mục tiêu vào 1 dòng (chiến dịch / nhóm / quảng cáo)
export function withGoal(row, goal) {
  const G = GOALS[goal] || GOALS.msg;
  const res = G.val(row), spend = +row.spend || 0;
  return { ...row, goal, goalResults: res, goalCost: res > 0 ? spend / res : null, costMsg: (+row.messages || 0) > 0 ? spend / row.messages : null };
}
// "17.475 ThruPlay" · "40.042 người"
export function goalResultText(r, fmtN) {
  const G = GOALS[r.goal] || GOALS.msg;
  const n = r.goal === "reach" ? +r.reach || 0 : r.goalResults || 0;
  return n ? `${fmtN(n)} ${G.unit}` : "—";
}

// Mốc so sánh từng mục tiêu: chi phí/KQ bình quân (cộng dồn) các chiến dịch cùng mục tiêu trong kỳ (≥ 2 chiến dịch có KQ), thiếu thì giữa khoảng tham khảo
export function goalBaselines(rows) {
  const g = {};
  for (const r of rows) {
    if (!r.goal || !(r.spend > 0) || !(r.goalResults > 0)) continue;
    const o = (g[r.goal] ||= { spend: 0, res: 0, n: 0 });
    o.spend += +r.spend; o.res += r.goalResults; o.n++;
  }
  const out = {};
  for (const [k, G] of Object.entries(GOALS)) {
    const o = g[k];
    if (o && o.n >= 2) out[k] = { value: o.spend / o.res, label: `TB các chiến dịch ${G.label.toLowerCase()} kỳ này` };
    else if (G.bench) out[k] = { value: (G.bench[0] + G.bench[1]) / 2, label: "mức tham khảo thị trường VN" };
  }
  return out;
}

// Mốc thị trường (giữa khoảng tham khảo VN) — dùng cho thẻ tổng của cả 1 mục tiêu (so với TB của chính nó thì luôn ~100%)
export const benchBase = (goal) => { const b = GOALS[goal]?.bench; return b ? { value: (b[0] + b[1]) / 2, label: "mức tham khảo thị trường VN" } : null; };

// Chấm 1 dòng theo đúng mục tiêu của nó → { label, tone, reason }. audience = "client": nhãn trung tính cho khách (trang sếp giữ nhãn cũ)
export function judgeGoal(row, base, audience) {
  const spend = +row.spend || 0, res = row.goalResults || 0, G = GOALS[row.goal] || GOALS.msg;
  const vnd = (n) => `${Math.round(n).toLocaleString("vi-VN")}đ`;
  if (spend <= 0) return { label: "Không chạy", tone: "slate" };
  if (!base) return { label: "Ít dữ liệu", tone: "slate", reason: "chưa có mốc so sánh cho mục tiêu này" };
  if (res <= 0) return spend >= 1.5 * base.value ? (audience === "client" ? { label: "Chưa có kết quả", tone: "slate", reason: `chưa ghi nhận ${G.unit} nào trong kỳ` } : { label: "Đốt tiền", tone: "rose", reason: `tiêu ${vnd(spend)} mà 0 ${G.unit}` }) : { label: "Ít dữ liệu", tone: "slate", reason: "chưa đủ chi tiêu để kết luận" };
  const ratio = row.goalCost / base.value;
  // Khách: không có nhãn đỏ, không so với mốc thị trường viết cứng (khách B2B giá trị cao bị chấm "Đắt" oan). Chỉ khen khi so với chính các chiến dịch của họ, còn lại không gắn nhãn
  if (audience === "client") {
    if (/thị trường/.test(base.label || "") || ratio > 1.1) return null;
    return { label: ratio <= 0.8 ? "Rất tốt" : "Đạt", tone: ratio <= 0.8 ? "emerald" : "sky", ratio, reason: `${G.costLabel}: ${vnd(row.goalCost)} = ${Math.round(ratio * 100)}% ${base.label} (${vnd(base.value)})` };
  }
  const [label, tone] = ratio <= 0.8 ? ["Rất tốt", "emerald"] : ratio <= 1.1 ? ["Đạt", "sky"] : ratio <= 1.5 ? ["Hơi đắt", "amber"] : ["Đắt", "rose"];
  return { label, tone, ratio, reason: `${G.costLabel}: ${vnd(row.goalCost)} = ${Math.round(ratio * 100)}% ${base.label} (${vnd(base.value)})` };
}

// "Cả tài khoản · chốt khách" của 1 bảng chi tiết Facebook: chỉ tiền + kết quả của chiến dịch tin nhắn / lead; tiền chạy mục tiêu khác để riêng.
// Mọi ô tổng "chi phí / kết quả" dùng hàm này để khớp khối cùng tên trong tab Quảng cáo.
export function accountClose(detail) {
  const camps = (detail?.campaigns || []).map((c) => withGoal(c, guessGoal(c, c.objective)));
  const ml = camps.filter((c) => c.goal === "msg" || c.goal === "lead");
  const spend = ml.reduce((t, c) => t + (+c.spend || 0), 0), results = ml.reduce((t, c) => t + c.goalResults, 0);
  return { n: ml.length, spend, results, cost: results ? spend / results : null, other: camps.filter((c) => !ml.includes(c)).reduce((t, c) => t + (+c.spend || 0), 0) };
}
