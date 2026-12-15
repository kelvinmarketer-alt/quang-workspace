import { useEffect, useState } from "react";
import { ShieldCheck, Lock } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { ACCESS, savePrefs } from "../lib/data.jsx";
import { timeAgo } from "../lib/meta.js";
import { ask, toast, toastErr } from "./dialog.jsx";

// QUYỀN & KHOÁ (sếp chốt 10/10/2026): bật / tắt từng quyền mở rộng của nhân viên AI + dán khoá quản trị + trần chi tiêu ảnh / video tháng.
// Lưu ở office_settings.prefs.perms / prefs.caps (runner đọc mỗi 2 phút) và office_secrets (khoá → các máy tự nhận, khởi động lại ~2 phút).
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";
const PERMS = [
  { k: "canva", t: "Thiết kế bằng Canva", who: "🎨 Thiết kế · 🎬 Video · ✍️ Content", need: "Canva đã nối với tài khoản Claude của văn phòng — không cần khoá. Không công bố mẫu, không bình luận.",
    warn: "Cho phép Thiết kế, Video, Content tự tạo thiết kế trong Canva của văn phòng?\n\nThiết kế mới sẽ nằm trong tài khoản Canva. Không công bố mẫu, không bình luận." },
  { k: "higgsfield", t: "Dựng video / ảnh AI (Higgsfield)", who: "🎬 Video · 🎨 Thiết kế", need: "Đã nối với tài khoản Claude. Cần nạp credit ở higgsfield.ai (lúc bật: gói Free, 0 credit). Cấm đăng TikTok / dựng web từ Higgsfield.", cap: ["higgsfield_credits", "credit / tháng"],
    warn: "Cho phép Video, Thiết kế dựng video / ảnh AI bằng Higgsfield?\n\nMỗi lần dựng trừ credit bạn đã nạp (tiền thật), trong trần tháng ở mục bên dưới. Hết trần thì tự dừng và xin duyệt." },
  { k: "wp_draft", t: "WordPress: tự đăng bài nháp", who: "✍️ SEO / Content · 💻 Dev", need: "Thêm web ở khung WordPress bên dưới (tài khoản Biên tập viên). Đăng công khai vẫn chờ sếp Duyệt; không xoá bài, không sửa theme / plugin.",
    warn: "Cho phép SEO / Content, Dev tự tạo bài NHÁP trên các web WordPress đã thêm?\n\nBài nháp nằm trên web thật nhưng khách chưa thấy. Đăng công khai vẫn chờ bạn Duyệt." },
  { k: "fb_schedule", t: "Fanpage: hẹn giờ đăng bài đã duyệt", who: "✍️ Content · 🎨 Thiết kế · 🎬 Video", need: "Token System User (Kết nối → Facebook) phải có quyền pages_manage_posts. Chỉ hẹn giờ bài sếp đã Duyệt; không sửa / xoá bài cũ.",
    warn: "Cho phép Content, Thiết kế, Video hẹn giờ đăng lên fanpage các bài bạn đã Duyệt?\n\nĐến giờ bài TỰ LÊN fanpage, khách thấy ngay, không hỏi lại lần nữa." },
  { k: "dev_sql", t: "Dev chạy SQL sau khi sếp duyệt", who: "💻 Dev", need: "Khoá SUPABASE_ACCESS_TOKEN bên dưới. Chỉ bảng / hàm office_*; chặn cứng xoá bảng, dữ liệu QWS, đăng nhập, kho file, lệnh không WHERE.", key: "SUPABASE_ACCESS_TOKEN", danger: true,
    warn: "Cho phép Dev chạy lệnh SQL trên dữ liệu văn phòng sau khi bạn Duyệt?\n\nLệnh đã duyệt chạy thật ngay, viết sai có thể làm sai dữ liệu các bảng office_*. Chỉ duyệt lệnh bạn hiểu hoặc đã hỏi lại." },
  { k: "parallel", t: "Mac + Windows cùng nhận việc", who: "Cả văn phòng", need: "Nhanh ~gấp đôi khi nhiều việc. Mac phải bật, không ngủ. Đồng bộ dữ liệu, lịch, báo cáo khách vẫn chỉ máy chính chạy.",
    warn: "Cho Mac và Windows cùng nhận việc một lúc?\n\nMac phải luôn bật, không ngủ. Đồng bộ dữ liệu, lịch, báo cáo khách vẫn chỉ máy chính chạy." },
];
const NEVER = ["Nạp tiền, chuyển tiền, tạo / xoá tài khoản quảng cáo", "Xoá dữ liệu vĩnh viễn (sếp tự làm)", "AI tự trả lời khách trong inbox / Zalo", "Sửa cấu trúc dữ liệu app NSTT đang chạy",
  "Xem tiền / phí dịch vụ Quang Workspace", "Chia sẻ công khai file có dữ liệu khách", "Quyền Quản trị viên WordPress (chỉ Biên tập viên)", "Gửi email ra ngoài thay sếp (chỉ soạn nháp)"];

function Toggle({ on, onClick, disabled, label }) {
  return <button disabled={disabled} onClick={onClick} role="switch" aria-checked={on} aria-label={label} title={label} className={`relative h-6 w-11 shrink-0 rounded-full transition before:absolute before:-inset-2.5 before:content-[''] disabled:opacity-40 ${on ? "bg-emerald-500" : "bg-slate-300"}`}><span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${on ? "left-[22px]" : "left-0.5"}`} /></button>;
}

export default function PermsTab() {
  const [prefs, setPrefs] = useState(null), [tails, setTails] = useState({}), [savedAt, setSavedAt] = useState({}), [spend, setSpend] = useState({ oa: 0, hf: 0 }), [cap, setCap] = useState({}), [key, setKey] = useState({});
  const [wp, setWp] = useState({ name: "", url: "", user: "", pass: "" }), [loadErr, setLoadErr] = useState("");
  const load = async () => {
    const from = new Date(Date.parse(new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 8) + "01T00:00:00+07:00")).toISOString();
    const [st, sec, runs, sp] = await Promise.all([supabase.from("office_settings").select("prefs").maybeSingle(), supabase.rpc("office_secret_tails"),
      supabase.from("office_runs").select("cost_usd").eq("kind", "image").gte("created_at", from), supabase.from("office_spend").select("service,amount").gte("created_at", from)]);
    if (st.error) { setLoadErr(st.error.message); return toastErr(st.error); }
    setLoadErr("");
    const p = st.data?.prefs || {};
    setPrefs(p); setCap({ openai_usd: p.caps?.openai_usd ?? "", higgsfield_credits: p.caps?.higgsfield_credits ?? "" });
    const secs = (sec.data || []).filter((r) => r.src === "secret");
    setTails(Object.fromEntries(secs.map((r) => [r.id, r.id.endsWith("_TOKEN") ? r.tail : ""]))); // mật khẩu (WP_*) không giữ ký tự nào, chỉ token dài mới có 4 ký tự cuối
    setSavedAt(Object.fromEntries(secs.map((r) => [r.id, r.updated_at])));
    const sum = (s) => (sp.data || []).filter((x) => x.service === s).reduce((a, x) => a + (+x.amount || 0), 0);
    setSpend({ oa: (runs.data || []).reduce((a, x) => a + (+x.cost_usd || 0), 0) + sum("openai"), hf: sum("higgsfield") });
  };
  useEffect(() => { load(); }, []);
  if (!prefs) return loadErr ? <div className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">Chưa tải được (mạng chập): {loadErr} <button onClick={load} className="ml-1 font-bold underline">Thử lại</button></div> : <div className="text-sm text-slate-400">Đang tải…</div>;

  // savePrefs (lib/data) đọc bản mới nhất trước khi ghi, đọc lỗi thì throw. Lỗi: prefs giữ nguyên nên công tắc đứng ở trạng thái cũ
  const patchPrefs = async (patch, okMsg) => {
    try {
      let next;
      await savePrefs((p) => { const d = patch(p); next = { ...p, ...d }; return d; });
      setPrefs(next); toast(okMsg || "Đã lưu ✓ — các máy áp dụng trong ~2 phút");
    } catch (e) { toastErr(e); }
  };
  // Bật quyền: hỏi lại, nói rõ hậu quả. Tắt: 1 chạm kèm toast. Ghi đúng trạng thái sếp đang thấy, không đảo theo bản trên máy chủ
  const flip = async (k) => {
    const p = PERMS.find((x) => x.k === k), on = !prefs.perms?.[k];
    if (on && !(await ask(p.warn, { ok: "Bật quyền", danger: !!p.danger }))) return;
    patchPrefs((cur) => ({ perms: { ...(cur.perms || {}), [k]: on } }), `${p.t}: ${on ? "đã BẬT" : "đã TẮT"} ✓`);
  };
  const saveCaps = () => patchPrefs((p) => ({ caps: { ...(p.caps || {}), openai_usd: +cap.openai_usd || 0, higgsfield_credits: +cap.higgsfield_credits || 0 } }), "Đã lưu trần tháng ✓");
  const saveSecret = async (k, v, note) => {
    const { error } = await supabase.from("office_secrets").upsert({ owner_id: ACCESS.ownerId, key: k, value: v, note: note || null, updated_at: new Date().toISOString() }, { onConflict: "owner_id,key" });
    if (error) return toastErr(error);
    toast(`Đã lưu ${k} ✓ — các máy tự nhận trong ~2 phút`); load();
  };
  const addWp = () => {
    const name = wp.name.trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/Đ/g, "D").replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
    const wpUrl = wp.url.trim().replace(/^http:\/\//i, "https://").replace(/\/wp-(admin|login\.php).*$/i, "").replace(/\/+$/, "");
    if (!name || !/^https:\/\/[^/\s]+/.test(wpUrl) || !wp.user.trim() || wp.pass.trim().length < 6) return toast("Cần tên ngắn, link web, tên đăng nhập và mật khẩu (từ 6 ký tự)", "err");
    saveSecret(`WP_${name}`, `${wpUrl}|${wp.user.trim()}|${wp.pass.trim()}`, `WordPress ${wpUrl} (Biên tập viên)`);
    setWp({ name: "", url: "", user: "", pass: "" });
  };
  const wpSites = Object.keys(tails).filter((k) => /^WP_[A-Z0-9_]+$/.test(k));

  return (
    <div className="space-y-4">
      <div className="card flex gap-3 p-4 text-sm text-slate-600"><ShieldCheck className="shrink-0 text-emerald-600" size={20} />
        <div>Bật / tắt quyền mở rộng của nhân viên AI và dán khoá quản trị ở đây. Hành động <b>công khai</b> (đăng web, đăng fanpage, chạy SQL) chỉ chạy <b>sau khi sếp bấm Duyệt</b>. Công cụ tốn tiền chạy trong <b>trần tháng</b>, hết trần thì tự dừng và xin duyệt.</div></div>

      <div className="card divide-y divide-slate-100">
        {PERMS.map((p) => (
          <div key={p.k} className="flex flex-wrap items-start gap-3 p-4">
            <Toggle label={p.t} on={!!prefs.perms?.[p.k]} onClick={() => flip(p.k)} />
            <div className="min-w-0 flex-[1_1_300px]">
              <div className="text-[14px] font-extrabold text-slate-800">{p.t}</div>
              <div className="text-[12px] text-slate-500">{p.who}</div>
              <div className="mt-0.5 text-xs text-slate-400">{p.need}</div>
              {p.key && <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[12px] font-bold text-slate-700">{p.key}</span>
                {tails[p.key] ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700">✓ Đã lưu ••••{tails[p.key]}</span> : <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-700">chưa có</span>}
                <input type="password" autoComplete="new-password" value={key[p.key] || ""} onChange={(e) => setKey({ ...key, [p.key]: e.target.value })} placeholder="Dán khoá (sbp_…)" className={`${input} max-w-xs flex-1 py-1.5`} />
                <button disabled={!(key[p.key] || "").trim()} onClick={() => { saveSecret(p.key, key[p.key].trim(), "Khoá quản trị Supabase — Dev chạy SQL sau duyệt"); setKey({ ...key, [p.key]: "" }); }} className="rounded-xl bg-indigo-600 px-3.5 py-2.5 text-xs font-bold text-white disabled:opacity-30">Lưu</button>
              </div>}
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-start gap-3 bg-slate-50/60 p-4">
          <Toggle label="Ads tự chỉnh trong ngưỡng (chưa mở)" on={false} disabled />
          <div className="min-w-0 flex-[1_1_300px]"><div className="flex items-center gap-1.5 text-[14px] font-extrabold text-slate-500"><Lock size={14} />Ads tự chỉnh trong ngưỡng</div>
            <div className="text-xs text-slate-400">Mở khi NV Ads lên Cấp 2 (trang Sức khoẻ): tắt quảng cáo đốt tiền, giảm ≤ 20%, tăng ≤ 15% khi đang tốt, không vượt trần tháng từng tài khoản.</div></div>
        </div>
      </div>

      <section className="card space-y-3 p-4">
        <h3 className="text-[14px] font-extrabold text-slate-800">Trần chi tiêu ảnh / video tháng này</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {[["openai_usd", "Ảnh OpenAI", "USD", spend.oa.toFixed(2)], ["higgsfield_credits", "Higgsfield", "credit", spend.hf]].map(([k, l, u, used]) => (
            <label key={k} className="block rounded-xl border border-slate-100 p-3">
              <span className="text-[12px] font-bold text-slate-600">{l}: đã dùng <b className="text-slate-900">{used}</b> {u}{+cap[k] ? ` / ${cap[k]} ${u}` : ""}</span>
              <input type="number" min="0" value={cap[k]} onChange={(e) => setCap({ ...cap, [k]: e.target.value })} placeholder={`Trần (${u} / tháng) — 0 = không cho dùng`} className={`${input} mt-1.5`} />
            </label>))}
        </div>
        <div className="flex justify-end"><button onClick={saveCaps} className="rounded-xl bg-indigo-600 px-3.5 py-2 text-sm font-bold text-white">Lưu trần tháng</button></div>
      </section>

      <section className="card space-y-3 p-4">
        <h3 className="text-[14px] font-extrabold text-slate-800">WordPress · {wpSites.length} web</h3>
        <div className="text-xs text-slate-500">Cách lấy: wp-admin → Thành viên → Thêm mới (vai trò <b>Biên tập viên</b>) → vào hồ sơ user đó → <b>Mật khẩu ứng dụng</b> → đặt tên "Văn phòng AI" → Thêm → dán mật khẩu (từ 6 ký tự) vào đây. Thu hồi bất cứ lúc nào ở cùng chỗ.</div>
        {wpSites.length > 0 && <div className="flex flex-wrap gap-1.5">{wpSites.map((k) => <span key={k} className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700">{k.slice(3).toLowerCase()} ✓ Đã lưu{savedAt[k] ? ` ${timeAgo(savedAt[k])}` : ""}</span>)}</div>}
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={wp.name} onChange={(e) => setWp({ ...wp, name: e.target.value })} placeholder="Tên ngắn — vd nstt, phitruong" className={input} />
          <input value={wp.url} onChange={(e) => setWp({ ...wp, url: e.target.value })} placeholder="https://nongsantuantuhanoi.com" className={input} />
          <input value={wp.user} onChange={(e) => setWp({ ...wp, user: e.target.value })} placeholder="Tên đăng nhập user Biên tập viên" autoComplete="off" className={input} />
          <input type="password" autoComplete="new-password" value={wp.pass} onChange={(e) => setWp({ ...wp, pass: e.target.value })} placeholder="Mật khẩu ứng dụng (xxxx xxxx xxxx …)" className={input} />
        </div>
        <div className="flex justify-end"><button onClick={addWp} className="rounded-xl bg-slate-900 px-3.5 py-2 text-sm font-bold text-white">Lưu web</button></div>
      </section>

      <section className="card p-4">
        <h3 className="mb-2 flex items-center gap-1.5 text-[14px] font-extrabold text-rose-700"><Lock size={15} />Không bao giờ mở (ở mọi vị trí)</h3>
        <ul className="grid gap-1 text-[12.5px] text-slate-600 sm:grid-cols-2">{NEVER.map((x) => <li key={x}>⛔ {x}</li>)}</ul>
      </section>
    </div>
  );
}
