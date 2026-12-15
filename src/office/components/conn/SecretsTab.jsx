import { useEffect, useState } from "react";
import { Plus, Trash2, Pencil, Save, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { ACCESS } from "../../lib/data.jsx";
import { timeAgo } from "../../lib/meta.js";
import { useBrandList } from "../../lib/brands.js";
import { useLoad, must } from "../../lib/useLoad.js";
import { ask, toast } from "../dialog.jsx";
import { LoadErr, Switch, chk, input } from "./shared.jsx";

// ---------- TÀI KHOẢN & KHOÁ: sếp nhập trên web → mỗi máy văn phòng tự ghi vào runner/.env của máy đó (không phải mở file trên máy) ----------
export const SECRET_HINT = {
  OPENAI_API_KEY: "OpenAI — tạo ảnh AI, chuyển tin thoại thành chữ (platform.openai.com → API keys)",
  GOOGLE_TTS_API_KEY: "Google — giọng đọc AI tiếng Việt",
  ELEVENLABS_API_KEY: "ElevenLabs — giọng đọc cao cấp", ELEVENLABS_VOICE_ID: "ElevenLabs — mã giọng mặc định",
  FABI_EMAIL: "FABI / iPOS Phi Trường — email tài khoản xem", FABI_PASSWORD: "FABI / iPOS Phi Trường — mật khẩu",
  GRAB_MERCHANT_EMAIL: "Grab Merchant — email / tên đăng nhập tài khoản xem đơn (mọi thương hiệu)", GRAB_MERCHANT_PASSWORD: "Grab Merchant — mật khẩu",
  SHOPEEFOOD_PARTNER_EMAIL: "ShopeeFood Partner — email / SĐT đăng nhập xem đơn (mọi thương hiệu)", SHOPEEFOOD_PARTNER_PASSWORD: "ShopeeFood Partner — mật khẩu",
  TUANTU_FTP_USER: "Web NSTT (nongsantuantuhanoi) — tài khoản FTP", TUANTU_FTP_PASS: "Web NSTT — mật khẩu FTP",
  DIVI_FTP_HOST: "Web Divi Travel (divitravel.com) — máy chủ FTP AZDIGI", DIVI_FTP_USER: "Web Divi Travel — tài khoản FTP", DIVI_FTP_PORT: "Web Divi Travel — cổng FTP (FTPS)", DIVI_FTP_PASSWORD: "Web Divi Travel — mật khẩu FTP",
  GMAIL_OAUTH: "Gmail thư nháp — tự điền khi kết nối Gmail (máy Windows chạy gmail-login), không cần nhập tay",
};
// Chỉ khoá API / token dài mới hiện 4 ký tự cuối để đối chiếu; mật khẩu và khoá lạ thì không (danh sách trắng: tên lạ coi như mật khẩu)
export const showTail = (k) => /(_API_KEY|_TOKEN)$/.test(k);
export const hintOf = (k) => SECRET_HINT[k] || (/^APP_[A-Z0-9_]+_PASSWORD$/.test(k) ? `Mật khẩu tài khoản xem app ${k.slice(4, -9)} (nhập ở tab App riêng)` : "") || (/^SAPO_(\d)_/.test(k) ? `Sapo FnB — cơ sở ${k.match(/^SAPO_(\d)_/)[1]}` : /^SAPO_/.test(k) ? "Sapo FnB" : "");
// Mỗi phần mềm 1 thẻ, mỗi ô 1 tên dễ hiểu. Tên biến kỹ thuật chỉ còn ở "Khoá khác". secret = ô che ký tự.
export const SERVICES = [
  ["FABI / iPOS", "Doanh thu Nhậu Phi Trường", [["FABI_EMAIL", "Email đăng nhập"], ["FABI_PASSWORD", "Mật khẩu", true]]],
  ["Grab Merchant", "Đơn giao hàng, chỉ xem", [["GRAB_MERCHANT_EMAIL", "Email hoặc tên đăng nhập"], ["GRAB_MERCHANT_PASSWORD", "Mật khẩu", true]]],
  ["ShopeeFood Partner", "Đơn giao hàng, chỉ xem", [["SHOPEEFOOD_PARTNER_EMAIL", "Email hoặc số điện thoại đăng nhập"], ["SHOPEEFOOD_PARTNER_PASSWORD", "Mật khẩu", true]]],
  ["Ảnh và giọng đọc AI", "Tạo ảnh, đọc lời, chuyển tin thoại thành chữ", [["OPENAI_API_KEY", "Khoá OpenAI", true], ["GOOGLE_TTS_API_KEY", "Khoá giọng đọc Google", true], ["ELEVENLABS_API_KEY", "Khoá ElevenLabs", true], ["ELEVENLABS_VOICE_ID", "Mã giọng ElevenLabs"]]],
  ["Web Nông sản Tuấn Tú", "Đưa file lên web", [["TUANTU_FTP_USER", "Tài khoản FTP"], ["TUANTU_FTP_PASS", "Mật khẩu FTP", true]]],
  ["Web Divi Travel", "Đưa file lên web", [["DIVI_FTP_HOST", "Máy chủ FTP"], ["DIVI_FTP_PORT", "Cổng FTP"], ["DIVI_FTP_USER", "Tài khoản FTP"], ["DIVI_FTP_PASSWORD", "Mật khẩu FTP", true]]],
];
export const SAPO_FIELDS = [["NAME", "Tên cơ sở"], ["URL", "Địa chỉ trang Sapo"], ["EMAIL", "Email đăng nhập"], ["PASSWORD", "Mật khẩu", true]];
export function SecretsTab() {
  const [val, setVal] = useState({}), [newKey, setNewKey] = useState(""), [msg, setMsg] = useState("");
  const [drafts, setDrafts] = useState([]), [busy, setBusy] = useState(""), [focusKey, setFocusKey] = useState(""); // drafts = dòng vừa thêm chưa lưu — giữ riêng, load() không ghi đè
  const { data, error: loadErr, reload: load } = useLoad(async () => {
    const [sec, h, st] = await Promise.all([supabase.rpc("office_secret_tails"), supabase.from("office_health").select("key,detail").like("key", "runner:%"), supabase.from("office_settings").select("prefs").maybeSingle()]);
    const rows = must(sec).filter((r) => r.src === "secret");
    const m = {};
    for (const r of must(h)) for (const k of r.detail?.env_keys || []) (m[k] ||= []).push(r.key.slice(7));
    return { removed: st.data?.prefs?.secrets_removed || [], saved: Object.fromEntries(rows.map((r) => [r.id, r.updated_at])), tail: Object.fromEntries(rows.filter((r) => showTail(r.id)).map((r) => [r.id, r.tail])), hosts: m };
  });
  const saved = data?.saved ?? null, tail = data?.tail || {}, removed = new Set(data?.removed || []);
  const hosts = Object.fromEntries(Object.entries(data?.hosts || {}).filter(([k]) => !removed.has(k))); // khoá đã xoá: máy gỡ khỏi .env trong ~2 phút, trong lúc chờ không hiện nữa
  const known = [...new Set([...Object.keys(SECRET_HINT), ...Object.keys(hosts), ...Object.keys(saved || {})])].filter((k) => !/^(OFFICE_|PANCAKE_PAGES|OPENAI_IMAGE_MODEL)/.test(k) && (!removed.has(k) || k in (saved || {})));
  const keys = known.filter((k) => !drafts.includes(k)).sort();
  useEffect(() => { // dòng mới thêm: cuộn tới + đặt con trỏ vào ô nhập
    if (!focusKey) return;
    const el = document.getElementById(`sec-${focusKey}`);
    if (el) { el.scrollIntoView({ block: "center", behavior: "smooth" }); el.focus({ preventScroll: true }); }
    setFocusKey("");
  }, [focusKey]);
  // Danh sách khoá đã xoá (office_settings.prefs.secrets_removed) — máy chạy đọc để gỡ khỏi runner/.env
  const setRemoved = async (fn) => {
    const { data: st, error } = await supabase.from("office_settings").select("prefs").maybeSingle();
    if (error) return error;
    const prefs = st?.prefs || {}, next = fn(new Set(prefs.secrets_removed || []));
    return (await supabase.from("office_settings").upsert({ owner_id: ACCESS.ownerId, prefs: { ...prefs, secrets_removed: [...next] }, updated_at: new Date().toISOString() })).error;
  };
  // Xoá tài khoản / khoá (sếp 23/11/2026): xoá trên web + các máy tự gỡ khỏi .env trong ~2 phút
  const del = async (ks, label) => {
    if (busy || !(await ask(`Xoá ${label}? Các máy văn phòng sẽ gỡ khỏi máy trong khoảng 2 phút, nhân viên AI không dùng được nữa.`, { danger: true, ok: "Xoá" }))) return;
    setBusy(`del:${ks[0]}`);
    const e1 = (await supabase.from("office_secrets").delete().in("key", ks)).error;
    const e2 = e1 || (await setRemoved((r) => { ks.forEach((k) => r.add(k)); return r; }));
    setBusy("");
    if (e2) return toast(`Không xoá được: ${e2.message}`, "err");
    setDrafts((d) => d.filter((x) => !ks.includes(x))); setMsg(`Đã xoá ${label}. Các máy văn phòng tự gỡ trong khoảng 2 phút.`); toast("Đã xoá"); load();
  };
  const save = async (k) => {
    const v = (val[k] || "").trim(); if (!v || busy) return;
    setBusy(k);
    const { error } = await supabase.from("office_secrets").upsert({ owner_id: ACCESS.ownerId, key: k, value: v, updated_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
    setBusy("");
    if (error) { setMsg(`Lỗi: không lưu được, ${error.message}`); return toast(`Không lưu được: ${error.message}`, "err"); } // giữ nguyên giá trị đã gõ để bấm Lưu lại
    if (removed.has(k)) await setRemoved((r) => { r.delete(k); return r; }); // nhập lại khoá đã xoá → bỏ khỏi danh sách xoá
    setMsg("Đã lưu. Các máy văn phòng tự cập nhật trong khoảng 2 phút."); toast("Đã lưu");
    setVal((p) => ({ ...p, [k]: "" })); setDrafts((d) => d.filter((x) => x !== k)); // chỉ bỏ đúng dòng vừa lưu, các dòng nháp khác giữ nguyên
    load();
  };
  const add = () => {
    const k = newKey.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!/^[A-Z][A-Z0-9_]{1,60}$/.test(k)) { setMsg("Tên khoá chỉ gồm chữ IN HOA, số, dấu _"); return toast("Tên khoá chỉ gồm chữ IN HOA, số, dấu _ (vd SAPO_3_USER)", "err"); }
    setNewKey(""); setFocusKey(k);
    if (known.includes(k) && !drafts.includes(k)) return toast(`${k} đã có trong danh sách — nhập giá trị ở dòng đó`);
    if (!drafts.includes(k)) setDrafts((d) => [...d, k]);
    toast(`Đã thêm dòng ${k} — nhập giá trị rồi bấm Lưu`);
  };
  const row = (k, isDraft, label, secret = true) => (
    <div key={k} className={`flex flex-wrap items-center gap-2 px-4 py-2.5 ${isDraft ? "bg-amber-50/60" : ""}`}>
      <div className="min-w-0 flex-1 basis-60">
        <div className="flex flex-wrap items-center gap-2"><span className={label ? "text-sm font-medium text-slate-800" : "break-all font-mono text-[13px] font-bold text-slate-800"}>{label || k}</span>
          {k in saved ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">✓ Đã lưu{tail[k] ? ` ••••${tail[k]}` : ""}</span>
            : isDraft ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800">mới thêm · chưa lưu</span>
            : hosts[k] ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">có trong máy</span>
            : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">chưa có</span>}</div>
        <div className="text-xs text-slate-500">{!label && `${hintOf(k) || "Khoá khác"}, `}{hosts[k] ? `đang có trên ${hosts[k].length} máy` : "chưa có trên máy nào"}{saved[k] ? `, nhập trên web ${timeAgo(saved[k])}` : ""}</div>
      </div>
      <input id={`sec-${k}`} type={secret ? "password" : "text"} autoComplete={secret ? "new-password" : "off"} aria-label={label || k} value={val[k] || ""} onChange={(e) => setVal((p) => ({ ...p, [k]: e.target.value }))} onKeyDown={(e) => e.key === "Enter" && save(k)} placeholder={saved[k] || hosts[k] ? "Nhập giá trị mới để thay" : "Nhập giá trị"} className={`${input} min-w-0 max-w-xs flex-1 basis-40 py-1.5`} />
      <button disabled={!(val[k] || "").trim() || !!busy} onClick={() => save(k)} className="rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-30">{busy === k ? "Đang lưu…" : "Lưu"}</button>
      {!isDraft && (k in saved || hosts[k]) && <button disabled={!!busy} onClick={() => del([k], label ? `"${label}"` : k)} title="Xoá" aria-label={`Xoá ${label || k}`} className="min-h-[44px] min-w-[44px] rounded-xl p-2.5 text-slate-400 md:min-h-[36px] md:min-w-[36px] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={15} /></button>}
      {isDraft && !label && <button onClick={() => { setDrafts((d) => d.filter((x) => x !== k)); setVal((p) => ({ ...p, [k]: "" })); }} className="rounded-xl px-2.5 py-2.5 text-xs font-bold text-slate-400 ring-1 ring-slate-200" title="Bỏ dòng chưa lưu">Bỏ</button>}
    </div>
  );
  if (!saved) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <div className="text-sm text-slate-400">Đang tải…</div>;
  const named = new Set(SERVICES.flatMap((x) => x[2].map((f) => f[0])));
  const sapoNos = [...new Set([...keys, ...drafts].map((k) => k.match(/^SAPO_(\d+)_/)?.[1]).filter(Boolean))].sort((a, b) => +a - +b);
  const appKeys = keys.filter((k) => /^APP_[A-Z0-9_]+_PASSWORD$/.test(k));
  const others = keys.filter((k) => !named.has(k) && !/^SAPO_\d+_/.test(k) && !appKeys.includes(k));
  // Nút xoá cả thẻ (mọi ô của 1 phần mềm)
  const cardDel = (ks, name) => <button disabled={!!busy} onClick={() => del(ks, `toàn bộ tài khoản ${name}`)} className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-400 md:min-h-[36px] hover:bg-rose-50 hover:text-rose-600 disabled:opacity-30"><Trash2 size={14} />{busy === `del:${ks[0]}` ? "Đang xoá…" : "Xoá thẻ"}</button>;
  // Không bắt đặt tên biến: cơ sở mới tự nhận số kế tiếp
  const addSapo = () => { const n = Math.max(0, ...sapoNos.map(Number)) + 1; setDrafts((d) => [...d, ...SAPO_FIELDS.map(([f]) => `SAPO_${n}_${f}`)]); setFocusKey(`SAPO_${n}_NAME`); };
  return (
    <div className="space-y-3">
      {loadErr && <LoadErr error={loadErr} retry={load} stale />}
      <p className="text-[13px] text-slate-500">Nhập tài khoản của phần mềm tại đây, các máy văn phòng tự cập nhật trong khoảng 2 phút. Vì bảo mật, ô nhập để trống sau khi lưu. Muốn đổi thì nhập giá trị mới.</p>
      {msg && <div className={`rounded-xl px-3 py-2 text-xs font-semibold ${msg.startsWith("Lỗi") || msg.startsWith("Tên") ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg}</div>}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        {sapoNos.map((n) => (
          <section key={n} className="card divide-y divide-slate-100" aria-label={`Sapo FnB, cơ sở ${n}`}>
            <div className="flex items-start gap-2 px-4 py-2.5"><h2 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">Sapo FnB, cơ sở {n}<span className="block text-xs font-normal text-slate-500">Doanh thu quán</span></h2>{cardDel(SAPO_FIELDS.map(([f]) => `SAPO_${n}_${f}`), `Sapo FnB, cơ sở ${n}`)}</div>
            {SAPO_FIELDS.map(([f, l, sec]) => row(`SAPO_${n}_${f}`, drafts.includes(`SAPO_${n}_${f}`), l, !!sec))}
          </section>
        ))}
        {SERVICES.filter(([, , fields]) => fields.some(([k]) => !removed.has(k) || k in saved)).map(([name, note, fields]) => ( // cả thẻ đã xoá → ẩn thẻ
          <section key={name} className="card divide-y divide-slate-100" aria-label={name}>
            <div className="flex items-start gap-2 px-4 py-2.5"><h2 className="min-w-0 flex-1 text-sm font-semibold text-slate-900">{name}<span className="block text-xs font-normal text-slate-500">{note}</span></h2>{cardDel(fields.map(([k]) => k), name)}</div>
            {fields.map(([k, l, sec]) => row(k, false, l, !!sec))}
          </section>
        ))}
        {appKeys.map((k) => (
          <section key={k} className="card divide-y divide-slate-100" aria-label={`App ${k.slice(4, -9)}`}>
            <h2 className="px-4 py-2.5 text-sm font-semibold text-slate-900">App {k.slice(4, -9)}<span className="block text-xs font-normal text-slate-500">Tài khoản xem dữ liệu app</span></h2>
            {row(k, false, "Mật khẩu")}
          </section>
        ))}
      </div>
      <button onClick={addSapo} className="min-h-[44px] rounded-lg px-3 text-sm font-semibold text-indigo-600 ring-1 ring-slate-300 hover:bg-indigo-50 md:min-h-[40px]">Thêm cơ sở Sapo</button>
      <details className="card">
        <summary className="flex min-h-[48px] cursor-pointer list-none items-center px-4 text-sm font-semibold text-slate-800"><span className="min-w-0 flex-1">Khoá khác, chỉ khi kỹ thuật yêu cầu</span><span className="text-xs font-medium text-indigo-600">Xem</span></summary>
        <div className="divide-y divide-slate-100 border-t border-slate-100">
          {others.map((k) => row(k, false))}
          {drafts.filter((k) => !/^SAPO_\d+_/.test(k)).map((k) => row(k, true))}
          <div className="flex gap-2 px-4 py-3">
            <input value={newKey} onChange={(e) => setNewKey(e.target.value)} onKeyDown={(e) => e.key === "Enter" && add()} placeholder="Thêm khoá khác, vd MA_KHOA_MOI" aria-label="Tên khoá mới" className={`${input} min-w-0 py-1.5 font-mono`} />
            <button onClick={add} className="shrink-0 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">Thêm dòng</button>
          </div>
        </div>
      </details>
    </div>
  );
}

// ---------- APP RIÊNG: sếp tự thêm app có dữ liệu (Supabase) → nhân viên đọc CHỈ ĐỌC bằng `office.mjs app <MÃ> …` ----------
export const jwtRole = (k) => { try { return JSON.parse(atob(k.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).role; } catch { return null; } };
export const csv = (v) => String(v || "").split(/[,\n]/).map((x) => x.trim()).filter(Boolean);
export function AppEditor({ init, onDone }) {
  const brands = useBrandList();
  const [f, setF] = useState({ code: init?.code || "", name: init?.name || "", brand: init?.brand || "", url: init?.url || "", anon_key: init?.anon_key || "", login_email: init?.login_email || "",
    password: "", tables: (init?.tables || []).join(", "), hidden_cols: (init?.hidden_cols || []).join(", "), guide: init?.guide || "" });
  const [busy, setBusy] = useState(""), [err, setErr] = useState(""), [found, setFound] = useState(null);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const discover = async () => {
    setBusy("scan"); setErr("");
    try {
      const r = await fetch(`${f.url.replace(/\/+$/, "")}/rest/v1/`, { headers: { apikey: f.anon_key.trim(), authorization: `Bearer ${f.anon_key.trim()}` } });
      const j = await r.json().catch(() => ({}));
      const t = Object.keys(j.definitions || {}).filter((x) => !x.startsWith("rpc"));
      if (!t.length) throw new Error(r.ok ? "khoá này không xem được danh sách bảng — gõ tay tên bảng cần đọc" : `máy chủ trả lỗi ${r.status} — kiểm tra URL và khoá`);
      setFound(t);
    } catch (e) { setErr(e.message); }
    setBusy("");
  };
  const save = async () => {
    const code = f.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, "_");
    if (!/^[A-Z][A-Z0-9_]{1,30}$/.test(code)) return setErr("Mã app: chữ IN HOA không dấu / số / _, vd CRM_ABC");
    if (!f.name.trim() || !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(f.url.trim())) return setErr("Cần tên app và URL dạng https://xxxx.supabase.co");
    const k = f.anon_key.trim();
    if (/^sb_secret_/.test(k) || jwtRole(k) === "service_role") return setErr("Đây là khoá BÍ MẬT (service_role) — không dùng. Lấy khoá anon / publishable (khoá công khai) của app.");
    if (k.length < 30) return setErr("Dán khoá anon / publishable của app");
    setBusy("save"); setErr("");
    const row = { code, name: f.name.trim(), brand: f.brand || null, url: f.url.trim().replace(/\/+$/, ""), anon_key: k, login_email: f.login_email.trim() || null,
      tables: csv(f.tables), hidden_cols: csv(f.hidden_cols), guide: f.guide.trim() || null, updated_at: new Date().toISOString() };
    const { error } = init?.id ? await supabase.from("office_apps").update(row).eq("id", init.id) : await supabase.from("office_apps").insert({ ...row, owner_id: ACCESS.ownerId });
    if (!error && f.password.trim()) {
      const r2 = await supabase.from("office_secrets").upsert({ owner_id: ACCESS.ownerId, key: `APP_${code}_PASSWORD`, value: f.password.trim(), note: `Mật khẩu xem app ${f.name.trim()}`, updated_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
      if (r2.error) { setBusy(""); return setErr(r2.error.message); }
    }
    setBusy("");
    if (error) return setErr(error.message);
    onDone();
  };
  return (
    <div className="card space-y-2 p-4">
      <div className="grid gap-2 sm:grid-cols-[140px_1fr_1fr]">
        <input value={f.code} onChange={set("code")} placeholder="Mã — vd CRM_ABC" className={`${input} font-mono uppercase`} />
        <input value={f.name} onChange={set("name")} placeholder="Tên app — vd CRM Nhà hàng ABC" className={input} />
        <select value={f.brand} onChange={set("brand")} className={input}><option value="">— Thương hiệu / dự án —</option>{brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}</select>
      </div>
      <input value={f.url} onChange={set("url")} placeholder="Supabase URL — https://xxxx.supabase.co" className={`${input} font-mono text-xs`} />
      <input value={f.anon_key} onChange={set("anon_key")} placeholder="Khoá anon / publishable (khoá CÔNG KHAI, không phải service_role)" autoComplete="off" spellCheck={false} className={`${input} font-mono text-xs`} />
      <div className="grid gap-2 sm:grid-cols-2">
        <input value={f.login_email} onChange={set("login_email")} placeholder="Tài khoản xem (nếu app bắt đăng nhập mới đọc được)" className={input} />
        <input type="password" autoComplete="new-password" value={f.password} onChange={set("password")} placeholder={init?.login_email ? "Mật khẩu (để trống = giữ mật khẩu cũ)" : "Mật khẩu tài khoản xem"} className={input} />
      </div>
      <div className="flex gap-2">
        <input value={f.tables} onChange={set("tables")} placeholder="Bảng nhân viên được đọc, cách nhau dấu phẩy (trống = mọi bảng)" className={`${input} font-mono text-xs`} />
        <button onClick={discover} disabled={!f.url || !f.anon_key || busy === "scan"} className="shrink-0 rounded-xl bg-slate-100 px-3 text-xs font-bold text-slate-600 disabled:opacity-40">{busy === "scan" ? "Đang dò…" : "Dò bảng"}</button>
      </div>
      {found && <div className="flex flex-wrap gap-1">{found.map((t) => { const on = csv(f.tables).includes(t); return <button key={t} onClick={() => setF({ ...f, tables: (on ? csv(f.tables).filter((x) => x !== t) : [...csv(f.tables), t]).join(", ") })} className={`rounded-lg px-2 py-0.5 font-mono text-xs ${on ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500"}`}>{t}</button>; })}</div>}
      <input value={f.hidden_cols} onChange={set("hidden_cols")} placeholder="Cột ẩn thêm (vd phone, address) — cột chứa key/token/pass luôn bị ẩn" className={`${input} font-mono text-xs`} />
      <textarea value={f.guide} onChange={set("guide")} rows={3} placeholder="Giải thích dữ liệu cho nhân viên: bảng nào là gì, cột tiền / ngày nào, cách tính doanh thu, công nợ…" className={input} />
      {err && <div className="text-xs text-rose-600">{err}</div>}
      <div className="flex justify-end gap-2">
        <button onClick={() => onDone(true)} className="flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-bold text-slate-500 hover:bg-slate-100"><X size={15} />Huỷ</button>
        <button disabled={busy === "save"} onClick={save} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-50"><Save size={15} />{busy === "save" ? "Đang lưu…" : "Lưu"}</button>
      </div>
    </div>
  );
}
export function AppsTab() {
  const [edit, setEdit] = useState(null);
  const { data, error: loadErr, reload: load } = useLoad(async () => {
    const [a, s] = await Promise.all([supabase.from("office_apps").select("*").order("code"), supabase.from("office_secrets").select("key").like("key", "APP\\_%")]);
    return { rows: must(a), pw: Object.fromEntries(must(s).map((r) => [r.key, true])) };
  });
  const rows = data?.rows ?? null, pw = data?.pw || {};
  const done = (cancel) => { setEdit(null); if (!cancel) load(); };
  return (
    <div className="space-y-3">
      <div className="card p-4 text-sm text-slate-600">Thêm <b>app có dữ liệu riêng</b> (CRM, chấm công, bán hàng… làm trên Supabase) để nhân viên AI <b>đọc</b> số: doanh thu, đơn, công nợ, nhân sự… <b>Chỉ đọc</b> — văn phòng không sửa dữ liệu app. Cần: URL Supabase + khoá <b>công khai</b> (anon / publishable) của app; app bắt đăng nhập thì thêm 1 tài khoản xem riêng. Ghi phần "Giải thích dữ liệu" càng rõ, báo cáo càng đúng.</div>
      {edit === "new" ? <AppEditor onDone={done} /> : <button onClick={() => setEdit("new")} className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white"><Plus size={16} />Thêm app</button>}
      {loadErr && <LoadErr error={loadErr} retry={load} stale={!!rows} />}
      {rows === null && !loadErr && <div className="text-sm text-slate-400">Đang tải…</div>}
      {rows?.map((a) => edit === a.id ? <AppEditor key={a.id} init={a} onDone={done} /> : (
        <div key={a.id} className={`card flex flex-wrap items-center gap-2 p-4 ${a.enabled ? "" : "opacity-60"}`}>
          <div className="min-w-0 flex-1 basis-64">
            <div className="font-extrabold text-slate-800">{a.name} <span className="font-mono text-xs text-slate-400">{a.code}</span></div>
            <div className="text-xs text-slate-400">{a.brand || "—"} · {a.tables?.length ? `${a.tables.length} bảng` : "mọi bảng"}{a.login_email ? ` · đăng nhập ${a.login_email}${pw[`APP_${a.code}_PASSWORD`] ? "" : " — CHƯA có mật khẩu"}` : ""}</div>
            {a.login_email && !pw[`APP_${a.code}_PASSWORD`] && a.code !== "PTN" && <div className="text-xs font-bold text-amber-600">Bấm sửa → nhập mật khẩu tài khoản xem</div>}
            {a.code === "PTN" && !a.login_email && <div className="text-xs font-bold text-amber-600">Cần tài khoản xem: tạo 1 tài khoản quản trị riêng trong app chấm công → bấm sửa → nhập tên đăng nhập + mật khẩu</div>}
            <div className="mt-0.5 hidden text-xs text-slate-500 sm:block">Nhân viên đọc: <code>office.mjs app {a.code} query &lt;bảng&gt;</code></div>
          </div>
          <button onClick={() => setEdit(a.id)} title="Sửa" className="rounded-lg p-2.5 text-slate-400 hover:bg-slate-100"><Pencil size={16} /></button>
          <button onClick={async () => { if ((await ask(`Gỡ app "${a.name}" khỏi văn phòng? (không ảnh hưởng dữ liệu của app)`, { danger: true, ok: "Gỡ" }))) { const low = a.code.toLowerCase(); if (!chk(await supabase.from("office_apps").delete().eq("id", a.id)).error) chk(await supabase.from("office_health").delete().in("key", [`app-${low}`, `${low}-app`])); load(); } }} title="Gỡ" className="flex md:min-h-9 md:min-w-9 items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-rose-600"><Trash2 size={14} /></button>
          <Switch label={`Bật app ${a.name}`} on={a.enabled} onClick={async () => { chk(await supabase.from("office_apps").update({ enabled: !a.enabled }).eq("id", a.id)); load(); }} />
        </div>
      ))}
    </div>
  );
}

