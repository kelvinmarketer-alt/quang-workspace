import { useMemo, useState, useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus, X, Trash2, Check, Flag, Clock, ListChecks, CalendarDays, Play, Pause, SlidersHorizontal, CornerDownLeft, Sparkles, Repeat, Bell } from "lucide-react";
import { Card, Badge, DateField } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { tasksOn } from "../lib/features.js";
import { todayISO, fmtDateVI } from "../lib/format.js";
import Calendar from "./Calendar.jsx";
import MessageImportModal from "../components/MessageImport.jsx";
import ConflictNotice from "../components/ConflictNotice.jsx";
import { DUR_OPTIONS, DEFAULT_DUR } from "../lib/schedule.js";
import { guardClose, markDirty } from "../components/ConfirmDialog.jsx";
import { parseQuickTask, dayLabel } from "../lib/quickTask.js";
import { usePomo, startPomo, stopPomo, dayCount } from "../lib/pomodoro.js";
import { REPEAT_TYPES, WEEKDAYS, REMIND_OPTIONS, normRepeat, repeatLabel } from "../lib/taskRepeat.js";

// Ô thêm việc 1 dòng (01/11 sếp duyệt): gõ câu → Enter. Dán nhiều dòng = nhiều việc. Không ghi ngày → hôm nay.
const QUICK = [[" hôm nay", "Hôm nay"], [" mai", "Mai"], [" thứ 2", "Thứ 2"], [" !cao", "Gấp"], [" ~1", "1 🍅"], [" ~2", "2 🍅"]];
function QuickAdd({ onAdd, onDetail, focusKey }) {
  const { customerList = [], tasks: allTasks = [] } = useData();
  const custs = useMemo(() => customerList.filter((c) => c.active !== false), [customerList]);
  const [v, setV] = useState("");
  const ref = useRef(null);
  useEffect(() => { if (focusKey) ref.current?.focus(); }, [focusKey]);
  const p = parseQuickTask(v, custs);
  const toTask = (x) => ({ title: x.title, date: x.date || todayISO(), time: x.time || "", priority: x.priority || "med", note: "", customerId: x.customerId || null, ...(x.est ? { est: x.est } : {}), ...(x.repeat ? { repeat: x.repeat } : {}) });
  const submit = () => {
    const lines = v.split(/\n/).map((l) => l.trim()).filter(Boolean);
    const items = lines.map((l) => parseQuickTask(l, custs)).filter((x) => x.title);
    if (!items.length) return;
    items.forEach((x) => onAdd(toTask(x)));
    setV(""); ref.current?.focus();
  };
  const Chip = ({ c, children }) => <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-bold ${c}`}>{children}</span>;
  return (
    <div className="card !p-3 sm:!p-4">
      <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 py-1 pl-3.5 pr-1 transition focus-within:border-indigo-400 focus-within:ring-4 focus-within:ring-indigo-500/10">
        <Plus size={18} className="shrink-0 text-slate-400" />
        <textarea ref={ref} rows={1} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); submit(); } if (e.key === "Escape") setV(""); }}
          placeholder={typeof window !== "undefined" && window.innerWidth < 640 ? "Thêm việc nhanh…" : "Thêm việc… vd: Gửi báo cáo #VĐG mai 9h !cao ~2"} aria-label="Thêm việc nhanh" className="min-w-0 flex-1 resize-none overflow-hidden whitespace-nowrap border-0 bg-transparent py-2 text-[15px] outline-none sm:whitespace-normal" style={{ background: "transparent" }} />
        <kbd className="hidden items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-400 sm:inline-flex"><CornerDownLeft size={11} /> Enter</kbd>
        <button type="button" onClick={() => { onDetail(v ? toTask(p) : {}); setV(""); }} title="Mở form chi tiết" className="hidden h-9 w-9 shrink-0 place-items-center sm:grid rounded-xl text-slate-400 hover:bg-white hover:text-slate-700"><SlidersHorizontal size={16} /></button>
        <button type="button" onClick={submit} disabled={!p.title} className="shrink-0 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 px-3.5 py-2 text-sm font-bold text-white disabled:opacity-40">Thêm</button>
      </div>
      {p.time && p.title && !v.includes("\n") && (
        <ConflictNotice className="mt-2" tasks={allTasks} date={p.date || todayISO()} time={p.time} dur={DEFAULT_DUR} pickLabel="Thêm lúc"
          onPick={(t) => { onAdd(toTask({ ...p, time: t })); setV(""); ref.current?.focus(); }} />
      )}
      <div className="mt-2 flex min-h-[24px] flex-wrap items-center gap-1.5">
        {v.trim() ? <>
          {p.title && <Chip c="bg-slate-100 text-slate-700">{p.title}</Chip>}
          <Chip c="bg-indigo-50 text-indigo-700">📅 {p.date ? dayLabel(p.date) : "Hôm nay"}</Chip>
          {p.time && <Chip c="bg-amber-50 text-amber-700">⏰ {p.time}</Chip>}
          {p.priority && <Chip c={p.priority === "high" ? "bg-rose-50 text-rose-600" : "bg-sky-50 text-sky-700"}>⚑ {p.priority === "high" ? "Gấp" : "Thấp"}</Chip>}
          {p.customerName && <Chip c="bg-violet-50 text-violet-700"># {p.customerName}</Chip>}
          {p.est && <Chip c="bg-emerald-50 text-emerald-700">🍅 ×{p.est}</Chip>}
          {p.repeat && <Chip c="bg-teal-50 text-teal-700">🔁 {repeatLabel(p.repeat)}</Chip>}
        </> : <><span className="text-[11px] text-slate-400 sm:hidden">Hiểu: <b>mai</b> · <b>9h</b> · <b>!cao</b> · <b>#khách</b> · <b>~2</b> 🍅</span><span className="hidden text-[11.5px] text-slate-400 sm:inline">Gõ 1 câu: <b>mai</b>, <b>thứ 3</b>, <b>15/11</b> · <b>9h</b>, <b>3h chiều</b> · <b>!cao</b> · <b>#tên khách</b> · <b>~2</b> (2 phiên 25 phút) · <b>mỗi ngày</b>, <b>mỗi thứ 2</b>, <b>mỗi tháng</b> (lặp lại). Phím <b>N</b> ở bất kỳ đâu để thêm việc.</span></>}
        <span className="ml-auto flex flex-wrap gap-1">{QUICK.map(([ins, l]) => <button key={l} type="button" onClick={() => { setV((x) => (x + ins).replace(/^\s+/, "")); ref.current?.focus(); }} className="rounded-full border border-slate-200 px-3 py-1.5 text-[12px] font-bold text-slate-500 hover:border-indigo-300 hover:text-indigo-600 sm:px-2.5 sm:py-0.5 sm:text-[11.5px]">{l}</button>)}</span>
      </div>
    </div>
  );
}

const PRIO = { high: ["rose", "Cao"], med: ["amber", "TB"], low: ["sky", "Thấp"] };
const NONE = []; // 03/12: mảng rỗng cố định khi tài khoản phụ thiếu khoá dữ liệu
const PRIO_ORDER = { high: 0, med: 1, low: 2 };

// 03/12: form việc → bản ghi lưu, hoặc câu lỗi (trước thiếu tên bấm Lưu không có phản hồi; có giờ mà xoá ngày thì lưu việc "mồ côi" giờ)
export function taskFromForm(f) {
  const title = String(f?.title || "").trim();
  if (!title) return { error: "Nhập tên việc" };
  if (f.time && !f.date) return { error: "Việc có giờ cần chọn ngày (hoặc xoá giờ)" };
  if (f.repeat && !f.date) return { error: "Việc lặp lại cần có ngày bắt đầu" };
  const { dur, repeat, remind, ...rest } = f;
  return { data: { ...rest, ...(f.time ? { dur: Number(dur) || DEFAULT_DUR } : {}), repeat: normRepeat(repeat, f.date), remind: f.time && remind > 0 ? remind : 0, title, customerId: f.customerId || null } };
}

// initial = task cũ → form SỬA (điền sẵn); không có → form THÊM
function TaskModal({ initial, onClose, onSave }) {
  const editing = !!initial?.id;
  const { customerList = [], tasks: allTasks = [] } = useData();
  const custs = [...customerList].filter((c) => c.active !== false || c.id === initial?.customerId).sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "vi"));
  const [err, setErr] = useState("");
  const [f, setF0] = useState(() => ({ title: "", date: todayISO(), time: "", dur: DEFAULT_DUR, priority: "med", note: "", ...(initial ? { title: initial.title || "", date: initial.date || "", time: initial.time || "", priority: initial.priority || "med", note: initial.note || "", customerId: initial.customerId || "", dur: initial.dur || DEFAULT_DUR, ...(initial.est ? { est: initial.est } : {}), repeat: normRepeat(initial.repeat, initial.date), remind: Number(initial.remind) || 0 } : {}) }));
  const setF = (v) => { setErr(""); setF0(v); };
  const rep = f.repeat || null;
  const setRepType = (type) => setF({ ...f, repeat: type ? normRepeat({ type }, f.date) : null });
  const toggleDay = (d) => { const days = rep?.days || []; const n = days.includes(d) ? days.filter((x) => x !== d) : [...days, d]; if (n.length) setF({ ...f, repeat: { type: "weekly", days: n.sort() } }); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{editing ? "Sửa công việc" : "Thêm công việc"}</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <label className="mb-3 block text-sm">
          <span className="mb-1 block font-semibold text-slate-600">Tên việc</span>
          <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2" placeholder="VD: Gửi báo cáo ads" autoFocus={!editing} />
        </label>
        <div className="mb-3 grid grid-cols-2 gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-semibold text-slate-600">Ngày</span>
            <DateField value={f.date} onChange={(v) => setF({ ...f, date: v })} className="w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
          <label className="text-sm">
            {/* Giờ chỉ để hiển thị — bot chỉ gửi 1 tin tổng hợp lúc 7h sáng, không nhắc đúng giờ */}
            <span className="mb-1 block font-semibold text-slate-600">Giờ <span className="text-[11px] font-medium text-slate-400">(tuỳ chọn)</span></span>
            <input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} className="w-full rounded-xl border border-slate-200 px-3 py-2" />
          </label>
        </div>
        {f.time && (
          <div className="mb-3 space-y-2">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <label className="flex items-center gap-2 text-sm">
                <span className="font-semibold text-slate-600">Kéo dài</span>
                <select aria-label="Thời lượng" value={f.dur} onChange={(e) => setF({ ...f, dur: Number(e.target.value) })} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5">
                  {DUR_OPTIONS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                </select>
              </label>
              {/* 11/11: nhắc trước giờ — app mở thì TaskWatch nhắc; 13/11: app tắt thì Worker qws-monitor gửi thông báo đẩy (5 phút/lần) */}
              <label className="flex items-center gap-2 text-sm">
                <Bell size={14} className="text-slate-400" />
                <select aria-label="Nhắc trước" value={f.remind || 0} onChange={(e) => setF({ ...f, remind: Number(e.target.value) })} className="rounded-xl border border-slate-200 bg-white px-3 py-1.5">
                  {REMIND_OPTIONS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
                </select>
              </label>
            </div>
            {f.remind > 0 && <div className="text-[11px] text-slate-400">Gửi thông báo đẩy về điện thoại/máy đã bật Thông báo (Cài đặt), kể cả khi app đã tắt. Bot vẫn gửi tin tổng hợp lúc 7h sáng.</div>}
            <ConflictNotice tasks={allTasks} date={f.date} time={f.time} dur={Number(f.dur) || DEFAULT_DUR} excludeId={initial?.id} onPick={(t) => setF({ ...f, time: t })} />
          </div>
        )}
        {/* 11/11: việc lặp lại — đánh dấu xong thì app tự tạo lần tới */}
        <div className="mb-3 text-sm">
          <span className="mb-1 flex items-center gap-1.5 font-semibold text-slate-600"><Repeat size={14} /> Lặp lại</span>
          <div className="grid grid-cols-4 gap-1.5">
            {REPEAT_TYPES.map(([v, l]) => (
              <button key={v || "none"} type="button" onClick={() => setRepType(v)} className={`rounded-xl border px-1 py-2 text-[12px] font-bold ${(rep?.type || "") === v ? "border-indigo-500 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500"}`}>{l}</button>
            ))}
          </div>
          {rep?.type === "weekly" && (
            <div className="mt-2 grid grid-cols-7 gap-1">
              {WEEKDAYS.map(([d, l]) => (
                <button key={d} type="button" aria-pressed={rep.days.includes(d)} onClick={() => toggleDay(d)} className={`rounded-lg py-1.5 text-[12px] font-bold ${rep.days.includes(d) ? "bg-indigo-500 text-white" : "bg-slate-100 text-slate-500"}`}>{l}</button>
              ))}
            </div>
          )}
          {rep?.type === "monthly" && (
            <label className="mt-2 flex items-center gap-2 text-[13px] text-slate-600">Ngày
              <input type="number" min={1} max={31} aria-label="Ngày trong tháng" value={rep.dom} onChange={(e) => setF({ ...f, repeat: { type: "monthly", dom: Math.min(31, Math.max(1, Number(e.target.value) || 1)) } })} className="w-16 rounded-lg border border-slate-200 px-2 py-1" />
              hằng tháng <span className="text-[11px] text-slate-400">(tháng thiếu ngày → ngày cuối tháng)</span>
            </label>
          )}
          {rep && <div className="mt-1 text-[11px] text-slate-400">Đánh dấu xong → app tự tạo lần tới. Muốn dừng: mở việc, chọn "Không lặp".</div>}
        </div>
        <div className="mb-3 flex gap-2">
          {Object.entries(PRIO).map(([v, [tone, l]]) => (
            <button key={v} onClick={() => setF({ ...f, priority: v })} className={`flex-1 rounded-xl border px-3 py-2 text-sm font-bold ${f.priority === v ? "border-indigo-500 bg-indigo-50 text-indigo-600" : "border-slate-200 text-slate-500"}`}>{l}</button>
          ))}
        </div>
        {/* 31/10: gắn việc với khách → Trung tâm báo cáo đếm "việc trễ" đúng thương hiệu */}
        <label className="mb-3 block text-sm">
          <span className="mb-1 block font-semibold text-slate-600">Thuộc khách / dự án <span className="text-[11px] font-medium text-slate-400">(tuỳ chọn)</span></span>
          <select value={f.customerId || ""} onChange={(e) => setF({ ...f, customerId: e.target.value })} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2">
            <option value="">Việc chung / cá nhân</option>
            {custs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="mb-4 block text-sm">
          <span className="mb-1 block font-semibold text-slate-600">Ghi chú</span>
          <textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} rows={2} className="w-full rounded-xl border border-slate-200 px-3 py-2" placeholder="Chi tiết (tuỳ chọn)" />
        </label>
        {err && <div role="alert" className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
        <button onClick={() => { const r = taskFromForm(f); if (r.error) { setErr(r.error); return; } onSave(r.data); onClose(); }} className="w-full rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30">{editing ? "Lưu thay đổi" : "Lưu việc"}</button>
      </div>
    </div>
  );
}

function TaskBoard() {
  const { tasks = NONE, addTask, updateTask, toggleTask, deleteTask, canEdit, customerList = NONE } = useData();
  const custMap = useMemo(() => new Map(customerList.map((c) => [c.id, c.name])), [customerList]); // 03/12: tra tên khách O(1) thay vì find mỗi dòng việc
  const custName = (id) => custMap.get(id);
  const canW = canEdit ? canEdit("tasks") : true; // tài khoản phụ chỉ có quyền Xem → ẩn nút ghi
  const [modal, setModal] = useState(null); // null | {} (thêm) | task (sửa)
  const [msgOpen, setMsgOpen] = useState(false); // 09/11: dán tin nhắn khách → việc / hẹn / khoản thu
  const [filter, setFilter] = useState("all");
  const [hi, setHi] = useState(null); // việc đang được làm nổi (mở từ ô tìm kiếm)
  const [sp, setSp] = useSearchParams();
  const pomo = usePomo();
  const quickKey = sp.get("quick");
  useEffect(() => { if (quickKey) { setFilter("all"); const n = new URLSearchParams(sp); n.delete("quick"); setSp(n, { replace: true }); } }, [quickKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const [focusKey, setFocusKey] = useState(quickKey ? 1 : 0);
  useEffect(() => { if (quickKey) setFocusKey((k) => k + 1); }, [quickKey]);

  const today = todayISO();
  const isDone = (t) => t.status === "done";
  const isOverdue = (t) => !isDone(t) && t.date && t.date < today;
  const filtered = useMemo(() => {
    let list = [...tasks];
    // Hôm nay = việc hôm nay + việc QUÁ HẠN chưa xong (không bị lọt khỏi mọi tab)
    if (filter === "today") list = list.filter((t) => t.date === today || isOverdue(t));
    if (filter === "upcoming") list = list.filter((t) => t.date > today && !isDone(t)); // việc hôm nay đã nằm ở tab "Hôm nay"
    if (filter === "done") list = list.filter(isDone);
    if (filter === "all") list = list.filter((t) => !isDone(t)); // việc xong xem ở tab "Đã xong"
    // Đã xong: mới nhất trước. Còn lại: chưa xong trước → ngày tăng dần (quá hạn/hôm nay lên đầu, không ngày cuối) → giờ → ưu tiên
    if (filter === "done") return list.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return list.sort((a, b) => (isDone(a) - isDone(b)) || (a.date || "9").localeCompare(b.date || "9") || (a.time || "99").localeCompare(b.time || "99") || (PRIO_ORDER[a.priority] ?? 1) - (PRIO_ORDER[b.priority] ?? 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, filter, today]);

  const done = tasks.filter(isDone).length;
  const todayCount = tasks.filter((t) => (t.date === today && !isDone(t)) || isOverdue(t)).length;

  // Mở từ ô tìm kiếm: /cong-viec?id=<taskId> → mở form sửa (chỉ xem → làm nổi dòng)
  const openId = sp.get("id");
  useEffect(() => {
    if (!openId) return;
    const t = tasks.find((x) => x.id === openId);
    if (!t) return; // dữ liệu chưa tải xong → chờ
    setFilter(isDone(t) ? "done" : "all");
    if (canW) setModal(t);
    setHi(t.id);
    setTimeout(() => document.getElementById("task-" + t.id)?.scrollIntoView({ block: "center", behavior: "smooth" }), 60);
    setTimeout(() => setHi(null), 2500);
    const n = new URLSearchParams(sp); n.delete("id"); setSp(n, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId, tasks]);

  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex w-full gap-1 rounded-full bg-slate-100 p-1 sm:w-auto">
            {[["all", "Tất cả"], ["today", "Hôm nay"], ["upcoming", "Sắp tới"], ["done", "Đã xong"]].map(([v, l]) => (
              <button key={v} onClick={() => setFilter(v)} className={`flex-1 whitespace-nowrap rounded-full px-2 py-1.5 text-[13px] font-bold sm:flex-none sm:px-3 sm:text-sm ${filter === v ? "bg-white text-indigo-600 shadow" : "text-slate-500"}`}>{l}{v === "today" && todayCount > 0 && <span className="ml-1 rounded-full bg-rose-500 px-1.5 text-[10px] text-white">{todayCount}</span>}</button>
            ))}
          </div>
          <div className="text-sm font-semibold text-slate-400">{done}/{tasks.length} hoàn thành · hôm nay <span className="text-rose-500">🍅 {dayCount()}</span> = {Math.floor(dayCount() * 25 / 60)}h{String(dayCount() * 25 % 60).padStart(2, "0")} tập trung</div>
          {canW ? (
            <div className="ml-auto flex flex-wrap gap-2">
              <button onClick={() => setMsgOpen(true)} className="flex items-center gap-2 rounded-xl bg-indigo-50 px-3 py-2 text-sm font-bold text-indigo-700 hover:bg-indigo-100">
                <Sparkles size={15} /> Dán tin nhắn khách
              </button>
              <button onClick={() => setModal({})} className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50">
                <SlidersHorizontal size={15} /> Form chi tiết
              </button>
            </div>
          ) : (
            <span className="ml-auto shrink-0 rounded-xl bg-sky-50 px-3 py-2 text-xs font-bold text-sky-600">Chỉ xem</span>
          )}
        </div>
      </Card>

      {canW && <QuickAdd onAdd={addTask} onDetail={(x) => setModal(x)} focusKey={focusKey} />}

      <div className="space-y-2.5">
        {filtered.length === 0 && (
          <Card><div className="py-6 text-center">
            <div className="text-2xl">{filter === "done" ? "📋" : "🎉"}</div>
            <div className="mt-2 text-sm font-bold text-slate-600">{filter === "done" ? "Chưa có việc nào hoàn thành" : filter === "today" ? "Hôm nay không có việc nào" : filter === "upcoming" ? "Không có việc sắp tới" : "Chưa có công việc nào"}</div>
            <div className="mt-1 text-xs text-slate-400">Ghi lại việc cần làm, đặt ngày để được nhắc trong khung Hôm nay và thông báo đẩy.</div>
            {canW && filter !== "done" && <button onClick={() => setModal({})} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 px-4 py-2 text-sm font-bold text-white shadow"><Plus size={15} /> Thêm việc</button>}
          </div></Card>
        )}
        {filtered.map((t) => {
          const [tone, pl] = PRIO[t.priority] || PRIO.med;
          const done = isDone(t);
          const overdue = isOverdue(t);
          return (
            <div key={t.id} id={"task-" + t.id} className={`card group flex items-center gap-2 p-2.5 transition sm:gap-3 sm:p-3 ${hi === t.id ? "ring-2 ring-amber-400" : ""}`}>
              {/* Ô tick: vùng chạm 40px cho điện thoại */}
              <button onClick={() => canW && toggleTask(t.id)} disabled={!canW} title={done ? "Bỏ đánh dấu xong" : "Đánh dấu xong"} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl disabled:cursor-default">
                <span className={`grid h-6 w-6 place-items-center rounded-lg border-2 transition ${done ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 group-hover:border-indigo-400"}`}>{done && <Check size={14} />}</span>
              </button>
              {/* Chạm vào dòng → mở form sửa */}
              <button onClick={() => canW && setModal(t)} disabled={!canW} className="min-w-0 flex-1 py-1 text-left disabled:cursor-default">
                <div className={`text-sm font-bold ${done ? "text-slate-400 line-through" : "text-slate-800"}`}>{t.title}</div>
                <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                  {overdue && <span className="rounded-md bg-rose-100 px-1.5 py-0.5 font-extrabold text-rose-600">Quá hạn</span>}
                  {t.customerId && custName(t.customerId) && <span className="rounded-md bg-indigo-50 px-1.5 py-0.5 font-bold text-indigo-600">{custName(t.customerId)}</span>}
                  {t.date && <span className={`flex items-center gap-1 ${overdue ? "font-bold text-rose-500" : ""}`}><Clock size={12} /> {fmtDateVI(t.date)}{t.time ? " · " + t.time : ""}</span>}
                  {t.repeat && repeatLabel(t.repeat) && <span className="flex items-center gap-1 font-semibold text-teal-600" title="Việc lặp lại — xong thì tự tạo lần tới"><Repeat size={11} /> {repeatLabel(t.repeat)}</span>}
                  {t.time && Number(t.remind) > 0 && !done && <span className="flex items-center gap-0.5" title={`Nhắc trước ${t.remind} phút (thông báo đẩy, kể cả khi tắt app)`}><Bell size={11} /> {t.remind}′</span>}
                  {t.note && <span className="min-w-0 truncate">· {t.note}</span>}
                </div>
              </button>
              {(t.est || t.pomos) ? <span className="hidden shrink-0 text-[12px] font-bold text-rose-500 sm:inline" title={`${t.pomos || 0}/${t.est || t.pomos} phiên 25 phút`}>🍅 {t.pomos || 0}{t.est ? `/${t.est}` : ""}</span> : null}
              <Badge tone={tone}><Flag size={10} className="mr-1 inline" />{pl}</Badge>
              {canW && !done && <button type="button" onClick={() => (pomo?.taskId === t.id ? stopPomo() : startPomo(t))} title={pomo?.taskId === t.id ? "Dừng hẹn giờ" : "Bắt đầu 25 phút tập trung"} aria-label="Pomodoro"
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl transition ${pomo?.taskId === t.id ? "bg-rose-500 text-white" : "bg-rose-50 text-rose-500 hover:bg-rose-100"}`}>{pomo?.taskId === t.id ? <Pause size={15} /> : <Play size={15} />}</button>}
              {/* Xoá: điện thoại luôn hiện (màu nhạt); máy có chuột thì hiện khi rê */}
              {canW && <button onClick={() => deleteTask(t.id)} title="Xoá" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-300 transition hover:bg-rose-50 hover:text-rose-600 focus-visible:opacity-100 pointer-fine:opacity-0 pointer-fine:group-hover:opacity-100"><Trash2 size={16} /></button>}
            </div>
          );
        })}
      </div>

      {msgOpen && <MessageImportModal onClose={() => setMsgOpen(false)} />}
      {modal && <TaskModal initial={modal.id || modal.title ? modal : null} onClose={() => setModal(null)} onSave={(data) => (modal.id ? updateTask(modal.id, data) : addTask(data))} />}
    </div>
  );
}

const TABS = [["tasks", "Công việc", ListChecks], ["calendar", "Lịch & Âm lịch", CalendarDays]];

export default function Tasks({ initialTab = "tasks" }) {
  const [tab, setTab] = useState(initialTab);
  // Mở từ link khác (vd /ke-toan → /chi-phi) khi trang đang mở sẵn → chuyển đúng tab
  useEffect(() => { setTab(initialTab); }, [initialTab]);
  // Mở 1 việc từ ô tìm kiếm (?id=) khi đang ở tab Lịch → chuyển về tab Công việc
  const [sp] = useSearchParams();
  const hasId = !!sp.get("id") || !!sp.get("quick");
  useEffect(() => { if (hasId) setTab("tasks"); }, [hasId]);
  // 10/11: Công việc chưa dùng (0 việc) → chỉ hiện Lịch; bấm nút dưới cùng để dùng lại
  const { tasks = [], settings = {}, setSettings, isOwner } = useData();
  const [peek, setPeek] = useState(false);
  const on = tasksOn(settings, tasks) || peek || hasId;
  if (!on) return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <Calendar />
      <button type="button" onClick={() => (isOwner && setSettings ? setSettings({ showTasks: true }) : setPeek(true))} className="mx-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12.5px] font-bold text-slate-400 hover:bg-white hover:text-slate-600"><ListChecks size={14} /> Dùng thêm danh sách Công việc</button>
    </div>
  );
  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      <div className="flex">
        <div className="grid w-full grid-cols-2 gap-1 rounded-full bg-white p-1 shadow-sm ring-1 ring-slate-100 sm:inline-flex sm:w-auto">
          {TABS.map(([v, l, Ic]) => (
            <button key={v} onClick={() => setTab(v)} className={`flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition ${tab === v ? "tab-active bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-50"}`}>
              <Ic size={16} /> {l}
            </button>
          ))}
        </div>
      </div>
      {tab === "tasks" ? <TaskBoard /> : <Calendar />}
      {tab === "tasks" && isOwner && setSettings && tasks.length === 0 && <button type="button" onClick={() => { setPeek(false); setSettings({ showTasks: false }); }} className="mx-auto flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12.5px] font-bold text-slate-400 hover:bg-white hover:text-slate-600">Không dùng Công việc — chỉ giữ Lịch</button>}
    </div>
  );
}
