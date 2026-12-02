// 01/12/2026: Quỹ ngân hàng — mỗi tài khoản / quỹ nhóm Techcombank là 1 quỹ, số dư lấy từ tin báo biến động số dư.
// Dữ liệu: qws_bank_tx (bộ nghe Zalo trên máy bàn ghi) + qws_bank_accounts (tên, loại, số dư ban đầu). Chỉ chủ tài khoản đọc được (RLS).
// Không đụng blob dữ liệu app (funds/fundTx) → không lẫn với các quỹ phân bổ lợi nhuận, không lo ghi đè giữa các máy.
import { supabase } from "./supabase.js";

export const KIND_LABEL = { main: "Tài khoản thanh toán", group: "Quỹ nhóm (sếp quản lý)", member: "Quỹ nhóm (thành viên)" };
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
  for (const a of accounts || []) if (!a.hidden) map.set(a.tail, { ...a, txs: [] });
  for (const t of txs || []) {
    if (!t.account_tail) continue;
    if (!map.has(t.account_tail)) map.set(t.account_tail, { tail: t.account_tail, name: `Tài khoản ••${t.account_tail}`, kind: "main", sort: 99, unknown: true, txs: [] });
    map.get(t.account_tail).txs.push(t);
  }
  return [...map.values()].map((a) => {
    const sorted = a.txs.slice().sort((x, y) => new Date(y.sent_at) - new Date(x.sent_at));
    const withBal = sorted.find((t) => t.balance != null);
    const useTx = withBal && (!a.opening_at || new Date(withBal.sent_at) >= new Date(a.opening_at));
    const inMonth = sorted.filter((t) => t.amount && vnMonth(t.sent_at) === month);
    return {
      ...a,
      balance: useTx ? withBal.balance : a.opening_balance ?? withBal?.balance ?? null,
      balanceAt: useTx ? withBal.sent_at : a.opening_at || withBal?.sent_at || null,
      last: sorted[0] || null,
      monthIn: inMonth.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0),
      monthOut: inMonth.filter((t) => t.amount < 0).reduce((s, t) => s - t.amount, 0),
      monthInternal: inMonth.filter((t) => internal.has(t.id)).length,
      count: sorted.length,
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
export function suggestCat(t, txs) {
  if (t.cat || t.amount >= 0) return null;
  const k = contentKey(t.content);
  if (!k) return null;
  const hit = (txs || []).find((x) => x.id !== t.id && x.cat && x.amount < 0 && contentKey(x.content) === k);
  return hit ? hit.cat : null;
}

// ---- đọc / ghi Supabase ----
export async function loadBank(days = 120) {
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const [acc, tx, hb] = await Promise.all([
    supabase.from("qws_bank_accounts").select("tail,bank,name,kind,opening_balance,opening_at,sort,hidden"),
    supabase.from("qws_bank_tx").select("id,account_tail,amount,balance,content,sent_at,cat,note,status").gte("sent_at", since).order("sent_at", { ascending: false }).limit(1000),
    supabase.from("office_health").select("ok,updated_at,detail").eq("key", "zalo").maybeSingle(),
  ]);
  if (acc.error) throw new Error(acc.error.message);
  if (tx.error) throw new Error(tx.error.message);
  return { accounts: acc.data || [], txs: tx.data || [], listener: hb.data || null };
}
export async function setTxCat(id, cat) {
  const { error } = await supabase.from("qws_bank_tx").update({ cat: cat || null, status: "done", handled_at: new Date().toISOString() }).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function saveAccount(tail, patch) {
  const { error } = await supabase.from("qws_bank_accounts").upsert({ tail, ...patch, updated_at: new Date().toISOString() }, { onConflict: "owner_id,tail" });
  if (error) throw new Error(error.message);
}
// Đổi tên / xoá danh mục chi → giao dịch ngân hàng đang gắn tên cũ đi theo (null = về chưa phân loại)
export async function renameBankCat(oldName, newName) {
  const { error } = await supabase.from("qws_bank_tx").update({ cat: newName || null }).eq("cat", oldName);
  if (error) throw new Error(error.message);
}
