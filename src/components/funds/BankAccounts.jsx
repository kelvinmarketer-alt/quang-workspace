// 01/12/2026: Quỹ ngân hàng — mỗi tài khoản / quỹ nhóm Techcombank là 1 quỹ; số dư + tiền vào/ra lấy từ tin báo biến động số dư
// (bộ nghe Zalo trên máy bàn ghi vào qws_bank_tx). Chỉ chủ tài khoản thấy. Xem src/lib/bank.js.
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Camera, ShoppingBag, Check, ChevronLeft, ChevronRight, Landmark, Pencil, Plus, RefreshCw, Repeat, Trash2, Wallet, Wifi, WifiOff, X } from "lucide-react";
import { Badge, Card, MoneyInput, formatShort, formatVND } from "../ui.jsx";
import { num } from "./fundUtil.js";
import { KIND_LABEL, MOMO, accountsView, isMomo, kindOf, nextMomoTail, tailLabel, catIndex, daysToCover, deleteBankTx, internalIds, isManualTx, isSnap, isZaloTx, loadBankCached, monthSummary, deleteSnapshot, saveAccount, saveBalanceSnapshot, setTxCat, suggestCat, vnMonth } from "../../lib/bank.js";
import { BankBalanceImageModal, BankTxImageModal } from "./BankImageModals.jsx";
import MomoAddModal from "./MomoAddModal.jsx";
import { ask } from "../ConfirmDialog.jsx";
import { useData } from "../../lib/store.jsx";

const timeVN = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "—");
const shiftM = (m, d) => { const [y, mo] = m.split("-").map(Number); const t = new Date(Date.UTC(y, mo - 1 + d, 1)); return t.toISOString().slice(0, 7); };
const monthVi = (m) => `Tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
const signed = (n) => (n > 0 ? "+" : "−") + formatVND(Math.abs(n)).replace(/^-/, "");

export default function BankAccounts({ cats = [], setToast, settings, onManageCats }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [month, setMonth] = useState(() => vnMonth(new Date().toISOString()));
  const [txAll, setTxAll] = useState(false); // 09/12: lịch sử chỉ hiện 10 giao dịch đầu, bấm "Xem thêm" mới mở hết
  const [showEmpty, setShowEmpty] = useState(false); // 09/12: tài khoản chưa có số dư gập lại
  const { setSettings } = useData();
  // 02/12: tài khoản sếp hay chi tiêu (lưu trong cài đặt, không ghi số vào code) → đứng đầu, mặc định khi thêm giao dịch + khi xem dòng tiền
  const spendTail = settings?.bankSpendTail || null;
  const [sel, setSel] = useState(spendTail); // tài khoản đang lọc
  useEffect(() => { if (spendTail) setSel(spendTail); }, [spendTail]); // cài đặt tải xong sau → vẫn mở đúng TK chi tiêu
  const setSpend = (tail) => { const t = spendTail === tail ? null : tail; setSettings({ bankSpendTail: t }); setSel(t); setToast?.({ text: t ? "Đã đặt làm tài khoản chi tiêu" : "Đã bỏ đánh dấu tài khoản chi tiêu" }); };
  const [edit, setEdit] = useState(null); // { tail, name }
  const [balEdit, setBalEdit] = useState(null); // { tail, value } — sửa số dư tay (chuyển giữa các quỹ của sếp ngân hàng không báo)
  const [balImg, setBalImg] = useState(false); // 02/12: cập nhật số dư các quỹ từ ảnh
  const [txImg, setTxImg] = useState(null); // 02/12: { tail } — thêm giao dịch từ ảnh / nhập tay
  const [momoAdd, setMomoAdd] = useState(false); // 07/12: thêm quỹ MoMo

  // 02/12: đọc đủ tới tháng đang xem (trước cố định 120 ngày → lùi tháng cũ trống); tự tải lại 5 phút/lần (trước 1 phút)
  // 03/12: đọc qua bộ nhớ đệm dùng chung (lib/bank.js loadBankCached) — lùi/tiến tháng đã đọc đủ thì không gọi lại; bấm Tải lại / Thử lại = đọc mới
  const need = daysToCover(month);
  const load = useCallback(async (force = false) => {
    setBusy(true);
    try { setData(await loadBankCached(need, { force })); setErr(""); } catch (e) { setErr(e.message || "Không đọc được dữ liệu ngân hàng"); } finally { setBusy(false); }
  }, [need]);
  const reload = useCallback(() => load(true), [load]);
  useEffect(() => {
    load();
    const t = setInterval(() => { if (!document.hidden) load(); }, 5 * 60_000);
    const vis = () => { if (!document.hidden) load(); };
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [load]);

  const txs = useMemo(() => data?.txs || [], [data]);
  const ownTails = useMemo(() => (data?.accounts || []).map((a) => a.tail), [data]);
  const internal = useMemo(() => internalIds(txs, ownTails), [txs, ownTails]);
  const accounts = useMemo(() => accountsView(data?.accounts, txs, month, internal).sort((x, y) => (y.tail === spendTail) - (x.tail === spendTail)), [data, txs, month, internal, spendTail]);
  const sum = useMemo(() => monthSummary(sel ? txs.filter((t) => t.account_tail === sel) : txs, month, internal), [txs, month, internal, sel]);
  const list = useMemo(() => txs.filter((t) => !isSnap(t) && vnMonth(t.sent_at) === month && (!sel || t.account_tail === sel)), [txs, month, sel]);
  const snapList = useMemo(() => (sel ? txs.filter((t) => isSnap(t) && t.account_tail === sel).slice(0, 12) : []), [txs, sel]);
  const cIdx = useMemo(() => catIndex(txs), [txs]);
  const nameOf = useMemo(() => Object.fromEntries(accounts.map((a) => [a.tail, a.name])), [accounts]);
  const total = accounts.reduce((s, a) => s + (a.balance || 0), 0); // 07/12: gồm cả quỹ thành viên — Tài sản cũng cộng đủ
  const memberTotal = accounts.filter((a) => a.kind === "member").reduce((s, a) => s + (a.balance || 0), 0);
  const momoTotal = accounts.filter(isMomo).reduce((s, a) => s + (a.balance || 0), 0);
  const lsn = data?.listener;
  const lsnOk = lsn && lsn.ok && Date.now() - new Date(lsn.updated_at) < 15 * 60_000;
  // 02/12: 14 ngày không có tin ngân hàng nào từ Zalo → đang cập nhật bằng ảnh / tay, đừng báo "Đang tự cập nhật" (gây hiểu nhầm)
  const zaloRecent = txs.some((t) => isZaloTx(t) && Date.now() - new Date(t.sent_at) < 14 * 86400_000);

  const pickCat = async (t, cat) => {
    setData((d) => ({ ...d, txs: d.txs.map((x) => (x.id === t.id ? { ...x, cat } : x)) }));
    try { await setTxCat(t.id, cat); } catch (e) { setToast?.({ text: "Chưa lưu được danh mục: " + e.message }); load(); }
  };
  const rename = async () => {
    const name = edit.name.trim();
    if (!name) return setEdit(null);
    setData((d) => ({ ...d, accounts: d.accounts.some((a) => a.tail === edit.tail) ? d.accounts.map((a) => (a.tail === edit.tail ? { ...a, name } : a)) : [...d.accounts, { tail: edit.tail, name, kind: "main", sort: 50 }] }));
    const tail = edit.tail;
    setEdit(null);
    try { await saveAccount(tail, { name }); } catch (e) { setToast?.({ text: "Chưa lưu được tên: " + e.message }); load(); }
  };

  const saveBalance = async () => {
    const { tail, value } = balEdit;
    const cur = (data?.accounts || []).find((a) => a.tail === tail) || null;
    const n = num(value);
    setBalEdit(null);
    if (!(n >= 0) || value === "") return;
    const at = new Date().toISOString();
    setData((d) => ({ ...d, accounts: d.accounts.some((a) => a.tail === tail) ? d.accounts.map((a) => (a.tail === tail ? { ...a, opening_balance: n, opening_at: at } : a)) : [...d.accounts, { tail, name: `Tài khoản ••${tail}`, kind: "main", sort: 50, opening_balance: n, opening_at: at }] }));
    try { await saveBalanceSnapshot(tail, n, at, "sửa tay", {}, cur); setToast?.({ text: `Đã cập nhật số dư ${cur?.name || "••" + tail}` }); load(); } catch (e) { setToast?.({ text: "Chưa lưu được số dư: " + e.message }); load(); }
  };

  // 07/12: thêm quỹ MoMo — ghi tài khoản (bank = MOMO) + 1 mốc số dư; sếp là chủ quỹ nên tính vào tiền của sếp
  const addMomo = async ({ name, balance }) => {
    const tail = nextMomoTail(data?.accounts);
    const at = new Date().toISOString();
    const sort = 30 + (data?.accounts || []).filter(isMomo).length;
    const extra = { bank: MOMO, name, kind: "group", sort };
    setData((d) => ({ ...d, accounts: [...d.accounts, { tail, ...extra, opening_balance: balance, opening_at: at }] }));
    try { await saveBalanceSnapshot(tail, balance, at, "nhập tay", extra, null); setToast?.({ text: `Đã thêm quỹ MoMo "${name}"` }); load(true); } catch (e) { setToast?.({ text: "Chưa thêm được quỹ: " + e.message }); load(true); }
  };
  const hideFund = async (a) => {
    if (!(await ask(`Ẩn quỹ "${a.name}" khỏi danh sách? Số dư quỹ này cũng thôi cộng vào Tài sản.`, { danger: true, ok: "Ẩn quỹ" }))) return;
    setData((d) => ({ ...d, accounts: d.accounts.filter((x) => x.tail !== a.tail) }));
    if (sel === a.tail) setSel(null);
    try { await saveAccount(a.tail, { hidden: true }); setToast?.({ text: `Đã ẩn quỹ "${a.name}"` }); load(true); } catch (e) { setToast?.({ text: "Chưa ẩn được: " + e.message }); load(true); }
  };

  const delTx = async (t) => {
    if (!(await ask(isSnap(t) ? `Xoá mốc số dư ${formatVND(t.balance)} lúc ${timeVN(t.sent_at)}? Số dư quỹ tính lại theo mốc trước đó.` : `Xoá giao dịch ${t.amount != null ? signed(t.amount) : ""} "${t.content || ""}"? Số dư quỹ tính lại theo.`, { danger: true, ok: "Xoá" }))) return;
    setData((d) => ({ ...d, txs: d.txs.filter((x) => x.id !== t.id) }));
    try {
      if (isSnap(t)) { const prev = await deleteSnapshot(t, txs); setToast?.({ text: prev ? `Đã xoá · số dư về mốc ${timeVN(prev.sent_at)}` : "Đã xoá · không còn mốc nào, số dư tính theo tin ngân hàng (nếu có)" }); load(); }
      else await deleteBankTx(t.id);
    } catch (e) { setToast?.({ text: "Chưa xoá được: " + e.message }); load(); }
  };

  if (!data && !err) return <Card><div className="flex items-center gap-2 py-6 text-sm text-slate-400"><RefreshCw size={15} className="animate-spin" /> Đang tải quỹ ngân hàng…</div></Card>;

  // 09/12: TK chưa từng có số dư + không giao dịch tháng này (••3333, ••4011) chiếm 2 thẻ trống → gập vào 1 dòng
  const isEmptyAcc = (a) => (a.balance == null || a.balance === 0) && !a.last && !(a.monthIn > 0 || a.monthOut > 0) && sel !== a.tail;
  const groups = ["main", "group", "momo", "member"].map((k) => [k, accounts.filter((a) => kindOf(a) === k)]).filter(([, a]) => a.length);

  // 02/12: lịch sử chi tiêu đặt NGAY DƯỚI các TK thanh toán (trước nằm cuối, sau 13 thẻ quỹ → sếp không thấy)
  const historyCard = (
      <div id="bank-history" className="scroll-mt-20"><Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-sm font-extrabold text-slate-900">Lịch sử chi tiêu {sel ? `· ${nameOf[sel]}` : "· tất cả tài khoản"}</div>
            <div className="text-[11px] text-slate-400">Giao dịch sếp thêm từ ảnh hiện ở đây · thêm nhầm bấm thùng rác ở cuối dòng</div>
          </div>
          <div className="flex items-center gap-1">
            <button onClick={() => setTxImg({ tail: sel && accounts.find((a) => a.tail === sel)?.kind !== "member" ? sel : spendTail })} className="mr-1 inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2 py-1 text-[11px] font-bold text-rose-600 hover:bg-rose-100"><Camera size={12} /> Thêm giao dịch</button>
            {sel && <button onClick={() => setSel(null)} className="mr-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-500 hover:bg-slate-50">Xem tất cả</button>}
            <button onClick={() => setMonth(shiftM(month, -1))} aria-label="Tháng trước" title="Tháng trước" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronLeft size={16} /></button>
            <span className="min-w-24 text-center text-xs font-bold text-slate-700">{monthVi(month)}</span>
            <button onClick={() => setMonth(shiftM(month, 1))} disabled={month >= vnMonth(new Date().toISOString())} aria-label="Tháng sau" title="Tháng sau" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={16} /></button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <div className="rounded-xl bg-emerald-50 p-2.5"><div className="text-[10px] font-bold uppercase text-emerald-700">Tiền vào</div><div className="mt-0.5 text-base font-extrabold tabular-nums text-emerald-700">{formatShort(sum.in)}</div></div>
          <div className="rounded-xl bg-rose-50 p-2.5"><div className="text-[10px] font-bold uppercase text-rose-700">Tiền ra</div><div className="mt-0.5 text-base font-extrabold tabular-nums text-rose-700">{formatShort(sum.out)}</div></div>
          <div className="rounded-xl bg-slate-50 p-2.5"><div className="text-[10px] font-bold uppercase text-slate-500">Chênh lệch</div><div className={`mt-0.5 text-base font-extrabold tabular-nums ${sum.in - sum.out < 0 ? "text-rose-700" : "text-slate-900"}`}>{sum.in - sum.out < 0 ? "−" : ""}{formatShort(Math.abs(sum.in - sum.out))}</div></div>
        </div>
        {sum.byCat.length > 0 && (
          <div className="mt-3 space-y-1.5">
            {sum.byCat.map(([k, v]) => (
              <div key={k} className="flex items-center gap-2 text-xs">
                <span className="w-28 shrink-0 truncate text-slate-600">{k}</span>
                <span className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${k === "Chưa phân loại" ? "bg-slate-300" : "bg-rose-400"}`} style={{ width: `${Math.max(3, (v / sum.out) * 100)}%` }} /></span>
                <span className="w-16 shrink-0 text-right font-bold tabular-nums text-slate-700">{formatShort(v)}</span>
              </div>
            ))}
          </div>
        )}

        {snapList.length > 0 && (
          <details className="mt-3 rounded-xl border border-slate-100 px-3 py-2">
            <summary className="cursor-pointer text-[11px] font-bold text-slate-500">Lịch sử số dư {nameOf[sel]} · {snapList.length} lần chốt gần nhất</summary>
            <div className="mt-1.5 divide-y divide-slate-50">
              {snapList.map((t, i) => {
                const prev = snapList[i + 1];
                const d = prev ? t.balance - prev.balance : null;
                return (
                  <div key={t.id} className="flex items-center gap-2 py-1.5 text-xs">
                    <span className="w-24 shrink-0 text-slate-400">{timeVN(t.sent_at)}</span>
                    <b className="tabular-nums text-slate-800">{formatVND(t.balance)}</b>
                    {d != null && d !== 0 && <span className={`tabular-nums ${d > 0 ? "text-emerald-600" : "text-rose-600"}`}>{d > 0 ? "+" : "−"}{formatShort(Math.abs(d))}</span>}
                    <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">{t.content}</span>
                    <button onClick={() => delTx(t)} aria-label="Xoá mốc số dư" title="Xoá mốc số dư nhập nhầm" className="shrink-0 rounded-lg p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={12} /></button>
                  </div>
                );
              })}
            </div>
          </details>
        )}
        <div className="mt-4 divide-y divide-slate-50">
          {list.length === 0 && <div className="py-6 text-center text-xs text-slate-400">Chưa có giao dịch trong {monthVi(month).toLowerCase()}. Bấm <b>Thêm giao dịch</b> rồi tải ảnh biên lai, lưu xong sẽ hiện ở đây.</div>}
          {(txAll ? list : list.slice(0, 10)).map((t) => {
            const isInt = internal.has(t.id);
            const sug = suggestCat(t, txs, cIdx);
            return (
              <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${t.amount > 0 ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>{isInt ? <Repeat size={13} /> : t.amount > 0 ? <ArrowDownLeft size={14} /> : <ArrowUpRight size={14} />}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-bold text-slate-800">{t.content || (t.amount == null ? "Tin chưa đọc được số tiền" : "—")}</div>
                  <div className="text-[11px] text-slate-400">{timeVN(t.sent_at)} · {nameOf[t.account_tail] || `••${t.account_tail || "?"}`}{t.balance != null && ` · số dư ${formatShort(t.balance)}`}{isManualTx(t) && (t.msg_id.startsWith("img:") ? " · từ ảnh" : " · nhập tay")}{isInt && <> · <Badge tone="slate">Chuyển nội bộ</Badge></>}</div>
                </div>
                <span className={`shrink-0 text-sm font-extrabold tabular-nums ${t.amount > 0 ? "text-emerald-600" : "text-rose-600"}`}>{t.amount != null ? signed(t.amount) : "?"}</span>
                {isManualTx(t) && <button onClick={() => delTx(t)} aria-label="Xoá giao dịch sếp thêm" title="Xoá giao dịch này (thêm nhầm)" className="shrink-0 rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={13} /></button>}
                {t.amount < 0 && !isInt && (
                  <div className="flex w-full items-center justify-end gap-1 sm:w-auto">
                    {sug && <button onClick={() => pickCat(t, sug)} className="rounded-lg bg-indigo-50 px-2 py-1 text-[11px] font-bold text-indigo-600 hover:bg-indigo-100" title="Gán danh mục gợi ý">✓ {sug}</button>}
                    <select id={`bank-cat-${t.id}`} aria-label="Danh mục chi" value={t.cat || ""} onChange={(e) => pickCat(t, e.target.value)} className="max-w-36 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px]">
                      <option value="">— Danh mục —</option>
                      {cats.map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
                      {t.cat && !cats.some((c) => c.name === t.cat) && <option value={t.cat}>{t.cat}</option>}
                    </select>
                  </div>
                )}
              </div>
            );
          })}
          {list.length > 10 && <button type="button" onClick={() => setTxAll((v) => !v)} aria-expanded={txAll} className="mt-1 w-full rounded-xl bg-slate-50 py-2 text-[12px] font-bold text-slate-600 hover:bg-slate-100">{txAll ? "Thu gọn" : `Xem thêm ${list.length - 10} giao dịch`}</button>}
        </div>
      </Card></div>
  );

  return (
    <section className="space-y-3" aria-label="Quỹ ngân hàng">
      <div className="flex flex-wrap items-end justify-between gap-2 px-3 sm:px-0">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900"><Landmark size={17} className="text-rose-600" /> Quỹ cá nhân · Ngân hàng &amp; MoMo</h2>
          <div className="mt-0.5 text-xs text-slate-500">Tổng các quỹ cá nhân (tự cộng vào Tài sản): <b className="text-slate-900">{formatVND(total)}</b>{momoTotal > 0 && <> · trong đó MoMo {formatShort(momoTotal)}</>}{memberTotal > 0 && <> · quỹ thành viên {formatShort(memberTotal)}</>}</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {zaloRecent ? (
            <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${lsnOk ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`} title="Bộ nghe Zalo trên máy bàn Windows đọc tin Techcombank gửi qua Zalo">
              {lsnOk ? <Wifi size={12} /> : <WifiOff size={12} />}{lsnOk ? "Đang tự cập nhật" : `Máy bàn mất tín hiệu từ ${timeVN(lsn?.updated_at)}`}
            </span>
          ) : (
            <span className="text-[11px] text-slate-400" title="14 ngày qua chưa nhận tin biến động số dư nào từ Zalo — số dư theo ảnh / nhập tay của sếp">Số dư theo ảnh / nhập tay</span>
          )}
          <button onClick={() => setMomoAdd(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200"><Plus size={13} /> Thêm quỹ MoMo</button>
          <button onClick={() => setBalImg(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-50 px-2.5 py-1.5 text-[11px] font-bold text-indigo-600 hover:bg-indigo-100"><Camera size={13} /> Cập nhật số dư từ ảnh</button>
          <button onClick={reload} disabled={busy} aria-label="Tải lại" title="Tải lại" className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={14} className={busy ? "animate-spin" : ""} /></button>
        </div>
      </div>
      {err && <div className="mx-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 sm:mx-0">Không đọc được dữ liệu ngân hàng: {err}{data ? " — đang hiện số lần đọc trước" : ""}<button onClick={reload} disabled={busy} className="rounded-lg bg-white px-2 py-1 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 disabled:opacity-50">Thử lại</button></div>}

      {groups.map(([kind, arr]) => (
        <Fragment key={kind}>
        <div>
          <div className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-wide text-slate-400 sm:px-0">{KIND_LABEL[kind]}</div>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {arr.filter((a) => showEmpty || !isEmptyAcc(a)).map((a) => {
              const on = sel === a.tail;
              return (
                <div key={a.tail} className={`min-w-0 rounded-2xl border bg-white p-3.5 shadow-sm transition ${on ? "border-indigo-400 ring-2 ring-indigo-100" : "border-slate-100 hover:border-slate-200"}`}>
                  <div className="flex items-start justify-between gap-2">
                    {edit?.tail === a.tail ? (
                      <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={(e) => { e.preventDefault(); rename(); }}>
                        <input id={`bank-name-${a.tail}`} aria-label="Tên quỹ" autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-2 py-1 text-sm font-bold" />
                        <button type="submit" aria-label="Lưu tên" title="Lưu tên" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"><Check size={15} /></button>
                        <button type="button" onClick={() => setEdit(null)} aria-label="Huỷ" title="Huỷ" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={15} /></button>
                      </form>
                    ) : (
                      <button onClick={() => setSel(on ? null : a.tail)} aria-pressed={on} className="min-w-0 text-left">
                        <div className="truncate text-sm font-extrabold text-slate-900">{a.name}</div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">{tailLabel(a)}{a.unknown && " · tài khoản mới"}{a.tail === spendTail && <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-600"><ShoppingBag size={10} /> Chi tiêu hằng ngày</span>}</div>
                      </button>
                    )}
                    {edit?.tail !== a.tail && a.kind === "main" && <button onClick={() => setSpend(a.tail)} aria-pressed={a.tail === spendTail} aria-label={a.tail === spendTail ? "Bỏ đánh dấu tài khoản chi tiêu" : "Đặt làm tài khoản chi tiêu"} title={a.tail === spendTail ? "Bỏ đánh dấu tài khoản chi tiêu" : "Đặt làm tài khoản chi tiêu hằng ngày"} className={`shrink-0 rounded-lg p-1 hover:bg-rose-50 ${a.tail === spendTail ? "text-rose-500" : "text-slate-300 hover:text-rose-500"}`}><ShoppingBag size={13} /></button>}
                    {edit?.tail !== a.tail && <button onClick={() => setEdit({ tail: a.tail, name: a.name })} aria-label={`Đổi tên ${a.name}`} title="Đổi tên" className="shrink-0 rounded-lg p-1 text-slate-300 hover:bg-slate-100 hover:text-slate-600"><Pencil size={13} /></button>}
                  </div>
                  <button onClick={() => setSel(on ? null : a.tail)} className="mt-2 block w-full text-left">
                    {a.balance == null ? <div className="py-1 text-sm font-bold text-slate-400">Chưa có số dư</div> : <div className="text-xl font-extrabold tabular-nums text-slate-900">{formatVND(a.balance)}</div>}
                    <div className="text-[11px] text-slate-400">{a.kind === "member" ? `Số dư ghi tay lúc ${timeVN(a.balanceAt)} · ngân hàng không gửi biến động cho thành viên` : isMomo(a) ? `Số dư ghi tay lúc ${timeVN(a.balanceAt)} · MoMo không gửi biến động, tự cộng vào Tài sản` : a.balanceAt ? `Cập nhật ${timeVN(a.balanceAt)}` : "Tự hiện khi có giao dịch đầu tiên"}</div>
                    {a.last && (
                      <div className="mt-1.5 flex min-w-0 items-center gap-1.5 text-xs">
                        <span className={`shrink-0 font-bold tabular-nums ${a.last.amount > 0 ? "text-emerald-600" : "text-rose-600"}`}>{a.last.amount != null ? signed(a.last.amount) : "?"}</span>
                        <span className="truncate text-slate-500">{a.last.content || "—"}</span>
                      </div>
                    )}
                    {(a.monthIn > 0 || a.monthOut > 0) && (
                      <div className="mt-2 flex gap-3 border-t border-slate-50 pt-2 text-[11px] tabular-nums">
                        <span className="text-emerald-600">Vào {formatShort(a.monthIn)}</span>
                        <span className="text-rose-600">Ra {formatShort(a.monthOut)}</span>
                        <span className="text-slate-400">{monthVi(month).replace("Tháng", "T")}</span>
                      </div>
                    )}
                  </button>
                  {balEdit?.tail === a.tail ? (
                    <form className="mt-2 flex items-center gap-1 border-t border-slate-50 pt-2" onSubmit={(e) => { e.preventDefault(); saveBalance(); }}>
                      <label className="min-w-0 flex-1"><span className="sr-only">Số dư hiện tại</span><MoneyInput value={balEdit.value} onChange={(v) => setBalEdit({ ...balEdit, value: v })} autoFocus placeholder="Số dư trên app ngân hàng" className="w-full rounded-lg border border-slate-200 px-2 py-1 text-sm font-bold" /></label>
                      <button type="submit" aria-label="Lưu số dư" title="Lưu số dư" className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"><Check size={15} /></button>
                      <button type="button" onClick={() => setBalEdit(null)} aria-label="Huỷ" title="Huỷ" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={15} /></button>
                    </form>
                  ) : (
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <button onClick={() => setBalEdit({ tail: a.tail, value: a.balance ?? "" })} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:underline"><Wallet size={11} /> Cập nhật số dư</button>
                      {a.kind === "main" && <button onClick={() => setTxImg({ tail: a.tail })} className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-500 hover:underline"><Plus size={11} /> Giao dịch</button>}
                      {(a.kind !== "main" || isMomo(a) || !a.last) && <button onClick={() => hideFund(a)} className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400 hover:text-rose-500 hover:underline"><Trash2 size={11} /> Ẩn quỹ</button>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {!showEmpty && arr.some(isEmptyAcc) && <button type="button" onClick={() => setShowEmpty(true)} className="mt-1.5 px-3 text-[11px] font-bold text-slate-400 hover:text-slate-600 sm:px-0">+ {arr.filter(isEmptyAcc).length} tài khoản chưa có số dư ({arr.filter(isEmptyAcc).map(tailLabel).join(", ")})</button>}
        {kind === "main" && historyCard}
        </Fragment>
      ))}
      {!groups.some(([k]) => k === "main") && historyCard}

      {momoAdd && <MomoAddModal existing={accounts.filter(isMomo).map((a) => a.name)} onClose={() => setMomoAdd(false)} onSave={addMomo} />}
      {balImg && <BankBalanceImageModal accounts={accounts} settings={settings} setToast={setToast} onSaved={load} onClose={() => setBalImg(false)} />}
      {txImg && <BankTxImageModal accounts={accounts} txs={txs} tail={txImg.tail} cats={cats} settings={settings} onManageCats={onManageCats} setToast={setToast} onSaved={() => { load(); setTimeout(() => document.getElementById("bank-history")?.scrollIntoView({ behavior: "smooth", block: "start" }), 400); }} onClose={() => setTxImg(null)} />}
    </section>
  );
}
