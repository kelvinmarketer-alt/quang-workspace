// BẢN GỘP TỰ SINH từ supabase/functions/qws-sepay (scripts/bundle-functions.sh) — đừng sửa tay

// supabase/functions/qws-sepay/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/qws-sepay/logic.js
var ONLY = { bank: "TPB", tail: "8888" };
function keyOk(header, key) {
  if (!key) return false;
  const m = /^\s*apikey\s+(.+?)\s*$/i.exec(String(header || ""));
  if (!m) return false;
  const a = m[1], b = String(key);
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
var BANK = { tpbank: "TPB", bidv: "BIDV", techcombank: "TCB", vietcombank: "VCB", mbbank: "MB", acb: "ACB", vpbank: "VPB", vietinbank: "CTG" };
var bankCode = (g) => BANK[String(g || "").toLowerCase().replace(/[^a-z]/g, "")] || String(g || "SEPAY").toUpperCase().slice(0, 12);
var tailOf = (acc) => {
  const d = String(acc || "").replace(/\D/g, "");
  return d.length >= 4 ? d.slice(-4) : null;
};
var mask = (acc) => acc ? `\u2022\u2022${tailOf(acc) || ""}` : acc;
function vnIso(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(String(s || ""));
  if (!m) return null;
  return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6] || "00"}+07:00`;
}
function toRow(p, owner2) {
  if (!p || typeof p !== "object") return { error: "payload r\u1ED7ng" };
  if (p.id == null) return { error: "thi\u1EBFu id" };
  const tail = tailOf(p.accountNumber);
  if (!tail) return { error: "thi\u1EBFu s\u1ED1 t\xE0i kho\u1EA3n" };
  const amt = Math.round(Number(p.transferAmount));
  if (!Number.isFinite(amt) || amt <= 0) return { error: "s\u1ED1 ti\u1EC1n kh\xF4ng h\u1EE3p l\u1EC7" };
  const type = String(p.transferType || "").toLowerCase();
  if (type !== "in" && type !== "out") return { error: "transferType l\u1EA1" };
  const sent = vnIso(p.transactionDate);
  if (!sent) return { error: "ng\xE0y gi\u1EDD l\u1EA1" };
  const bank = bankCode(p.gateway);
  const sub = tailOf(p.subAccount);
  const key = bank === ONLY.bank && (tail === ONLY.tail || sub === ONLY.tail) ? ONLY.tail : tail;
  const acc = Number(p.accumulated);
  const row = {
    owner_id: owner2,
    msg_id: `sepay:${p.id}`,
    bank,
    account_tail: key,
    amount: type === "in" ? amt : -amt,
    balance: Number.isFinite(acc) && acc > 0 ? Math.round(acc) : null,
    // SePay để 0 khi ngân hàng không báo số dư
    content: String(p.content || p.description || "").slice(0, 500) || null,
    sender_name: null,
    sent_at: sent,
    raw: { ...p, accountNumber: mask(p.accountNumber), subAccount: p.subAccount ? mask(p.subAccount) : p.subAccount, src: "sepay" }
  };
  const account = { owner_id: owner2, tail: key, bank, name: `${p.gateway || bank} \u2022\u2022${key}`, kind: "main" };
  return { row, account };
}

// supabase/functions/qws-sepay/index.ts
var supa = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
var cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, x-client-info, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS" };
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, "content-type": "application/json" } });
var ownerCache = Deno.env.get("QWS_OWNER_ID") || null;
async function owner() {
  if (ownerCache) return ownerCache;
  const { data, error } = await supa.from("qws_bank_accounts").select("owner_id").limit(200);
  if (error) throw new Error(error.message);
  const ids = [...new Set((data || []).map((r) => r.owner_id))];
  if (ids.length === 1) return ownerCache = ids[0];
  const email = (Deno.env.get("OWNER_EMAIL") || "").toLowerCase();
  if (ids.length === 0 && email) {
    const { data: us } = await supa.auth.admin.listUsers({ page: 1, perPage: 200 });
    const id = us?.users?.find((u) => (u.email || "").toLowerCase() === email)?.id;
    if (id) return ownerCache = id;
  }
  throw new Error("kh\xF4ng x\xE1c \u0111\u1ECBnh \u0111\u01B0\u1EE3c ch\u1EE7 t\xE0i kho\u1EA3n \u2014 \u0111\u1EB7t secret QWS_OWNER_ID");
}
var keyCache = null;
async function hookKey() {
  const env = Deno.env.get("SEPAY_QWS_KEY");
  if (env) return env;
  if (keyCache && Date.now() - keyCache.at < 6e4) return keyCache.v;
  const { data } = await supa.from("qws_ads_kv").select("v").eq("k", "sepay_qws_key").maybeSingle();
  keyCache = { v: data?.v || "", at: Date.now() };
  return keyCache.v;
}
async function ownerKey(req) {
  const token = (req.headers.get("authorization") || "").replace(/^bearer\s+/i, "");
  const { data: u } = await supa.auth.getUser(token);
  if (!u?.user) return json({ error: "Ch\u01B0a \u0111\u0103ng nh\u1EADp" }, 401);
  if (u.user.id !== await owner()) return json({ error: "Ch\u1EC9 ch\u1EE7 workspace l\u1EA5y \u0111\u01B0\u1EE3c kho\xE1 SePay" }, 403);
  const body = await req.json().catch(() => ({}));
  if (body?.mode !== "key") return json({ error: "mode l\u1EA1" }, 400);
  let key = await hookKey();
  if (!Deno.env.get("SEPAY_QWS_KEY") && (!key || body.rotate)) {
    key = crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
    const { error } = await supa.from("qws_ads_kv").upsert({ k: "sepay_qws_key", v: key, updated_at: (/* @__PURE__ */ new Date()).toISOString() });
    if (error) return json({ error: error.message }, 500);
    keyCache = { v: key, at: Date.now() };
  }
  return json({ key, url: `${Deno.env.get("SUPABASE_URL")}/functions/v1/qws-sepay` });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ success: false, error: "ch\u1EC9 nh\u1EADn POST" }, 405);
  if (/^\s*bearer\s/i.test(req.headers.get("authorization") || "")) {
    try {
      return await ownerKey(req);
    } catch (e) {
      console.error("qws-sepay key", e.message);
      return json({ error: "m\xE1y ch\u1EE7 l\u1ED7i" }, 500);
    }
  }
  if (!keyOk(req.headers.get("authorization"), await hookKey())) return json({ success: false, error: "sai kho\xE1" }, 401);
  let p;
  try {
    p = await req.json();
  } catch {
    return json({ success: false, error: "kh\xF4ng \u0111\u1ECDc \u0111\u01B0\u1EE3c JSON" }, 400);
  }
  try {
    const { row, account, error, skip } = toRow(p, await owner());
    if (error) {
      console.log("qws-sepay payload l\u1ED7i:", error);
      return json({ success: false, error }, 400);
    }
    if (skip) {
      console.log("qws-sepay b\u1ECF qua:", skip, "gateway=", p?.gateway);
      return json({ success: true, skipped: skip });
    }
    const { data: same } = await supa.from("qws_bank_accounts").select("bank").eq("owner_id", account.owner_id).eq("tail", account.tail).maybeSingle();
    if (same && same.bank && same.bank !== row.bank) {
      const t2 = `${String(row.bank).replace(/[^A-Za-z0-9]/g, "").slice(0, 6)}${account.tail}`;
      row.account_tail = t2;
      account.tail = t2;
      account.name = `${row.bank} \u2022\u2022${t2}`;
    }
    await supa.from("qws_bank_accounts").upsert(account, { onConflict: "owner_id,tail", ignoreDuplicates: true });
    const { error: e } = await supa.from("qws_bank_tx").upsert(row, { onConflict: "owner_id,msg_id", ignoreDuplicates: true });
    if (e) throw new Error(e.message);
    console.log("qws-sepay ghi:", row.msg_id, row.amount);
    return json({ success: true });
  } catch (e) {
    console.error("qws-sepay", e.message);
    return json({ success: false, error: "m\xE1y ch\u1EE7 l\u1ED7i" }, 500);
  }
});
