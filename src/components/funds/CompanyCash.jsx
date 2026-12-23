// 11/12/2026: trang Quỹ làm lại (sếp: "giao diện Quỹ quá khó hiểu"). Tiền thật các tài khoản ngân hàng (webhook SePay → qws_bank_tx).
// 14/12: sếp nối nhiều tài khoản (TPBank ••8888, BIDV, MB, Vietinbank…) — thống kê gộp, bấm tên tài khoản để xem riêng; chuyển giữa các tài khoản = nội bộ.
//  1) Quỹ công ty: số dư + thu / chi / còn lại của tháng; công nợ khách chỉ để tham khảo (không cộng vào quỹ).
//  2) Cần anh gán: tiền vào chưa khớp job, tiền ra chưa xếp loại (cả tháng trước) → sếp gán để rà soát.
//  3) Thu theo job · Chi theo loại · danh sách giao dịch (đổi gán được từng dòng).
//  4) Tài khoản & quỹ khác: ngân hàng / tiết kiệm / MoMo / quỹ — sửa + xoá được hết.
// Luật phân loại ở src/lib/tpbank.js (có test).
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight, Info, Landmark, Plus, RefreshCw, Repeat, Settings2, Sparkles, Trash2 } from "lucide-react";
import { Card, formatShort, formatVND } from "../ui.jsx";
import { ask } from "../ConfirmDialog.jsx";
import { useData } from "../../lib/store.jsx";
import { useAuth } from "../../lib/auth.jsx";
import { debtToDate } from "../../lib/selectors.js";
import { vnToday } from "../../lib/vnTime.js";
import { accountsView, addBankTx, clearBankExcept, daysToCover, deleteBankTx, isStat, loadBankCached, peekBankSnap, saveBankSnap, setTxCat, setTxCatMany, setTxNote, toBankTxRow, vnMonth } from "../../lib/bank.js";
import { NOI_BO, THU_KHAC, TOTAL, isBankTx, jobCat, monthBook, txTitle } from "../../lib/tpbank.js";
import AccountsManager from "./AccountsManager.jsx";
import DonutChart from "./DonutChart.jsx";
import ManualSpendModal from "./ManualSpendModal.jsx";
import { SpendCatManager } from "./FundModals.jsx";
import SePayConnect from "./SePayConnect.jsx";
import MissingInstallments from "./MissingInstallments.jsx";

const timeVN = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "—");
const shiftM = (m, d) => { const [y, mo] = m.split("-").map(Number); return new Date(Date.UTC(y, mo - 1 + d, 1)).toISOString().slice(0, 7); };
const monthVi = (m) => `Tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
const signed = (n) => (n > 0 ? "+" : "−") + formatVND(Math.abs(n)).replace(/^-/, "");
const ST = { doing: 0, paused: 1, done: 2 };

// Ô chọn gán 1 giao dịch: tiền vào → job / Thu khác / Nội bộ; tiền ra → danh mục chi / Nội bộ
function AssignSelect({ r, projects, jobLabel, cats, onPick, compact }) {
  const cur = r.t.cat || "";
  const id = `gan-${r.t.id}`;
  if (r.dir === "in") {
    const cand = new Set(r.candidates || []);
    const sorted = [...projects].sort((a, b) => (cand.has(b.id) - cand.has(a.id)) || ((ST[a.status] ?? 3) - (ST[b.status] ?? 3)) || jobLabel(a.id).localeCompare(jobLabel(b.id), "vi"));
    return (
      <select id={id} aria-label="Gán khoản thu vào job" value={cur} onChange={(e) => onPick(r.t, e.target.value)} className={`${compact ? "sm:max-w-40" : "sm:max-w-56"} min-w-0 max-w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:px-1.5 sm:py-1 sm:text-[11px]`}>
        <option value="">{r.kind === "job" && r.auto ? `Tự gán: ${jobLabel(r.jobId)}` : "— Chọn job —"}</option>
        {sorted.map((p) => <option key={p.id} value={jobCat(p.id)}>{cand.has(p.id) ? "★ " : ""}{jobLabel(p.id)}{p.status === "done" ? " (xong)" : ""}</option>)}
        <option value={THU_KHAC}>Thu khác (không thuộc job)</option>
        <option value={NOI_BO}>Nội bộ (tự chuyển / hoàn tiền)</option>
      </select>
    );
  }
  return (
    <select id={id} aria-label="Xếp loại khoản chi" value={cur} onChange={(e) => onPick(r.t, e.target.value)} className={`${compact ? "sm:max-w-36" : "sm:max-w-48"} min-w-0 max-w-full flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:flex-none sm:px-1.5 sm:py-1 sm:text-[11px]`}>
      <option value="">{r.kind === "chi" && r.auto ? `Tự xếp: ${r.cat}` : r.kind === "noibo" && r.auto ? "Tự xếp: Nội bộ" : "— Chi cho việc gì —"}</option>
      {cats.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
      {cur && cur !== NOI_BO && !cats.some((c) => c.name === cur) && <option value={cur}>{cur}</option>}
      <option value={NOI_BO}>Nội bộ (chuyển sang TK của mình)</option>
    </select>
  );
}

// Ô ghi chú ngắn của khoản chi: gõ xong bấm Enter hoặc bấm ra ngoài là lưu
function NoteField({ r, onSave }) {
  const saved = r.t.note || "";
  const [v, setV] = useState(saved);
  useEffect(() => setV(saved), [saved]);
  const commit = () => { if (v.trim() !== saved.trim()) onSave(r.t, v.trim()); };
  return <input id={`ghichu-${r.t.id}`} aria-label="Ghi chú khoản chi" value={v} maxLength={200} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} placeholder="Ghi chú ngắn: chi cho gì, trả ai…" className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 placeholder:text-slate-300 sm:py-1 sm:text-[11px]" />;
}

// 1 giao dịch = 1 dòng gọn (nội dung 1 hàng + giờ / loại); bấm để mở hết nội dung, ghi chú, loại chi
function TxHead({ r, open, onToggle, icon, meta, amountClass }) {
  const body = <>
    {icon}
    <span className="min-w-0 flex-1">
      <span className={`block text-[13px] font-bold leading-snug text-slate-800 sm:text-xs ${open ? "break-words" : "truncate"}`} title={r.t.content || undefined}>{open ? r.t.content || "—" : txTitle(r.t)}</span>
      <span className={`block text-xs text-slate-400 sm:text-[11px] ${open ? "" : "truncate"}`}>{meta}</span>
    </span>
    <span className={`shrink-0 text-sm font-extrabold tabular-nums ${amountClass}`}>{signed(r.t.amount)}</span>
    {onToggle ? <ChevronDown size={14} className={`shrink-0 text-slate-300 transition-transform ${open ? "rotate-180" : ""}`} /> : <span className="w-3.5 shrink-0" />}
  </>;
  if (!onToggle) return <div className="flex items-center gap-3 py-2">{body}</div>;
  return <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full items-center gap-3 py-2 text-left">{body}</button>;
}

const HIDE_KEY = "qws.chiAn";
const HIDE_DEFAULT = ["Chạy Ads cho khách"]; // tiền chạy ads hộ khách: khách trả, không phải chi của công ty
function loadHiddenCats() {
  try { const v = JSON.parse(localStorage.getItem(HIDE_KEY)); if (Array.isArray(v)) return v; } catch { /* dùng mặc định */ }
  return HIDE_DEFAULT;
}

function Bars({ items, total, tone }) {
  if (!items.length) return <div className="py-4 text-center text-xs text-slate-400">Chưa có khoản nào trong tháng</div>;
  return (
    <div className="space-y-2.5">
      {items.map(([k, v, muted]) => (
        // 22/12: tên job nằm riêng 1 dòng trên thanh (trước ô tên 128px cắt mất tên khách / job)
        <div key={k} className="text-xs">
          <div className="flex items-baseline justify-between gap-2">
            <span className={`min-w-0 break-words leading-snug ${muted ? "italic text-slate-400" : "text-slate-600"}`}>{k}</span>
            <span className="shrink-0 font-bold tabular-nums text-slate-700">{formatShort(v)}</span>
          </div>
          <span className="mt-1 block h-2 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${muted ? "bg-slate-300" : tone}`} style={{ width: `${Math.max(3, (v / (total || 1)) * 100)}%` }} /></span>
        </div>
      ))}
    </div>
  );
}

export default function CompanyCash() {
  const { projects = [], spendCats = [], funds = [], fundTx = [], fundSchedules = [], settings, setToast, clearFundsAll, addSpendCat, updateSpendCat, deleteSpendCat } = useData();
  const uid = useAuth().user?.id;
  const [data, setData] = useState(() => peekBankSnap(uid)); // có bản chụp lần trước → vẽ ngay, đọc mới chạy ngầm
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => vnMonth(new Date().toISOString()));
  const [filter, setFilter] = useState("all");
  const [showAllTx, setShowAllTx] = useState(false);
  const [showAllPend, setShowAllPend] = useState(false);
  const [catMgr, setCatMgr] = useState(false);
  const [spendOpen, setSpendOpen] = useState(false);
  // 16/12: sếp "phần chia tỷ lệ phải có bộ lọc, vì các khoản chạy cho khách không được tính vào chi tiêu" → bấm tên loại để ẩn / hiện khỏi biểu đồ tròn.
  const [hideCats, setHideCats] = useState(loadHiddenCats);
  const toggleCat = (name) => setHideCats((h) => { const n = h.includes(name) ? h.filter((x) => x !== name) : [...h, name]; try { localStorage.setItem(HIDE_KEY, JSON.stringify(n)); } catch { /* bỏ qua */ } return n; });
  const [scope, setScope] = useState(null); // 14/12: null = gộp mọi tài khoản đã nối SePay; hoặc đuôi 1 tài khoản
  // 22/12: chọn nhiều khoản chi trong "Cần anh gán" rồi xếp một lượt (trước phải gán từng dòng)
  const [picking, setPicking] = useState(false);
  const [sel, setSel] = useState(() => new Set());
  const [bulkCat, setBulkCat] = useState("");
  // 22/12 (sếp duyệt): mỗi giao dịch 1 dòng, bấm mới mở ghi chú + loại chi; chữ giải thích cất sau nút ⓘ
  const [openRow, setOpenRow] = useState(null);
  const [info, setInfo] = useState(false);
  const toggleRow = (k) => setOpenRow((o) => (o === k ? null : k));

  const need = Math.max(400, daysToCover(month)); // khoản chưa gán của các tháng trước cũng phải hiện
  const load = useCallback(async (force = false) => {
    setBusy(true);
    try { const d = await loadBankCached(need, { force }); setData(d); saveBankSnap(uid, d); setErr(""); } catch (e) { setErr(e.message || "Không đọc được dữ liệu ngân hàng"); } finally { setBusy(false); }
  }, [need, uid]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 60_000); // giao dịch mới vào qua webhook → 1 phút tự cập nhật
    return () => clearInterval(t);
  }, [load]);

  useEffect(() => { if (data) { try { performance.mark("qws-bank-card"); } catch { /* bỏ qua */ } } }, [!!data]); // eslint-disable-line react-hooks/exhaustive-deps
  const txs = useMemo(() => data?.txs || [], [data]);
  const views = useMemo(() => accountsView(data?.accounts, txs, month), [data, txs, month]);
  const total = views.find((a) => a.tail === TOTAL.tail) || null;
  const others = views.filter((a) => a.tail !== TOTAL.tail);
  const book = useMemo(() => monthBook(txs, projects, month, scope), [txs, projects, month, scope]);
  // Các tài khoản đã có giao dịch ngân hàng (SePay) — mỗi cái 1 "ô" để xem riêng; số dư tổng = cộng số dư các tài khoản có số dư
  const live = useMemo(() => views.filter((a) => a.count > 0), [views]);
  const scoped = scope ? live.find((a) => a.tail === scope) || null : null;
  const withBal = live.filter((a) => a.balance != null);
  const sumBal = withBal.length ? withBal.reduce((s, a) => s + a.balance, 0) : null;
  const acctName = (tail) => views.find((a) => a.tail === tail)?.name || `••${tail}`;
  const byId = useMemo(() => Object.fromEntries(projects.map((p) => [p.id, p])), [projects]);
  const jobLabel = useCallback((id) => { const p = byId[id]; return p ? `${p.customerName || "?"} · ${p.name || "job"}` : "Job đã xoá"; }, [byId]);
  const debt = useMemo(() => debtToDate(projects, vnToday()), [projects]);
  const hasTotalTx = txs.some((t) => isBankTx(t));
  const lastTx = txs.find((t) => isBankTx(t) && t.amount);

  const pick = async (t, cat) => {
    setData((d) => ({ ...d, txs: d.txs.map((x) => (x.id === t.id ? { ...x, cat: cat || null } : x)) }));
    try { await setTxCat(t.id, cat); } catch (e) { setToast?.({ text: "Chưa lưu được: " + e.message }); load(true); }
  };

  const closePicking = () => { setPicking(false); setSel(new Set()); setBulkCat(""); };
  const toggleSel = (id) => setSel((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });
  const applyBulk = async (ids) => {
    const cat = bulkCat;
    if (!ids.length || !cat) return;
    const set = new Set(ids);
    setData((d) => ({ ...d, txs: d.txs.map((x) => (set.has(x.id) ? { ...x, cat } : x)) }));
    closePicking();
    try { await setTxCatMany(ids, cat); setToast?.({ text: `Đã xếp ${ids.length} khoản vào ${cat === NOI_BO ? "Nội bộ" : cat}` }); } catch (e) { setToast?.({ text: "Chưa lưu được: " + e.message }); load(true); }
  };

  const saveNote = async (t, note) => {
    setData((d) => ({ ...d, txs: d.txs.map((x) => (x.id === t.id ? { ...x, note: note || null } : x)) }));
    try { await setTxNote(t.id, note); } catch (e) { setToast?.({ text: "Chưa lưu được ghi chú: " + e.message }); load(true); }
  };

  // 14/12: sếp tự ghi khoản chi (tiền mặt / TK khác) để thống kê; xoá được khi ghi nhầm
  const saveManualSpend = async (v) => {
    try {
      await addBankTx([toBankTxRow({ type: "out", amount: v.amount, date: v.date, note: v.note || v.cat, cat: v.cat, tail: TOTAL.tail, bank: TOTAL.bank, stat: true })]);
      setToast?.({ text: "Đã ghi khoản chi" }); load(true);
    } catch (e) { setToast?.({ text: "Chưa ghi được: " + e.message }); throw e; }
  };
  const delManualSpend = async (t) => {
    if (!(await ask(`Xoá khoản chi ${formatVND(Math.abs(t.amount))} (${t.content || "không ghi chú"})?`, { danger: true, ok: "Xoá" }))) return;
    try { await deleteBankTx(t.id); load(true); } catch (e) { setToast?.({ text: "Chưa xoá được: " + e.message }); }
  };

  // Dọn dữ liệu quỹ cũ (sếp duyệt 11/12, đã sao lưu ra máy) — hiện tới khi dọn xong
  const oldBank = (data?.accounts || []).filter((a) => a.tail !== TOTAL.tail);
  const oldBankTx = txs.filter((t) => t.account_tail !== TOTAL.tail).length;
  const oldBlob = funds.length + fundTx.length + fundSchedules.length;
  const showReset = !settings?.fundResetAt && data && (oldBlob > 0 || oldBank.length > 0);
  const resetOld = async () => {
    const msg = `Xoá hết dữ liệu quỹ cũ: ${funds.length} quỹ phân bổ, ${fundTx.length} phiếu quỹ, ${fundSchedules.length} lịch chuyển, ${oldBank.length} tài khoản ngân hàng / MoMo / tiết kiệm và ${oldBankTx} giao dịch của chúng? Không hoàn tác được trong app (bản sao lưu 11/12 nằm ở máy Mac).`;
    if (!(await ask(msg, { danger: true, ok: "Xoá hết dữ liệu cũ" }))) return;
    try { await clearBankExcept(TOTAL.tail); clearFundsAll(new Date().toISOString()); setToast?.({ text: "Đã xoá dữ liệu quỹ cũ" }); load(true); } catch (e) { setToast?.({ text: "Chưa xoá được: " + e.message }); load(true); }
  };

  const rows = book.rows.filter((r) => filter === "all" || (filter === "in" ? r.dir === "in" : r.dir === "out"));
  const pend = showAllPend ? book.pending : book.pending.slice(0, 8);
  const pendOut = book.pending.filter((r) => r.dir === "out");
  const chosen = pendOut.filter((r) => sel.has(r.t.id)).map((r) => r.t.id); // chỉ tính khoản còn đang chờ (đổi tài khoản / số mới về)
  const bulkOn = picking && pendOut.length > 0;
  const jobItems = [...Object.entries(book.byJob).map(([id, v]) => [jobLabel(id), v]).sort((a, b) => b[1] - a[1]),
    ...(book.rows.some((r) => r.kind === "khac") ? [[THU_KHAC, book.rows.filter((r) => r.kind === "khac").reduce((a, r) => a + r.t.amount, 0)]] : []),
    ...(book.rows.some((r) => r.kind === "can" && r.dir === "in") ? [["Chưa gán job", book.rows.filter((r) => r.kind === "can" && r.dir === "in").reduce((a, r) => a + r.t.amount, 0), true]] : [])];
  const catItems = [...Object.entries(book.byCat).sort((a, b) => b[1] - a[1]),
    ...(book.rows.some((r) => r.kind === "can" && r.dir === "out") ? [["Chưa xếp loại", book.rows.filter((r) => r.kind === "can" && r.dir === "out").reduce((a, r) => a - r.t.amount, 0), true]] : [])];
  // Gán nhanh 1 chạm: 4 loại chi hay dùng nhất tháng này (nếu chưa đủ thì lấy theo thứ tự danh mục)
  const quickCats = [...new Set([...Object.entries(book.byCat).sort((a, b) => b[1] - a[1]).map(([k]) => k), ...spendCats.map((c) => c.name)])].filter((k) => k && k !== NOI_BO).slice(0, 4);
  const catHidden = catItems.filter(([k]) => hideCats.includes(k));
  const catShown = catItems.filter(([k]) => !hideCats.includes(k));
  const hiddenSum = catHidden.reduce((a, [, v]) => a + v, 0);
  const net = book.thu - book.chi;
  const curM = vnMonth(new Date().toISOString());

  if (!data && !err) return <Card><div className="flex items-center gap-2 py-6 text-sm text-slate-400"><RefreshCw size={15} className="animate-spin" /> Đang tải quỹ công ty…</div></Card>;

  return (
    <div className="space-y-4">
      {showReset && (
        <div className="mx-3 rounded-2xl border border-rose-200 bg-rose-50 p-3.5 sm:mx-0">
          <div className="text-sm font-extrabold text-rose-800">Dữ liệu quỹ kiểu cũ vẫn còn</div>
          <div className="mt-0.5 text-xs text-rose-700">{funds.length} quỹ phân bổ · {fundTx.length} phiếu quỹ · {oldBank.length} tài khoản (ngân hàng, MoMo, tiết kiệm) · {oldBankTx} giao dịch. Đã sao lưu ra máy ngày 11/12. Xoá để bắt đầu lại theo cách mới.</div>
          <button onClick={resetOld} className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"><Trash2 size={13} /> Xoá hết dữ liệu cũ</button>
        </div>
      )}
      {err && <div className="mx-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 sm:mx-0">Không đọc được dữ liệu ngân hàng: {err}<button onClick={() => load(true)} disabled={busy} className="rounded-lg bg-white px-2 py-1 ring-1 ring-rose-200 hover:bg-rose-100 disabled:opacity-50">Thử lại</button></div>}

      {/* 1. Quỹ công ty */}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Landmark size={16} className="text-indigo-600" /> Tiền các tài khoản
              <button type="button" onClick={() => setInfo((v) => !v)} aria-expanded={info} aria-label="Cách tính thu, chi" title="Cách tính thu, chi" className="-m-1 rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"><Info size={14} /></button></div>
            <div className="text-[11px] text-slate-400">{scoped ? scoped.name : live.length > 1 ? `Gộp ${live.length} tài khoản ngân hàng` : `${total?.name || "TPBank"} ••${TOTAL.tail}`} · tự ghi từ SePay{lastTx ? ` · giao dịch mới nhất ${timeVN(lastTx.sent_at)}` : ""}</div>
            {(() => { const bal = scoped ? scoped.balance : sumBal; const at = scoped ? scoped.balanceAt : null; return (<>
              <div className="mt-2 text-3xl font-extrabold tabular-nums text-slate-900">{bal != null ? formatVND(bal) : "—"}</div>
              <div className="text-[11px] text-slate-400">{bal != null ? (scoped ? `Số dư theo ngân hàng lúc ${timeVN(at)}` : "Cộng số dư các tài khoản đang có số dư") : "Chưa có số dư — hiện khi ngân hàng báo giao dịch đầu tiên"}</div></>); })()}
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setMonth(shiftM(month, -1))} aria-label="Tháng trước" title="Tháng trước" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronLeft size={16} /></button>
            <span className="min-w-24 text-center text-xs font-bold text-slate-700">{monthVi(month)}</span>
            <button onClick={() => setMonth(shiftM(month, 1))} disabled={month >= curM} aria-label="Tháng sau" title="Tháng sau" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={16} /></button>
            <button onClick={() => load(true)} disabled={busy} aria-label="Tải lại" title="Tải lại" className="ml-1 rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={busy ? "animate-spin" : ""} /></button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50 p-2.5"><div className="text-[10px] font-bold uppercase text-emerald-700">Thu vào</div><div className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-700">{formatShort(book.thu)}</div></div>
          <div className="rounded-xl bg-rose-50 p-2.5"><div className="text-[10px] font-bold uppercase text-rose-700">Chi ra</div><div className="mt-0.5 text-base font-extrabold tabular-nums text-rose-700">{formatShort(book.chi)}</div>{hiddenSum > 0 && <div className="text-[10px] font-semibold text-rose-700">thật {formatShort(Math.max(0, book.chi - hiddenSum))}</div>}</div>
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-[10px] font-bold uppercase text-slate-500">Còn lại</div><div className={`mt-0.5 text-base font-extrabold tabular-nums ${net < 0 ? "text-rose-700" : "text-slate-900"}`}>{net < 0 ? "−" : ""}{formatShort(Math.abs(net))}</div></div>
        </div>
        {info && <div className="mt-2 flex flex-col gap-1 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
          {hiddenSum > 0 && <span className="font-semibold text-slate-700">Chi tiêu thật {formatShort(Math.max(0, book.chi - hiddenSum))} · không tính {catHidden.map(([k]) => k).join(", ")} ({formatShort(hiddenSum)})</span>}
          {book.noiBo > 0 && <span>Chuyển nội bộ {formatShort(book.noiBo)} (không tính thu / chi)</span>}
          {book.fromProject > 0 && <span className="font-semibold text-emerald-700">Thu vào gồm {formatShort(book.fromProject)} đã nhận ghi ở dự án, chưa thấy về TPBank</span>}
          <span>Thu vào là tiền đã nhận. Ô “Thu nhập” ở Tổng quan cộng các đợt job (kể cả chưa thu) nên khác số này.</span>
          <span>Khách còn nợ {formatShort(debt)} · chỉ tham khảo, không cộng vào quỹ</span>
          {book.pending.length > 0 && <span>“Cần anh gán”: gán 1 lần, lần sau nội dung giống vậy tự gán. Riêng nạp ví và chuyển tiền chỉ ghi "… chuyen tien" thì máy không tự học được.</span>}
        </div>}
        {live.length > 1 && (
          <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="Chọn tài khoản xem">
            {[[null, "Tất cả", sumBal], ...live.map((a) => [a.tail, a.name, a.balance])].map(([k, name, bal]) => (
              <button key={k || "all"} type="button" onClick={() => setScope(k)} aria-pressed={scope === k} className={`min-w-0 max-w-full rounded-full px-3 py-1 text-[11px] font-bold ${scope === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}>
                <span className="truncate">{name}</span>{bal != null && <span className={`ml-1.5 tabular-nums ${scope === k ? "text-slate-300" : "text-slate-400"}`}>{formatShort(bal)}</span>}
              </button>
            ))}
          </div>
        )}
        {/* 23/12: đã có giao dịch thì nút nối thêm nằm trong khối "Tài khoản & quỹ khác", khỏi lặp 2 chỗ */}
        {!hasTotalTx && <SePayConnect setToast={setToast} />}
      </Card>

      {!scope && <MissingInstallments book={book} month={month} jobLabel={jobLabel} onPick={pick} />}

      {/* 2. Cần anh gán */}
      {book.pending.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/40">
          <div className="flex items-center justify-between gap-2">
            <div className="text-sm font-extrabold text-amber-900">Cần anh gán · {book.pending.length} khoản</div>
            {pendOut.length > 1 && <button type="button" onClick={() => (picking ? closePicking() : setPicking(true))} className="shrink-0 self-start whitespace-nowrap rounded-lg bg-white px-2.5 py-1.5 text-[12px] font-bold text-amber-800 ring-1 ring-amber-200 hover:bg-amber-100">{picking ? "Thôi" : "Chọn nhiều"}</button>}
          </div>
          {bulkOn && (
            <div className="mt-2 divide-y divide-amber-100">
              <label className="flex cursor-pointer items-center gap-3 py-2 text-[12.5px] font-bold text-slate-700">
                <input type="checkbox" checked={chosen.length === pendOut.length} onChange={(e) => setSel(e.target.checked ? new Set(pendOut.map((r) => r.t.id)) : new Set())} className="h-4 w-4 shrink-0 accent-amber-600" />
                Chọn tất cả {pendOut.length} khoản chi
              </label>
              {pendOut.map((r) => (
                <label key={r.t.id} className="flex cursor-pointer items-center gap-3 py-2.5">
                  <input type="checkbox" checked={sel.has(r.t.id)} onChange={() => toggleSel(r.t.id)} className="h-4 w-4 shrink-0 accent-amber-600" />
                  <span className="min-w-0 flex-1"><span className="line-clamp-3 break-words text-[13px] font-bold leading-snug text-slate-800 sm:text-xs">{r.t.content || "—"}</span><span className="block text-xs text-slate-500 sm:text-[11px]">{timeVN(r.t.sent_at)}{r.t.note ? ` · ${r.t.note}` : ""}</span></span>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-rose-600">{signed(r.t.amount)}</span>
                </label>
              ))}
            </div>
          )}
          {bulkOn && (
            <div className="sticky bottom-[calc(5rem+env(safe-area-inset-bottom,0px))] z-10 mt-1 flex flex-wrap items-center gap-2 rounded-xl bg-white p-2 shadow-md ring-1 ring-amber-200 lg:bottom-3">
              <select id="gan-nhieu" aria-label="Loại chi cho các khoản đã chọn" value={bulkCat} onChange={(e) => setBulkCat(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs">
                <option value="">— Chi cho việc gì —</option>
                {spendCats.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
                <option value={NOI_BO}>Nội bộ (chuyển sang TK của mình)</option>
              </select>
              <button type="button" onClick={() => applyBulk(chosen)} disabled={!chosen.length || !bulkCat} className="whitespace-nowrap rounded-lg bg-amber-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">Xếp {chosen.length} khoản</button>
            </div>
          )}
          {!bulkOn && <div className="mt-2 divide-y divide-amber-100">
            {pend.map((r) => {
              const k = `p:${r.t.id}`, on = openRow === k;
              return (
                <div key={r.t.id}>
                  <TxHead r={r} open={on} onToggle={() => toggleRow(k)} amountClass={r.dir === "in" ? "text-emerald-600" : "text-rose-600"}
                    icon={<span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${r.dir === "in" ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"}`}>{r.dir === "in" ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span>}
                    meta={<>{timeVN(r.t.sent_at)}{vnMonth(r.t.sent_at) !== month && ` · ${monthVi(vnMonth(r.t.sent_at))}`}{r.t.note ? ` · ${r.t.note}` : ""}</>} />
                  {on && <div className="space-y-1.5 pb-3 pl-10">
                    {r.dir === "out" && <NoteField r={r} onSave={saveNote} />}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(r.candidates || []).slice(0, 2).map((id) => <button key={id} onClick={() => pick(r.t, jobCat(id))} className="max-w-full truncate rounded-lg bg-indigo-50 px-2.5 py-1.5 text-xs font-bold text-indigo-600 hover:bg-indigo-100 sm:px-2 sm:py-1 sm:text-[11px]" title="Gán vào job này">✓ {jobLabel(id)}</button>)}
                      {r.dir === "out" && quickCats.map((c) => <button key={c} onClick={() => pick(r.t, c)} className="max-w-full truncate rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 sm:px-2 sm:py-1 sm:text-[11px]" title="Xếp khoản chi này vào loại này">{c}</button>)}
                      <AssignSelect r={r} projects={projects} jobLabel={jobLabel} cats={spendCats} onPick={pick} />
                    </div>
                  </div>}
                </div>
              );
            })}
          </div>}
          {!bulkOn && book.pending.length > 8 && <button onClick={() => setShowAllPend((v) => !v)} className="mt-1 w-full rounded-xl bg-white/70 py-2 text-[12px] font-bold text-amber-800 hover:bg-white">{showAllPend ? "Thu gọn" : `Xem thêm ${book.pending.length - 8} khoản`}</button>}
        </Card>
      )}

      {/* 3. Thu theo job / Chi theo loại */}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <div className="mb-2 flex items-baseline justify-between gap-2"><div className="text-sm font-extrabold text-slate-900">Thu theo job</div><div className="text-[11px] text-slate-400">{monthVi(month)} · {formatShort(book.thu)}</div></div>
          <Bars items={jobItems} total={book.thu} tone="bg-emerald-400" />
        </Card>
        <Card>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1"><div className="text-sm font-extrabold text-slate-900">Chi theo loại <span className="text-[11px] font-semibold text-slate-400">{monthVi(month)}</span></div><div className="flex items-center gap-3"><button onClick={() => setSpendOpen(true)} className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-rose-600 hover:text-rose-700"><Plus size={12} /> Ghi khoản chi</button><button onClick={() => setCatMgr(true)} className="inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-bold text-slate-400 hover:text-slate-700"><Settings2 size={12} /> Danh mục chi</button></div></div>
          {catItems.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc loại chi hiện trong biểu đồ">
              <span className="text-[11px] font-semibold text-slate-400">Tính vào chi:</span>
              {catItems.map(([k, v]) => { const off = hideCats.includes(k); return (
                <button key={k} type="button" onClick={() => toggleCat(k)} aria-pressed={!off} title={off ? "Đang không tính — bấm để tính lại" : "Bấm để không tính loại này"}
                  className={`max-w-full truncate rounded-full px-2.5 py-1 text-[11px] font-bold ${off ? "bg-slate-100 text-slate-400 line-through hover:bg-slate-200" : "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 hover:bg-indigo-100"}`}>{k} · {formatShort(v)}</button>
              ); })}
            </div>
          )}
          <DonutChart items={catShown} label="Chi theo loại" totalLabel={catHidden.length ? "Tổng chi (đã lọc)" : "Tổng chi"} empty={catHidden.length ? "Mọi loại đang bị ẩn — bấm tên loại ở trên để tính lại" : undefined} />
          {catHidden.length > 0 && <div className="mt-2 text-[11px] text-slate-400">Không tính: {catHidden.map(([k]) => k).join(", ")} ({formatShort(hiddenSum)})</div>}
        </Card>
      </div>

      {/* 4. Giao dịch tháng */}
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-extrabold text-slate-900">Giao dịch {monthVi(month).toLowerCase()} <span className="text-slate-400">({book.rows.length})</span></div>
          <div className="flex gap-1">
            {[["all", "Tất cả"], ["in", "Thu"], ["out", "Chi"]].map(([k, l]) => <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k} className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${filter === k ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>{l}</button>)}
          </div>
        </div>
        <div className="mt-2 divide-y divide-slate-50">
          {rows.length === 0 && <div className="py-6 text-center text-xs text-slate-400">Chưa có giao dịch trong {monthVi(month).toLowerCase()}.</div>}
          {(showAllTx ? rows : rows.slice(0, 15)).map((r) => {
            const label = r.kind === "job" ? jobLabel(r.jobId) : r.kind === "khac" ? THU_KHAC : r.kind === "noibo" ? "Nội bộ" : r.kind === "chi" ? r.cat : r.dir === "in" ? "Chưa gán job" : "Chưa xếp loại";
            const k = `t:${r.t.id}`, on = openRow === k;
            return (
              <div key={r.t.id}>
                <TxHead r={r} open={on} onToggle={r.fromProject ? null : () => toggleRow(k)} amountClass={r.kind === "noibo" ? "text-slate-400" : r.dir === "in" ? "text-emerald-600" : "text-rose-600"}
                  icon={<span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${r.kind === "noibo" ? "bg-slate-100 text-slate-500" : r.dir === "in" ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>{r.kind === "noibo" ? <Repeat size={13} /> : r.dir === "in" ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span>}
                  meta={<>{timeVN(r.t.sent_at)} · <span className={r.kind === "can" ? "font-bold text-amber-600" : "text-slate-600"}>{label}</span>{live.length > 1 && !r.fromProject && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500">{acctName(r.t.account_tail)}</span>}{r.auto && <span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-indigo-50 px-1.5 text-[10px] font-bold text-indigo-500" title={r.how ? `Tự gán theo ${r.how}` : "Tự xếp theo lần trước"}><Sparkles size={9} /> tự</span>}{r.fromProject && <span className="ml-1.5 rounded-full bg-emerald-50 px-1.5 text-[10px] font-bold text-emerald-600" title="Lần thu ghi ở dự án, chưa thấy tiền về TPBank. Sửa hoặc xoá ở Khách & Dự án">từ dự án</span>}{isStat(r.t) && <span className="ml-1.5 rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500" title="Sếp ghi tay để thống kê, không đổi số dư TPBank">ghi tay</span>}{r.t.note ? ` · ${r.t.note}` : ""}</>} />
                {on && <div className="space-y-1.5 pb-3 pl-10">
                  {r.kind === "chi" && <NoteField r={r} onSave={saveNote} />}
                  <div className="flex items-center gap-1"><AssignSelect r={r} projects={projects} jobLabel={jobLabel} cats={spendCats} onPick={pick} compact />{isStat(r.t) && <button onClick={() => delManualSpend(r.t)} aria-label="Xoá khoản chi ghi tay" title="Xoá khoản chi này (ghi nhầm)" className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} /></button>}</div>
                </div>}
              </div>
            );
          })}
          {rows.length > 15 && <button onClick={() => setShowAllTx((v) => !v)} className="mt-1 w-full rounded-xl bg-slate-50 py-2 text-[12px] font-bold text-slate-600 hover:bg-slate-100">{showAllTx ? "Thu gọn" : `Xem thêm ${rows.length - 15} giao dịch`}</button>}
        </div>
      </Card>

      {/* 5. Tài khoản & quỹ khác */}
      <AccountsManager total={total} others={others} accounts={data?.accounts || []} onChanged={() => load(true)} setToast={setToast} collapsible extra={hasTotalTx ? <SePayConnect setToast={setToast} hasTx /> : null} />

      {spendOpen && <ManualSpendModal cats={spendCats} onManage={() => setCatMgr(true)} onClose={() => setSpendOpen(false)} onSave={saveManualSpend} defaultDate={month === curM ? undefined : `${month}-15`} />}
      {catMgr && <SpendCatManager cats={spendCats} onAdd={addSpendCat} onUpdate={updateSpendCat} onDelete={deleteSpendCat} onClose={() => setCatMgr(false)} />}
    </div>
  );
}
