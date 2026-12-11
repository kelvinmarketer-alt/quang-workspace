import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, BarChart3, BellRing, CalendarClock, Camera, ChevronDown, ClipboardCheck, Pencil, PiggyBank, Plus, Power, Repeat, Search, SkipForward, Sparkles, Trash2, X } from "lucide-react";
import { Badge, Card, SectionTitle, formatShort, formatVND } from "../components/ui.jsx";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import FundRecon from "./FundRecon.jsx";
import BankAccounts from "../components/funds/BankAccounts.jsx";
import CompanyCash from "../components/funds/CompanyCash.jsx";
import { ask } from "../components/ConfirmDialog.jsx";
import { debtToDate, expensesInRange, fundBalance, grossProfitToDate, monthlyFundInflow, monthlyGrossProfit, monthlyOpex, projectYears } from "../lib/selectors.js";
import { fmtDateVI } from "../lib/format.js";
import { vnToday as todayISO } from "../lib/vnTime.js"; // 03/12: hôm nay theo giờ VN (quỹ công ty, lịch chuyển)
import { useData } from "../lib/store.jsx";
import { useEffect, useMemo, useRef, useState } from "react";
import { AllocateModal, ExpenseImageModal, FundModal, ScheduleModal, SpendCatManager, TransferModal, TxEditModal, TxModal } from "../components/funds/FundModals.jsx";
import { Fold, FundDetail } from "../components/funds/FundDetail.jsx";
import { TONE_BG, TONE_GRAD, catTone, everyLabel, nextOcc, num, pendingOccs, plainVi } from "../components/funds/fundUtil.js";
function FundsMain() {
  const { canEdit, isOwner, setToast } = useData();
  const canW = canEdit ? canEdit("ketoan") : true;
  const { funds, fundTx, fundSchedules, spendCats, projects, expenses, settings, addFund, updateFund, deleteFund, addFundTxMany, deleteFundTx, updateFundTx, allocateFromCompany, transferFundMany, addFundSchedule, updateFundSchedule, deleteFundSchedule, runFundSchedule, skipFundSchedule, addSpendCat, updateSpendCat, deleteSpendCat } = useData();
  const now = new Date();
  const curY = now.getFullYear();
  const today = todayISO();
  // Năm đang xem — nhớ localStorage, mặc định năm hiện tại
  const [yearSel, setYearSel] = useState(() => { try { return Number(localStorage.getItem("qws_funds_year")) || curY; } catch { return curY; } });
  const [showMonths, setShowMonths] = useState(false);
  const setYear = (y) => { setYearSel(y); try { localStorage.setItem("qws_funds_year", String(y)); } catch {} };
  const [fundModal, setFundModal] = useState(null); // null | {} | fund
  const [txModal, setTxModal] = useState(null);      // { fund, type }
  const [allocOpen, setAllocOpen] = useState(false);
  const [transferInit, setTransferInit] = useState(null); // null | {} | { from }
  const [schedModal, setSchedModal] = useState(null); // null | {} | schedule
  const [detailId, setDetailId] = useState(null); // quỹ đang xem chi tiết
  const [imgFund, setImgFund] = useState(null); // quỹ đang chi từ ảnh
  const [editTx, setEditTx] = useState(null); // giao dịch quỹ đang sửa
  const [catMgr, setCatMgr] = useState(false); // mở quản lý danh mục chi
  // 11/11: mục xổ "Xem thêm" (lịch chuyển / theo năm / lịch sử) — nhớ mục nào đang mở
  const [folds, setFolds] = useState(() => { try { return new Set(JSON.parse(localStorage.getItem("qws_funds_folds") || "[]")); } catch { return new Set(); } });
  const toggleFold = (id) => setFolds((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); try { localStorage.setItem("qws_funds_folds", JSON.stringify([...n])); } catch {} return n; });

  const years = useMemo(() => {
    const ys = new Set(projectYears(projects)); ys.add(curY);
    for (const t of fundTx || []) if (t.date) ys.add(new Date(t.date).getFullYear());
    return [...ys].sort((a, b) => b - a);
  }, [projects, fundTx, curY]);
  const year = years.includes(yearSel) ? yearSel : curY; // năm đã nhớ không còn dữ liệu → về năm nay

  // Quỹ công ty (nguồn = LN gộp) vs các quỹ cá nhân
  const grossTotal = useMemo(() => grossProfitToDate(projects, today), [projects, today]);
  // Chi phí vận hành THỰC đã phát sinh tới hôm nay — trừ vào nguồn quỹ công ty (tiền đã tiêu, không thể phân bổ)
  const opexTotal = useMemo(() => expensesInRange(expenses, "2000-01-01", today).total, [expenses, today]);
  // Công nợ chưa thu (đợt ≤ hôm nay) — CHỈ để hiển thị. Công nợ vẫn là TÀI SẢN của bạn (tiền người ta còn nợ), KHÔNG trừ khỏi quỹ.
  const debtTotal = useMemo(() => debtToDate(projects, today), [projects, today]);
  const companyFund = (funds || []).find((f) => f.role === "company");
  const companyBalance = companyFund ? grossTotal - opexTotal + fundBalance(fundTx, companyFund.id) : 0;
  const cashReal = companyBalance - debtTotal; // phần quỹ đã THỰC VỀ tiền mặt (tổng quỹ − công nợ chưa thu). Âm = đã phân bổ vượt tiền về.
  const distributed = companyFund ? -fundBalance(fundTx, companyFund.id) : 0; // tiền đã phân bổ/chuyển/chi TRỰC TIẾP ra khỏi quỹ công ty (KHÔNG gồm chi phí vận hành)

  const personalFunds = useMemo(() => (funds || []).filter((f) => f.role !== "company"), [funds]);
  const personalWithBal = useMemo(() => personalFunds.map((f) => ({ ...f, balance: fundBalance(fundTx, f.id) })), [personalFunds, fundTx]);
  const [coOpen, setCoOpen] = useState(false);
  const coFold = isOwner && !coOpen && personalWithBal.length === 0; // 09/12: chủ chưa dùng quỹ phân bổ → gập Quỹ công ty + Quỹ phân bổ
  const totalPersonal = personalWithBal.reduce((a, f) => a + f.balance, 0);
  // Danh sách kèm số dư cho chuyển/lịch (gồm cả quỹ công ty với số dư đặc biệt)
  const allWithBal = useMemo(() => (funds || []).map((f) => ({ ...f, balance: f.role === "company" ? companyBalance : fundBalance(fundTx, f.id) })), [funds, fundTx, companyBalance]);
  const pctTotal = personalFunds.reduce((a, f) => a + (Number(f.percent) || 0), 0);

  const gpMonths = useMemo(() => monthlyGrossProfit(projects, year), [projects, year]);
  const opexMonths = useMemo(() => monthlyOpex(expenses, year), [expenses, year]);
  const inflow = useMemo(() => monthlyFundInflow(fundTx, year, companyFund?.id), [fundTx, year, companyFund?.id]);
  const gpYear = gpMonths.reduce((a, b) => a + b, 0);
  const opexYear = opexMonths.reduce((a, b) => a + b, 0);

  // Bảng theo tháng: LN gộp vs phân bổ ra từng quỹ cá nhân
  const monthRows = useMemo(() => {
    const rows = [];
    for (let i = 0; i < 12; i++) {
      const fundVals = personalFunds.map((f) => (inflow.byFund[f.id] || [])[i] || 0);
      const alloc = fundVals.reduce((a, b) => a + b, 0);
      const opex = opexMonths[i] || 0;
      const net = gpMonths[i] - opex; // lợi nhuận ròng tháng = LN gộp − chi phí vận hành
      if (gpMonths[i] || alloc || opex) rows.push({ i, income: gpMonths[i], opex, net, alloc, fundVals });
    }
    return rows;
  }, [personalFunds, inflow, gpMonths, opexMonths]);
  const allocYear = monthRows.reduce((a, r) => a + r.alloc, 0);

  // Biểu đồ: LN gộp vs đã phân bổ theo tháng
  const chart = useMemo(() => Array.from({ length: 12 }, (_, i) => ({ name: "T" + (i + 1), thu: gpMonths[i], pb: personalFunds.reduce((a, f) => a + ((inflow.byFund[f.id] || [])[i] || 0), 0) })).filter((x) => x.thu || x.pb), [gpMonths, inflow, personalFunds]);

  // Lịch sử giao dịch quỹ: mặc định THEO NĂM đang chọn (có "Tất cả năm") + lọc quỹ / danh mục / tìm ghi chú
  const [hAllYears, setHAllYears] = useState(false);
  const [hFund, setHFund] = useState("");
  const [hCat, setHCat] = useState("");
  const [hQ, setHQ] = useState("");
  const histTx = useMemo(() => {
    const q = plainVi(hQ.trim());
    const fname = (id) => (funds || []).find((f) => f.id === id)?.name || "";
    return (fundTx || []).filter((t) => {
      if (!hAllYears && (t.date || "").slice(0, 4) !== String(year)) return false;
      if (hFund && t.fundId !== hFund) return false;
      if (hCat && (hCat === "_none" ? !!t.cat : t.cat !== hCat)) return false;
      return !q || plainVi(`${t.note || ""} ${fname(t.fundId)} ${t.cat || ""}`).includes(q);
    });
  }, [fundTx, funds, hAllYears, year, hFund, hCat, hQ]);
  const histFiltered = !!(hFund || hCat || hQ.trim());
  const histIn = histTx.filter((t) => t.type !== "out").reduce((a, t) => a + num(t.amount), 0);
  const histOut = histTx.filter((t) => t.type === "out").reduce((a, t) => a + num(t.amount), 0);
  const histCats = useMemo(() => [...new Set([...(spendCats || []).map((c) => c.name), ...(fundTx || []).map((t) => t.cat).filter(Boolean)])], [spendCats, fundTx]);
  // Gom theo NGÀY (mới → cũ) — hiển thị dạng xổ (accordion)
  const txByDate = useMemo(() => {
    const map = new Map();
    for (const t of histTx) { const d = (t.date || "").slice(0, 10) || "—"; if (!map.has(d)) map.set(d, []); map.get(d).push(t); }
    return [...map.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, txs]) => ({
      date, txs, count: txs.length,
      inSum: txs.filter((t) => t.type !== "out").reduce((a, t) => a + num(t.amount), 0),
      outSum: txs.filter((t) => t.type === "out").reduce((a, t) => a + num(t.amount), 0),
    }));
  }, [histTx]);
  const [openDates, setOpenDates] = useState(() => { const latest = (fundTx || []).reduce((mx, t) => { const d = (t.date || "").slice(0, 10); return d > mx ? d : mx; }, ""); return new Set(latest ? [latest] : []); });
  const toggleDate = (d) => setOpenDates((prev) => { const n = new Set(prev); n.has(d) ? n.delete(d) : n.add(d); return n; });
  const fundName = (id) => (funds || []).find((f) => f.id === id)?.name || "—";
  const fundColor = (id) => (funds || []).find((f) => f.id === id)?.color || "slate";

  // Lịch chuyển định kỳ: kỳ đã đến hạn (chờ xác nhận) + danh sách lịch
  const schedules = fundSchedules || [];
  const due = useMemo(() => schedules.map((sc) => ({ sc, occs: pendingOccs(sc, today) })).filter((d) => d.occs.length > 0), [schedules, today]);
  // 03/12: bấm "Chuyển ngay" 2 lần nhanh (trước khi banner kịp ẩn) → tạo 2 cặp phiếu chuyển. Nhớ kỳ đã xử lý trong phiên này.
  const ranOcc = useRef(new Set());
  const runOnce = (sc, occ, skip) => {
    const k = `${sc.id}|${occ}`;
    if (ranOcc.current.has(k) || (sc.lastDone || "") >= occ) return;
    ranOcc.current.add(k);
    if (skip) skipFundSchedule(sc.id, occ);
    else { runFundSchedule(sc.id, occ); setToast?.({ text: `Đã chuyển ${formatShort(sc.amount)} · ${fundName(sc.fromId)} → ${fundName(sc.toId)}`, at: Date.now() }); }
  };
  const detailFund = (funds || []).find((f) => f.id === detailId);

  return (
    <div className="space-y-4 sm:space-y-5">
      {!canW && <div className="mx-3 rounded-xl bg-slate-100 px-3.5 py-2.5 text-[12px] font-semibold text-slate-600 sm:mx-0">Bạn chỉ có quyền <b>xem</b> Quỹ & dòng tiền — các nút nạp / chi / chuyển đã ẩn.</div>}
      {/* Banner: lịch chuyển đã đến hạn (chờ xác nhận) */}
      {canW && due.length > 0 && (
        <div className="rounded-none border-y border-amber-200 sm:rounded-2xl sm:border bg-amber-50 p-4">
          <div className="mb-2.5 flex items-center gap-2 text-sm font-extrabold text-amber-700"><BellRing size={16} /> Lịch chuyển đến hạn ({due.reduce((a, d) => a + d.occs.length, 0)})</div>
          <div className="space-y-2">
            {due.map(({ sc, occs }) => {
              const occ = occs[0]; // xử lý kỳ sớm nhất trước
              return (
                <div key={sc.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_BG[fundColor(sc.fromId)] || "bg-slate-400"}`} />{fundName(sc.fromId)}
                      <ArrowLeftRight size={13} className="text-slate-400" />
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_BG[fundColor(sc.toId)] || "bg-slate-400"}`} />{fundName(sc.toId)}
                      <span className="ml-1 text-indigo-600">{formatShort(sc.amount)}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">Đến hạn {fmtDateVI(occ)}{occs.length > 1 ? ` · còn ${occs.length - 1} kỳ quá hạn` : ""}</div>
                  </div>
                  <div className="flex shrink-0 gap-1.5">
                    <button onClick={() => runOnce(sc, occ)} className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white shadow"><ArrowLeftRight size={13} /> Chuyển ngay</button>
                    <button onClick={() => runOnce(sc, occ, true)} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-50"><SkipForward size={13} /> Bỏ qua</button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 01/12: Quỹ ngân hàng — số dư thật từng tài khoản / quỹ nhóm Techcombank (chỉ chủ tài khoản) */}
      {isOwner && <BankAccounts cats={spendCats} setToast={setToast} settings={settings} onManageCats={() => setCatMgr(true)} />}

      {/* 09/12 (đợt 2): Quỹ công ty + Quỹ phân bổ đều ~0 với chủ (dự án đã thành Lương) → gập thành 1 dòng, bấm mới mở */}
      {coFold && <button type="button" onClick={() => setCoOpen(true)} className="mx-3 flex w-[calc(100%-1.5rem)] items-center justify-between rounded-xl border border-dashed border-slate-200 px-3 py-2.5 text-left text-[12px] font-bold text-slate-500 hover:bg-slate-50 sm:mx-0 sm:w-full"><span>Quỹ công ty{companyFund ? ` · ${formatShort(companyBalance)}` : ""} · chưa có quỹ phân bổ lợi nhuận</span><span className="text-slate-400">Mở ▸</span></button>}
      {!coFold && <>
      {/* 11/11: thanh năm chuyển xuống nhóm "Theo năm" bên dưới — đầu trang chỉ còn số chính (quỹ công ty + quỹ cá nhân) */}
      {/* QUỸ CÔNG TY — nguồn = Lợi nhuận gộp, người dùng điều phối ra các quỹ */}
      {companyFund && (
        <div className="overflow-hidden rounded-none sm:rounded-2xl bg-gradient-to-br from-slate-900 to-indigo-900 p-5 text-white shadow-xl">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-indigo-200"><PiggyBank size={14} /> Quỹ công ty · nguồn Lợi nhuận gộp</div>
              <div className={`mt-1 text-3xl font-extrabold sm:text-4xl ${companyBalance < 0 ? "text-rose-300" : ""}`}>{formatVND(companyBalance)}</div>
              <div className={`mt-0.5 text-xs ${companyBalance < 0 ? "font-bold text-rose-200" : "text-indigo-200"}`}>{companyBalance < 0 ? "⚠ đã phân bổ vượt lợi nhuận gộp" : "còn lại chưa phân bổ · gồm cả công nợ"}</div>
              {debtTotal > 0 && (
                <div className="mt-3 grid max-w-md grid-cols-2 gap-2">
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-indigo-200">💵 Tiền thực (có thể phân bổ)</div>
                    <div className={`mt-0.5 text-lg font-extrabold ${cashReal < 0 ? "text-rose-300" : "text-emerald-300"}`}>{formatVND(Math.max(0, cashReal))}</div>
                    <div className="text-[10px] text-indigo-200/80">{cashReal < 0 ? `⚠ đã phân bổ vượt ${formatShort(-cashReal)} — chờ thu nợ bù` : "an toàn để phân bổ"}</div>
                  </div>
                  <div className="rounded-xl bg-white/10 p-2.5">
                    <div className="text-[10px] font-bold uppercase tracking-wide text-indigo-200">⏳ Công nợ phải thu</div>
                    <div className="mt-0.5 text-lg font-extrabold text-amber-300">{formatVND(debtTotal)}</div>
                    <div className="text-[10px] text-indigo-200/80">thu xong sẽ thành tiền mặt</div>
                  </div>
                </div>
              )}
              <div className="mt-3 grid gap-y-1 text-xs sm:flex sm:flex-wrap sm:gap-x-5">
                <span className="flex justify-between gap-3 text-indigo-200">LN gộp lũy kế: <b className="text-white">{formatShort(grossTotal)}</b></span>
                {opexTotal > 0 && <span className="flex justify-between gap-3 text-indigo-200">− Chi phí vận hành: <b className="text-rose-200">{formatShort(opexTotal)}</b></span>}
                <span className="flex justify-between gap-3 text-indigo-200">Đã chuyển / chi ra: <b className="text-white">{formatShort(distributed)}</b></span>
              </div>
            </div>
            <div className="flex shrink-0 gap-2">
              {canW && <button onClick={() => setAllocOpen(true)} className="flex items-center gap-1.5 rounded-xl bg-white px-4 py-2 text-sm font-bold text-indigo-700 shadow hover:bg-indigo-50"><Sparkles size={15} /> Phân bổ</button>}
              <button onClick={() => setDetailId(companyFund.id)} className="rounded-xl border border-white/30 px-3 py-2 text-sm font-bold text-white hover:bg-white/10">Chi tiết</button>
            </div>
          </div>
        </div>
      )}

      {/* Lưới quỹ cá nhân */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-0">
          <h2 className="min-w-0 text-base font-extrabold text-slate-900">{isOwner ? "Quỹ phân bổ lợi nhuận" : "Các quỹ cá nhân"} <span className="text-slate-400">({personalWithBal.length})</span> · Tổng <span className="text-indigo-600">{formatShort(totalPersonal)}</span></h2>
          <div className="flex flex-wrap items-center gap-2">
            {pctTotal !== 100 && personalWithBal.length > 0 && <Badge tone={pctTotal > 100 ? "rose" : "amber"}>Tổng % = {pctTotal}</Badge>}
            {canW && allWithBal.length >= 2 && <button onClick={() => setTransferInit({})} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"><ArrowLeftRight size={15} /> Chuyển quỹ</button>}
            {canW && <button onClick={() => setFundModal({})} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"><Plus size={15} /> Thêm quỹ</button>}
          </div>
        </div>

        {personalWithBal.length === 0 && isOwner ? (
          <div className="mx-3 rounded-2xl border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-500 sm:mx-0">Quỹ cá nhân của sếp đang theo dõi ở mục <b>Quỹ cá nhân · Techcombank &amp; MoMo</b> phía trên. Mục này dành cho quỹ chia từ lợi nhuận công ty (bấm Phân bổ), chưa có quỹ nào.</div>
        ) : personalWithBal.length === 0 ? (
          <Card><div className="py-10 text-center"><PiggyBank size={28} className="mx-auto text-slate-300" /><div className="mt-2 text-sm font-bold text-slate-600">Chưa có quỹ cá nhân nào</div><div className="mt-1 text-xs text-slate-400">Tạo các quỹ: Đầu tư, Cá nhân, Gia đình, Du lịch… rồi bấm Phân bổ để chia lợi nhuận vào từng quỹ.</div><button onClick={() => setFundModal({})} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white shadow"><Plus size={15} /> Tạo quỹ đầu tiên</button></div></Card>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {personalWithBal.map((f) => (
              <div key={f.id} className="card group relative flex flex-col p-4">
                {canW && <span className="absolute right-3 top-3 z-10 flex items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                  <button aria-label="Sửa" title="Sửa" onClick={() => setFundModal(f)} className="rounded-lg p-2 sm:p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Pencil size={15} /></button>
                  <button aria-label="Xoá" title="Xoá" onClick={async () => { if (await ask(`Xoá quỹ "${f.name}" và toàn bộ giao dịch của quỹ?`)) deleteFund(f.id); }} className="rounded-lg p-2 sm:p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                </span>}
                <button onClick={() => setDetailId(f.id)} className="flex flex-col text-left">
                  <div className="flex items-center gap-2.5">
                    <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-lg ${TONE_GRAD[f.color] || TONE_GRAD.indigo}`}><PiggyBank size={18} /></span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-extrabold text-slate-800">{f.name}</div>
                      <div className="text-[11px] font-semibold text-slate-400">{f.percent || 0}% · phân bổ</div>
                    </div>
                  </div>
                  <div className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">{formatVND(f.balance)}</div>
                  {f.note && <div className="mt-0.5 truncate text-[11px] text-slate-400">{f.note}</div>}
                  <div className="mt-1 text-[11px] font-semibold text-indigo-500">{(fundTx || []).filter((t) => t.fundId === f.id).length} giao dịch · Xem lịch sử →</div>
                </button>
                {canW && <div className="mt-3 flex gap-2">
                  <button onClick={() => setTxModal({ fund: f, type: "in" })} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-50 py-2 text-xs font-bold text-emerald-600 hover:bg-emerald-100"><ArrowDownToLine size={14} /> Nạp</button>
                  <button onClick={() => setTxModal({ fund: f, type: "out" })} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-rose-50 py-2 text-xs font-bold text-rose-600 hover:bg-rose-100"><ArrowUpFromLine size={14} /> Chi</button>
                  <button onClick={() => setImgFund(f)} title="Ghi giao dịch từ ảnh (nạp/chi)" className="flex shrink-0 items-center justify-center rounded-xl bg-fuchsia-50 px-2.5 text-fuchsia-600 hover:bg-fuchsia-100"><Camera size={15} /></button>
                </div>}
              </div>
            ))}
          </div>
        )}
      </div>
      </>}

      {/* Lịch chuyển định kỳ — 01/11: chưa có quỹ để chuyển (cần ≥ 2 quỹ) và chưa có lịch thì ẩn hẳn (trước là ô trống chiếm chỗ) */}
      {/* 11/11: công cụ phụ gom thành các mục xổ (mặc định đóng, nhớ trạng thái) */}
      <div className="px-3 pt-1 text-[11px] font-extrabold uppercase tracking-wide text-slate-400 sm:px-0">Xem thêm</div>
      {(schedules.length > 0 || allWithBal.length >= 2) && <Fold id="sched" open={folds} onToggle={toggleFold} icon={Repeat} title="Lịch chuyển định kỳ" badge={schedules.length ? `${schedules.length} lịch` : null} hint={due.length ? `${due.length} đến hạn` : null}>
        {allWithBal.length >= 2 && <div className="flex justify-end"><button onClick={() => setSchedModal({})} className="flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50"><Plus size={15} /> Thêm lịch</button></div>}
        {schedules.length === 0 ? (
          <div className="mt-3 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-500">
            <CalendarClock size={15} className="mt-0.5 shrink-0 text-slate-400" />
            <span>Đặt lịch tự chuyển tiền giữa quỹ theo chu kỳ (1 tuần / 2 tuần / 1 tháng). Đến hạn app sẽ <b>nhắc</b> ở đầu trang, bạn bấm <b>“Chuyển ngay”</b> để duyệt.</span>
          </div>
        ) : (
          <div className="mt-3 space-y-2">
            {schedules.map((sc) => {
              const off = sc.active === false;
              const nx = nextOcc(sc, today);
              const pend = pendingOccs(sc, today).length;
              return (
                <div key={sc.id} className={`group flex items-center gap-3 rounded-xl border p-3 ${off ? "border-slate-100 opacity-60" : pend > 0 ? "border-amber-200 bg-amber-50/40" : "border-slate-100"}`}>
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-50 text-indigo-500"><Repeat size={16} /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-slate-800">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_BG[fundColor(sc.fromId)] || "bg-slate-400"}`} />{fundName(sc.fromId)}
                      <ArrowLeftRight size={12} className="text-slate-400" />
                      <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_BG[fundColor(sc.toId)] || "bg-slate-400"}`} />{fundName(sc.toId)}
                      <span className="text-indigo-600">{formatShort(sc.amount)}</span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-400">
                      <Badge tone="indigo">Mỗi {everyLabel(sc.every)}</Badge>
                      {off ? <span className="font-bold text-slate-400">đã tắt</span> : pend > 0 ? <span className="font-bold text-amber-600">đến hạn — chờ xác nhận ở trên</span> : nx ? <span>lần tới {fmtDateVI(nx)}</span> : null}
                    </div>
                  </div>
                  <span className="flex shrink-0 items-center gap-1 opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100">
                    <button onClick={() => updateFundSchedule(sc.id, { active: off })} title={off ? "Bật lại" : "Tạm tắt"} className={`rounded-lg p-2 sm:p-1.5 ${off ? "text-slate-400 hover:bg-emerald-50 hover:text-emerald-600" : "text-emerald-500 hover:bg-emerald-50"}`}><Power size={15} /></button>
                    <button aria-label="Sửa" title="Sửa" onClick={() => setSchedModal(sc)} className="rounded-lg p-2 sm:p-1.5 text-slate-400 hover:bg-indigo-50 hover:text-indigo-600"><Pencil size={15} /></button>
                    <button aria-label="Xoá" title="Xoá" onClick={async () => { if (await ask("Xoá lịch chuyển này?")) deleteFundSchedule(sc.id); }} className="rounded-lg p-2 sm:p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={15} /></button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Fold>}

      {/* Theo năm: chọn năm + biểu đồ + bảng phân bổ theo tháng */}
      <Fold id="year" open={folds} onToggle={toggleFold} icon={BarChart3} title={`Theo năm · ${year}`} hint={`LN gộp ${formatShort(gpYear)} · vào quỹ ${formatShort(allocYear)}`}>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <select value={year} onChange={(e) => setYear(Number(e.target.value))} className="rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-bold sm:py-2">
            {years.map((y) => <option key={y} value={y}>Năm {y}</option>)}
          </select>
          <div className="min-w-0 text-xs font-semibold leading-relaxed text-slate-400 sm:text-sm">LN gộp {year}: <span className="text-slate-700">{formatVND(gpYear)}</span>{opexYear > 0 && <> · − CP vận hành <span className="text-rose-500">{formatShort(opexYear)}</span></>} · Vào quỹ cá nhân <span className="text-slate-700">{formatShort(allocYear)}</span></div>
        </div>
      {/* Biểu đồ thu nhập vs phân bổ */}
      {chart.length > 0 && (
        <div className="mt-3">
          <SectionTitle action={<span className="text-xs font-bold text-slate-400">LN gộp vs Phân bổ vào quỹ</span>}>Dòng tiền {year}</SectionTitle>
          {/* 01/11: điện thoại — biểu đồ vừa khung, không phải kéo ngang */}
          <div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart} margin={{ left: -8, right: 4, top: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#eef0f6" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => formatShort(v).replace(" ", "")} tick={{ fontSize: 11, fill: "#94a3b8" }} axisLine={false} tickLine={false} width={44} />
                  <Tooltip formatter={(v, k) => [formatVND(v), k === "thu" ? "LN gộp" : "Đã phân bổ"]} contentStyle={{ borderRadius: 12, border: "1px solid #eef0f6", fontSize: 12 }} cursor={{ fill: "rgba(148,163,184,.14)" }} />
                  <Bar dataKey="thu" name="LN gộp" fill="#6366f1" radius={[6, 6, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                  <Bar dataKey="pb" name="Đã phân bổ" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* Bảng dòng tiền theo tháng */}
      {monthRows.length > 0 && (
        <div className="-mx-4 mt-3 overflow-hidden border-t border-slate-100 sm:-mx-5">
          {/* 01/11: bảng 12 tháng thu gọn mặc định (trang dài ~4 màn) — bấm để xem */}
          <button type="button" onClick={() => setShowMonths((v) => !v)} aria-expanded={showMonths} className="flex w-full items-center justify-between px-4 py-3 text-left sm:px-5">
            <h3 className="text-sm font-extrabold text-slate-900">Phân bổ theo tháng · {year}</h3>
            <span className="flex items-center gap-2"><Badge tone="slate">{monthRows.length} tháng</Badge><ChevronDown size={16} className={`text-slate-400 transition ${showMonths ? "rotate-180" : ""}`} /></span>
          </button>
          {showMonths && <>
          {/* MOBILE: thẻ từng tháng (gọn, không kéo ngang) */}
          <div className="space-y-2 px-4 pb-4 sm:hidden">
            {monthRows.map((r) => {
              const rem = r.net - r.alloc;
              return (
                <div key={r.i} className="rounded-xl border border-slate-100 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold text-slate-800">Tháng {r.i + 1}</span>
                    <span className="text-sm font-bold text-indigo-600">LN gộp {formatShort(r.income)}</span>
                  </div>
                  {r.opex > 0 && <div className="mt-1 text-[11px] font-semibold text-rose-500">− CP vận hành {formatShort(r.opex)} → ròng {formatShort(r.net)}</div>}
                  {r.alloc > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {personalFunds.map((f, j) => (r.fundVals[j] > 0 ? (
                        <span key={f.id} className="inline-flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600">
                          <span className={`h-2 w-2 rounded-full ${TONE_BG[f.color] || "bg-slate-400"}`} /> {f.name} {formatShort(r.fundVals[j])}
                        </span>
                      ) : null))}
                    </div>
                  )}
                  <div className="mt-2 text-[11px] font-bold">{rem > 0 ? <span className="text-amber-600">Chưa chia {formatShort(rem)}</span> : rem < 0 ? <span className="text-rose-600">Thiếu {formatShort(-rem)}</span> : <span className="text-emerald-600">✓ Đã chia hết</span>}</div>
                </div>
              );
            })}
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-extrabold text-slate-700">
              <span>Cả năm {year}</span>
              <span>LN gộp {formatShort(gpYear)}{opexYear > 0 ? ` − CP ${formatShort(opexYear)}` : ""} · tồn {formatShort(Math.max(0, gpYear - opexYear - allocYear))}</span>
            </div>
          </div>

          {/* DESKTOP: bảng */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-y border-slate-100 text-left text-[11px] font-bold uppercase text-slate-400">
                  <th className="px-4 py-2.5 sm:px-5">Tháng</th>
                  <th className="px-3 py-2.5 text-right">LN gộp</th>
                  <th className="px-3 py-2.5 text-right">CP vận hành</th>
                  {personalFunds.map((f) => <th key={f.id} className="px-3 py-2.5 text-right"><span className="inline-flex items-center gap-1"><span className={`h-2 w-2 rounded-full ${TONE_BG[f.color] || "bg-slate-400"}`} />{f.name}</span></th>)}
                  <th className="px-3 py-2.5 text-right">Tồn (chưa chia)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-50">
                {monthRows.map((r) => {
                  const rem = r.net - r.alloc;
                  return (
                  <tr key={r.i} className="hover:bg-slate-50/70">
                    <td className="whitespace-nowrap px-4 py-3 font-bold text-slate-700 sm:px-5">Tháng {r.i + 1}</td>
                    <td className="px-3 py-3 text-right font-bold text-indigo-600">{formatShort(r.income)}</td>
                    <td className="px-3 py-3 text-right text-rose-500">{r.opex ? "−" + formatShort(r.opex) : "—"}</td>
                    {r.fundVals.map((v, j) => <td key={j} className="px-3 py-3 text-right text-slate-600">{v ? formatShort(v) : "—"}</td>)}
                    <td className={`px-3 py-3 text-right font-bold ${rem > 0 ? "text-amber-600" : rem < 0 ? "text-rose-600" : "text-slate-300"}`}>{rem > 0 ? formatShort(rem) : rem < 0 ? "−" + formatShort(-rem) : "0"}</td>
                  </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-100 bg-slate-50/60 font-extrabold">
                  <td className="px-4 py-3 sm:px-5">Cả năm</td>
                  <td className="px-3 py-3 text-right text-indigo-600">{formatShort(gpYear)}</td>
                  <td className="px-3 py-3 text-right text-rose-500">{opexYear ? "−" + formatShort(opexYear) : "—"}</td>
                  {personalFunds.map((f) => <td key={f.id} className="px-3 py-3 text-right text-slate-700">{formatShort((inflow.byFund[f.id] || []).reduce((a, b) => a + b, 0))}</td>)}
                  <td className="px-3 py-3 text-right text-amber-600">{formatShort(Math.max(0, gpYear - opexYear - allocYear))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          </>}
        </div>
      )}
      </Fold>

      {/* Lịch sử giao dịch quỹ — gom theo ngày, click để xổ */}
      <Fold id="hist" open={folds} onToggle={toggleFold} icon={CalendarClock} title="Lịch sử giao dịch quỹ" flush badge={`${histTx.length}${histTx.length !== (fundTx || []).length ? `/${(fundTx || []).length}` : ""}`} hint={hAllYears ? "Tất cả năm" : `Năm ${year}`}>
        <p className="px-4 pb-2 text-[11px] text-slate-400 sm:px-5">Bấm vào ngày để xem chi tiết</p>
        {(fundTx || []).length > 0 && (
          <div className="flex flex-wrap items-center gap-2 px-4 pb-3 sm:px-5">
            <div className="flex min-w-0 flex-1 basis-full items-center gap-1.5 rounded-xl border border-slate-200 px-2.5 py-1.5 sm:basis-48">
              <Search size={14} className="shrink-0 text-slate-400" />
              <input value={hQ} onChange={(e) => setHQ(e.target.value)} placeholder="Tìm ghi chú, tên quỹ…" className="w-full min-w-0 bg-transparent text-sm outline-none" />
              {hQ && <button onClick={() => setHQ("")} className="-m-1 shrink-0 rounded p-1 text-slate-400 hover:text-slate-600" title="Xoá tìm"><X size={14} /></button>}
            </div>
            <select value={hAllYears ? "all" : "year"} onChange={(e) => setHAllYears(e.target.value === "all")} className="min-w-0 flex-1 basis-[40%] rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 sm:flex-none sm:basis-auto">
              <option value="year">Năm {year}</option><option value="all">Tất cả năm</option>
            </select>
            <select value={hFund} onChange={(e) => setHFund(e.target.value)} className="min-w-0 flex-1 basis-[40%] rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 sm:flex-none sm:basis-auto">
              <option value="">Mọi quỹ</option>{(funds || []).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
            <select value={hCat} onChange={(e) => setHCat(e.target.value)} className="min-w-0 basis-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 sm:basis-auto">
              <option value="">Mọi danh mục</option>{histCats.map((c) => <option key={c} value={c}>{c}</option>)}<option value="_none">Không danh mục</option>
            </select>
            {(histFiltered || hAllYears) && <button onClick={() => { setHQ(""); setHFund(""); setHCat(""); setHAllYears(false); }} className="text-xs font-bold text-indigo-500 hover:underline">Bỏ lọc</button>}
            {histTx.length > 0 && <div className="basis-full text-[11px] font-bold text-slate-500">{histTx.length} giao dịch · <span className="text-emerald-600">+{formatVND(histIn)}</span> · <span className="text-rose-600">−{formatVND(histOut)}</span></div>}
          </div>
        )}
        {txByDate.length === 0 ? (
          <div className="px-4 pb-8 pt-2 text-center text-sm text-slate-400">{(fundTx || []).length ? (histFiltered ? "Không có giao dịch khớp bộ lọc." : `Năm ${year} chưa có giao dịch — chọn "Tất cả năm" để xem năm khác.`) : 'Chưa có giao dịch. Bấm "Phân bổ" hoặc "Nạp" trên từng quỹ.'}</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {txByDate.map((g) => {
              const open = openDates.has(g.date) !== histFiltered; // đang lọc/tìm → mặc định xổ hết, bấm để thu
              return (
                <div key={g.date}>
                  <button onClick={() => toggleDate(g.date)} className={`flex w-full items-center gap-3 px-4 py-3 text-left transition hover:bg-slate-50 sm:px-5 ${open ? "bg-slate-50/60" : ""}`}>
                    <ChevronDown size={16} className={`shrink-0 text-slate-400 transition-transform ${open ? "" : "-rotate-90"}`} />
                    <span className="text-sm font-extrabold text-slate-700">{fmtDateVI(g.date)}</span>
                    <Badge tone="slate">{g.count}</Badge>
                    <span className="ml-auto flex items-center gap-2 text-sm font-bold tabular-nums">
                      {g.inSum > 0 && <span className="text-emerald-600">+<span className="sm:hidden">{formatShort(g.inSum)}</span><span className="hidden sm:inline">{formatVND(g.inSum)}</span></span>}
                      {g.outSum > 0 && <span className="text-rose-600">−<span className="sm:hidden">{formatShort(g.outSum)}</span><span className="hidden sm:inline">{formatVND(g.outSum)}</span></span>}
                    </span>
                  </button>
                  {open && (
                    <div className="divide-y divide-slate-50 bg-slate-50/40">
                      {g.txs.map((t) => {
                        const isIn = t.type !== "out";
                        return (
                          <div key={t.id} className="group flex items-center gap-2 py-2.5 pl-5 pr-4 hover:bg-white sm:gap-3 sm:pl-14 sm:pr-5">
                            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${isIn ? "bg-emerald-50 text-emerald-600" : "bg-rose-50 text-rose-600"}`}>{isIn ? <ArrowDownToLine size={15} /> : <ArrowUpFromLine size={15} />}</span>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5"><span className={`h-2 w-2 shrink-0 rounded-full ${TONE_BG[fundColor(t.fundId)] || "bg-slate-400"}`} /><span className="truncate text-sm font-bold text-slate-700">{fundName(t.fundId)}</span>{t.cat && <Badge tone={catTone(spendCats, t.cat)}>{t.cat}</Badge>}</div>
                              {t.note && <div className="truncate text-[11px] text-slate-400">{t.note}</div>}
                            </div>
                            <div className={`shrink-0 text-right text-sm font-extrabold tabular-nums ${isIn ? "text-emerald-600" : "text-rose-600"}`}>{isIn ? "+" : "−"}<span className="sm:hidden">{formatShort(t.amount)}</span><span className="hidden sm:inline">{formatVND(t.amount)}</span></div>
                            <span className="-mr-2 flex shrink-0 items-center">{/* luôn hiện (iPad không có hover) */}
                              <button onClick={() => setEditTx(t)} className="rounded-lg p-2.5 text-slate-300 transition hover:bg-indigo-50 hover:text-indigo-600" title="Sửa"><Pencil size={14} /></button>
                              <button onClick={async () => { if (await ask("Xoá giao dịch này? (phiếu chuyển quỹ sẽ xoá cả 2 chiều)")) deleteFundTx(t.id); }} className="rounded-lg p-2.5 text-slate-300 transition hover:bg-rose-50 hover:text-rose-600" title="Xoá"><Trash2 size={14} /></button>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Fold>

      {/* FundDetail render TRƯỚC để các modal thao tác (Nạp/Chi/Chuyển) mở từ trong nó nằm ĐÈ LÊN trên */}
      {detailFund && <FundDetail key={detailFund.id} fund={detailFund} fundTx={fundTx} cats={spendCats} autoCredit={detailFund.role === "company" ? grossTotal : 0} autoDebit={detailFund.role === "company" ? opexTotal : 0} autoDebt={0} onClose={() => setDetailId(null)} onAdd={(fund, type) => setTxModal({ fund, type })} onImage={(fund) => setImgFund(fund)} onTransfer={(fund) => setTransferInit({ from: fund.id })} onDelTx={async (id) => { if (await ask("Xoá giao dịch này? (phiếu chuyển quỹ sẽ xoá cả 2 chiều)")) deleteFundTx(id); }} onEditTx={(t) => setEditTx(t)} />}
      {imgFund && <ExpenseImageModal fund={imgFund} apiKey={settings?.openaiKey} aiReady={settings?.aiReady} model={settings?.openaiModel} cats={spendCats} onManage={() => setCatMgr(true)} onClose={() => setImgFund(null)} onSave={(txs) => addFundTxMany(txs)} />}
      {fundModal && <FundModal initial={fundModal.id ? fundModal : null} onClose={() => setFundModal(null)} onSave={(data) => (fundModal.id ? updateFund(fundModal.id, data) : addFund(data))} />}
      {txModal && <TxModal fund={txModal.fund} type={txModal.type} cats={spendCats} onManage={() => setCatMgr(true)} onClose={() => setTxModal(null)} onSave={addFundTxMany} />}
      {editTx && <TxEditModal key={editTx.id} tx={editTx} fund={(funds || []).find((f) => f.id === editTx.fundId)} cats={spendCats} onManage={() => setCatMgr(true)} onClose={() => setEditTx(null)} onSave={updateFundTx} />}
      {catMgr && <SpendCatManager cats={spendCats} onAdd={addSpendCat} onUpdate={updateSpendCat} onDelete={deleteSpendCat} onClose={() => setCatMgr(false)} />}
      {allocOpen && companyFund && <AllocateModal funds={personalFunds} defaultAmount={Math.max(0, cashReal)} maxAmount={Math.max(0, companyBalance)} onClose={() => setAllocOpen(false)} onSave={(entries, date, note) => allocateFromCompany(companyFund.id, entries, date, note)} />}
      {transferInit && <TransferModal funds={allWithBal} initialFrom={transferInit.from} onClose={() => setTransferInit(null)} onSave={transferFundMany} />}
      {schedModal && <ScheduleModal initial={schedModal.id ? schedModal : null} funds={funds || []} onClose={() => setSchedModal(null)} onSave={(data) => (schedModal.id ? updateFundSchedule(schedModal.id, data) : addFundSchedule(data))} />}
    </div>
  );
}

// 11/11: thêm "Đối soát" (chốt sổ cuối tháng)
const FUND_TABS = [["funds", "Quỹ", PiggyBank], ["recon", "Đối soát", ClipboardCheck]]; // 17/11: "Chi tiêu" chuyển sang Kế toán → Chi phí (phần "Chi tiêu từ quỹ")

const fundTabLS = () => { try { const v = localStorage.getItem("qws_funds_tab"); return FUND_TABS.some(([k]) => k === v) ? v : "funds"; } catch { return "funds"; } };
// 01/11: Quỹ gộp thành tab "Dòng tiền" trong Kế toán — thanh chuyển Quỹ / Thống kê chi tiêu dạng viên nhỏ cùng kiểu app
export default function Funds({ initialTab }) {
  const { fundSchedules, isOwner } = useData(); // 11/12: chủ → trang Quỹ mới (Quỹ công ty = TPBank); tài khoản phụ giữ trang cũ
  // Có lịch chuyển quỹ đến hạn → mở tab Quỹ (banner xác nhận nằm ở đó, link từ "Hôm nay" trỏ về /quy)
  const hasDue = (fundSchedules || []).some((sc) => pendingOccs(sc, todayISO()).length > 0);
  const startTab = () => { if (initialTab && FUND_TABS.some(([k]) => k === initialTab)) return initialTab; if (hasDue) return "funds"; return fundTabLS(); };
  // Route chỉ định tab (vd /quy-thong-ke) → theo route; /quy → mở lại tab đã xem lần trước (nhớ localStorage)
  const [tab, setTab0] = useState(startTab);
  const setTab = (v) => { setTab0(v); try { localStorage.setItem("qws_funds_tab", v); } catch {} };
  // Mở từ link khác (vd /ke-toan → /chi-phi) khi trang đang mở sẵn → chuyển đúng tab
  useEffect(() => { setTab0(startTab());   }, [initialTab]);
  if (isOwner) return <CompanyCash />; // 11/12: trang mới gọn 1 màn, bỏ thanh Quỹ / Đối soát kiểu cũ (dữ liệu quỹ cũ sếp cho xoá)
  return (
    <div className="space-y-4 sm:space-y-5">
      <div className="flex flex-wrap gap-1.5 px-3 sm:px-0">
        {FUND_TABS.map(([v, l, Ic]) => (
          <button key={v} onClick={() => setTab(v)} className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-bold transition ${tab === v ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>
            <Ic size={14} /> {l}
          </button>
        ))}
      </div>
      {tab === "recon" ? <FundRecon /> : <FundsMain />}
    </div>
  );
}
