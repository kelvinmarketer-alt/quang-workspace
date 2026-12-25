// 11/12/2026: Quỹ công ty = tiền thật TPBank ••8888 (giao dịch vào qua webhook SePay → qws_bank_tx). Sếp chốt:
//  • Tiền VÀO: tự gán theo job (đọc nội dung CK: đã gán tay lần trước → tên khách / tên dự án); không khớp → "Cần gán", sếp gán tay.
//  • Tiền RA: tự xếp danh mục chi (học từ lần xếp trước); không xếp được → "Cần xếp".
//  • "Nội bộ" (tự chuyển giữa tài khoản của mình, hoàn tiền) không tính thu / chi.
// Phân loại lưu ở cột `cat` của qws_bank_tx: "job:<id dự án>" | THU_KHAC | NOI_BO | <tên danh mục chi>. Gợi ý tự động KHÔNG ghi xuống
// máy chủ, tính lại mỗi lần mở (sếp đổi → lúc đó mới ghi). File thuần, không gọi mạng — có test.
import { learnKey, ownNames, internalIds, vnDay, vnMonth } from "./bank.js";

// 14/12: sếp nối nhiều tài khoản SePay (TPBank ••8888, BIDV, MB, Vietinbank…), thống kê gộp hết. TOTAL = tài khoản chính (••8888) — nơi ghi khoản chi tay / thu từ dự án.
export const TOTAL = { bank: "TPB", tail: "8888" };
export const THU_KHAC = "Thu khác";
export const NOI_BO = "Nội bộ";
export const isJobCat = (c) => typeof c === "string" && c.startsWith("job:");
export const jobCat = (id) => `job:${id}`;

export const norm = (s) => ` ${String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim()} `;

// Nội dung ngân hàng → 1 dòng đọc được (bản gốc vẫn hiện khi mở giao dịch).
// Tên người chuyển chỉ bỏ ở khoản tiền RA (khi đó luôn là chủ tài khoản); khoản tiền vào giữ nguyên để biết ai trả.
export function txTitle(t) {
  const s = String(t?.content || "").trim();
  if (!s) return "—";
  if (/^NAP TIEN VI MOMO\b/i.test(s)) return "Nạp ví MoMo";
  const card = s.match(/^GIAO DICH THE (\d{4}) TAI (.+)$/i);
  if (card) {
    const shop = card[2].replace(/^MM\*\s*/i, "").replace(/\*/g, "").replace(/\s*\d{5,}.*$/, "").replace(/\s+/g, " ").trim();
    return shop ? (/^GOOGLE ADWS$/i.test(shop) ? "Google Ads" : shop) : `Thẻ ••${card[1]}`; // số thẻ xem khi mở dòng (để trước thì điện thoại cắt mất tên nơi bán)
  }
  const text = s.replace(/[\s-]*\d{6}-\d{2}:\d{2}:\d{2}.*$/, "") || s; // bỏ mã ngày giờ ngân hàng gắn cuối câu
  // câu mặc định ngân hàng tự điền "HO TEN chuyen tien [QR]": họ tên viết hoa từng chữ, không kèm chữ nào khác
  const auto = Number(t.amount) < 0 && text.match(/^(?:[A-Z][A-Za-z]*\s+){2,5}(?:chuyen|CHUYEN)\s+(?:tien|TIEN|khoan|KHOAN)(\s+QR)?$/);
  if (auto) return auto[1] ? "Chuyển tiền QR" : "Chuyển tiền";
  return text;
}

// Tên job: tên dự án đã gồm tên khách thì không lặp lại ("Nông sản Tuấn Tú · Nông sản Tuấn Tú" → 1 lần)
export function jobName(customer, project) {
  const c = String(customer || "?").trim(), p = String(project || "job").trim();
  return p.toLowerCase().includes(c.toLowerCase()) ? p : `${c} · ${p}`;
}

// Bảng tra đã học: khoá nội dung (learnKey) → job, từ các khoản sếp đã gán
export function learnJobs(txs, own = ownNames(txs)) {
  const idx = new Map();
  for (const t of txs || []) if (t.amount > 0 && isJobCat(t.cat)) { const k = learnKey(t.content, t.amount, own); if (k && !idx.has(k)) idx.set(k, t.cat.slice(4)); }
  return idx;
}
export function learnCats(txs) {
  const idx = new Map();
  for (const t of txs || []) if (t.amount < 0 && t.cat) { const k = learnKey(t.content, t.amount); if (k && !idx.has(k)) idx.set(k, t.cat); }
  return idx;
}

const unpaid = (p) => (p.installments || []).map((i) => (Number(i.amount) || 0) - (Number(i.collected) || 0)).filter((x) => x > 0);
const keyOk = (k) => k.trim().length >= 4; // bỏ tên quá ngắn dễ khớp nhầm

// Khoản tiền vào → { id, how } nếu chắc chắn; { candidates } nếu có vài job khả dĩ; null nếu không thấy gì
export function matchJob(t, projects, learned, own) {
  if (!(t?.amount > 0)) return null;
  const k = learnKey(t.content, t.amount, own);
  if (k && learned?.has(k) && (projects || []).some((p) => p.id === learned.get(k))) return { id: learned.get(k), how: "học" };
  const c = norm(t.content);
  const has = (n) => { const x = norm(n); return keyOk(x) && c.includes(x); };
  // Nhận khách theo TÊN KHÁCH (tên job kiểu "Ads tháng 12" quá chung, khớp nhầm khách khác); tên job chỉ để chọn job trong cùng 1 khách
  const hits = (projects || []).filter((p) => has(p.customerName));
  if (!hits.length) return null;
  const custs = new Set(hits.map((p) => p.customerId || p.customerName));
  if (custs.size > 1) return { candidates: hits.map((p) => p.id) };
  if (hits.length === 1) return { id: hits[0].id, how: "tên" };
  const byName = hits.filter((p) => has(p.name));
  if (byName.length === 1) return { id: byName[0].id, how: "tên job" };
  const byAmt = hits.filter((p) => unpaid(p).includes(t.amount));
  if (byAmt.length === 1) return { id: byAmt[0].id, how: "số tiền" };
  const doing = hits.filter((p) => p.status === "doing");
  if (doing.length === 1) return { id: doing[0].id, how: "đang làm" };
  return { candidates: hits.map((p) => p.id) };
}

// Phân loại 1 giao dịch: kind = job | khac | noibo | chi | can (cần sếp xử lý)
export function classify(t, ctx) {
  const dir = t.amount > 0 ? "in" : "out";
  if (t.cat === NOI_BO) return { dir, kind: "noibo", auto: false };
  // 14/12: chuyển giữa 2 tài khoản của sếp (−X ở TK này, +X ở TK kia, cách nhau ≤ 3 phút) → nội bộ, không tính thu / chi
  if (!t.cat && ctx.internal?.has(t.id)) return { dir, kind: "noibo", auto: true };
  if (dir === "in") {
    if (isJobCat(t.cat)) return { dir, kind: "job", jobId: t.cat.slice(4), auto: false };
    if (t.cat === THU_KHAC) return { dir, kind: "khac", auto: false };
    const m = matchJob(t, ctx.projects, ctx.learnedJobs, ctx.own);
    if (m?.id) return { dir, kind: "job", jobId: m.id, auto: true, how: m.how };
    return { dir, kind: "can", candidates: m?.candidates || [] };
  }
  if (t.cat) return { dir, kind: "chi", cat: t.cat, auto: false };
  const k = learnKey(t.content, t.amount);
  const g = k && ctx.learnedCats?.get(k);
  if (g === NOI_BO) return { dir, kind: "noibo", auto: true };
  if (g) return { dir, kind: "chi", cat: g, auto: true };
  return { dir, kind: "can" };
}

export const isBankTx = (t) => !!t.account_tail && !String(t.msg_id || "").startsWith("snap:"); // mọi tài khoản đã nối (bỏ dòng chốt số dư)

// 14/12: tiền sếp ĐÃ NHẬN ghi ở dự án (lần thu của đợt: payments[]) trong tháng — dù SePay chưa báo về vẫn phải hiện ở Thu theo job.
// Lần thu nào đã có khoản tiền vào cùng số tiền (± 10 ngày) từ ngân hàng thì coi là cùng 1 khoản → chỉ tính bản ngân hàng, không cộng đôi.
export function projectReceipts(projects, month) {
  const out = [];
  for (const p of projects || []) for (const inst of p.installments || []) {
    for (const pay of Array.isArray(inst.payments) ? inst.payments : []) {
      const amount = Number(pay?.amount) || 0, date = String(pay?.date || "").slice(0, 10);
      if (amount > 0 && /^\d{4}-\d{2}-\d{2}$/.test(date) && date.slice(0, 7) === month) out.push({ id: `pj:${p.id}:${inst.id || ""}:${pay.id || date + amount}`, jobId: p.id, cust: p.customerId || p.customerName || p.id, amount, date, note: String(pay.note || "") });
    }
  }
  return out;
}
const MATCH_DAYS = 10;
const recAt = (r) => Date.parse(`${r.date}T12:00:00+07:00`);
const gap = (t, r) => Math.abs(Date.parse(t.sent_at) - recAt(r));
// 2–4 lần thu cộng lại đúng bằng `target` (khách trả gộp); không có → null
function pickSum(list, target, from = 0, picked = []) {
  if (target === 0) return picked.length > 1 ? picked : null;
  if (picked.length >= 4) return null;
  for (let i = from; i < list.length; i++) {
    if (list[i].amount > target) continue;
    const hit = pickSum(list, target - list[i].amount, i + 1, [...picked, list[i]]);
    if (hit) return hit;
  }
  return null;
}
function unmatchedReceipts(receipts, mine, custOfJob) {
  const used = new Set();
  let left = receipts.filter((r) => {
    let hit = null; // cùng số tiền → lấy khoản gần ngày nhất
    for (const t of mine) if (!used.has(t.id) && t.amount === r.amount && gap(t, r) <= MATCH_DAYS * 86400_000 && (!hit || gap(t, r) < gap(hit, r))) hit = t;
    if (hit) { used.add(hit.id); return false; }
    return true;
  });
  // 22/12: khách chuyển GỘP nhiều đợt 1 lần → tổng các lần thu còn lại của CÙNG khách = số tiền vào thì cũng là 1 khoản (trước bị cộng đôi)
  for (const t of mine) {
    if (used.has(t.id) || t.cat === THU_KHAC) continue;
    const owner = String(t.cat || "").startsWith("job:") ? custOfJob.get(t.cat.slice(4)) : null; // đã gán job khách khác thì không lấy
    const near = left.filter((r) => gap(t, r) <= MATCH_DAYS * 86400_000 && (owner == null || r.cust === owner));
    for (const cust of new Set(near.map((r) => r.cust))) {
      const hit = pickSum(near.filter((r) => r.cust === cust).slice(0, 12), t.amount);
      if (hit) { used.add(t.id); left = left.filter((r) => !hit.includes(r)); break; }
    }
  }
  return left;
}
// Lần thu ghi ở dự án của `month` mà chưa thấy tiền về. So cả tháng liền trước / sau để 1 khoản ngân hàng không khớp 2 lần qua 2 tháng.
function pendingReceipts(projects, month, incoming) {
  const [y, m] = month.split("-").map(Number);
  const near = [-1, 0, 1].map((d) => new Date(Date.UTC(y, m - 1 + d, 1)).toISOString().slice(0, 7));
  const custOfJob = new Map((projects || []).map((p) => [String(p.id), p.customerId || p.customerName || p.id]));
  return unmatchedReceipts(near.flatMap((x) => projectReceipts(projects, x)), incoming, custOfJob).filter((r) => r.date.slice(0, 7) === month);
}

// Tổng hợp 1 tháng của tài khoản tổng
// scope: null = gộp mọi tài khoản; "<đuôi>" = chỉ 1 tài khoản (chuyển nội bộ vẫn nhận ra nhờ nhìn cả các tài khoản kia)
export function monthBook(txs, projects, month, scope = null) {
  const all = (txs || []).filter((t) => isBankTx(t) && t.amount);
  const internal = internalIds(all, [...new Set(all.map((t) => t.account_tail))]);
  const own = ownNames(all);
  const ctx = { projects, own, learnedJobs: learnJobs(all, own), learnedCats: learnCats(all), internal };
  const mine = scope ? all.filter((t) => t.account_tail === scope) : all;
  const rows = mine.filter((t) => vnMonth(t.sent_at) === month).map((t) => ({ t, ...classify(t, ctx) }));
  const projRows = (scope && scope !== TOTAL.tail ? [] : pendingReceipts(projects, month, all.filter((t) => t.amount > 0 && t.cat !== NOI_BO)))
    .map((r) => ({ t: { id: r.id, account_tail: TOTAL.tail, msg_id: r.id, amount: r.amount, content: `Thu từ dự án${r.note ? " · " + r.note : ""}`, sent_at: `${r.date}T12:00:00+07:00`, cat: jobCat(r.jobId), fromProject: true }, dir: "in", kind: "job", jobId: r.jobId, auto: false, fromProject: true }));
  rows.push(...projRows);
  const sum = (f) => rows.filter(f).reduce((a, r) => a + Math.abs(r.t.amount), 0);
  const byJob = {}, byCat = {};
  for (const r of rows) {
    if (r.kind === "job") byJob[r.jobId] = (byJob[r.jobId] || 0) + r.t.amount;
    if (r.kind === "chi") byCat[r.cat] = (byCat[r.cat] || 0) - r.t.amount;
  }
  // Mọi khoản cần sếp xử lý (cả các tháng trước) — không để sót
  const pending = mine.map((t) => ({ t, ...classify(t, ctx) })).filter((r) => r.kind === "can").sort((a, b) => new Date(b.t.sent_at) - new Date(a.t.sent_at));
  return {
    rows: rows.sort((a, b) => new Date(b.t.sent_at) - new Date(a.t.sent_at)),
    thu: sum((r) => r.dir === "in" && r.kind !== "noibo"),
    thuJob: sum((r) => r.kind === "job"),
    chi: sum((r) => r.dir === "out" && r.kind !== "noibo"),
    noiBo: sum((r) => r.kind === "noibo"),
    fromProject: projRows.reduce((a, r) => a + r.t.amount, 0), // đã nhận ghi ở dự án, chưa thấy về TPBank
    byJob, byCat, pending,
  };
}

// 22/12: job đã có tiền ngân hàng về trong tháng mà tháng đó chưa ghi đợt nào (cũng chưa ghi lần thu nào) → nhắc tạo đợt
export function missingInstallments(book, projects, month) {
  const got = new Map();
  for (const r of book.rows) {
    if (r.kind !== "job" || r.fromProject) continue;
    const g = got.get(r.jobId) || { amount: 0, date: "", autoTxs: [] };
    g.amount += r.t.amount;
    const d = vnDay(r.t.sent_at);
    if (d > g.date) g.date = d;
    if (r.auto) g.autoTxs.push(r.t);
    got.set(r.jobId, g);
  }
  const inMonth = (d) => String(d || "").startsWith(month);
  const out = [];
  for (const [jobId, g] of got) {
    const p = (projects || []).find((x) => String(x.id) === String(jobId));
    if (!p || (p.installments || []).some((i) => inMonth(i.date) || (i.payments || []).some((x) => inMonth(x.date)))) continue;
    const older = { installments: (p.installments || []).filter((i) => String(i.date || "") < month) }; // đợt của các tháng trước còn thiếu
    out.push({ id: p.id, ...g, debt: unpaid(older).reduce((a, x) => a + x, 0) });
  }
  return out.sort((a, b) => b.amount - a.amount);
}
// Đợt lương đã nhận đủ (cùng hình dạng form "Ghi lương tháng"). Không ghi payments[]: tiền đã có sẵn ở giao dịch ngân hàng.
export function receiptInstallment(amount, date, note = "") {
  const [y, m] = date.split("-");
  return { label: `Th${Number(m)}/${y}`, date, amount, feeRate: 0, serviceFee: 0, spend: 0, refund: 0, carry: 0, ctv: 0, costs: [], collected: amount, note: note.trim() };
}
