// 02/12/2026: Thu nhập THỤ ĐỘNG (tab cuối Kế toán, chỉ chủ). Logic tính ở src/lib/passive.js.
// 1) Nguồn thu sếp tự thêm  2) Tự nhận tiền về từ giao dịch ngân hàng theo chữ khoá  3) Đối chiếu dự kiến / thực về + nhắc trễ (chuông)
// 4) Tỷ lệ thu thụ động trang trải chi tiêu (TK chi tiêu)  5) Mục tiêu thu thụ động / tháng
import { useCallback, useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clock, Link2, Pencil, Plus, Power, RefreshCw, Sprout, Target, Trash2, Unlink, X } from "lucide-react";
import { Badge, Card, MoneyInput, formatShort, formatVND } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { ask, guardClose, markDirty } from "../components/ConfirmDialog.jsx";
import { daysToCover, internalIds, loadBankCached, vnDay, vnMonth } from "../lib/bank.js";
import { diffPatch } from "../lib/financeUtil.js";
import { EVERY, PASSIVE_TYPES, coverage, goalProgress, lastMonths, matchSource, monthStatus, monthlyPassive, monthlySpend, normPassive, receipts, shiftMonth, sourceYield } from "../lib/passive.js";

const monthVi = (m) => `Tháng ${+m.slice(5)}/${m.slice(0, 4)}`;
const dayVi = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const STATUS = {
  ok: ["Đã về đủ", "emerald"], short: ["Về thiếu", "amber"], late: ["Quá hẹn chưa về", "rose"], upcoming: ["Chưa tới hẹn", "slate"], extra: ["Có về (ngoài lịch)", "sky"], none: ["Kỳ này không có", "slate"],
};
const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

function Modal({ title, onClose, children, footer }) {
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label={title} className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-5 pb-4">
          <h3 className="text-lg font-extrabold text-slate-900">{title}</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5">{children}</div>
        <div className="border-t border-slate-100 p-4">{footer}</div>
      </div>
    </div>
  );
}
const Field = ({ label, hint, children, id }) => (
  <div>
    <label htmlFor={id} className="mb-1 block text-sm font-semibold text-slate-600">{label}</label>
    {children}
    {hint && <div className="mt-1 text-[11px] text-slate-400">{hint}</div>}
  </div>
);
const SaveBtn = ({ disabled, onClick, children }) => (
  <button disabled={disabled} onClick={onClick} className="w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-emerald-500/30 disabled:opacity-40">{children}</button>
);

function SourceModal({ src, accounts, bankTxs, onSave, onClose }) {
  const [f, setF] = useState(() => ({ name: "", type: "", every: "month", expected: "", dueDay: "", startMonth: vnMonth(new Date().toISOString()), keywords: "", tail: "", capital: "", note: "", ...src }));
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v?.target ? v.target.value : v }));
  const hits = useMemo(() => (bankTxs || []).filter((t) => matchSource(t, [{ ...f, id: "x", active: true }])), [bankTxs, f]);
  const ok = f.name.trim();
  return (
    <Modal title={src?.id ? "Sửa nguồn thu" : "Thêm nguồn thu thụ động"} onClose={onClose} footer={
      <SaveBtn disabled={!ok} onClick={() => { onSave({ ...f, name: f.name.trim(), type: f.type.trim(), expected: Number(f.expected) || 0, capital: Number(f.capital) || 0, dueDay: f.dueDay ? Math.min(31, Math.max(1, Number(f.dueDay))) : "" }); onClose(); }}>{src?.id ? "Lưu" : "Thêm nguồn thu"}</SaveBtn>
    }>
      <Field label="Tên nguồn thu" id="ps-name"><input id="ps-name" autoFocus value={f.name} onChange={set("name")} placeholder="Ví dụ: Lãi gửi tiết kiệm, Phòng cho thuê tầng 2" className={inputCls} /></Field>
      <Field label="Loại" id="ps-type" hint="Chọn gợi ý hoặc tự gõ loại mới">
        <input id="ps-type" list="ps-types" value={f.type} onChange={set("type")} placeholder="Lãi tiết kiệm, Cho thuê, App…" className={inputCls} />
        <datalist id="ps-types">{PASSIVE_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Về tiền" id="ps-every"><select id="ps-every" value={f.every} onChange={set("every")} className={inputCls}>{Object.entries(EVERY).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label={f.every === "irregular" ? "Tiền dự kiến (không bắt buộc)" : "Tiền dự kiến mỗi kỳ"} id="ps-exp"><MoneyInput value={String(f.expected ?? "")} onChange={set("expected")} placeholder="0" className={inputCls} /></Field>
      </div>
      {f.every !== "irregular" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ngày về trong tháng" id="ps-day" hint="Quá 3 ngày chưa thấy tiền → chuông nhắc"><input id="ps-day" type="number" min="1" max="31" value={f.dueDay} onChange={set("dueDay")} placeholder="Cuối tháng" className={inputCls} /></Field>
          <Field label="Bắt đầu từ tháng" id="ps-start" hint={f.every === "month" ? "" : "Tính kỳ quý / năm từ tháng này"}><input id="ps-start" type="month" value={f.startMonth} onChange={set("startMonth")} className={inputCls} /></Field>
        </div>
      )}
      <Field label="Chữ khoá nhận tiền" id="ps-kw" hint="Tên người chuyển hoặc chữ trong nội dung chuyển khoản, cách nhau dấu phẩy. Tiền vào ngân hàng có chữ này → tự tính vào nguồn.">
        <input id="ps-kw" value={f.keywords} onChange={set("keywords")} placeholder="Ví dụ: tra lai tiet kiem, NGUYEN VAN B" className={inputCls} />
      </Field>
      {f.keywords.trim() && <div className={`rounded-xl px-3 py-2 text-xs font-semibold ${hits.length ? "bg-emerald-50 text-emerald-700" : "bg-slate-50 text-slate-500"}`}>{hits.length ? `Khớp ${hits.length} lần tiền vào gần đây · ${formatShort(hits.reduce((a, t) => a + t.amount, 0))}` : "Chưa khớp giao dịch tiền vào nào gần đây"}</div>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Tài khoản nhận" id="ps-tail"><select id="ps-tail" value={f.tail} onChange={set("tail")} className={inputCls}><option value="">Tài khoản nào cũng được</option>{(accounts || []).map((a) => <option key={a.tail} value={a.tail}>{String(a.name || "").includes(a.tail) ? a.name : `${a.name} ••${a.tail}`}</option>)}</select></Field>
        <Field label="Vốn bỏ ra" id="ps-cap" hint="Để tính lãi %/năm, hoàn vốn"><MoneyInput value={String(f.capital ?? "")} onChange={set("capital")} placeholder="Không bắt buộc" className={inputCls} /></Field>
      </div>
      <Field label="Ghi chú" id="ps-note"><input id="ps-note" value={f.note} onChange={set("note")} className={inputCls} /></Field>
    </Modal>
  );
}

function IncomeModal({ sources, init, onSave, onClose }) {
  const [f, setF] = useState(() => ({ sourceId: init?.sourceId || sources[0]?.id || "", amount: init?.amount ?? "", date: vnDay(new Date().toISOString()), note: "" }));
  const ok = f.sourceId && Number(f.amount) > 0;
  return (
    <Modal title="Ghi tiền về (nhập tay)" onClose={onClose} footer={<SaveBtn disabled={!ok} onClick={() => { onSave({ ...f, amount: Number(f.amount), ...(init?.quick && f.sourceId === init.sourceId ? { quick: init.quick, quickBank: init.quickBank || 0 } : {}) }); onClose(); }}>Ghi tiền về</SaveBtn>}>
      <Field label="Nguồn thu" id="pi-src"><select id="pi-src" value={f.sourceId} onChange={(e) => setF({ ...f, sourceId: e.target.value })} className={inputCls}>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Số tiền" id="pi-amt"><MoneyInput value={String(f.amount ?? "")} onChange={(v) => setF({ ...f, amount: v })} autoFocus placeholder="0" className={inputCls} /></Field>
        <Field label="Ngày về" id="pi-date"><input id="pi-date" type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} className={inputCls} /></Field>
      </div>
      <Field label="Ghi chú" id="pi-note" hint="Dùng khi tiền về tiền mặt / ví / tài khoản ngân hàng khác. Tiền vào Techcombank thì app tự nhận theo chữ khoá."><input id="pi-note" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} /></Field>
    </Modal>
  );
}

function GoalModal({ goal, onSave, onClose }) {
  const [f, setF] = useState({ amount: goal?.amount ?? "", by: goal?.by || shiftMonth(vnMonth(new Date().toISOString()), 12) });
  return (
    <Modal title="Mục tiêu thu nhập thụ động" onClose={onClose} footer={<SaveBtn disabled={!(Number(f.amount) > 0)} onClick={() => { onSave({ amount: Number(f.amount), by: f.by }); onClose(); }}>Lưu mục tiêu</SaveBtn>}>
      <Field label="Mỗi tháng muốn có" id="pg-amt"><MoneyInput value={String(f.amount ?? "")} onChange={(v) => setF({ ...f, amount: v })} autoFocus placeholder="Ví dụ 30.000.000" className={inputCls} /></Field>
      <Field label="Đạt vào tháng" id="pg-by"><input id="pg-by" type="month" value={f.by} onChange={(e) => setF({ ...f, by: e.target.value })} className={inputCls} /></Field>
    </Modal>
  );
}

export default function Passive() {
  const { passive: raw, settings, savePassiveSource, deletePassiveSource, addPassiveIncome, deletePassiveIncome, setPassiveTx, setPassiveGoal, setToast } = useData();
  const passive = useMemo(() => normPassive(raw), [raw]);
  const [bank, setBank] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const thisMonth = vnMonth(new Date().toISOString());
  const [month, setMonth] = useState(thisMonth);
  const [srcModal, setSrcModal] = useState(null);
  const [incModal, setIncModal] = useState(null);
  const [goalModal, setGoalModal] = useState(false);

  // 03/12: đọc đủ 12 tháng gần nhất + tháng đang xem (trước cố định 400 ngày → lùi quá 13 tháng ra số 0), qua bộ nhớ đệm dùng chung
  const oldest = [month, shiftMonth(thisMonth, -11)].sort()[0];
  const need = daysToCover(oldest);
  const load = useCallback(async (force = false) => {
    setBusy(true);
    try { setBank(await loadBankCached(need, { force })); setErr(""); } catch (e) { setErr(e.message || "Không đọc được giao dịch ngân hàng"); } finally { setBusy(false); }
  }, [need]);
  useEffect(() => { load(); }, [load]);
  const loading = !bank && !err; // chưa có số ngân hàng → đừng báo "trễ hẹn" / cho bấm "Đã nhận" (dễ ghi trùng)

  const txs = useMemo(() => bank?.txs || [], [bank]);
  const accounts = useMemo(() => bank?.accounts || [], [bank]);
  const internal = useMemo(() => internalIds(txs, accounts.map((a) => a.tail)), [txs, accounts]);
  const recs = useMemo(() => receipts(passive, txs, internal), [passive, txs, internal]);
  const status = useMemo(() => monthStatus(passive, recs, month), [passive, recs, month]);
  const months = useMemo(() => lastMonths(thisMonth, 12), [thisMonth]);
  const series = useMemo(() => monthlyPassive(recs, months), [recs, months]);
  const spendTail = settings?.bankSpendTail || null;
  const spend = useMemo(() => monthlySpend(txs, months, spendTail, internal), [txs, months, spendTail, internal]);
  const cur = series.find((x) => x.m === month) || monthlyPassive(recs, [month])[0];
  const curSpend = spend[month] ?? monthlySpend(txs, [month], spendTail, internal)[month];
  const cov = coverage(cur.total, curSpend);
  const expectedM = status.reduce((a, r) => a + r.expected, 0);
  const goal = goalProgress(passive.goal, series, thisMonth);
  const late = status.filter((r) => r.status === "late");
  const nameOf = Object.fromEntries(passive.sources.map((s) => [s.id, s.name]));
  const chart = series.map((x) => ({ name: `T${+x.m.slice(5)}`, thu: x.total, chi: spend[x.m] || 0 }));
  const monthRecs = recs.filter((r) => r.date.slice(0, 7) === month);
  // Tiền vào 60 ngày gần đây chưa thuộc nguồn nào (bỏ chuyển nội bộ, bỏ những dòng sếp đã bấm "Không phải")
  const since = vnDay(new Date(Date.now() - 60 * 86400000).toISOString());
  const matched = new Set(recs.filter((r) => r.txId).map((r) => r.txId));
  const loose = txs.filter((t) => t.amount > 0 && !matched.has(t.id) && !internal.has(t.id) && passive.txMap[t.id] !== "none" && vnDay(t.sent_at) >= since).slice(0, 30);
  const hasSources = passive.sources.length > 0;

  const delSource = async (s) => { if (await ask(`Xoá nguồn "${s.name}"? Các khoản ghi tay của nguồn này xoá theo; giao dịch ngân hàng vẫn còn.`)) deletePassiveSource(s.id); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2 px-3 sm:px-0">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-slate-900"><Sprout size={18} className="text-emerald-600" /> Thu nhập thụ động</h2>
          <div className="mt-0.5 text-xs text-slate-500">Tiền tự về không cần làm thêm: lãi, cho thuê, thuê bao… · tự nhận tiền vào ngân hàng theo chữ khoá</div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {hasSources && <button onClick={() => setIncModal({})} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"><Plus size={15} /> Ghi tiền về</button>}
          <button onClick={() => setSrcModal({})} className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-3 py-2 text-sm font-bold text-white shadow"><Plus size={15} /> Thêm nguồn thu</button>
          <button onClick={() => load(true)} disabled={busy} aria-label="Tải lại" title="Tải lại" className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 disabled:opacity-50"><RefreshCw size={15} className={busy ? "animate-spin" : ""} /></button>
        </div>
      </div>
      {err && <div className="mx-3 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 sm:mx-0">Không đọc được giao dịch ngân hàng: {err} — {bank ? "đang hiện số lần đọc trước." : "số tiền về từ ngân hàng tạm chưa tính."}<button onClick={() => load(true)} disabled={busy} className="rounded-lg bg-white px-2 py-1 text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 disabled:opacity-50">Thử lại</button></div>}
      {loading && hasSources && <div className="mx-3 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-500 sm:mx-0"><RefreshCw size={13} className="animate-spin" /> Đang đọc tiền về từ ngân hàng — số "đã về" và trạng thái trễ hẹn sẽ cập nhật sau ít giây.</div>}

      {!hasSources ? (
        <Card>
          <div className="py-10 text-center">
            <Sprout size={30} className="mx-auto text-emerald-300" />
            <div className="mt-2 text-sm font-bold text-slate-700">Chưa có nguồn thu thụ động nào</div>
            <div className="mx-auto mt-1 max-w-md text-xs text-slate-500">Thêm từng nguồn (lãi tiết kiệm, phòng cho thuê, app thu phí…), ghi tiền dự kiến, ngày về và chữ khoá. Tiền vào ngân hàng khớp chữ khoá sẽ tự được tính, trễ hẹn thì chuông nhắc.</div>
            <button onClick={() => setSrcModal({})} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-4 py-2 text-sm font-bold text-white shadow"><Plus size={15} /> Thêm nguồn đầu tiên</button>
          </div>
        </Card>
      ) : (
        <>
          {/* Số chính */}
          <div className="grid gap-3 sm:grid-cols-3">
            <Card>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">{monthVi(month)} · đã về</div>
              <div className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-600">{formatVND(cur.total)}</div>
              <div className="text-xs text-slate-500">dự kiến {formatShort(expectedM)}{late.length > 0 && <b className="text-rose-600"> · {late.length} nguồn trễ hẹn</b>}</div>
            </Card>
            <Card>
              <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Trang trải chi tiêu</div>
              <div className={`mt-1 text-2xl font-extrabold tabular-nums ${cov >= 100 ? "text-emerald-600" : "text-slate-900"}`}>{cov == null ? "—" : `${cov}%`}</div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${cov >= 100 ? "bg-emerald-500" : "bg-amber-400"}`} style={{ width: `${Math.min(100, cov || 0)}%` }} /></div>
              <div className="mt-1 text-xs text-slate-500">{curSpend > 0 ? `thu thụ động ÷ chi ${spendTail ? `TK ••${spendTail}` : "các TK"} ${formatShort(curSpend)}` : "tháng này chưa có chi tiêu để so"} · 100% = sống được bằng thu thụ động</div>
            </Card>
            <Card>
              <div className="flex items-center justify-between">
                <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Mục tiêu</div>
                <button onClick={() => setGoalModal(true)} className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:underline"><Target size={11} /> {goal ? "Sửa" : "Đặt mục tiêu"}</button>
              </div>
              {goal ? (
                <>
                  <div className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900">{goal.pct}%</div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${goal.pct}%` }} /></div>
                  <div className="mt-1 text-xs text-slate-500">TB 3 tháng {formatShort(goal.current)} / mục tiêu {formatShort(goal.target)}/tháng{goal.monthsLeft != null && (goal.gap > 0 ? ` · còn ${goal.monthsLeft} tháng, cần thêm ~${formatShort(goal.perMonth || goal.gap)}/tháng mỗi tháng` : " · đã đạt")}</div>
                </>
              ) : <div className="mt-2 text-xs text-slate-500">Ví dụ: 30 triệu/tháng vào cuối 2027 — app tính đang đạt bao nhiêu và mỗi tháng cần tăng bao nhiêu.</div>}
            </Card>
          </div>

          {/* Đối chiếu tháng */}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-extrabold text-slate-900">Đối chiếu dự kiến · thực về</div>
              <div className="flex items-center gap-1">
                <button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Tháng trước" title="Tháng trước" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"><ChevronLeft size={16} /></button>
                <span className="min-w-24 text-center text-xs font-bold text-slate-700">{monthVi(month)}</span>
                <button onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= thisMonth} aria-label="Tháng sau" title="Tháng sau" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:opacity-30"><ChevronRight size={16} /></button>
              </div>
            </div>
            <div className="mt-3 divide-y divide-slate-50">
              {status.map((r) => {
                const [label, tone] = STATUS[r.status];
                return (
                  <div key={r.source.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${r.status === "late" ? "bg-rose-50 text-rose-600" : r.status === "ok" ? "bg-emerald-50 text-emerald-600" : "bg-slate-50 text-slate-400"}`}>{r.status === "late" ? <AlertTriangle size={14} /> : r.status === "ok" ? <Check size={14} /> : <Clock size={14} />}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-800">{r.source.name}{r.source.active === false && <span className="font-semibold text-slate-400"> · đang tắt</span>}</div>
                      <div className="text-[11px] text-slate-400">{r.source.type || "Chưa đặt loại"}{r.dueDate && ` · hẹn ${dayVi(r.dueDate)}`}{r.status === "late" && ` · trễ ${r.lateDays} ngày`}</div>
                    </div>
                    <div className="text-right text-xs tabular-nums">
                      <div className="font-extrabold text-slate-900">{formatShort(r.received)}{r.expected > 0 && <span className="font-semibold text-slate-400"> / {formatShort(r.expected)}</span>}</div>
                      <Badge tone={tone}>{label}</Badge>
                    </div>
                    {!loading && (r.status === "late" || r.status === "upcoming" || r.status === "short") && <button onClick={() => setIncModal({ sourceId: r.source.id, amount: Math.max(0, r.expected - r.received) || "", quick: month, quickBank: r.items.filter((x) => x.from === "bank").reduce((a, x) => a + x.amount, 0) })} className="shrink-0 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50">Đã nhận</button>}
                  </div>
                );
              })}
            </div>
          </Card>

          {/* 12 tháng */}
          <Card>
            <div className="text-sm font-extrabold text-slate-900">12 tháng · thu thụ động so với chi tiêu</div>
            <div className="text-[11px] text-slate-400">Cột xanh vượt cột đỏ = tháng đó thu thụ động đủ trả chi tiêu{spendTail ? ` (TK ••${spendTail})` : ""}</div>
            <div className="mt-3 h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: -8, right: 4, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef0f6" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => formatShort(v).replace(" ", "")} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip formatter={(v, k) => [formatVND(v), k === "thu" ? "Thu thụ động" : "Chi tiêu"]} contentStyle={{ borderRadius: 12, border: "1px solid #eef0f6", fontSize: 12 }} cursor={{ fill: "rgba(148,163,184,.14)" }} />
                  <Bar dataKey="thu" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={20} isAnimationActive={false} />
                  <Bar dataKey="chi" fill="#f43f5e" radius={[6, 6, 0, 0]} maxBarSize={20} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Nguồn thu */}
          <div>
            <div className="mb-2 px-3 text-sm font-extrabold text-slate-900 sm:px-0">Nguồn thu ({passive.sources.length})</div>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {passive.sources.map((s) => {
                const y = sourceYield(s, recs, thisMonth);
                return (
                  <div key={s.id} className={`card flex flex-col gap-2 p-4 ${s.active === false ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-extrabold text-slate-900">{s.name}</div>
                        <div className="text-[11px] text-slate-400">{s.type || "Chưa đặt loại"} · {EVERY[s.every || "month"]}{s.every !== "irregular" && s.dueDay ? ` · ngày ${s.dueDay}` : ""}{s.tail ? ` · về ••${s.tail}` : ""}</div>
                      </div>
                      <div className="flex shrink-0 items-center">
                        <button onClick={() => savePassiveSource({ id: s.id, active: s.active === false })} aria-label={s.active === false ? "Bật lại nguồn" : "Tạm tắt nguồn"} title={s.active === false ? "Bật lại" : "Tạm tắt (ngừng nhắc, ngừng tự nhận tiền)"} className={`rounded-lg p-1.5 hover:bg-slate-100 ${s.active === false ? "text-slate-300" : "text-emerald-500"}`}><Power size={14} /></button>
                        <button onClick={() => setSrcModal(s)} aria-label={`Sửa ${s.name}`} title="Sửa" className="rounded-lg p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Pencil size={14} /></button>
                        <button onClick={() => delSource(s)} aria-label={`Xoá ${s.name}`} title="Xoá" className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={14} /></button>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl bg-slate-50 p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Dự kiến / kỳ</div><div className="font-extrabold tabular-nums text-slate-800">{s.expected ? formatShort(s.expected) : "—"}</div></div>
                      <div className="rounded-xl bg-slate-50 p-2"><div className="text-[10px] font-bold uppercase text-slate-400">12 tháng đã về</div><div className="font-extrabold tabular-nums text-emerald-600">{formatShort(y.year)}</div></div>
                      {Number(s.capital) > 0 && <div className="rounded-xl bg-slate-50 p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Lãi / năm</div><div className="font-extrabold tabular-nums text-slate-800">{y.yieldPct != null ? `${y.yieldPct}%` : "chưa có số"}</div></div>}
                      {Number(s.capital) > 0 && <div className="rounded-xl bg-slate-50 p-2"><div className="text-[10px] font-bold uppercase text-slate-400">Hoàn vốn</div><div className="font-extrabold tabular-nums text-slate-800">{y.paybackMonths != null ? (y.paybackMonths > 24 ? `~${Math.round(y.paybackMonths / 12)} năm` : `~${y.paybackMonths} tháng`) : "—"}</div></div>}
                    </div>
                    <div className="text-[11px] text-slate-400">{s.keywords ? <>Chữ khoá: <b className="text-slate-600">{s.keywords}</b></> : "Chưa có chữ khoá — tiền về phải ghi tay hoặc gắn ở mục dưới"}</div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tiền về trong tháng */}
          <Card>
            <div className="text-sm font-extrabold text-slate-900">Tiền về · {monthVi(month)}</div>
            <div className="text-[11px] text-slate-400">Dòng từ ngân hàng gắn nhầm bấm <b>Bỏ gắn</b> · dòng ghi tay bấm <b>Xoá</b></div>
            <div className="mt-2 divide-y divide-slate-50">
              {monthRecs.length === 0 && <div className="py-5 text-center text-xs text-slate-400">Chưa có tiền về trong {monthVi(month).toLowerCase()}.</div>}
              {monthRecs.map((r) => (
                <div key={r.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-slate-800">{nameOf[r.sourceId]}<span className="font-semibold text-slate-400"> · {r.note || "—"}</span></div>
                    <div className="text-[11px] text-slate-400">{dayVi(r.date)} · {r.from === "bank" ? (r.manual ? "ngân hàng · gắn tay" : "ngân hàng · tự nhận theo chữ khoá") : "ghi tay"}</div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold tabular-nums text-emerald-600">+{formatShort(r.amount)}</span>
                  {r.from === "bank"
                    ? <button onClick={() => setPassiveTx(r.txId, "none")} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px] font-bold text-slate-500 hover:bg-slate-50"><Unlink size={12} /> Bỏ gắn</button>
                    : <button onClick={async () => { if (await ask(`Xoá khoản ghi tay +${formatShort(r.amount)} của "${nameOf[r.sourceId]}"?`)) deletePassiveIncome(r.id); }} className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-100 px-1.5 py-1 text-[11px] font-bold text-rose-500 hover:bg-rose-50"><Trash2 size={12} /> Xoá</button>}
                </div>
              ))}
            </div>
          </Card>

          {/* Tiền vào chưa gắn */}
          {loose.length > 0 && (
            <Card>
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900"><Link2 size={15} className="text-indigo-500" /> Tiền vào ngân hàng chưa thuộc nguồn nào · 60 ngày</div>
              <div className="text-[11px] text-slate-400">Khoản nào là thu thụ động thì chọn nguồn; không phải thì bấm Không phải để ẩn</div>
              <div className="mt-2 divide-y divide-slate-50">
                {loose.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-slate-800">{t.content || "—"}</div>
                      <div className="text-[11px] text-slate-400">{dayVi(vnDay(t.sent_at))} · ••{t.account_tail}</div>
                    </div>
                    <span className="shrink-0 text-sm font-extrabold tabular-nums text-emerald-600">+{formatShort(t.amount)}</span>
                    <select id={`pl-${t.id}`} aria-label="Gắn vào nguồn" value="" onChange={(e) => { if (e.target.value) { setPassiveTx(t.id, e.target.value); setToast?.({ text: `Đã gắn vào "${nameOf[e.target.value]}"` }); } }} className="max-w-40 rounded-lg border border-slate-200 px-1.5 py-1 text-[11px]">
                      <option value="">Gắn vào nguồn…</option>
                      {passive.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select>
                    <button onClick={() => setPassiveTx(t.id, "none")} className="shrink-0 rounded-lg px-1.5 py-1 text-[11px] font-bold text-slate-400 hover:bg-slate-100">Không phải</button>
                  </div>
                ))}
              </div>
            </Card>
          )}
        </>
      )}

      {/* 03/12: sửa nguồn chỉ gửi trường đã đổi → máy khác vừa bật/tắt nguồn không bị ghi đè */}
      {srcModal && <SourceModal src={srcModal.id ? srcModal : null} accounts={accounts} bankTxs={txs} onSave={(s) => { if (s.id) { const patch = diffPatch(srcModal, s); if (Object.keys(patch).length) savePassiveSource({ id: s.id, ...patch }); } else savePassiveSource(s); setToast?.({ text: s.id ? "Đã lưu nguồn thu" : `Đã thêm nguồn "${s.name}"` }); }} onClose={() => setSrcModal(null)} />}
      {incModal && <IncomeModal sources={passive.sources} init={incModal} onSave={(r) => { addPassiveIncome(r); setToast?.({ text: `Đã ghi +${formatShort(r.amount)}` }); }} onClose={() => setIncModal(null)} />}
      {goalModal && <GoalModal goal={passive.goal} onSave={setPassiveGoal} onClose={() => setGoalModal(false)} />}
    </div>
  );
}
