import AdsAccounts from "../components/AdsAccounts.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Upload, RotateCcw, Database, ShieldCheck, AlertTriangle, Cloud, LogOut, UserCircle, Bell, BellRing, Send, Users2, Plug, ToggleRight } from "lucide-react";
import { Card, SectionTitle } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { useSyncStatus } from "../lib/storeSignals.jsx";
import { useAuth } from "../lib/auth.jsx";
import AiImport from "../components/AiImport.jsx";
import CloudBackups, { snapshotNow } from "../components/CloudBackups.jsx";
import AiUsage from "../components/AiUsage.jsx";
import { pushSupported, permission, isSubscribed, enablePush, disablePush, sendTest } from "../lib/push.js";
import { ask } from "../components/ConfirmDialog.jsx";
import PeoplePerms from "../components/PeoplePerms.jsx";
import IcalSettings from "../components/IcalSettings.jsx";
import ConnHint from "../components/ConnHint.jsx";
import FeatureToggles from "../components/FeatureToggles.jsx";
import OwnerWait from "../components/OwnerWait.jsx";
import { useOwnerUi } from "../lib/ownerUi.js";

// Phân quyền người dùng: src/components/PeoplePerms.jsx (hồ sơ quyền tập trung — module · phạm vi dự án · vai trò Văn phòng AI)

function PushCard({ userId }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const supported = pushSupported();
  // 03/12: đọc trạng thái lỗi (service worker chưa sẵn) → coi như "Đang tắt", không văng lỗi ngầm
  useEffect(() => { if (supported) isSubscribed().then((v) => setOn(!!v)).catch(() => setOn(false)); }, [supported]);

  const toggle = async () => {
    setBusy(true); setMsg(null);
    try {
      if (on) { await disablePush(); setOn(false); setMsg({ t: "ok", m: "Đã tắt thông báo trên thiết bị này." }); }
      else { await enablePush(userId); setOn(true); setMsg({ t: "ok", m: "✓ Đã bật! Thiết bị này sẽ nhận thông báo nền." }); }
    } catch (e) { setMsg({ t: "err", m: e.message || String(e) }); }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true); setMsg(null);
    try { const r = await sendTest(userId); setMsg({ t: "ok", m: `Đã gửi thử tới ${r?.sent ?? "?"} thiết bị. Chờ vài giây…` }); }
    catch (e) { setMsg({ t: "err", m: "Gửi thử lỗi: " + (e.message || String(e)) }); }
    setBusy(false);
  };

  return (
    <Card>
      <SectionTitle action={<BellRing size={18} className="text-amber-500" />}>Thông báo đẩy (nền)</SectionTitle>
      {!supported ? (
        <div className="rounded-xl bg-amber-50 p-3 text-xs text-amber-700">
          Thiết bị/trình duyệt này chưa hỗ trợ thông báo đẩy. Trên <b>iPhone/iPad</b> cần <b>“Thêm vào MH chính”</b> (cài như app) rồi mở từ icon đó mới bật được.
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3">
            <div className="flex items-center gap-3">
              <div className={`grid h-11 w-11 place-items-center rounded-xl ${on ? "bg-amber-100 text-amber-600" : "bg-slate-100 text-slate-400"}`}><Bell size={20} /></div>
              <div>
                <div className="text-sm font-bold text-slate-800">{on ? "Đang bật trên thiết bị này" : "Đang tắt"}</div>
                <div className="text-[11px] text-slate-400">Nhắc quỹ đến hạn, việc, công nợ… kể cả khi đóng app.</div>
              </div>
            </div>
            <button onClick={toggle} disabled={busy} className={`rounded-xl px-4 py-2 text-sm font-bold text-white disabled:opacity-50 ${on ? "bg-slate-500 hover:bg-slate-600" : "bg-amber-500 hover:bg-amber-600"}`}>{busy ? "…" : on ? "Tắt" : "Bật"}</button>
          </div>
          {on && (
            <button onClick={test} disabled={busy} className="mt-3 flex items-center gap-2 rounded-xl border border-indigo-200 px-3 py-2 text-sm font-bold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50"><Send size={15} /> Gửi thử tới máy tôi</button>
          )}
          {permission() === "denied" && <div className="mt-2 text-[11px] font-semibold text-rose-500">⚠ Quyền thông báo đang bị chặn — mở cài đặt trình duyệt để cho phép lại.</div>}
        </>
      )}
      {msg && <div className={`mt-2 text-xs font-semibold ${msg.t === "err" ? "text-rose-600" : "text-emerald-600"}`}>{msg.m}</div>}
    </Card>
  );
}

// 03/12: kiểm mật khẩu mới trước khi gửi → "" nếu hợp lệ, ngược lại câu báo lỗi
export function checkNewPassword(pw, confirm) {
  const v = String(pw || "");
  if (v.length < 6) return "Mật khẩu tối thiểu 6 ký tự";
  if (v.trim() !== v) return "Mật khẩu không được có dấu cách ở đầu / cuối";
  if (v !== String(confirm || "")) return "Hai lần nhập mật khẩu chưa khớp";
  return "";
}

const NONE = []; // 03/12: thành viên / dữ liệu đang tải → mảng rỗng ổn định (trước customerList undefined làm trang Cài đặt văng)

export default function Settings() {
  const { tasks = NONE, family = NONE, customerList = NONE, projects = NONE, perms = NONE, exportData, importData, reset, isOwner } = useData();
  const { ownerUi, pending: ownerPending } = useOwnerUi(); // 24/12: giữ đủ mục ngay từ lúc mở
  const syncStatus = useSyncStatus();
  const { user, signOut, changePassword } = useAuth();
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState(null);
  const doChangePw = async (e) => {
    e?.preventDefault?.();
    if (pwBusy) return;
    const bad = checkNewPassword(newPw, newPw2);
    if (bad) { setPwMsg({ t: "err", m: bad }); return; }
    setPwBusy(true); setPwMsg(null);
    try {
      const { error } = (await changePassword(newPw)) || {};
      setPwMsg(error ? { t: "err", m: error.message || "Không đổi được mật khẩu — thử lại" } : { t: "ok", m: "✓ Đã đổi mật khẩu" });
      if (!error) { setNewPw(""); setNewPw2(""); }
    } catch (err) { setPwMsg({ t: "err", m: "Mất kết nối — chưa đổi được mật khẩu (" + (err?.message || err) + ")" }); }
    setPwBusy(false);
  };
  const totalInstallments = useMemo(() => projects.reduce((a, p) => a + (p.installments || []).length, 0), [projects]);
  const fileRef = useRef(null);
  const [msg, setMsg] = useState("");

  const doExport = () => {
    const blob = new Blob([exportData()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const d = new Date();
    a.href = url;
    a.download = `quang-workspace-backup-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg("✓ Đã tải file sao lưu.");
  };

  const doImport = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => setMsg("✗ Không đọc được file (file hỏng hoặc trình duyệt chặn) — không thay đổi gì."); // 03/12
    reader.onload = async () => {
      // 01/11: hỏi trước + tự sao lưu bản hiện tại (trước ghi đè ngay, không hỏi)
      if (!await ask(`Khôi phục từ file "${file.name}"?\nToàn bộ dữ liệu hiện tại sẽ bị thay bằng nội dung file. Danh sách người dùng giữ nguyên.\nApp tự sao lưu bản hiện tại lên đám mây trước khi khôi phục.`, { danger: true, ok: "Khôi phục" })) return;
      try { await snapshotNow(user.id); } catch (err) { if (!await ask(`Không tự sao lưu được (${err.message || err}). Vẫn khôi phục?`, { danger: true, ok: "Vẫn khôi phục" })) return; }
      let ok = false;
      try { ok = importData(reader.result); } catch { ok = false; }
      setMsg(ok ? "✓ Khôi phục dữ liệu thành công (bản trước đó đã được tự sao lưu)." : "✗ File không đúng định dạng sao lưu của app — không thay đổi gì.");
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // Chia trang thành các mục (nhớ mục đang mở trên máy này) — trước đây 1 trang cuộn rất dài
  const SECS = [["account", "Tài khoản", UserCircle], ["notify", "Thông báo", Bell], ...(ownerUi ? [["features", "Tính năng", ToggleRight], ["members", "Phân quyền", Users2], ["connect", "Kết nối & AI", Plug], ["data", "Dữ liệu & sao lưu", ShieldCheck]] : [])];
  const [sec, setSec0] = useState(() => { const q = new URLSearchParams(location.search).get("muc"); if (q) return q; try { return localStorage.getItem("qws_settings_sec") || "account"; } catch { return "account"; } }); // 17/11: ?muc=connect mở thẳng mục (link từ Văn phòng AI)
  const sec1 = sec === "office" ? "notify" : sec; // 17/11 sếp duyệt: mục "Văn phòng AI" (thông báo văn phòng) gộp vào "Thông báo"
  const cur = SECS.some(([k]) => k === sec1) ? sec1 : "account";
  const setSec = (k) => { setSec0(k); try { localStorage.setItem("qws_settings_sec", k); } catch { /* bỏ qua */ } };
  const [resetTxt, setResetTxt] = useState("");
  const resetOk = resetTxt.trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/Đ/g, "D") === "DAT LAI";

  // 03/12: thành viên chỉ thấy số của mục mình có quyền (trước hiện cả "Dự án / Đợt thu" khi không được xem Khách & Dự án)
  const can = (f) => isOwner || perms.includes(f);
  const counts = [
    can("customers") && ["Khách hàng", customerList.length],
    can("customers") && ["Dự án", projects.length],
    can("customers") && ["Đợt thu / phiếu", totalInstallments],
    can("tasks") && ["Công việc", tasks.length],
    can("tasks") && ["Giỗ / Sinh nhật", family.length],
  ].filter(Boolean);

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <div role="tablist" aria-label="Mục cài đặt" className={`grid gap-1 rounded-2xl bg-white/70 p-1 shadow-sm sm:flex ${SECS.length > 4 ? "grid-cols-3" : "grid-cols-2"}`}>{/* 23/10: điện thoại = lưới thấy đủ mọi mục (trước cuộn ngang, mục đang mở bị che) */}
        {SECS.map(([k, label, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={cur === k} onClick={() => setSec(k)} className={`flex min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-center text-[11.5px] font-extrabold leading-tight transition sm:shrink-0 sm:flex-row sm:gap-1.5 sm:px-3 sm:py-2 sm:text-[13px] ${cur === k ? "nav-active bg-indigo-600 text-white shadow" : "text-slate-500 hover:bg-white hover:text-slate-800"}`}>
            <Icon size={15} className="shrink-0" /> {label}
          </button>
        ))}
      </div>

      {cur === "account" && <>
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-indigo-600 text-white"><UserCircle size={22} /></div>
            <div className="min-w-0">
              <div className="truncate text-sm font-bold text-slate-800" title={user?.email || ""}>{user?.email || "—"}</div>
              {/* 01/11: theo trạng thái lưu thật (trước luôn ghi "Đã đồng bộ" kể cả khi lỗi) */}
              <div className={`flex items-center gap-1 text-[11px] font-semibold ${syncStatus === "error" ? "text-rose-600" : syncStatus === "saving" ? "text-amber-600" : "text-emerald-600"}`}><Cloud size={12} /> {syncStatus === "error" ? "Chưa lưu được lên đám mây — app đang tự thử lại" : syncStatus === "saving" ? "Đang lưu lên đám mây…" : "Đã đồng bộ đám mây (Supabase)"}</div>
            </div>
          </div>
          <button onClick={async () => { if (await ask("Đăng xuất khỏi máy này?")) signOut(); }} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 hover:text-rose-600"><LogOut size={15} /> Đăng xuất</button>
        </div>
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="mb-1 text-xs font-bold uppercase text-slate-400">Đổi mật khẩu</div>
          {/* 03/12: nhập lại để khớp (gõ nhầm 1 lần là khoá mình ngoài), Enter gửi được, khoá nút khi đang đổi */}
          <form onSubmit={doChangePw} className="flex flex-wrap items-center gap-2">
            <input type="password" autoComplete="new-password" aria-label="Mật khẩu mới" value={newPw} onChange={(e) => { setNewPw(e.target.value); setPwMsg(null); }} placeholder="Mật khẩu mới (≥6 ký tự)" className="min-w-0 flex-1 basis-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:basis-40" />
            <input type="password" autoComplete="new-password" aria-label="Nhập lại mật khẩu mới" value={newPw2} onChange={(e) => { setNewPw2(e.target.value); setPwMsg(null); }} placeholder="Nhập lại" className="min-w-0 flex-1 basis-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:basis-40" />
            <button type="submit" disabled={pwBusy || !newPw} className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-bold text-white hover:bg-slate-900 disabled:opacity-50">{pwBusy ? "Đang đổi…" : "Đổi"}</button>
          </form>
          {pwMsg && <div role={pwMsg.t === "err" ? "alert" : "status"} className={`mt-2 text-xs font-semibold ${pwMsg.t === "err" ? "text-rose-600" : "text-emerald-600"}`}>{pwMsg.m}</div>}
        </div>
      </Card>
      </>}

      {cur === "notify" && <><PushCard userId={user?.id} />{/* 15/12: bỏ Văn phòng AI */}</>}

      {ownerPending && ownerUi && !isOwner && !["account", "notify"].includes(cur) && <OwnerWait />}
      {cur === "features" && isOwner && <FeatureToggles />}
      {cur === "members" && isOwner && <PeoplePerms />}

      {cur === "connect" && isOwner && <>
        <AiImport />
        <AiUsage />
        <div className="-mt-2 px-1 text-[12.5px] text-slate-500">Đội AI ở Văn phòng AI dùng gói Claude (không tính tiền token) — mức tiêu hao và kết nối Facebook, Google, Pancake, Zalo của đội AI xem ở <a href="/van-phong/suc-khoe#chi-phi" className="font-bold text-indigo-600">Vận hành & Kết nối</a>.</div>
        <IcalSettings />
        {/* 01/11: kết nối quản trị THEO THƯƠNG HIỆU (Khách & Dự án → thẻ khách → Kết nối đo lường). Ở đây chỉ còn danh sách tổng (nâng cao) + script Google Ads */}
        <details className="card group !p-0">
          <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 p-4 text-sm font-extrabold text-slate-800">
            <Plug size={16} className="text-indigo-500" /> Tất cả tài khoản quảng cáo (nâng cao)
            <span className="ml-auto hidden text-[11.5px] font-medium text-slate-400 group-open:hidden sm:inline">Gắn / thêm kết nối theo thương hiệu: Khách & Dự án → thẻ khách → Kết nối đo lường</span>
            <ConnHint k="allAds" className="w-full font-normal" />
          </summary>
          <div className="border-t border-slate-100 p-1"><AdsAccounts /></div>
        </details>
      </>}

      {cur === "account" && counts.length > 0 && <Card>
        <SectionTitle action={<Database size={18} className="text-slate-400" />}>Dữ liệu hiện có</SectionTitle>
        <div className="flex flex-wrap gap-2 sm:gap-3">
          {counts.map(([l, n]) => (
            <div key={l} className="min-w-24 flex-1 rounded-xl bg-slate-50 p-3">
              <div className="text-2xl font-extrabold text-slate-800">{n}</div>
              <div className="text-[11px] font-semibold text-slate-400">{l}</div>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700">
          <Cloud size={16} className="mt-0.5 shrink-0" />
          <span>Dữ liệu <b>tự đồng bộ lên đám mây (Supabase)</b> theo tài khoản của anh — đăng nhập máy nào cũng thấy. Vẫn nên <b>tải sao lưu</b> định kỳ cho chắc.</span>
        </div>
      </Card>}

      {cur === "data" && isOwner && (<>
      <Card>
        <SectionTitle action={<ShieldCheck size={18} className="text-emerald-500" />}>Sao lưu & Khôi phục</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={doExport} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-indigo-300 hover:bg-indigo-50/40">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-indigo-100 text-indigo-600"><Download size={20} /></div>
            <div>
              <div className="text-sm font-bold text-slate-800">Tải file sao lưu</div>
              <div className="text-[11px] text-slate-400">Xuất toàn bộ ra file .json</div>
            </div>
          </button>
          <button onClick={() => fileRef.current?.click()} className="flex items-center gap-3 rounded-xl border border-slate-200 p-4 text-left transition hover:border-sky-300 hover:bg-sky-50/40">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-sky-100 text-sky-600"><Upload size={20} /></div>
            <div>
              <div className="text-sm font-bold text-slate-800">Khôi phục từ file</div>
              <div className="text-[11px] text-slate-400">Nhập lại từ file .json đã lưu</div>
            </div>
          </button>
          <input ref={fileRef} type="file" accept="application/json" onChange={doImport} className="hidden" />
        </div>
        {msg && <div role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm font-semibold ${msg.startsWith("✗") ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-600"}`}>{msg}</div>}
      </Card>

      <CloudBackups />

      {/* VÙNG NGUY HIỂM: thu gọn sẵn, phải gõ "ĐẶT LẠI" mới bấm được */}
      <details className="card overflow-hidden border border-rose-100">
        <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-extrabold text-rose-700 sm:px-5"><AlertTriangle size={16} /> Vùng nguy hiểm</summary>
        <div className="border-t border-rose-100 px-4 pb-4 pt-3 sm:px-5">
          <div className="flex items-center gap-1.5 text-sm font-bold text-slate-800"><RotateCcw size={15} className="text-rose-500" /> Đặt lại dữ liệu gốc</div>
          <p className="mt-1 text-[12.5px] text-slate-500">Đưa toàn bộ về dữ liệu gốc từ sheet — <b className="text-rose-600">mọi thay đổi & giao dịch anh nhập thêm sẽ mất</b>. Nên tải file sao lưu trước. Gõ <b>ĐẶT LẠI</b> để mở nút.</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input value={resetTxt} onChange={(e) => setResetTxt(e.target.value)} placeholder='Gõ "ĐẶT LẠI"' className="w-full rounded-xl border border-rose-200 px-3 py-2 text-sm sm:max-w-xs" />
            <button disabled={!resetOk}
              onClick={async () => { if (await ask("Đặt lại toàn bộ dữ liệu về mặc định? Hành động này không hoàn tác được.", { ok: "Đặt lại", danger: true })) { reset(); setResetTxt(""); setMsg("✓ Đã đặt lại dữ liệu gốc."); } }}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700 disabled:opacity-40">
              Đặt lại dữ liệu gốc
            </button>
          </div>
        </div>
      </details>
      </>)}
    </div>
  );
}
