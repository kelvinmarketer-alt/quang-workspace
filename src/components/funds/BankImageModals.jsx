// 02/12/2026: Quỹ ngân hàng — cập nhật từ ẢNH.
//  1) BankBalanceImageModal: ảnh danh sách tài khoản / quỹ trên app ngân hàng → AI đọc số dư → ghép đúng thẻ → lưu số dư (theo từng kỳ).
//  2) BankTxImageModal: ảnh biên lai / chuyển khoản → AI đọc giao dịch → chọn danh mục chi → ghi vào dòng tiền (thống kê theo tháng).
// Ảnh chỉ dùng để đọc, KHÔNG lưu lên hệ thống.
import { useCallback, useState } from "react";
import { AlertCircle, Camera, Check, Images, Loader2, Plus, Trash2, X } from "lucide-react";
import { MoneyInput, formatShort, formatVND } from "../ui.jsx";
import { SpendCatPicker } from "./FundModals.jsx";
import { num } from "./fundUtil.js";
import { aiReadBankBalances, aiReadBankTx, imageToDataUrl } from "../../lib/ai.js";
import { ask, guardClose, markDirty } from "../ConfirmDialog.jsx";
import { usePasteImages } from "../../lib/paste.js";
import { addBankTx, contentKey, findDup, matchBalanceRows, saveBalanceSnapshot, toBankTxRow, txTimeISO, vnDay } from "../../lib/bank.js";

const rid = () => Math.random().toString(36).slice(2, 9);
const accLabel = (a) => (String(a.name || "").includes(a.tail) ? a.name : `${a.name} ••${a.tail}`);

function Shell({ title, sub, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b border-slate-100 p-5 pb-4">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-lg font-extrabold text-slate-900"><Camera size={18} className="shrink-0 text-indigo-500" /> {title}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{sub}</p>
          </div>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        <div className="border-t border-slate-100 p-4">{footer}</div>
      </div>
    </div>
  );
}

function PickImages({ onFiles, hint }) {
  usePasteImages(onFiles);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-200 py-4 text-center hover:border-indigo-300 hover:bg-indigo-50/40">
          <Images size={22} className="text-slate-400" />
          <span className="text-sm font-bold text-slate-600">Chọn ảnh</span>
          <span className="text-[11px] text-slate-400">chọn được nhiều ảnh</span>
          <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
        </label>
        <label className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-200 py-4 text-center hover:border-rose-300 hover:bg-rose-50/40">
          <Camera size={22} className="text-slate-400" />
          <span className="text-sm font-bold text-slate-600">Chụp ảnh</span>
          <span className="text-[11px] text-slate-400">mở camera điện thoại</span>
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onFiles([...e.target.files]); e.target.value = ""; }} />
        </label>
      </div>
      <p className="mt-2 text-center text-[11px] text-slate-400">{hint} · có thể <b>dán ảnh (Ctrl/Cmd+V)</b> · ảnh chỉ để đọc, không lưu lại</p>
    </>
  );
}

function ReadState({ status, error, n }) {
  if (status === "reading") return <div className="flex items-center gap-1.5 text-xs font-bold text-indigo-500"><Loader2 size={13} className="animate-spin" /> Đang đọc ảnh…</div>;
  if (status === "error") return <div className="flex items-center gap-1.5 text-xs font-bold text-rose-600" title={error}><AlertCircle size={13} /> Không đọc được: {error}</div>;
  if (status === "empty") return <div className="flex items-center gap-1.5 text-xs font-bold text-amber-600"><AlertCircle size={13} /> Ảnh này không thấy {n} nào</div>;
  return null;
}

const NoAi = () => (
  <div className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-700">
    <AlertCircle size={15} className="mt-0.5 shrink-0" /> AI chưa bật (chủ workspace vào <b>Cài đặt</b> để bật). Sếp vẫn nhập tay được.
  </div>
);

/* ---------- 1) Cập nhật SỐ DƯ các quỹ từ ảnh ---------- */
export function BankBalanceImageModal({ accounts, settings, onClose, onSaved, setToast }) {
  const [imgs, setImgs] = useState([]); // { id, thumb, status, error }
  const [rows, setRows] = useState([]); // { id, img, name, tail, balance, kind, target, on }
  const [saving, setSaving] = useState(false);
  const [when, setWhen] = useState(() => ({ date: vnDay(new Date().toISOString()), time: new Date().toLocaleTimeString("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }) })); // 02/12: số dư CHỤP lúc nào (trước lấy giờ bấm lưu)
  const aiOn = settings?.aiReady ?? !!(settings?.openaiKey || "").trim();
  const byTail = Object.fromEntries((accounts || []).map((a) => [a.tail, a]));

  const addFiles = useCallback(async (files) => {
    for (const f of files.filter((x) => x.type?.startsWith("image/"))) {
      const id = rid();
      let thumb;
      try { thumb = await imageToDataUrl(f, 1600, 0.85); } catch { continue; }
      setImgs((p) => [...p, { id, thumb, status: aiOn ? "reading" : "idle" }]);
      if (!aiOn) continue;
      try {
        const read = await aiReadBankBalances({ imageDataUrl: thumb, apiKey: settings?.openaiKey });
        setImgs((p) => p.map((x) => (x.id === id ? { ...x, status: read.length ? "done" : "empty" } : x)));
        setRows((prev) => {
          // ghép với danh sách tài khoản, bỏ những thẻ đã có dòng ở ảnh trước
          const taken = new Set(prev.map((r) => r.target).filter(Boolean));
          const free = (accounts || []).filter((a) => !taken.has(a.tail));
          const m = matchBalanceRows(read, free).map((r) => ({ ...r, id: rid(), img: id, on: r.balance != null && !!r.target }));
          return [...prev, ...m];
        });
      } catch (e) {
        setImgs((p) => p.map((x) => (x.id === id ? { ...x, status: "error", error: e.message } : x)));
      }
    }
  }, [accounts, aiOn, settings?.openaiKey]);

  const upd = (id, patch) => setRows((p) => p.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const reading = imgs.some((x) => x.status === "reading");
  const ready = rows.filter((r) => r.on && r.target && r.balance != null && r.balance !== "");

  const save = async () => {
    const at = txTimeISO(when.date, when.time);
    if (new Date(at) > new Date(Date.now() + 5 * 60_000)) return setToast?.({ text: "Giờ chụp ảnh đang ở tương lai — sửa lại ngày/giờ" });
    setSaving(true);
    let ok = 0;
    const errs = [];
    for (const r of ready) {
      const isNew = r.target.startsWith("new:");
      const tail = isNew ? r.target.slice(4) : r.target;
      const extra = isNew ? { name: r.name || `Tài khoản ••${tail}`, kind: r.kind || "main", sort: 50 } : {};
      try { await saveBalanceSnapshot(tail, num(r.balance), at, "ảnh", extra, isNew ? null : byTail[tail]); ok++; } catch (e) { errs.push(`••${tail}: ${e.message}`); }
    }
    setSaving(false);
    onSaved?.();
    if (errs.length) setToast?.({ text: `Đã cập nhật ${ok} quỹ, ${errs.length} quỹ lỗi: ${errs[0]}` });
    else { setToast?.({ text: `Đã cập nhật số dư ${ok} quỹ` }); onClose(); }
  };

  const options = (r) => (
    <>
      <option value="">— Bỏ qua —</option>
      {(accounts || []).map((a) => <option key={a.tail} value={a.tail}>{accLabel(a)}</option>)}
      {r.tail?.length === 4 && !byTail[r.tail] && <option value={`new:${r.tail}`}>+ Thêm quỹ mới ••{r.tail}</option>}
    </>
  );

  return (
    <Shell
      title="Cập nhật số dư từ ảnh"
      sub="Chụp màn hình danh sách tài khoản / quỹ trên app Techcombank. AI đọc số dư và tự ghép đúng quỹ, sếp xem lại rồi lưu."
      onClose={onClose}
      footer={
        <button disabled={!ready.length || reading || saving} onClick={save} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 disabled:opacity-40">
          {reading ? <><Loader2 size={16} className="animate-spin" /> Đang đọc ảnh…</> : saving ? <><Loader2 size={16} className="animate-spin" /> Đang lưu…</> : <>Lưu số dư {ready.length || ""} quỹ</>}
        </button>
      }
    >
      {!aiOn && <NoAi />}
      <PickImages onFiles={addFiles} hint="Mỗi ảnh có thể chứa nhiều quỹ" />
      <div className="mt-3 flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-2 text-xs">
        <span className="font-semibold text-slate-600">Số dư trong ảnh lúc</span>
        <input id="bb-when-d" aria-label="Ngày chụp" type="date" value={when.date} onChange={(e) => setWhen({ ...when, date: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1" />
        <input id="bb-when-t" aria-label="Giờ chụp" type="time" value={when.time} onChange={(e) => setWhen({ ...when, time: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1" />
        <span className="text-[11px] text-slate-400">giao dịch sau giờ này tự cộng/trừ tiếp</span>
      </div>
      {imgs.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {imgs.map((x) => (
            <div key={x.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-slate-100 p-1.5 pr-2.5">
              <img src={x.thumb} alt="Ảnh đã tải" className="h-10 w-10 shrink-0 rounded-lg object-cover" />
              {x.status === "done" ? <span className="text-[11px] font-bold text-emerald-600"><Check size={12} className="inline" /> {rows.filter((r) => r.img === x.id).length} quỹ</span> : <ReadState status={x.status} error={x.error} n="quỹ" />}
            </div>
          ))}
        </div>
      )}
      {rows.length > 0 && (
        <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-100">
          {rows.map((r) => {
            const cur = byTail[r.target]?.balance;
            const diff = cur != null && r.balance != null && r.balance !== "" ? num(r.balance) - cur : null;
            return (
              <div key={r.id} className={`space-y-1.5 p-2.5 ${r.on ? "" : "opacity-60"}`}>
                <div className="flex items-center gap-2">
                  <input id={`bb-on-${r.id}`} type="checkbox" checked={r.on} onChange={(e) => upd(r.id, { on: e.target.checked })} className="h-4 w-4 shrink-0 accent-indigo-500" />
                  <label htmlFor={`bb-on-${r.id}`} className="min-w-0 flex-1 truncate text-xs text-slate-500">Ảnh đọc: <b className="text-slate-800">{r.name || "—"}</b>{r.tail && ` ••${r.tail}`}</label>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pl-6">
                  <select id={`bb-t-${r.id}`} aria-label="Ghép vào quỹ" value={r.target} onChange={(e) => upd(r.id, { target: e.target.value, on: !!e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-1.5 py-1 text-xs">{options(r)}</select>
                  <MoneyInput value={r.balance == null ? "" : String(r.balance)} onChange={(v) => upd(r.id, { balance: v === "" ? null : num(v) })} placeholder="Số dư" className="w-32 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm font-bold tabular-nums" />
                </div>
                {r.target && !r.target.startsWith("new:") && (
                  <div className="pl-6 text-[11px] text-slate-400">
                    Đang ghi: {cur == null ? "chưa có số dư" : formatVND(cur)}
                    {diff != null && diff !== 0 && <b className={diff > 0 ? "text-emerald-600" : "text-rose-600"}> · {diff > 0 ? "+" : "−"}{formatShort(Math.abs(diff))}</b>}
                    {diff === 0 && <span className="text-emerald-600"> · khớp</span>}
                  </div>
                )}
                {!r.target && <div className="pl-6 text-[11px] font-bold text-amber-600">Chưa ghép được quỹ — chọn quỹ ở ô trên hoặc bỏ qua</div>}
              </div>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

/* ---------- 2) Thêm GIAO DỊCH từ ảnh (biên lai / chuyển khoản) ---------- */
export function BankTxImageModal({ accounts, txs, tail, cats, settings, onManageCats, onClose, onSaved, setToast }) {
  const [imgs, setImgs] = useState([]);
  const [rows, setRows] = useState([]); // { id, img, fromImage, tail, type, amount, date, time, note, cat }
  const [defCat, setDefCat] = useState("");
  const [saving, setSaving] = useState(false);
  const aiOn = settings?.aiReady ?? !!(settings?.openaiKey || "").trim();
  const accs = (accounts || []).filter((a) => a.kind !== "member");
  const defTail = tail || accs[0]?.tail || "";
  const known = new Set((accounts || []).map((a) => a.tail));
  // Gợi ý danh mục theo giao dịch cũ có nội dung giống
  const guessCat = (note) => { const k = contentKey(note); return (k && (txs || []).find((x) => x.cat && x.amount < 0 && contentKey(x.content) === k)?.cat) || ""; };

  const blank = (patch = {}) => ({ id: rid(), fromImage: false, tail: defTail, type: "out", amount: "", date: vnDay(new Date().toISOString()), time: "", note: "", cat: defCat, ...patch });

  const addFiles = useCallback(async (files) => {
    for (const f of files.filter((x) => x.type?.startsWith("image/"))) {
      const id = rid();
      let thumb;
      try { thumb = await imageToDataUrl(f, 1600, 0.85); } catch { continue; }
      setImgs((p) => [...p, { id, thumb, status: aiOn ? "reading" : "idle" }]);
      if (!aiOn) { setRows((p) => [...p, blank({ img: id })]); continue; }
      try {
        const read = await aiReadBankTx({ imageDataUrl: thumb, apiKey: settings?.openaiKey });
        setImgs((p) => p.map((x) => (x.id === id ? { ...x, status: read.length ? "done" : "empty" } : x)));
        setRows((p) => [...p, ...read.map((t) => blank({
          img: id, fromImage: true, type: t.type, amount: t.amount, date: t.date, time: t.time, note: t.note,
          tail: t.tail && known.has(t.tail) ? t.tail : defTail,
          cat: t.type === "out" ? guessCat(t.note) || defCat : "",
        }))]);
      } catch (e) {
        setImgs((p) => p.map((x) => (x.id === id ? { ...x, status: "error", error: e.message } : x)));
        setRows((p) => [...p, blank({ img: id })]);
      }
    }
  }, [aiOn, settings?.openaiKey, defTail, defCat]); // eslint-disable-line react-hooks/exhaustive-deps

  const upd = (id, patch) => setRows((p) => p.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const reading = imgs.some((x) => x.status === "reading");
  const valid = rows.filter((r) => num(r.amount) > 0 && r.tail);
  const outSum = valid.filter((r) => r.type !== "in").reduce((s, r) => s + num(r.amount), 0);
  const inSum = valid.filter((r) => r.type === "in").reduce((s, r) => s + num(r.amount), 0);
  const thumbOf = Object.fromEntries(imgs.map((x) => [x.id, x.thumb]));

  const dupOf = (r) => findDup({ ...r, amount: num(r.amount) }, txs);
  const save = async () => {
    const dups = valid.filter(dupOf);
    if (dups.length && !(await ask(`${dups.length} giao dịch có vẻ ĐÃ CÓ (cùng tài khoản, cùng ngày, cùng số tiền):\n${dups.slice(0, 5).map((r) => `• ${r.date} ${r.type === "in" ? "+" : "−"}${formatShort(num(r.amount))} ${r.note || ""}`).join("\n")}\nVẫn ghi thêm?`, { ok: "Vẫn ghi", danger: true }))) return;
    setSaving(true);
    try {
      const list = valid.map((r) => toBankTxRow({ ...r, amount: num(r.amount) }));
      const n = await addBankTx(list);
      const dup = list.length - n;
      setToast?.({ text: `Đã ghi ${n} giao dịch${dup ? ` · bỏ qua ${dup} giao dịch đã có` : ""}` });
      onSaved?.();
      onClose();
    } catch (e) {
      setToast?.({ text: "Chưa ghi được giao dịch: " + e.message });
    } finally { setSaving(false); }
  };

  return (
    <Shell
      title="Thêm giao dịch"
      sub="Tải ảnh biên lai / chuyển khoản / lịch sử giao dịch, AI đọc số tiền và nội dung. Sếp chọn danh mục chi rồi ghi vào dòng tiền tháng."
      onClose={onClose}
      footer={
        <>
          {valid.length > 0 && !reading && (
            <div className="mb-2 flex items-center justify-center gap-3 text-[11px] font-bold tabular-nums">
              {outSum > 0 && <span className="text-rose-600">Ra −{formatShort(outSum)}</span>}
              {inSum > 0 && <span className="text-emerald-600">Vào +{formatShort(inSum)}</span>}
              <span className="font-semibold text-slate-400">số dư quỹ tự cộng/trừ theo</span>
            </div>
          )}
          <button disabled={!valid.length || reading || saving} onClick={save} className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 disabled:opacity-40">
            {reading ? <><Loader2 size={16} className="animate-spin" /> Đang đọc ảnh…</> : saving ? <><Loader2 size={16} className="animate-spin" /> Đang ghi…</> : <>Ghi {valid.length || ""} giao dịch</>}
          </button>
        </>
      }
    >
      {!aiOn && <NoAi />}
      <PickImages onFiles={addFiles} hint="Mỗi ảnh có thể có nhiều giao dịch" />
      <div className="mt-3 rounded-xl bg-slate-50 p-2.5">
        <SpendCatPicker cats={cats} value={defCat} label="Danh mục chi (áp cho các dòng tiền ra)" onManage={onManageCats} onChange={(v) => { setDefCat(v); setRows((p) => p.map((r) => (r.type === "in" ? r : { ...r, cat: v }))); }} />
      </div>
      {imgs.some((x) => x.status !== "done") && (
        <div className="mt-2 space-y-1">{imgs.filter((x) => x.status !== "done").map((x) => <div key={x.id} className="flex items-center gap-2"><img src={x.thumb} alt="Ảnh đã tải" className="h-8 w-8 rounded-md object-cover" /><ReadState status={x.status} error={x.error} n="giao dịch" /></div>)}</div>
      )}
      <div className="mt-3 space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="flex gap-2.5 rounded-xl border border-slate-100 p-2">
            {thumbOf[r.img] ? <img src={thumbOf[r.img]} alt="Ảnh nguồn" className="h-12 w-12 shrink-0 rounded-lg object-cover" /> : <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-slate-50 text-[10px] font-bold text-slate-400">Tay</span>}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <div className="flex shrink-0 overflow-hidden rounded-lg border border-slate-200 text-[11px] font-bold">
                  <button type="button" onClick={() => upd(r.id, { type: "out", cat: r.cat || defCat })} className={`px-2 py-1 ${r.type !== "in" ? "bg-rose-500 text-white" : "text-slate-400"}`}>Ra</button>
                  <button type="button" onClick={() => upd(r.id, { type: "in" })} className={`px-2 py-1 ${r.type === "in" ? "bg-emerald-500 text-white" : "text-slate-400"}`}>Vào</button>
                </div>
                <MoneyInput value={String(r.amount ?? "")} onChange={(v) => upd(r.id, { amount: num(v) })} placeholder="Số tiền" className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm font-bold tabular-nums" />
                <select id={`btx-a-${r.id}`} aria-label="Tài khoản" value={r.tail} onChange={(e) => upd(r.id, { tail: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px]">
                  {accs.map((a) => <option key={a.tail} value={a.tail}>{accLabel(a)}</option>)}
                </select>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input id={`btx-d-${r.id}`} aria-label="Ngày" type="date" value={r.date} onChange={(e) => upd(r.id, { date: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1 text-xs" />
                <input id={`btx-h-${r.id}`} aria-label="Giờ" type="time" value={r.time} onChange={(e) => upd(r.id, { time: e.target.value })} className="rounded-lg border border-slate-200 px-1.5 py-1 text-xs" />
                {r.type !== "in" && (
                  <select id={`btx-c-${r.id}`} aria-label="Danh mục chi" value={r.cat || ""} onChange={(e) => upd(r.id, { cat: e.target.value })} className="min-w-0 flex-1 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px]">
                    <option value="">— Danh mục —</option>
                    {(cats || []).map((c) => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
                  </select>
                )}
              </div>
              {dupOf(r) && <div className="text-[11px] font-bold text-amber-600">⚠ Có thể trùng: đã có giao dịch {formatShort(Math.abs(dupOf(r).amount))} cùng ngày ở tài khoản này{dupOf(r).content ? ` (“${dupOf(r).content.slice(0, 40)}”)` : ""}</div>}
              <input id={`btx-n-${r.id}`} aria-label="Nội dung" value={r.note} onChange={(e) => upd(r.id, { note: e.target.value })} placeholder={r.type === "in" ? "Ai chuyển, nội dung…" : "Chi cho việc gì, trả ai…"} className="w-full rounded-lg border border-slate-200 px-2 py-1 text-xs" />
            </div>
            <button aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => setRows((p) => p.filter((x) => x.id !== r.id))} className="shrink-0 self-start rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => setRows((p) => [...p, blank()])} className="mt-2 inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-bold text-indigo-600 hover:bg-indigo-50"><Plus size={13} /> Nhập tay 1 dòng</button>
    </Shell>
  );
}
