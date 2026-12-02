import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Plus, X, Pencil, Trash2, Wallet, Landmark, Gem, TrendingUp, Home, Car, HandCoins, CreditCard, Coins, RefreshCw, Loader2, PiggyBank, History, ArrowRight } from "lucide-react";
import { Card, SectionTitle, MoneyInput, formatVND, formatShort } from "../components/ui.jsx";
import { ask, guardClose, markDirty } from "../components/ConfirmDialog.jsx";
import { useData } from "../lib/store.jsx";
import { useInvestTotal, useUsdVnd } from "../lib/coinShared.js";
import PnlCalendar from "../components/PnlCalendar.jsx";
import { fmtUsd } from "../lib/format.js";
import { vnMonth, vnToday } from "../lib/vnTime.js";
import { accountsView, loadBankCached } from "../lib/bank.js";
import { diffPatch, pctParts, toAmount } from "../lib/financeUtil.js";

// TÀI SẢN (13/11/2026, sếp: "báo cáo tổng quan tài sản, tôi nhập vào và cộng cả tiền đầu tư → ra tổng tài sản").
// Tổng tài sản ròng = các khoản nhập tay (trừ khoản nợ) + tiền đầu tư Coin tự cập nhật (ví Binance + coin nhập tay, theo giá hiện tại).
// Chỉ chủ. Dữ liệu ở state.assets (khoá mới → tài khoản phụ không đọc được qua máy chủ) + state.assetHistory (mỗi tháng 1 dòng).
export const ASSET_TYPES = [
  { k: "cash", l: "Tiền mặt", I: Wallet, c: "#10b981" },
  { k: "bank", l: "Ngân hàng / tiết kiệm", I: Landmark, c: "#0ea5e9" },
  { k: "gold", l: "Vàng / ngoại tệ", I: Gem, c: "#f59e0b" },
  { k: "invest", l: "Đầu tư khác (cổ phiếu, quỹ, Forex…)", I: TrendingUp, c: "#6366f1" },
  { k: "property", l: "Nhà đất", I: Home, c: "#8b5cf6" },
  { k: "vehicle", l: "Xe / tài sản khác", I: Car, c: "#64748b" },
  { k: "receivable", l: "Cho vay (người khác nợ mình)", I: HandCoins, c: "#14b8a6" },
  { k: "debt", l: "Khoản nợ (vay, thẻ tín dụng)", I: CreditCard, c: "#f43f5e" },
];
const TYPE = Object.fromEntries(ASSET_TYPES.map((t) => [t.k, t]));
const num = (v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;
const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
const monthNow = () => vnMonth(); // 03/12: dùng chung lib/vnTime.js
const timeVN = (iso) => (iso ? new Date(iso).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "—");
const dateVN = (t) => (t ? new Date(t).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "2-digit" }) : "");
export const MAX_ASSET = 1e15; // 1 triệu tỷ — vượt mức này gần như chắc gõ thừa số 0
const mLabel = (m) => { const [y, mo] = m.split("-"); return `T${Number(mo)}/${y.slice(2)}`; };
const ago = (t) => { if (!t) return ""; const d = Math.round((Date.now() - t) / 86400000); return d <= 0 ? "hôm nay" : d === 1 ? "hôm qua" : d < 30 ? `${d} ngày trước` : `${Math.round(d / 30)} tháng trước`; };

// Pure: cộng theo loại + tổng ròng (cho test)
// 03/12: số tiền dữ liệu cũ dạng chuỗi "100.000.000" trước bị đọc thành 0 (Number("100.000.000") = NaN) → đọc đúng bằng toAmount
export function assetSummary(assets, investVnd = 0) {
  const by = Object.fromEntries(ASSET_TYPES.map((t) => [t.k, 0]));
  for (const a of assets || []) { const k = TYPE[a.type] ? a.type : "vehicle"; by[k] += toAmount(a.amount); }
  const inv = Number(investVnd) || 0;
  const gross = ASSET_TYPES.filter((t) => t.k !== "debt").reduce((s, t) => s + by[t.k], 0) + inv;
  return { by, invest: inv, gross, debt: by.debt, net: gross - by.debt };
}

// 03/12: cơ cấu tài sản — % các phần CỘNG ĐÚNG 100 và thanh màu không tràn (Coin âm do lỗ Futures không làm % > 100)
export function assetParts(S, investVnd = 0) {
  const raw = [{ k: "coin", l: "Đầu tư Coin (tự cập nhật)", v: Number(investVnd) || 0, c: "#eab308", I: Coins }, ...ASSET_TYPES.filter((t) => t.k !== "debt").map((t) => ({ k: t.k, l: t.l, v: S.by[t.k], c: t.c, I: t.I }))].filter((p) => p.v > 0).sort((a, b) => b.v - a.v);
  const pos = raw.reduce((a, p) => a + p.v, 0);
  const pct = pctParts(raw.map((p) => p.v));
  return { parts: raw.map((p, i) => ({ ...p, pct: pct[i], w: pos ? (p.v / pos) * 100 : 0 })), pos };
}

// 03/12: kiểm tra form — tên, số tiền > 0 và không quá lớn; trùng tên cùng loại chỉ CẢNH BÁO (vẫn cho lưu)
export function assetFormErrors(f, assets = []) {
  const amt = num(f?.amount);
  const name = String(f?.name || "").trim();
  const dup = !!name && (assets || []).some((a) => a.id !== f?.id && a.type === f?.type && String(a.name || "").trim().toLowerCase() === name.toLowerCase());
  return { name: !name, amount: !amt || amt > MAX_ASSET, big: amt > MAX_ASSET, dup };
}

// 03/12: LỊCH SỬ thay đổi giá trị từng khoản — mỗi lần đổi số tiền thêm 1 dòng {id, at, from, to, src}. Mảng có id → 2 máy cùng sửa
// vẫn gộp đủ dòng (merge.js gộp theo id). Giữ 20 dòng gần nhất.
export const ASSET_LOG_MAX = 20;
export function withAssetLog(asset, patch, src = "sửa tay", now = Date.now()) {
  if (!("amount" in patch) || toAmount(asset?.amount) === toAmount(patch.amount)) return patch;
  const entry = { id: "lg" + now.toString(36) + Math.random().toString(36).slice(2, 6), at: now, from: asset ? toAmount(asset.amount) : null, to: toAmount(patch.amount), src };
  return { ...patch, log: [...(Array.isArray(asset?.log) ? asset.log : []), entry].slice(-ASSET_LOG_MAX) };
}

// 03/12: GỢI Ý từ số dư ngân hàng thật (accountsView: số dư từ tin Zalo / chốt từ ảnh). KHÔNG tự ghi — sếp bấm + xác nhận mới cập nhật.
// updates: khoản đã gắn tài khoản (bankTail) mà số đang nhập khác số dư thật. add: tài khoản thanh toán có số dư nhưng chưa có trong Tài sản
// (chỉ TK thanh toán của sếp; quỹ nhóm thành viên không phải tiền của sếp; quỹ phân bổ lợi nhuận KHÔNG bao giờ cộng vào tài sản).
export function bankSuggestions(assets, accounts, skip = {}) {
  const acc = (accounts || []).filter((a) => a.balance != null && a.kind !== "member");
  const linked = new Set((assets || []).filter((a) => a.type !== "debt").map((a) => a.bankTail).filter(Boolean));
  const updates = [];
  for (const a of assets || []) {
    if (!a.bankTail || a.type === "debt") continue;
    const b = acc.find((x) => x.tail === a.bankTail);
    if (!b) continue;
    const diff = Math.round(b.balance) - toAmount(a.amount);
    if (Math.abs(diff) >= 1) updates.push({ asset: a, account: b, balance: Math.round(b.balance), diff });
  }
  const add = acc.filter((b) => b.kind === "main" && !linked.has(b.tail) && !skip?.[b.tail] && b.balance > 0);
  return { updates, add };
}

// 03/12: mốc ngày/tháng chỉ ghi khi CẦN — trước giá coin đổi mỗi phút là ghi lại cả khối dữ liệu (đồng bộ liên tục giữa các máy).
// Ghi khi: chưa có mốc; phần nhập tay đổi ≥ 1.000đ; hoặc tổng đổi ≥ 1.000đ và mốc cũ đã quá 30 phút.
export function shouldSnap(cur, row, now = Date.now()) {
  if (!cur) return true;
  const manual = (x) => (Number(x.total) || 0) - (Number(x.invest) || 0);
  if (Math.abs(manual(cur) - manual(row)) >= 1000) return true;
  if (Math.abs((cur.total || 0) - row.total) < 1000 && Math.abs((cur.invest || 0) - row.invest) < 1000) return false;
  return now - (cur.at || 0) >= 30 * 60_000;
}

function AssetModal({ initial, assets, accounts, onClose, onSave }) {
  const [f, setF] = useState(() => ({ name: "", type: "bank", note: "", bankTail: "", ...initial, amount: initial?.amount ? String(toAmount(initial.amount)) : "" }));
  const [tried, setTried] = useState(false);
  const err = assetFormErrors(f, assets);
  const ok = !err.name && !err.amount;
  const bad = (x) => (tried && x ? " !border-rose-400 bg-rose-50/40" : "");
  const linkable = (accounts || []).filter((x) => x.kind !== "member" && x.balance != null);
  const linked = linkable.find((x) => x.tail === f.bankTail);
  // 03/12: chọn tài khoản ngân hàng → điền số dư thật vào ô (sếp vẫn thấy & sửa được trước khi bấm Lưu)
  const pickBank = (tail) => { const x = linkable.find((y) => y.tail === tail); setF((p) => ({ ...p, bankTail: tail, ...(x ? { amount: String(Math.round(x.balance)), name: p.name || x.name } : {}) })); };
  const save = () => { if (!ok) return setTried(true); onSave({ name: f.name.trim(), type: f.type, amount: num(f.amount), note: (f.note || "").trim(), bankTail: f.type === "bank" ? f.bankTail || "" : "" }); onClose(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{initial?.id ? "Sửa khoản" : "Thêm khoản tài sản / nợ"}</h3>
          <button aria-label="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Loại</span>
            <select id="asset-type" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} className={inputCls}>
              {ASSET_TYPES.map((t) => <option key={t.k} value={t.k}>{t.l}</option>)}
            </select>
          </label>
          {f.type === "bank" && linkable.length > 0 && (
            <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Lấy số dư từ tài khoản ngân hàng <span className="font-normal text-slate-400">· tuỳ chọn</span></span>
              <select id="asset-bank" value={f.bankTail || ""} onChange={(e) => pickBank(e.target.value)} className={inputCls}>
                <option value="">Không gắn — tự nhập số</option>
                {linkable.map((x) => <option key={x.tail} value={x.tail}>{String(x.name || "").includes(x.tail) ? x.name : `${x.name} ••${x.tail}`} · {formatShort(x.balance)}</option>)}
              </select>
              {linked && <span className="mt-1 block text-[11px] text-slate-400">Số dư thật {formatVND(Math.round(linked.balance))} lúc {timeVN(linked.balanceAt)} · khi số dư đổi, app GỢI Ý cập nhật (không tự ghi)</span>}
            </label>
          )}
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Tên khoản</span>
            <input id="asset-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls + bad(err.name)} placeholder={f.type === "debt" ? "VD: Vay mua xe, thẻ tín dụng" : "VD: Tiết kiệm ngân hàng, 2 cây vàng"} autoFocus />
            {tried && err.name && <span className="mt-1 block text-[11px] font-semibold text-rose-600">Nhập tên khoản</span>}
            {err.dup && <span className="mt-1 block text-[11px] font-semibold text-amber-600">Đã có khoản cùng tên trong loại này — kiểm tra kẻo cộng 2 lần</span>}
          </label>
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">{f.type === "debt" ? "Số tiền còn nợ (đồng)" : "Giá trị hiện tại (đồng)"}</span>
            <MoneyInput value={f.amount} onChange={(v) => setF({ ...f, amount: v })} className={inputCls + bad(err.amount)} placeholder="100.000.000" />
            {(tried || err.big) && err.amount && <span className="mt-1 block text-[11px] font-semibold text-rose-600">{err.big ? "Số quá lớn — kiểm tra số 0" : "Nhập số tiền lớn hơn 0"}</span>}
          </label>
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Ghi chú</span>
            <input id="asset-note" value={f.note || ""} onChange={(e) => setF({ ...f, note: e.target.value })} className={inputCls} placeholder="VD: đáo hạn 03/2027, lãi 5,2%/năm" />
          </label>
        </div>
        <button onClick={save} aria-disabled={!ok}
          className={`mt-4 w-full rounded-xl bg-gradient-to-r from-indigo-500 to-sky-500 py-2.5 text-sm font-bold text-white shadow-lg shadow-indigo-500/30 ${ok ? "" : "opacity-50"}`}>
          {initial?.id ? "Lưu" : "Thêm"}
        </button>
      </div>
    </div>
  );
}

// 03/12: đọc số dư ngân hàng thật cho gợi ý (bộ nhớ đệm dùng chung với tab Dòng tiền) — có trạng thái đang tải / lỗi / thử lại
function useBankAccounts(enabled) {
  const [st, setSt] = useState({ data: null, err: "", busy: false });
  const load = useCallback(async (force = false) => {
    if (!enabled) return;
    setSt((x) => ({ ...x, busy: true }));
    try { const data = await loadBankCached(120, { force }); setSt({ data, err: "", busy: false }); }
    catch (e) { setSt((x) => ({ ...x, err: e?.message || "Không đọc được ngân hàng", busy: false })); }
  }, [enabled]);
  useEffect(() => { load(); }, [load]);
  const accounts = useMemo(() => (st.data ? accountsView(st.data.accounts, st.data.txs, vnMonth()) : []), [st.data]);
  return { ...st, accounts, reload: () => load(true) };
}

export default function Assets() {
  const { isOwner, assets = [], assetHistory = [], assetDaily = [], coins = [], addAsset, updateAsset, deleteAsset, snapAssets, snapAssetDay, settings, setSettings, setToast } = useData();
  const inv = useInvestTotal(!!isOwner, coins);
  const vnd = useUsdVnd();
  const investVnd = Math.round((Number(inv.usd) || 0) * vnd);
  const S = useMemo(() => assetSummary(assets, investVnd), [assets, investVnd]);
  const [modal, setModal] = useState(null);
  const [openLog, setOpenLog] = useState(null); // khoản đang xem lịch sử thay đổi
  const bank = useBankAccounts(!!isOwner);
  const skip = useMemo(() => settings?.assetBankSkip || {}, [settings?.assetBankSkip]);
  const sug = useMemo(() => bankSuggestions(assets, bank.accounts, skip), [assets, bank.accounts, skip]);

  // Ghi mốc tháng này khi số đầu tư đã tải xong (ví lỗi vẫn ghi phần nhập tay + coin nhập tay)
  // 03/12: chỉ ghi khi cần (shouldSnap) — trước giá coin nhảy mỗi phút là ghi lại khối dữ liệu
  useEffect(() => {
    if (!isOwner || !inv.ready || inv.missing || (!assets.length && !investVnd)) return;
    const now = Date.now(), m = monthNow(), d = vnToday(now);
    const row = { total: S.net, invest: investVnd, at: now };
    if (shouldSnap(assetHistory.find((x) => x.m === m), row, now)) snapAssets?.({ m, ...row });
    if (shouldSnap(assetDaily.find((x) => x.d === d), row, now)) snapAssetDay?.({ d, ...row });
  }, [isOwner, inv.ready, inv.missing, S.net, investVnd]); // eslint-disable-line react-hooks/exhaustive-deps

  // 03/12: cập nhật 1 khoản theo số dư ngân hàng — luôn hỏi lại, ghi lịch sử, không bao giờ tự ghi đè
  const applyBank = async (u) => {
    const ok = await ask(`Cập nhật "${u.asset.name}" theo số dư ngân hàng?\nĐang ghi ${formatVND(toAmount(u.asset.amount))} → ${formatVND(u.balance)} (••${u.account.tail}, lúc ${timeVN(u.account.balanceAt)}).`, { title: "Cập nhật từ số dư ngân hàng", ok: "Cập nhật" });
    if (!ok) return;
    updateAsset(u.asset.id, withAssetLog(u.asset, { amount: u.balance }, `ngân hàng ••${u.account.tail}`));
    setToast?.({ text: `Đã cập nhật ${u.asset.name}: ${formatShort(u.balance)}`, at: Date.now() });
  };
  const skipBank = (tail) => setSettings?.({ assetBankSkip: { ...skip, [tail]: true } });
  const saveModal = (v) => {
    if (!modal?.id) return addAsset(withAssetLog(null, v, v.bankTail ? `thêm · ngân hàng ••${v.bankTail}` : "thêm"));
    const patch = diffPatch(modal, v); // chỉ gửi trường đã đổi → máy khác vừa sửa trường khác không bị ghi đè
    const live = assets.find((a) => a.id === modal.id) || modal; // lịch sử nối vào bản MỚI NHẤT (máy khác có thể vừa thêm dòng)
    if (Object.keys(patch).length) updateAsset(modal.id, withAssetLog(live, patch));
  };

  // 13/11: biến động theo ngày = chênh lệch giữa 2 mốc ngày liên tiếp, tách Đầu tư Coin / Khoản nhập tay
  const calItems = useMemo(() => {
    const h = [...assetDaily].sort((a, b) => a.d.localeCompare(b.d)), out = [];
    for (let i = 1; i < h.length; i++) {
      const di = (h[i].invest || 0) - (h[i - 1].invest || 0), dm = (h[i].total - (h[i].invest || 0)) - (h[i - 1].total - (h[i - 1].invest || 0));
      if (Math.abs(di) >= 1000) out.push({ d: h[i].d, v: di, src: "coin", label: "Đầu tư Coin (giá + lãi/lỗ)" });
      if (Math.abs(dm) >= 1000) out.push({ d: h[i].d, v: dm, src: "manual", label: "Khoản nhập tay (tiền, vàng, nợ…)" });
    }
    return out;
  }, [assetDaily]);

  if (!isOwner) return <Card className="py-10 text-center text-sm text-slate-500">Trang Tài sản chỉ chủ workspace xem được.</Card>;

  const hist = [...assetHistory].sort((a, b) => a.m.localeCompare(b.m)).slice(-12);
  const prev = [...assetHistory].filter((h) => h.m < monthNow()).sort((a, b) => b.m.localeCompare(a.m))[0];
  const delta = prev ? S.net - prev.total : null;
  const hMax = Math.max(1, ...hist.map((h) => Math.abs(h.total)));
  // Cơ cấu (chỉ phần tài sản, không gồm nợ): Đầu tư Coin + từng loại nhập tay — 03/12: % cộng đúng 100
  const { parts } = assetParts(S, investVnd);
  const groups = ASSET_TYPES.map((t) => ({ ...t, items: assets.filter((a) => (TYPE[a.type] ? a.type : "vehicle") === t.k).sort((a, b) => toAmount(b.amount) - toAmount(a.amount)) })).filter((g) => g.items.length);
  const bankName = (tail) => bank.accounts.find((x) => x.tail === tail)?.name || `••${tail}`;

  return (
    <div className="space-y-4">
      {/* Tổng */}
      <div className="card overflow-hidden p-0">
        <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 p-4 text-white sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-200"><PiggyBank size={14} /> Tổng tài sản ròng</div>
              <div className="mt-1 break-words text-3xl font-extrabold tabular-nums sm:text-4xl">{formatVND(S.net)}</div>
              <div className="mt-1 text-[12px] text-indigo-200">
                Tài sản {formatShort(S.gross)} − nợ {formatShort(S.debt)}
                {delta != null && <> · <b className={delta >= 0 ? "text-emerald-300" : "text-rose-300"}>{delta >= 0 ? "+" : "−"}{formatShort(Math.abs(delta))}</b> so với {mLabel(prev.m)}</>}
              </div>
            </div>
            <button onClick={() => setModal({})} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold text-white hover:bg-white/20"><Plus size={15} /> Thêm khoản</button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Tiền & tiết kiệm", S.by.cash + S.by.bank], ["Đầu tư", investVnd + S.by.invest + S.by.gold], ["Nhà, xe, cho vay", S.by.property + S.by.vehicle + S.by.receivable], ["Khoản nợ", -S.debt]].map(([l, v]) => (
              <div key={l} className="min-w-0 rounded-xl bg-white/10 p-2.5">
                <div className="truncate text-[10.5px] font-bold uppercase text-indigo-200">{l}</div>
                <div className={`truncate text-base font-extrabold tabular-nums ${v < 0 ? "text-rose-300" : ""}`}>{v < 0 ? "−" + formatShort(-v) : formatShort(v)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 03/12: gợi ý từ số dư ngân hàng thật — sếp bấm từng dòng + xác nhận, không tự ghi */}
      {(bank.err || sug.updates.length > 0 || sug.add.length > 0) && (
        <Card>
          <SectionTitle action={<button onClick={bank.reload} disabled={bank.busy} aria-label="Đọc lại số dư ngân hàng" title="Đọc lại số dư ngân hàng" className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-60">{bank.busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Đọc lại</button>}>Gợi ý từ số dư ngân hàng</SectionTitle>
          {bank.err && <div className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-semibold text-amber-700">Chưa đọc được số dư ngân hàng ({bank.err}) — bấm Đọc lại. Các khoản đã nhập vẫn tính bình thường.</div>}
          <div className="divide-y divide-slate-50">
            {sug.updates.map((u) => (
              <div key={u.asset.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-slate-800">{u.asset.name}</div>
                  <div className="flex flex-wrap items-center gap-1 text-[11px] text-slate-500">
                    <span className="tabular-nums">{formatShort(toAmount(u.asset.amount))}</span><ArrowRight size={11} className="shrink-0 text-slate-400" /><b className="tabular-nums text-slate-800">{formatShort(u.balance)}</b>
                    <span className={`tabular-nums font-bold ${u.diff > 0 ? "text-emerald-600" : "text-rose-600"}`}>({u.diff > 0 ? "+" : "−"}{formatShort(Math.abs(u.diff))})</span>
                    <span className="text-slate-400">· {bankName(u.account.tail)} lúc {timeVN(u.account.balanceAt)}</span>
                  </div>
                </div>
                <button onClick={() => applyBank(u)} className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white hover:bg-indigo-700">Cập nhật</button>
              </div>
            ))}
            {sug.add.map((b) => (
              <div key={b.tail} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-bold text-slate-800">{String(b.name || "").includes(b.tail) ? b.name : `${b.name} ••${b.tail}`}</div>
                  <div className="text-[11px] text-slate-500">Chưa có trong Tài sản · số dư <b className="tabular-nums text-slate-800">{formatShort(b.balance)}</b> lúc {timeVN(b.balanceAt)}</div>
                </div>
                <span className="flex shrink-0 items-center gap-1.5">
                  <button onClick={() => skipBank(b.tail)} className="rounded-lg px-2 py-1.5 text-[12px] font-bold text-slate-400 hover:bg-slate-100" title="Không gợi ý tài khoản này nữa">Bỏ qua</button>
                  <button onClick={() => setModal({ type: "bank", name: b.name, amount: Math.round(b.balance), bankTail: b.tail })} className="rounded-lg bg-indigo-50 px-3 py-1.5 text-[12px] font-bold text-indigo-600 hover:bg-indigo-100">Thêm vào tài sản</button>
                </span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">Số dư lấy từ tin ngân hàng / ảnh chốt số dư ở tab Dòng tiền. App chỉ gợi ý — bấm Cập nhật và xác nhận mới đổi. Quỹ phân bổ lợi nhuận không cộng vào tài sản.</p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Đầu tư tự cập nhật */}
        <Card>
          <SectionTitle action={<button onClick={() => inv.sync()} disabled={inv.syncing} className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-60">{inv.syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Đồng bộ</button>}>Tiền đầu tư Coin</SectionTitle>
          {!inv.ready ? <div className="flex items-center gap-2 py-4 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang lấy ví Binance và giá…</div> : (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold text-slate-600">Ví Binance (Spot + Earn + Futures)</span><span className="text-right"><b className="tabular-nums text-slate-800">{fmtUsd(inv.binance)}</b><span className="block text-[11px] text-slate-400">≈ {formatVND(Math.round(inv.binance * vnd))}</span></span></div>
              {inv.manual > 0 && <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold text-slate-600">Coin nhập tay (ngoài Binance)</span><span className="text-right"><b className="tabular-nums text-slate-800">{fmtUsd(inv.manual)}</b><span className="block text-[11px] text-slate-400">≈ {formatVND(Math.round(inv.manual * vnd))}</span></span></div>}
              <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 pt-2"><span className="text-sm font-extrabold text-slate-700">Cộng vào tổng tài sản</span><b className="tabular-nums text-amber-600">{formatVND(investVnd)}</b></div>
              <div className="text-[11px] text-slate-400">Tỉ giá {Math.round(vnd).toLocaleString("vi-VN")}đ/USD · giá cập nhật mỗi phút{inv.at ? ` · ví đồng bộ ${new Date(inv.at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : ""}</div>
              {inv.err && <div className="rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-semibold text-amber-700">Chưa đọc được ví Binance ({inv.err}) — đang tính phần coin nhập tay.</div>}
              {inv.missing > 0 && <div className="text-[11px] font-semibold text-amber-600">{inv.missing} mã chưa có giá — chưa cộng.</div>}
              <Link to="/coin?tab=invest" className="inline-block text-[12px] font-bold text-indigo-600 hover:underline">Xem chi tiết danh mục coin →</Link>
            </div>
          )}
        </Card>

        {/* Cơ cấu */}
        <Card>
          <SectionTitle>Cơ cấu tài sản</SectionTitle>
          {parts.length === 0 ? <div className="py-4 text-sm text-slate-400">Chưa có khoản nào. Bấm "Thêm khoản" để nhập tiền mặt, tài khoản ngân hàng, vàng, nhà đất…</div> : (
            <div className="space-y-2.5">
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">{parts.map((p) => <span key={p.k} style={{ width: `${p.w}%`, background: p.c }} title={p.l} />)}</div>
              {parts.map((p) => (
                <div key={p.k} className="flex items-center gap-2 text-sm">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg text-white" style={{ background: p.c }}><p.I size={14} /></span>
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-700">{p.l}</span>
                  <span className="shrink-0 tabular-nums font-bold text-slate-800">{formatShort(p.v)}</span>
                  <span className="w-11 shrink-0 text-right text-[12px] tabular-nums text-slate-400">{p.pct}%</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Danh sách khoản nhập tay */}
      <Card>
        <SectionTitle action={<button onClick={() => setModal({})} className="flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-[12px] font-bold text-indigo-600 hover:bg-indigo-100"><Plus size={13} /> Thêm</button>}>Các khoản đã nhập</SectionTitle>
        {groups.length === 0 && <div className="py-3 text-sm text-slate-400">Chưa nhập khoản nào. Tiền đầu tư Coin đã tự cộng ở trên.</div>}
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g.k}>
              <div className="mb-1.5 flex items-center gap-2 text-[12px] font-extrabold uppercase text-slate-500"><g.I size={14} style={{ color: g.c }} /> <span className="min-w-0 truncate">{g.l}</span><span className="ml-auto shrink-0 tabular-nums" style={{ color: g.k === "debt" ? "#e11d48" : undefined }}>{g.k === "debt" ? "−" : ""}{formatShort(S.by[g.k])}</span></div>
              <div className="divide-y divide-slate-50 rounded-xl border border-slate-100">
                {g.items.map((a) => {
                  const log = Array.isArray(a.log) ? a.log : [];
                  const showLog = openLog === a.id;
                  return (
                  <div key={a.id} className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-bold text-slate-800">{a.name}</div>
                      <div className="truncate text-[11px] text-slate-400">{[a.bankTail ? `gắn ${bankName(a.bankTail)}` : "", a.note, a.updatedAt ? `cập nhật ${ago(a.updatedAt)}` : ""].filter(Boolean).join(" · ")}</div>
                    </div>
                    <div className={`shrink-0 text-right text-sm font-extrabold tabular-nums ${g.k === "debt" ? "text-rose-600" : "text-slate-800"}`}>{g.k === "debt" ? "−" : ""}{formatShort(toAmount(a.amount))}</div>
                    {log.length > 0 && <button aria-label={`Lịch sử thay đổi ${a.name}`} aria-expanded={showLog} title="Lịch sử thay đổi" onClick={() => setOpenLog(showLog ? null : a.id)} className={`shrink-0 rounded-lg p-2 sm:p-1.5 ${showLog ? "text-indigo-600" : "text-slate-300 hover:text-indigo-600"}`}><History size={14} /></button>}
                    <button aria-label="Sửa" title="Sửa" onClick={() => setModal(a)} className="shrink-0 rounded-lg p-2 text-slate-300 hover:text-indigo-600 sm:p-1.5"><Pencil size={14} /></button>
                    <button aria-label="Xoá" title="Xoá" onClick={async () => { if (await ask(`Xoá khoản "${a.name}"?`)) deleteAsset(a.id); }} className="shrink-0 rounded-lg p-2 text-slate-300 hover:text-rose-600 sm:p-1.5"><Trash2 size={14} /></button>
                    </div>
                    {showLog && (
                      <div className="mt-2 space-y-1 rounded-lg bg-slate-50 p-2 text-[11px]">
                        {log.slice().reverse().map((e) => (
                          <div key={e.id} className="flex flex-wrap items-center gap-x-1.5 tabular-nums text-slate-500">
                            <span className="w-16 shrink-0 text-slate-400">{dateVN(e.at)}</span>
                            {e.from != null ? <><span>{formatShort(e.from)}</span><ArrowRight size={10} className="text-slate-400" /></> : null}<b className="text-slate-700">{formatShort(e.to)}</b>
                            <span className="min-w-0 truncate text-slate-400">· {e.src}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {/* 03/12: dòng cộng kiểm — các con số trên trang cộng lại đúng bằng tổng ròng */}
        {(groups.length > 0 || investVnd !== 0) && (
          <div className="mt-3 flex flex-wrap items-center justify-end gap-x-1.5 gap-y-0.5 rounded-xl bg-slate-50 px-3 py-2 text-[12px] font-semibold tabular-nums text-slate-500">
            <span>Nhập tay {formatShort(S.gross - investVnd)}</span><span>+ Coin {investVnd < 0 ? "−" : ""}{formatShort(Math.abs(investVnd))}</span><span>− Nợ {formatShort(S.debt)}</span><span>= <b className={S.net < 0 ? "text-rose-600" : "text-slate-800"}>{S.net < 0 ? "−" : ""}{formatShort(Math.abs(S.net))}</b></span>
          </div>
        )}
      </Card>

      <PnlCalendar title="Lịch biến động tài sản" items={calItems} base="VND" rate={vnd} unit="lần đổi" word="Biến động" sources={[{ k: "coin", l: "Đầu tư Coin" }, { k: "manual", l: "Khoản nhập tay" }]}
        empty="Bắt đầu ghi từ hôm nay — mỗi ngày anh mở trang Tài sản app ghi 1 mốc, lịch hiện chênh lệch so với mốc trước."
        note="Mỗi lần mở trang ghi 1 mốc/ngày. Ngày không mở trang thì phần thay đổi dồn vào ngày mở kế tiếp." />

      {/* Theo tháng */}
      {hist.length > 0 && (
        <Card>
          <SectionTitle action={<span className="text-xs font-bold text-slate-400">ghi mỗi lần mở trang, 1 mốc/tháng</span>}>Tài sản ròng theo tháng</SectionTitle>
          <div className="flex h-40 items-end gap-1.5 overflow-x-auto pb-1">
            {hist.map((h) => (
              <div key={h.m} className="flex min-w-[2.6rem] flex-1 flex-col items-center gap-1">
                <span className="text-[10px] font-bold tabular-nums text-slate-500">{formatShort(h.total).replace(" tr", "tr")}</span>
                <span className="w-full rounded-t-md bg-gradient-to-t from-indigo-500 to-sky-400" style={{ height: `${Math.max(4, (Math.abs(h.total) / hMax) * 110)}px` }} title={`${mLabel(h.m)}: ${formatVND(h.total)} (đầu tư ${formatVND(h.invest || 0)})`} />
                <span className="text-[10px] font-semibold text-slate-400">{mLabel(h.m)}</span>
              </div>
            ))}
          </div>
        </Card>
      )}
      <p className="px-1 text-[11px] leading-relaxed text-slate-400">Giá trị nhà đất, xe, vàng là số anh tự nhập — nhớ sửa khi giá thay đổi. Tiền đầu tư Coin tính theo giá Binance lúc mở trang. Quỹ trong Kế toán là phần chia lợi nhuận (nằm sẵn trong tài khoản ngân hàng) nên không cộng thêm để tránh tính trùng.</p>

      {modal && <AssetModal initial={modal.id || modal.name ? modal : null} assets={assets} accounts={bank.accounts} onClose={() => setModal(null)} onSave={saveModal} />}
    </div>
  );
}
