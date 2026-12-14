// 11/12/2026: Webhook SePay → dòng bảng qws_bank_tx (cùng chỗ tin báo Techcombank qua Zalo).
// 11/12 sếp chốt chỉ TPBank ••8888. 14/12 sếp ĐỔI: nối nhiều tài khoản (TPBank ••8888, BIDV, MB, Vietinbank, TPBank khác…) — tài khoản nào
// sếp gắn vào webhook SePay thì nhận hết, mỗi tài khoản 1 "đuôi" = 4 số cuối số tài khoản. ••8888 của TPBank giữ nguyên như cũ.
export const ONLY = { bank: "TPB", tail: "8888" };
// Phần thuần (không gọi mạng) để test được: kiểm khoá, đổi payload SePay → dòng bảng.

// SePay "API Key" gửi header: Authorization: Apikey <khoá>
export function keyOk(header, key) {
  if (!key) return false;
  const m = /^\s*apikey\s+(.+?)\s*$/i.exec(String(header || ""));
  if (!m) return false;
  const a = m[1], b = String(key);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const BANK = { tpbank: "TPB", bidv: "BIDV", techcombank: "TCB", vietcombank: "VCB", mbbank: "MB", acb: "ACB", vpbank: "VPB", vietinbank: "CTG" };
export const bankCode = (g) => BANK[String(g || "").toLowerCase().replace(/[^a-z]/g, "")] || String(g || "SEPAY").toUpperCase().slice(0, 12);
export const tailOf = (acc) => { const d = String(acc || "").replace(/\D/g, ""); return d.length >= 4 ? d.slice(-4) : null; };
const mask = (acc) => (acc ? `••${tailOf(acc) || ""}` : acc);

// "2026-12-11 15:20:05" (giờ VN) → ISO có múi giờ
export function vnIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || ""));
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}+07:00`;
}

// Payload SePay → { row, account } hoặc { error }
export function toRow(p, owner) {
  if (!p || typeof p !== "object") return { error: "payload rỗng" };
  if (p.id == null) return { error: "thiếu id" };
  const tail = tailOf(p.accountNumber);
  if (!tail) return { error: "thiếu số tài khoản" };
  const amt = Math.round(Number(p.transferAmount));
  if (!Number.isFinite(amt) || amt <= 0) return { error: "số tiền không hợp lệ" };
  const type = String(p.transferType || "").toLowerCase();
  if (type !== "in" && type !== "out") return { error: "transferType lạ" };
  const sent = vnIso(p.transactionDate);
  if (!sent) return { error: "ngày giờ lạ" };
  const bank = bankCode(p.gateway);
  // 12/12: TPBank qua SePay có thể báo số TK gốc ở accountNumber và số đẹp/tài khoản phụ ở subAccount → ••8888 khớp ở 1 trong 2.
  // Tài khoản khác: đuôi lấy từ accountNumber (subAccount của BIDV/MB thường là mã ảo theo từng đơn — không dùng làm khoá).
  const sub = tailOf(p.subAccount);
  const key = bank === ONLY.bank && (tail === ONLY.tail || sub === ONLY.tail) ? ONLY.tail : tail;
  const acc = Number(p.accumulated);
  const row = {
    owner_id: owner,
    msg_id: `sepay:${p.id}`,
    bank,
    account_tail: key,
    amount: type === "in" ? amt : -amt,
    balance: Number.isFinite(acc) && acc > 0 ? Math.round(acc) : null, // SePay để 0 khi ngân hàng không báo số dư
    content: String(p.content || p.description || "").slice(0, 500) || null,
    sender_name: null,
    sent_at: sent,
    raw: { ...p, accountNumber: mask(p.accountNumber), subAccount: p.subAccount ? mask(p.subAccount) : p.subAccount, src: "sepay" },
  };
  const account = { owner_id: owner, tail: key, bank, name: `${p.gateway || bank} ••${key}`, kind: "main" };
  return { row, account };
}
