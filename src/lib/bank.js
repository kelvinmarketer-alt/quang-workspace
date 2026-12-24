// 01/12/2026: Quỹ ngân hàng — mỗi tài khoản / quỹ nhóm Techcombank là 1 quỹ, số dư lấy từ tin báo biến động số dư.
// Dữ liệu: qws_bank_tx (bộ nghe Zalo trên máy bàn ghi) + qws_bank_accounts (tên, loại, số dư ban đầu). Chỉ chủ tài khoản đọc được (RLS).
// Không đụng blob dữ liệu app (funds/fundTx) → không lẫn với các quỹ phân bổ lợi nhuận, không lo ghi đè giữa các máy.
import { supabase } from "./supabase.js";

export const KIND_LABEL = { main: "Tài khoản thanh toán", group: "Quỹ nhóm (sếp quản lý)", momo: "Quỹ MoMo (sếp là chủ quỹ)", member: "Quỹ nhóm (thành viên)" };
// 07/12: quỹ MoMo lưu chung bảng qws_bank_accounts với bank = "MOMO" (cột kind chỉ nhận main/group/member → dùng "group" = sếp quản lý).
// Không có tin báo biến động → số dư cập nhật bằng tay / ảnh. Mã tail tự đặt dạng "mm1", "mm2"…
export const MOMO = "MOMO";
export const isMomo = (a) => String(a?.bank || "").toUpperCase() === MOMO;
export const kindOf = (a) => (isMomo(a) && a.kind !== "member" ? "momo" : a.kind);
export const tailLabel = (a) => (isMomo(a) ? "MoMo" : /^\d+$/.test(String(a.tail)) ? `••${a.tail}` : bankName(a));
// 25/12: quỹ tự thêm có mã nội bộ (vd "nh1") → không hiện "••nh1"; chỉ hiện đuôi khi là số tài khoản thật
export const bankTail = (a) => (isMomo(a) ? "MoMo" : `${bankName(a)}${/^\d+$/.test(String(a?.tail || "")) ? ` ••${a.tail}` : ""}`);
// 11/12: TPBank ••8888 (tài khoản tổng) vào qua webhook SePay (hàm qws-sepay) → tên ngân hàng theo mã cột bank
const BANK_NAME = { TCB: "Techcombank", TPB: "TPBank", BIDV: "BIDV", VCB: "Vietcombank", MB: "MB", ACB: "ACB", VPB: "VPBank", CTG: "VietinBank", MOMO: "MoMo", SAVE: "Tiết kiệm", FUND: "Quỹ", BANK: "Ngân hàng" };
export const bankName = (a) => BANK_NAME[String(a?.bank || "TCB").toUpperCase()] || String(a?.bank);
export function nextMomoTail(accounts) {
  const used = new Set((accounts || []).map((a) => a.tail));
  let i = 1;
  while (used.has(`mm${i}`)) i++;
  return `mm${i}`;
}
// 07/12: Tài sản tự đồng bộ = số dư TẤT CẢ quỹ cá nhân sếp theo dõi (tài khoản thanh toán, quỹ nhóm, quỹ MoMo, quỹ thành viên như "Tiết kiệm")
// — các khoản "ngân hàng / tiết kiệm" sếp từng nhập tay chính là các quỹ này. Quỹ chưa có số dư thì bỏ qua.
export const ownFunds = (views) => (views || []).filter((a) => a.balance != null);
export const ownFundsTotal = (views) => ownFunds(views).reduce((s, a) => s + (Number(a.balance) || 0), 0);
const VN = "Asia/Ho_Chi_Minh";
export const vnDay = (iso) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: VN }); // YYYY-MM-DD giờ VN
export const vnMonth = (iso) => vnDay(iso).slice(0, 7);

// Chuyển giữa 2 tài khoản của chính sếp: 1 dòng −X và 1 dòng +X, 2 tài khoản khác nhau, cách nhau ≤ 3 phút
export function internalIds(txs, ownTails) {
  const own = new Set(ownTails);
  const list = (txs || []).filter((t) => t.amount && own.has(t.account_tail)).sort((a, b) => new Date(a.sent_at) - new Date(b.sent_at));
  const used = new Set();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (used.has(a.id)) continue;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j];
      if (new Date(b.sent_at) - new Date(a.sent_at) > 180_000) break;
      if (!used.has(b.id) && b.account_tail !== a.account_tail && b.amount === -a.amount) { used.add(a.id); used.add(b.id); break; }
    }
  }
  return used;
}

// Mỗi tài khoản: số dư hiện tại (tin báo mới nhất có số dư, không có thì số dư ban đầu), lần biến động cuối, vào/ra trong tháng
export function accountsView(accounts, txs, month, internal = new Set()) {
  const map = new Map();
  const hidden = new Set(); // 22/12: tài khoản đã ẨN thì giao dịch cũ của nó không được dựng lại thành "tài khoản lạ" rồi cộng vào số dư
  for (const a of accounts || []) if (a.hidden) hidden.add(a.tail); else map.set(a.tail, { ...a, txs: [] });
  for (const t of txs || []) {
    if (!t.account_tail || hidden.has(t.account_tail)) continue;
    if (!map.has(t.account_tail)) map.set(t.account_tail, { tail: t.account_tail, bank: t.bank, name: `Tài khoản ••${t.account_tail}`, kind: "main", sort: 99, unknown: true, txs: [] });
    map.get(t.account_tail).txs.push(t);
  }
  return [...map.values()].map((a) => {
    const all = a.txs.slice().sort((x, y) => new Date(y.sent_at) - new Date(x.sent_at));
    const sorted = all.filter((t) => !isSnap(t)); // dòng "chốt số dư" (snap:) chỉ làm mốc số dư, không phải giao dịch
    const snaps = all.filter(isSnap);
    const withBal = all.find((t) => t.balance != null);
    const useTx = withBal && (!a.opening_at || new Date(withBal.sent_at) >= new Date(a.opening_at));
    const inMonth = sorted.filter((t) => t.amount && vnMonth(t.sent_at) === month);
    const baseBal = useTx ? withBal.balance : a.opening_balance ?? withBal?.balance ?? null;
    const baseAt = useTx ? withBal.sent_at : a.opening_at || withBal?.sent_at || null;
    // 02/12: giao dịch sếp thêm từ ảnh / nhập tay không có số dư → cộng dồn vào số dư nếu xảy ra SAU mốc số dư
    // 14/12: khoản "tk:" (ghi tay để thống kê) KHÔNG đụng số dư ngân hàng
    const drift = baseBal != null && baseAt ? sorted.filter((t) => t.balance == null && t.amount && !isStat(t) && new Date(t.sent_at) > new Date(baseAt)) : [];
    return {
      ...a,
      balance: baseBal == null ? null : baseBal + drift.reduce((s, t) => s + t.amount, 0),
      balanceAt: drift[0]?.sent_at || baseAt,
      last: sorted[0] || null,
      monthIn: inMonth.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0),
      monthOut: inMonth.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0),
      monthInternal: inMonth.filter((t) => internal.has(t.id)).length,
      count: sorted.length,
      snaps,
    };
  }).sort((x, y) => (x.sort ?? 50) - (y.sort ?? 50) || String(x.tail).localeCompare(String(y.tail)));
}

// Tổng tháng (bỏ chuyển nội bộ giữa các tài khoản của sếp) + chi theo danh mục
export function monthSummary(txs, month, internal = new Set()) {
  const rows = (txs || []).filter((t) => t.amount && vnMonth(t.sent_at) === month && !internal.has(t.id));
  const byCat = {};
  for (const t of rows) if (t.amount < 0) { const k = t.cat || "Chưa phân loại"; byCat[k] = (byCat[k] || 0) - t.amount; }
  return {
    in: rows.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0),
    out: rows.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0),
    byCat: Object.entries(byCat).sort((a, b) => b[1] - a[1]),
  };
}

// Gợi ý danh mục: giao dịch cũ đã gắn danh mục có nội dung giống (bỏ số, so 3 từ đầu)
export const contentKey = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z ]+/g, " ").trim().split(/\s+/).slice(0, 3).join(" ");
// 22/12: khoá để HỌC xếp loại (khác contentKey — hàm đó còn tạo mã chống trùng, không được đổi).
// Trước đây gán 1 khoản "TRINH XUAN QUANG chuyen tien" là Ăn uống → 21 khoản chuyển tiền khác (9,48tr) thành Ăn uống theo.
// Nội dung mặc định của app ngân hàng / nạp ví không nói lên mục đích → không học. Quẹt thẻ học theo tên nơi mua.
const plainMemo = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/\s+/g, " ").trim();
const DEFAULT_MEMO = /^(?:([a-z]+(?: [a-z]+){0,5}) )?chuyen(?: tien| khoan)?(?: qr)?$/;
const memoName = (s) => { const m = plainMemo(s).match(DEFAULT_MEMO); return m ? m[1] || "" : null; };
// Tên chính chủ = tên đứng trong nội dung mặc định của tiền RA (gặp từ 2 lần) → tiền VÀO mang tên này là tự chuyển, không phải khách
export function ownNames(txs) {
  const n = new Map();
  for (const t of txs || []) if (t.amount < 0) { const who = memoName(t.content); if (who) n.set(who, (n.get(who) || 0) + 1); }
  return new Set([...n].filter(([, c]) => c >= 2).map(([who]) => who));
}
export function learnKey(content, amount, own) {
  const s = plainMemo(content);
  const card = s.match(/^giao dich the .*?\btai (.+)$/);
  if (card) { const k = contentKey(card[1].split(/\d/)[0]); return k ? "the " + k : ""; }
  if (s.startsWith("nap tien vi ")) return "";
  const who = memoName(content);
  if (who !== null && (amount < 0 || !who || own?.has(who))) return "";
  return contentKey(content);
}
// 02/12: dựng sẵn bảng tra (nội dung → danh mục mới nhất) 1 lần cho cả danh sách — trước mỗi dòng quét lại toàn bộ (chậm khi nhiều giao dịch)
export function catIndex(txs) {
  const idx = new Map();
  for (const x of txs || []) if (x.cat && x.amount < 0) { const k = learnKey(x.content, x.amount); if (k && !idx.has(k)) idx.set(k, x.cat); }
  return idx;
}
export function suggestCat(t, txs, idx) {
  if (t.cat || t.amount >= 0) return null;
  const k = learnKey(t.content, t.amount);
  if (!k) return null;
  if (idx) return idx.get(k) || null;
  const hit = (txs || []).find((x) => x.id !== t.id && x.cat && x.amount < 0 && learnKey(x.content, x.amount) === k);
  return hit ? hit.cat : null;
}
// Giao dịch đã có cùng tài khoản + cùng ngày + cùng số tiền → có thể sếp đang ghi trùng
export function findDup(it, txs) {
  const amt = Math.abs(Math.round(Number(it.amount) || 0)) * (it.type === "in" ? 1 : -1);
  if (!amt || !it.tail || !it.date) return null;
  return (txs || []).find((t) => t.account_tail === it.tail && t.amount === amt && vnDay(t.sent_at) === it.date) || null;
}

// ---- 02/12: cập nhật từ ẢNH ----
const normName = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
// Dòng số dư AI đọc từ ảnh danh sách quỹ → gắn tài khoản: trùng 4 số cuối > trùng tên > 4 số cuối mới (thêm quỹ) > không ghép
export function matchBalanceRows(rows, accounts) {
  const acc = accounts || [];
  const used = new Set();
  return (rows || []).map((r) => {
    const tail = String(r.tail || "").replace(/\D/g, "").slice(-4);
    const n = normName(r.name);
    let hit = tail.length === 4 ? acc.find((a) => a.tail === tail && !used.has(a.tail)) : null;
    if (!hit && n) hit = acc.find((a) => !used.has(a.tail) && normName(a.name) === n) || acc.find((a) => !used.has(a.tail) && normName(a.name) && (normName(a.name).includes(n) || n.includes(normName(a.name))));
    if (hit) { used.add(hit.tail); return { ...r, tail: hit.tail, target: hit.tail }; }
    return { ...r, tail, target: tail.length === 4 ? `new:${tail}` : "" };
  });
}

// Giờ giao dịch đọc từ ảnh (ngày + giờ VN) → ISO. Không có giờ: hôm nay = lúc này, ngày khác = 12:00
export function txTimeISO(date, time, now = new Date()) {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(date || "") ? date : vnDay(now.toISOString());
  if (/^\d{1,2}:\d{2}$/.test(time || "")) return new Date(`${d}T${time.padStart(5, "0")}:00+07:00`).toISOString();
  return d === vnDay(now.toISOString()) ? now.toISOString() : new Date(`${d}T12:00:00+07:00`).toISOString();
}

// Dòng giao dịch sếp xác nhận trong hộp "Thêm giao dịch" → dòng bảng qws_bank_tx.
// Từ ảnh: mã chống trùng theo tài khoản + giờ + số tiền + nội dung (tải lại cùng ảnh không ghi 2 lần); nhập tay: mã riêng mỗi dòng
export function toBankTxRow(it, now = new Date()) {
  const amount = Math.abs(Math.round(Number(it.amount) || 0)) * (it.type === "in" ? 1 : -1);
  const sent_at = txTimeISO(it.date, it.time, now);
  const content = String(it.note || "").trim() || null;
  const msg_id = it.fromImage
    ? `img:${it.tail}:${sent_at.slice(0, 16)}:${amount}:${contentKey(content).replace(/ /g, "-")}`
    : `${it.stat ? "tk" : "tay"}:${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return {
    msg_id, bank: it.bank || "TCB", account_tail: it.tail, amount, balance: null, content, sent_at,
    sender_name: it.fromImage ? "Ảnh tải lên" : it.stat ? "Ghi tay (thống kê)" : "Nhập tay",
    cat: amount < 0 && it.cat ? it.cat : null, status: amount < 0 && it.cat ? "done" : "new",
  };
}
export const isManualTx = (t) => /^(img|tay|tk):/.test(t?.msg_id || "");
export const isStat = (t) => /^tk:/.test(t?.msg_id || ""); // 14/12: khoản chi sếp ghi tay chỉ để thống kê (không phải tiền qua ngân hàng)
export const isSnap = (t) => /^snap:/.test(t?.msg_id || "");
export const isZaloTx = (t) => !!t?.msg_id && !/^(img|tay|tk|snap):/.test(t.msg_id);
// 02/12: chốt số dư (ảnh / sửa tay) → 1 dòng "snap:" giữ LỊCH SỬ số dư (trước chỉ ghi đè số dư ban đầu, mất mốc cũ)
export const toSnapRow = (tail, balance, at, how = "ảnh", bank = "TCB") => ({ msg_id: `snap:${tail}:${at}`, bank, account_tail: tail, amount: null, balance: Math.round(balance), content: `Chốt số dư (${how})`, sent_at: at, sender_name: how === "ảnh" ? "Ảnh tải lên" : "Nhập tay", status: "done" });

// ---- đọc / ghi Supabase ----
// 02/12: đọc theo trang 1000 dòng (trước cắt cứng 1000 dòng → tháng cũ / nhiều giao dịch bị thiếu); trần 6000 dòng
const TX_COLS = "id,msg_id,bank,account_tail,amount,balance,content,sent_at,cat,note,status,fund_tx_id";
async function loadTxSince(since, max = 6000) {
  const out = [];
  for (let from = 0; from < max; from += 1000) {
    const { data, error } = await supabase.from("qws_bank_tx").select(TX_COLS).gte("sent_at", since).order("sent_at", { ascending: false }).order("id", { ascending: false }).range(from, from + 999);
    if (error) throw new Error(error.message);
    out.push(...(data || []));
    if (!data || data.length < 1000) break;
  }
  return out;
}
// Số ngày cần đọc để thấy đủ tháng đang xem (tối thiểu `min` ngày)
export const daysToCover = (month, min = 120, now = new Date()) => (month ? Math.max(min, Math.ceil((now - new Date(`${month}-01T00:00:00+07:00`)) / 86400_000) + 2) : min);
export async function loadBank(days = 120) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const [acc, txs, hb] = await Promise.all([
    supabase.from("qws_bank_accounts").select("tail,bank,name,kind,opening_balance,opening_at,sort,hidden"),
    loadTxSince(since),
    supabase.from("office_health").select("ok,updated_at,detail").eq("key", "zalo").maybeSingle(),
  ]);
  if (acc.error) throw new Error(acc.error.message);
  return { accounts: acc.data || [], txs, listener: hb.data || null, days };
}
// 03/12: bộ nhớ đệm DÙNG CHUNG cho mọi trang đọc ngân hàng (Quỹ, Chi phí, Thụ động, Tài sản, Đối soát) — trước mỗi trang/thẻ
// tự gọi loadBank (6 truy vấn trang 1000 dòng mỗi lần). Đã đọc đủ số ngày cần + còn mới (≤ 60 giây) → dùng lại; đang đọc dở → chờ chung.
// Mọi lần GHI (danh mục, tên, số dư, thêm/xoá giao dịch) xoá bộ nhớ đệm → lần đọc sau lấy số mới.
let bankCache = null; // { days, at, promise }
export function invalidateBankCache() { bankCache = null; }
// 16/12: bản chụp lần đọc ngân hàng gần nhất lưu trong máy (theo từng tài khoản đăng nhập) → mở trang Quỹ là vẽ số NGAY,
// đọc mới chạy ngầm rồi thay vào (trước: trang quay vòng chờ mạng 0,5–1,5 giây mới hiện số dư).
const SNAP = "qws_bank_snap_";
export function peekBankSnap(uid) {
  if (!uid) return null;
  try { const s = JSON.parse(localStorage.getItem(SNAP + uid) || "null"); return s && Array.isArray(s.accounts) && Array.isArray(s.txs) ? s : null; } catch { return null; }
}
export function saveBankSnap(uid, data) {
  if (!uid || !data) return;
  try { const raw = JSON.stringify(data); if (raw.length < 1_500_000) localStorage.setItem(SNAP + uid, raw); } catch { /* đầy bộ nhớ → bỏ qua */ }
}
function dropBankSnaps() { try { Object.keys(localStorage).filter((k) => k.startsWith(SNAP)).forEach((k) => localStorage.removeItem(k)); } catch { /* bỏ qua */ } }
// 03/12: đăng xuất / đổi tài khoản → quên số ngân hàng đang nhớ trong tab
try { supabase.auth.onAuthStateChange((ev) => { if (ev === "SIGNED_OUT") dropBankSnaps(); if (ev === "SIGNED_OUT" || ev === "SIGNED_IN") bankCache = null; }); } catch { /* kiểm thử không có auth */ }
export function loadBankCached(days = 120, { force = false, maxAge = 60_000, now = Date.now() } = {}) {
  if (!force && bankCache && bankCache.days >= days && now - bankCache.at < maxAge) return bankCache.promise;
  const want = Math.max(days, force && bankCache ? bankCache.days : 0); // tải lại tay: giữ đủ số ngày trang khác đang cần
  const entry = { days: want, at: now, promise: null };
  entry.promise = loadBank(want).catch((e) => { if (bankCache === entry) bankCache = null; throw e; });
  bankCache = entry;
  return entry.promise;
}
// 22/12: "Chọn nhiều" ở Cần anh gán → ghi 1 lệnh cho cả loạt (không gọi lần lượt từng dòng)
export async function setTxCatMany(ids, cat) {
  if (!ids.length) return;
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_tx").update({ cat: cat || null, status: "done", handled_at: new Date().toISOString() }).in("id", ids);
  invalidateBankCache();
  if (error) throw new Error(error.message);
}
export async function setTxCat(id, cat) {
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_tx").update({ cat: cat || null, status: "done", handled_at: new Date().toISOString() }).eq("id", id);
  invalidateBankCache(); // cả SAU khi ghi: trang khác đọc trong lúc đang ghi không giữ số cũ
  if (error) throw new Error(error.message);
}
// 15/12/2026: ghi chú ngắn cho khoản chi, gõ ngay trên dòng giao dịch (cột note, không đổi danh mục / trạng thái)
export async function setTxNote(id, note) {
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_tx").update({ note: String(note || "").trim().slice(0, 200) || null }).eq("id", id);
  invalidateBankCache();
  if (error) throw new Error(error.message);
}
export async function saveAccount(tail, patch) {
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_accounts").upsert({ tail, ...patch, updated_at: new Date().toISOString() }, { onConflict: "owner_id,tail" });
  invalidateBankCache();
  if (error) throw new Error(error.message);
}
// Ghi giao dịch thêm từ ảnh / nhập tay. Trùng mã (đã ghi từ cùng ảnh) thì bỏ qua → trả số dòng ghi mới
export async function addBankTx(rows) {
  if (!rows.length) return 0;
  invalidateBankCache();
  const uid = (await supabase.auth.getSession()).data?.session?.user?.id;
  if (!uid) throw new Error("Phiên đăng nhập hết hạn, tải lại trang");
  const { data, error } = await supabase.from("qws_bank_tx").upsert(rows.map((r) => ({ ...r, owner_id: uid })), { onConflict: "owner_id,msg_id", ignoreDuplicates: true }).select("id");
  invalidateBankCache();
  if (error) throw new Error(error.message);
  return (data || []).length;
}
export async function deleteBankTx(id) {
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_tx").delete().eq("id", id).or("msg_id.like.img:*,msg_id.like.tay:*,msg_id.like.tk:*,msg_id.like.snap:*");
  invalidateBankCache();
  if (error) throw new Error(error.message);
}
// Đổi tên / xoá danh mục chi → giao dịch ngân hàng đang gắn tên cũ đi theo (null = về chưa phân loại)
export async function renameBankCat(oldName, newName) {
  invalidateBankCache();
  const { error } = await supabase.from("qws_bank_tx").update({ cat: newName || null }).eq("cat", oldName);
  invalidateBankCache();
  if (error) throw new Error(error.message);
}

// Chốt số dư: ghi số dư ban đầu (mốc tính) + 1 dòng lịch sử snap:
// cur = tài khoản hiện tại {opening_balance, opening_at}: ảnh CŨ hơn mốc đang dùng chỉ ghi vào lịch sử (không đè số dư mới hơn);
// mốc cũ nhập trước khi có lịch sử được ghi bù thành dòng snap: → xoá mốc mới vẫn quay về được mốc cũ.
export async function saveBalanceSnapshot(tail, balance, at, how = "ảnh", extra = {}, cur = null) {
  const older = cur?.opening_at && new Date(at) < new Date(cur.opening_at);
  if (!older || Object.keys(extra).length) await saveAccount(tail, older ? extra : { opening_balance: Math.round(balance), opening_at: at, ...extra });
  const bk = extra.bank || cur?.bank || "TCB";
  const rows = [toSnapRow(tail, balance, at, how, bk)];
  if (cur?.opening_at && cur.opening_balance != null) rows.push(toSnapRow(tail, cur.opening_balance, new Date(cur.opening_at).toISOString(), "mốc cũ", bk));
  await addBankTx(rows); // trùng mã (mốc cũ đã có) → bỏ qua
}
// Xoá 1 mốc số dư: mốc mới nhất còn lại thành số dư ban đầu (trước chỉ xoá dòng snap: → số dư vẫn giữ số đã xoá)
export async function deleteSnapshot(t, allTxs) {
  await deleteBankTx(t.id);
  const prev = (allTxs || []).filter((x) => isSnap(x) && x.account_tail === t.account_tail && x.id !== t.id).sort((a, b) => new Date(b.sent_at) - new Date(a.sent_at))[0];
  if (prev) await saveAccount(t.account_tail, { opening_balance: prev.balance, opening_at: prev.sent_at });
  else await saveAccount(t.account_tail, { opening_balance: null, opening_at: null });
  return prev || null;
}

// 02/12: TỔNG CHI TIÊU 1 chỗ = chi từ quỹ (khối app) + tiền ra ngân hàng (TK chi tiêu, không có thì mọi TK thanh toán/quỹ nhóm của sếp).
// Bỏ: chuyển nội bộ giữa TK của sếp, giao dịch ngân hàng đã gắn với phiếu chi quỹ (fund_tx_id) → không đếm 2 lần.
export function combinedSpend(fundRows, bankTxs, { from, to, spendTail = null, internal = new Set(), ownTails = null } = {}) {
  const UN = "Chưa phân loại";
  const by = new Map();
  const add = (cat, k, v) => { const o = by.get(cat || UN) || { cat: cat || UN, fund: 0, bank: 0 }; o[k] += v; by.set(o.cat, o); };
  let fund = 0, bank = 0;
  for (const t of fundRows || []) if (t.date >= from && t.date <= to) { fund += t.amount; add(t.cat, "fund", t.amount); }
  for (const t of bankTxs || []) {
    if (!(t.amount < 0) || internal.has(t.id) || t.fund_tx_id) continue;
    if (spendTail ? t.account_tail !== spendTail : ownTails && !ownTails.has(t.account_tail)) continue;
    const d = vnDay(t.sent_at);
    if (d < from || d > to) continue;
    bank -= t.amount; add(t.cat, "bank", -t.amount);
  }
  return { fund, bank, total: fund + bank, byCat: [...by.values()].sort((a, b) => b.fund + b.bank - (a.fund + a.bank)) };
}

// 03/12: ĐỐI CHIẾU TK chi tiêu (CHỈ ĐỌC, không tự sửa gì). Quỹ phân bổ lợi nhuận là tiền khác loại → KHÔNG gộp vào đây.
// Mốc số dư THẬT = dòng có số dư (tin ngân hàng Zalo kèm số dư / chốt số dư từ ảnh, sửa tay) + số dư ban đầu.
// Giữa 2 mốc liên tiếp: app tính = mốc trước + các giao dịch đã ghi không kèm số dư (ảnh / nhập tay) + số tiền của chính mốc sau (nếu là tin Zalo).
// Lệch = số dư thật − app tính → dương: có tiền VÀO chưa ghi; âm: có tiền RA chưa ghi (hoặc ghi trùng).
export function spendRecon(account, txs, tail, since = null) {
  if (!tail) return { status: "noTail" };
  const t0 = (iso) => new Date(iso).getTime();
  const mine = (txs || []).filter((t) => t.account_tail === tail && t.sent_at);
  const pts = mine.filter((t) => t.balance != null).map((t) => ({ at: t.sent_at, balance: Number(t.balance), amount: isSnap(t) ? 0 : Number(t.amount) || 0, id: t.id, source: isSnap(t) ? t.content || "Chốt số dư" : "Tin ngân hàng (Zalo)" }));
  // 03/12: since = mốc xa nhất đã tải giao dịch. Số dư ban đầu CŨ HƠN mốc đó → giữa đó thiếu giao dịch, so sẽ ra "lệch" sai → bỏ mốc này
  const openOk = !since || t0(account?.opening_at) >= t0(since);
  if (openOk && account?.opening_at && account.opening_balance != null && !pts.some((p) => Math.abs(t0(p.at) - t0(account.opening_at)) < 1000)) {
    pts.push({ at: new Date(account.opening_at).toISOString(), balance: Number(account.opening_balance), amount: 0, id: "_open", source: "Số dư ban đầu" });
  }
  if (!pts.length) return { status: "noReal" };
  pts.sort((a, b) => t0(a.at) - t0(b.at) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  const flows = mine.filter((t) => t.balance == null && t.amount);
  const sumIn = (from, to) => flows.reduce((s, t) => { const x = t0(t.sent_at); return x > from && (to == null || x <= to) ? s + Number(t.amount) : s; }, 0);
  const gaps = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const expected = a.balance + sumIn(t0(a.at), t0(b.at)) + b.amount;
    gaps.push({ at: b.at, fromAt: a.at, expected, real: b.balance, gap: b.balance - expected, source: b.source });
  }
  const last = pts[pts.length - 1];
  const after = flows.filter((t) => t0(t.sent_at) > t0(last.at));
  const lastGap = gaps[gaps.length - 1] || null;
  return {
    status: "ok",
    real: { balance: last.balance, at: last.at, source: last.source },
    app: lastGap ? { balance: lastGap.expected, at: last.at, fromAt: lastGap.fromAt } : null, // app tính tới lúc có số dư thật mới nhất
    gap: lastGap ? lastGap.gap : null,
    now: { balance: last.balance + sumIn(t0(last.at), null), at: after.length ? after.map((t) => t.sent_at).sort().pop() : last.at, extra: after.length },
    gaps: gaps.filter((g) => Math.abs(g.gap) >= 1).slice(-5).reverse(), // 5 lần lệch gần nhất (mới → cũ)
    points: pts.length,
  };
}

// 11/12/2026: sếp chốt mọi quỹ / tiết kiệm / ngân hàng / MoMo đều SỬA + XOÁ được (trước chỉ ẩn MoMo). Xoá = xoá tài khoản + toàn bộ giao dịch của nó.
export async function deleteAccount(tail) {
  invalidateBankCache();
  const a = await supabase.from("qws_bank_tx").delete().eq("account_tail", tail);
  if (a.error) { invalidateBankCache(); throw new Error(a.error.message); }
  const b = await supabase.from("qws_bank_accounts").delete().eq("tail", tail);
  invalidateBankCache();
  if (b.error) throw new Error(b.error.message);
}
// Dọn dữ liệu quỹ cũ (sếp duyệt "sao lưu rồi xoá hết" 11/12): xoá mọi tài khoản + giao dịch TRỪ tài khoản tổng TPBank
export async function clearBankExcept(keepTail) {
  invalidateBankCache();
  const a = await supabase.from("qws_bank_tx").delete().neq("account_tail", keepTail);
  const a2 = a.error ? a : await supabase.from("qws_bank_tx").delete().is("account_tail", null);
  if (a2.error) { invalidateBankCache(); throw new Error(a2.error.message); }
  const b = await supabase.from("qws_bank_accounts").delete().neq("tail", keepTail);
  invalidateBankCache();
  if (b.error) throw new Error(b.error.message);
}
// Loại quỹ theo mã cột bank (cột kind chỉ nhận main/group/member nên loại tự đặt nằm ở bank): ngân hàng / tiết kiệm / MoMo / quỹ
export const FUND_TYPES = [["bank", "Ngân hàng"], ["save", "Tiết kiệm"], ["momo", "MoMo"], ["fund", "Quỹ"]];
const TYPE_CODE = { save: "SAVE", momo: MOMO, fund: "FUND" };
const TYPE_PREFIX = { bank: "nh", save: "tk", momo: "mm", fund: "q" };
export const typeOf = (a) => { const b = String(a?.bank || "").toUpperCase(); return b === "SAVE" ? "save" : b === MOMO ? "momo" : b === "FUND" ? "fund" : a?.kind === "member" ? "save" : "bank"; };
export const typeCode = (type, bankName) => TYPE_CODE[type] || String(bankName || "BANK").trim().toUpperCase().slice(0, 12) || "BANK";
export function nextTail(accounts, type) {
  const used = new Set((accounts || []).map((a) => a.tail));
  const p = TYPE_PREFIX[type] || "q";
  let i = 1;
  while (used.has(`${p}${i}`)) i++;
  return `${p}${i}`;
}
