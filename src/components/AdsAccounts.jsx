import { useEffect, useState } from "react";
import { Megaphone, Trash2, KeyRound, Search, Save, RefreshCw, Copy, Check } from "lucide-react";
import { Card, Badge } from "./ui.jsx";
import { invokeFn } from "../lib/fnError.js";
import GADS_SCRIPT from "../../supabase/gads-script.js?raw";
import { ask } from "./ConfirmDialog.jsx";
import { useData } from "../lib/store.jsx";
import { dropReportCache } from "../lib/reports.js";
import { dropChannelCache } from "../lib/channelCache.js";
import { saveFoundAccounts } from "../lib/metaAccounts.js";
import { loadHealth, agoVI } from "../lib/adsTokenHealth.js";
import ConnHint from "./ConnHint.jsx";
import TokenNote from "./ads/TokenNote.jsx";

// Quản lý TKQC Meta cho module Quảng cáo (CHỈ CHỦ). Token gửi thẳng lên edge fn qws-meta-ads,
// lưu ở bảng qws_ads_accounts (chỉ service role đọc) — app không bao giờ nhận lại token, chỉ 6 ký tự cuối.
const call = (body) => invokeFn("qws-meta-ads", body); // 02/12: lỗi → câu báo thật từ máy chủ (lib/fnError.js)
const inputCls = "rounded-lg border border-slate-200 px-2 py-1.5 text-xs";
const GROUPS = [["conv", "Chuyển đổi"], ["brand", "Thương hiệu"]];

// Gắn TK với 1 Dự án/khách → phân quyền theo dự án lọc CHÍNH XÁC (chưa gắn = tự đoán theo tên)
function CustSelect({ value, onChange }) {
  const { customerList = [] } = useData();
  const list = [...customerList].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "vi"));
  return (
    <select value={value || ""} onChange={(e) => onChange(e.target.value || null)} title="Dự án của tài khoản — nhân viên chỉ được giao dự án này mới thấy" className={`${inputCls} min-w-[11rem] flex-1 sm:min-w-0 sm:max-w-44 sm:flex-none ${value ? "border-indigo-200 bg-indigo-50 font-bold text-indigo-700" : "text-slate-500"}`}>
      <option value="">Dự án: tự nhận theo tên</option>
      <option value="none">Không thuộc dự án nào</option>
      {list.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      {value && value !== "none" && !list.some((c) => String(c.id) === String(value)) && <option value={value}>(khách đã xoá)</option>}
    </select>
  );
}

function GroupSelect({ value, onChange }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} shrink-0`}>
      {GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
    </select>
  );
}

// Google Ads: số liệu do Google Ads Script đẩy về mỗi giờ. Chủ lấy script (đã gắn khoá) để dán vào MCC / tài khoản lẻ.
function GoogleSection() {
  const [list, setList] = useState([]);
  const [script, setScript] = useState("");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  // changed=true: vừa sửa/xoá → báo cáo + thẻ khách tải lại (02/12: trước giữ số/gắn cũ tới 20 phút hoặc tới khi tải lại app)
  const refresh = async (changed) => {
    if (changed) { dropReportCache(); dropChannelCache(); }
    try { setList((await call({ mode: "gads_list" })).accounts || []); } catch (e) { setErr(e.message || String(e)); }
  };
  useEffect(() => { refresh(); }, []);
  const getScript = async (rotate) => {
    if (rotate && !await ask("Tạo khoá mới? Các script đang chạy sẽ ngừng đẩy số cho tới khi dán lại script mới.")) return;
    setErr("");
    try { const { key } = await call({ mode: "gads_key", rotate: !!rotate }); setScript(GADS_SCRIPT.replace("__INGEST_KEY__", key)); setCopied(false); }
    catch (e) { setErr(e.message || String(e)); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(script); setCopied(true); } catch { setErr("Không copy được — bôi đen ô script rồi Ctrl/Cmd+C"); } };
  const update = async (cid, patch) => { try { await call({ mode: "gads_update", cid, patch }); await refresh(true); } catch (e) { setErr(e.message || String(e)); } };
  const remove = async (a) => {
    if (!await ask(`Xoá "${a.name}" và toàn bộ số liệu Google đã lưu của tài khoản này?`)) return;
    try { await call({ mode: "gads_delete", cid: a.customer_id }); await refresh(true); } catch (e) { setErr(e.message || String(e)); }
  };
  const ago = (t) => { if (!t) return "chưa đồng bộ"; const m = Math.round((Date.now() - Date.parse(t)) / 60000); return m < 60 ? `${m} phút trước` : `${Math.round(m / 60)} giờ trước`; };
  return (
    <div className="mt-5 border-t border-slate-100 pt-4">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-sm font-extrabold">Google Ads</span>
        <span className="text-[11px] text-slate-400">script tự đẩy số mỗi giờ</span>
        <button onClick={() => refresh()} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title="Tải lại" aria-label="Tải lại danh sách Google Ads"><RefreshCw size={14} /></button>
      </div>
      <ConnHint k="gads" className="mb-2" />
      <div className="space-y-2">
        {list.map((a) => (
          <div key={a.customer_id} className={`flex flex-wrap items-center gap-2 rounded-xl border p-2.5 ${a.active ? "border-slate-100" : "border-dashed border-slate-200 opacity-60"}`}>
            <input defaultValue={a.name} onBlur={(e) => e.target.value !== a.name && update(a.customer_id, { name: e.target.value })} className={`${inputCls} w-full font-bold sm:w-44`} />
            <GroupSelect value={a.grp} onChange={(v) => update(a.customer_id, { group: v })} />
            <CustSelect value={a.qws_customer_id} onChange={(v) => update(a.customer_id, { cust: v })} />
            <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={!!a.active} onChange={(e) => update(a.customer_id, { active: e.target.checked })} />Đang dùng</label>
            <span className="text-[11px] text-slate-400">{String(a.customer_id).replace(/(\d{3})(\d{3})(\d{4})/, "$1-$2-$3")} · {ago(a.last_sync)}</span>
            {a.policy_issues > 0 && <Badge tone="rose">{a.policy_issues} QC bị hạn chế</Badge>}
            <button aria-label="Xoá" title="Xoá" onClick={() => remove(a)} className="ml-auto rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={14} /></button>
          </div>
        ))}
        {!list.length && <div className="text-xs text-slate-400">Chưa có số liệu Google. Lấy script bên dưới, dán vào MCC 2BKIN và tài khoản VUADONGGOI.</div>}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => getScript(false)} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white">Lấy script Google Ads</button>
        {script && <button onClick={copy} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Đã copy" : "Copy script"}</button>}
        <button onClick={() => getScript(true)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-slate-400 hover:bg-slate-100">Tạo khoá mới</button>
      </div>
      {script && (
        <>
          <textarea readOnly value={script} onFocus={(e) => e.target.select()} className="mt-2 h-28 w-full rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[10px]" />
          <ol className="mt-1 list-decimal pl-5 text-[11px] text-slate-500">
            <li>Google Ads (MCC 2BKIN) → Công cụ → Hành động hàng loạt → <b>Tập lệnh</b> → nút <b>+</b> → xoá mẫu, dán script.</li>
            <li>Bấm <b>Uỷ quyền</b> → <b>Xem trước</b> (thấy log tên tài khoản là chạy được) → <b>Lưu</b>.</li>
            <li>Ở danh sách tập lệnh, cột Tần suất chọn <b>Hằng giờ</b>. Làm lại y hệt trong tài khoản VUADONGGOI (mkt.vuadonggoi).</li>
          </ol>
        </>
      )}
      {err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{err}</div>}
    </div>
  );
}

// 13/11: hạn token theo Facebook (/debug_token). Máy chủ chưa cập nhật → không có tokenValid → không hiện gì.
function TokenExp({ a }) {
  if (a.tokenValid === undefined) return null;
  if (!a.tokenValid) return <Badge tone="rose" title={a.tokenErr || ""}>Token hỏng · dán token mới</Badge>;
  if (!a.tokenExp) return <span className="text-[11px] font-semibold text-emerald-600">Token không hết hạn</span>;
  const left = Math.ceil((a.tokenExp - Date.now()) / 86400000);
  const d = new Date(a.tokenExp).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
  return left <= 7 ? <Badge tone="rose">Token còn {Math.max(0, left)} ngày (hết {d})</Badge> : <span className="text-[11px] text-slate-400">Token hết hạn {d} (còn {left} ngày)</span>;
}

export default function AdsAccounts() {
  const [list, setList] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState("");
  const [found, setFound] = useState(null); // [{id,name,group,services,brand,pick,...}]
  const [msg, setMsg] = useState("");
  const [newTok, setNewTok] = useState({}); // id -> token mới
  const [health] = useState(loadHealth); // 11/11: tình trạng token theo lần tải gần nhất ở trang Quảng cáo (trên máy này)

  const refresh = async (changed) => {
    if (changed) { dropReportCache(); dropChannelCache(); }
    setErr("");
    // 13/11: kèm hạn token (máy chủ hỏi Facebook)
    try { setList((await call({ mode: "config_list", health: true })).accounts || []); } catch (e) { setErr(e.message || String(e)); }
  };
  useEffect(() => { refresh(); }, []);

  const discover = async () => {
    setBusy(true); setErr(""); setMsg(""); setFound(null);
    try {
      const d = await call({ mode: "config_discover", token: token.trim() });
      setFound((d.accounts || []).map((a) => ({ ...a, pick: !a.added && a.status === 1 })));
      if (!(d.accounts || []).length) setErr("Token hợp lệ nhưng chưa được gán tài khoản quảng cáo nào.");
    } catch (e) { setErr("Token lỗi: " + (e.message || String(e))); }
    setBusy(false);
  };
  const save = async () => {
    const accounts = (found || []).filter((a) => a.pick);
    if (!accounts.length) return;
    setBusy(true); setErr("");
    try {
      const synced = await saveFoundAccounts(call, token.trim(), accounts.map((a, i) => ({ ...a, sort: list.length + i })));
      setMsg(`Đã lưu ${accounts.length} tài khoản.${synced ? ` Đã cập nhật luôn ${synced} kết nối Facebook bên Văn phòng AI (cùng System User).` : ""}`); setToken(""); setFound(null); await refresh(true);
    } catch (e) { setErr(e.message || String(e)); }
    setBusy(false);
  };
  // trả true khi lưu được — 02/12: ô "Đổi token" chỉ xoá khi lưu thành công (trước lưu lỗi cũng xoá → phải dán lại)
  const update = async (id, patch) => {
    setErr("");
    try {
      const r = await call({ mode: "config_update", id, patch }); await refresh(true);
      if (patch.token) setMsg(r?.officeSynced ? `Đã lưu token — cập nhật luôn ${r.officeSynced} kết nối Facebook bên Văn phòng AI.` : "Đã lưu token cho số liệu Quảng cáo.");
      return true;
    } catch (e) { setErr(e.message || String(e)); return false; }
  };
  const remove = async (a) => {
    if (!await ask(`Xoá "${a.name}" khỏi module Quảng cáo? (Không ảnh hưởng tài khoản trên Facebook)`)) return;
    setErr("");
    try { await call({ mode: "config_delete", id: a.id }); await refresh(true); } catch (e) { setErr(e.message || String(e)); }
  };
  const setF = (id, patch) => setFound((f) => f.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  return (
    <Card>
      <div className="mb-3 flex items-center gap-2">
        <Megaphone size={18} className="text-indigo-500" />
        <h3 className="text-base font-extrabold">Quảng cáo — tài khoản Meta & Google</h3>
        <button onClick={() => refresh()} className="ml-auto rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title="Tải lại" aria-label="Tải lại danh sách tài khoản quảng cáo"><RefreshCw size={14} /></button>
      </div>
      <ConnHint k="meta" className="-mt-1 mb-3" />
      {/* 03/12: token Meta nằm ở 2 nơi — nói rõ để khỏi đổi 1 bên rồi tưởng đã đổi hết */}
      <div className="mb-3 rounded-xl bg-sky-50 px-3 py-2 text-[11.5px] leading-snug text-sky-800">
        <b>Token Meta ở 2 nơi:</b> ở đây (số liệu trang Quảng cáo) và <b>Văn phòng AI → Kết nối → Facebook</b> (Fanpage, danh sách quảng cáo, mục tiêu chiến dịch).
        Lưu token mới ở đây → máy chủ cập nhật luôn bên Văn phòng AI nếu cùng System User và đủ quyền. Token bên nào hết hạn → máy chủ tự dùng token còn sống của bên kia cho đúng tài khoản đó.
      </div>

      {list.length === 0 && !err && <div className="mb-3 text-xs text-slate-400">Chưa có tài khoản nào. Dán token System User của 1 BM bên dưới để thêm.</div>}
      <div className="space-y-2">
        {list.map((a) => (
          <div key={a.id} className={`rounded-xl border p-2.5 ${a.active ? "border-slate-100" : "border-dashed border-slate-200 opacity-60"}`}>
            <div className="flex flex-wrap items-center gap-2">
              <input defaultValue={a.name} onBlur={(e) => e.target.value !== a.name && update(a.id, { name: e.target.value })} className={`${inputCls} w-full font-bold sm:w-44`} />
              <GroupSelect value={a.group} onChange={(v) => update(a.id, { group: v })} />
              <CustSelect value={a.cust} onChange={(v) => update(a.id, { cust: v })} />
              <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={!!a.services} onChange={(e) => update(a.id, { services: e.target.checked })} />Gom theo dịch vụ TMV</label>
              <label className="flex items-center gap-1 text-xs text-slate-500"><input type="checkbox" checked={!!a.active} onChange={(e) => update(a.id, { active: e.target.checked })} />Đang dùng</label>
              <span className="text-[11px] text-slate-400">ID {a.id} · token {a.tokenTail || "—"}</span>
              <TokenExp a={a} />
              {health[a.id]?.err ? <Badge tone="rose">{health[a.id].kind === "token" ? "Token hết hạn / lỗi" : health[a.id].kind === "perm" ? "Token mất quyền" : "Tải lỗi"} · {agoVI(health[a.id].lastErr)}</Badge>
                : health[a.id]?.lastOk ? <span className="text-[11px] font-semibold text-emerald-600">✓ tải được {agoVI(health[a.id].lastOk)}</span> : null}
              <button aria-label="Xoá" title="Xoá" onClick={() => remove(a)} className="ml-auto rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={14} /></button>
            </div>
            <div className="mt-1.5 flex items-center gap-1.5">
              <KeyRound size={12} className="text-slate-300" />
              <input type="password" autoComplete="off" value={newTok[a.id] || ""} onChange={(e) => setNewTok({ ...newTok, [a.id]: e.target.value })} placeholder="Đổi token (dán token mới)" className={`${inputCls} flex-1`} />
              {newTok[a.id] && <button onClick={async () => { if (await update(a.id, { token: newTok[a.id] })) setNewTok((m) => ({ ...m, [a.id]: "" })); }} className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white">Lưu token</button>}
            </div>
            {a.office !== undefined && <TokenNote a={a} className="mt-1 pl-[18px]" />}
          </div>
        ))}
      </div>

      <div className="mt-4 rounded-xl bg-slate-50 p-3">
        <div className="mb-1.5 text-xs font-extrabold text-slate-700">Thêm tài khoản từ token (mỗi BM 1 token)</div>
        <div className="flex gap-2">
          <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Dán token System User (quyền ads_read)" className={`${inputCls} flex-1 bg-white`} />
          <button onClick={discover} disabled={busy || !token.trim()} className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><Search size={13} />Lấy danh sách TKQC</button>
        </div>
        {found && found.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {found.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-white p-2 text-xs">
                <input type="checkbox" checked={!!a.pick} onChange={(e) => setF(a.id, { pick: e.target.checked })} />
                <input value={a.name} onChange={(e) => setF(a.id, { name: e.target.value })} className={`${inputCls} w-full font-bold sm:w-44`} />
                <GroupSelect value={a.group} onChange={(v) => setF(a.id, { group: v })} />
                <label className="flex items-center gap-1 text-slate-500"><input type="checkbox" checked={!!a.services} onChange={(e) => setF(a.id, { services: e.target.checked })} />Dịch vụ TMV</label>
                <span className="text-[11px] text-slate-400">{a.metaName} · ID {a.id} · {a.currency}</span>
                {a.status !== 1 && <Badge tone="rose">Không hoạt động</Badge>}
                {a.added && <Badge tone="emerald">Đã có — lưu sẽ cập nhật token</Badge>}
              </div>
            ))}
            <button onClick={save} disabled={busy || !found.some((a) => a.pick)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"><Save size={13} />Lưu {found.filter((a) => a.pick).length} tài khoản</button>
          </div>
        )}
        <div className="mt-2 text-[11px] text-slate-400">Token chỉ gửi lên máy chủ và cất trong bảng riêng, app không hiển thị lại (chỉ 6 ký tự cuối).</div>
      </div>
      {msg && <div className="mt-2 text-xs font-semibold text-emerald-600">{msg}</div>}
      {err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-xs text-rose-700">{err}</div>}
      <GoogleSection />
    </Card>
  );
}
