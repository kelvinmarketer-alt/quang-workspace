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
import { accountsView, loadBankCached, ownFunds, ownFundsTotal, isMomo, bankTail, MOMO, nextMomoTail, saveAccount, saveBalanceSnapshot } from "../lib/bank.js";
import MomoAddModal from "../components/funds/MomoAddModal.jsx";
import { diffPatch, pctParts, toAmount } from "../lib/financeUtil.js";

// TÀI SẢN (13/11/2026, sếp: "báo cáo tổng quan tài sản, tôi nhập vào và cộng cả tiền đầu tư → ra tổng tài sản").
// Tổng tài sản ròng = các khoản nhập tay (trừ khoản nợ) + tiền đầu tư Coin tự cập nhật (ví Binance + coin nhập tay, theo giá hiện tại).
// Chỉ chủ. Dữ liệu ở state.assets (khoá mới → tài khoản phụ không đọc được qua máy chủ) + state.assetHistory (mỗi tháng 1 dòng).
export const ASSET_TYPES = [
  { k: "cash", l: "Tiền mặt", I: Wallet, c: "#10b981" },
  { k: "gold", l: "Vàng / ngoại tệ", I: Gem, c: "#f59e0b" },
  { k: "invest", l: "Đầu tư khác (cổ phiếu, quỹ, Forex…)", I: TrendingUp, c: "#6366f1" },
  { k: "property", l: "Nhà đất", I: Home, c: "#8b5cf6" },
  { k: "vehicle", l: "Xe / tài sản khác", I: Car, c: "#64748b" },
  { k: "receivable", l: "Cho vay (người khác nợ mình)", I: HandCoins, c: "#14b8a6" },
  { k: "debt", l: "Khoản nợ (vay, thẻ tín dụng)", I: CreditCard, c: "#f43f5e" },
];
const TYPE = Object.fromEntries(ASSET_TYPES.map((t) => [t.k, t]));
// 07/12: tiền trong ngân hàng / tiết kiệm KHÔNG nhập tay nữa — tự lấy từ số dư các quỹ cá nhân (Techcombank + MoMo, tab Quỹ).
// Khoản loại "bank" nhập từ trước bị gỡ khi trang mở (xem effect dọn bên dưới); trong lúc chưa gỡ vẫn bị bỏ qua để không cộng trùng với số dư quỹ.
const isLegacyBank = (a) => a?.type === "bank";
const num = (v) => Number(String(v ?? "").replace(/[^\d]/g, "")) || 0;
const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";
const monthNow = () => vnMonth(); // 03/12: dùng chung lib/vnTime.js
const dateVN = (t) => (t ? new Date(t).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "2-digit" }) : "");
export const MAX_ASSET = 1e15; // 1 triệu tỷ — vượt mức này gần như chắc gõ thừa số 0
const mLabel = (m) => { const [y, mo] = m.split("-"); return `T${Number(mo)}/${y.slice(2)}`; };
const ago = (t) => { if (!t) return ""; const d = Math.round((Date.now() - t) / 86400000); return d <= 0 ? "hôm nay" : d === 1 ? "hôm qua" : d < 30 ? `${d} ngày trước` : `${Math.round(d / 30)} tháng trước`; };

// Pure: cộng theo loại + tổng ròng (cho test)
// 03/12: số tiền dữ liệu cũ dạng chuỗi "100.000.000" trước bị đọc thành 0 (Number("100.000.000") = NaN) → đọc đúng bằng toAmount
export function assetSummary(assets, investVnd = 0, fundsVnd = 0) {
  const by = Object.fromEntries(ASSET_TYPES.map((t) => [t.k, 0]));
  for (const a of assets || []) { if (isLegacyBank(a)) continue; const k = TYPE[a.type] ? a.type : "vehicle"; by[k] += toAmount(a.amount); }
  const inv = Number(investVnd) || 0;
  const funds = Number(fundsVnd) || 0;
  const gross = ASSET_TYPES.filter((t) => t.k !== "debt").reduce((s, t) => s + by[t.k], 0) + inv + funds;
  return { by, invest: inv, funds, gross, debt: by.debt, net: gross - by.debt };
}

// 03/12: cơ cấu tài sản — % các phần CỘNG ĐÚNG 100 và thanh màu không tràn (Coin âm do lỗ Futures không làm % > 100)
export function assetParts(S, investVnd = 0) {
  const raw = [{ k: "coin", l: "Đầu tư Coin (tự cập nhật)", v: Number(investVnd) || 0, c: "#eab308", I: Coins }, { k: "funds", l: "Quỹ cá nhân · ngân hàng & MoMo (tự đồng bộ)", v: Number(S.funds) || 0, c: "#0ea5e9", I: Landmark }, ...ASSET_TYPES.filter((t) => t.k !== "debt").map((t) => ({ k: t.k, l: t.l, v: S.by[t.k], c: t.c, I: t.I }))].filter((p) => p.v > 0).sort((a, b) => b.v - a.v);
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

// 03/12: mốc ngày/tháng chỉ ghi khi CẦN — trước giá coin đổi mỗi phút là ghi lại cả khối dữ liệu (đồng bộ liên tục giữa các máy).
// Ghi khi: chưa có mốc; phần nhập tay đổi ≥ 1.000đ; hoặc tổng đổi ≥ 1.000đ và mốc cũ đã quá 30 phút.
export function shouldSnap(cur, row, now = Date.now()) {
  if (!cur) return true;
  const manual = (x) => (Number(x.total) || 0) - (Number(x.invest) || 0);
  if (Math.abs(manual(cur) - manual(row)) >= 1000) return true;
  if (Math.abs((cur.total || 0) - row.total) < 1000 && Math.abs((cur.invest || 0) - row.invest) < 1000) return false;
  return now - (cur.at || 0) >= 30 * 60_000;
}

function AssetModal({ initial, assets, onClose, onSave }) {
  const [f, setF] = useState(() => ({ name: "", type: "cash", note: "", ...initial, amount: initial?.amount ? String(toAmount(initial.amount)) : "" }));
  const [tried, setTried] = useState(false);
  const err = assetFormErrors(f, assets);
  const ok = !err.name && !err.amount;
  const bad = (x) => (tried && x ? " !border-rose-400 bg-rose-50/40" : "");
  const save = () => { if (!ok) return setTried(true); onSave({ name: f.name.trim(), type: f.type, amount: num(f.amount), note: (f.note || "").trim() }); onClose(); };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-3 sm:p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label={initial?.id ? "Sửa khoản" : "Thêm khoản tài sản / nợ"} className="relative max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-4 shadow-2xl sm:p-5">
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
          <label className="block text-sm"><span className="mb-1 block font-semibold text-slate-600">Tên khoản</span>
            <input id="asset-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} className={inputCls + bad(err.name)} placeholder={f.type === "debt" ? "VD: Vay mua xe, thẻ tín dụng" : "VD: Tiền mặt trong két, 2 cây vàng"} autoFocus />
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
          className={`mt-4 w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white ${ok ? "" : "opacity-50"}`}>
          {initial?.id ? "Lưu" : "Thêm"}
        </button>
      </div>
    </div>
  );
}

// 22/12: trang mở lâu (PWA) giữ số dư quỹ cũ trong khi giá coin vẫn chạy → mốc ngày ghi số quỹ của hôm trước (21/12).
// Đọc lại khi quay lại tab + 10 phút/lần; số dư đọc quá 15 phút thì không ghi mốc.
export const BANK_FRESH_MS = 15 * 60_000;
// 03/12: đọc số dư ngân hàng thật cho gợi ý (bộ nhớ đệm dùng chung với tab Dòng tiền) — có trạng thái đang tải / lỗi / thử lại
function useBankAccounts(enabled) {
  const [st, setSt] = useState({ data: null, err: "", busy: false, at: 0 });
  const load = useCallback(async (force = false) => {
    if (!enabled) return;
    setSt((x) => ({ ...x, busy: true }));
    try { const data = await loadBankCached(120, { force }); setSt({ data, err: "", busy: false, at: Date.now() }); }
    catch (e) { setSt((x) => ({ ...x, err: e?.message || "Không đọc được ngân hàng", busy: false })); }
  }, [enabled]);
  useEffect(() => {
    load();
    const again = () => { if (document.visibilityState === "visible") load(); };
    const t = setInterval(again, 10 * 60_000);
    document.addEventListener("visibilitychange", again);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", again); };
  }, [load]);
  const accounts = useMemo(() => (st.data ? accountsView(st.data.accounts, st.data.txs, vnMonth()) : []), [st.data]);
  return { ...st, accounts, reload: () => load(true) };
}

// 09/12: ngày ĐỔI CÁCH TÍNH tách riêng 1 dòng "Đổi cách tính" — 07/12 bỏ khoản ngân hàng nhập tay (~331,4tr) thay bằng số dư quỹ (~314,3tr)
// nên lịch hiện −19,97tr, trong đó ~−17,1tr KHÔNG phải mất tiền.
const CALC_CHANGES = { "2026-12-07": { v: -17_120_000, label: "Đổi cách tính (ước tính): khoản ngân hàng nhập tay → số dư quỹ — không phải mất tiền" } };
// 22/12: 11→14/12 số dư quỹ đang xoá rồi nhập lại (mốc 11/12 ghi quỹ = 0) → lịch hiện −312tr rồi +274tr. Phần quỹ các ngày này
// đánh dấu, KHÔNG cộng vào biến động; dữ liệu mốc giữ nguyên.
const BAD_SPANS = [["2026-12-11", "2026-12-14"]]; // các ngày nhập lại số dư quỹ

// 13/11: biến động theo ngày = chênh lệch giữa 2 mốc ngày liên tiếp, tách Đầu tư Coin / Quỹ & nhập tay / Đổi cách tính.
// 24/12: những ngày nhập lại quỹ vẫn không cộng từng ngày, nhưng PHẦN CHÊNH CUỐI CÙNG (trước → sau khi nhập xong) ghi 1 dòng "Đổi cách tính"
// ở ngày cuối → tổng lịch khớp với dòng "so với tháng trước" (trước lệch đúng phần này).
export function assetCalItems(daily) {
  const h = [...(daily || [])].sort((a, b) => a.d.localeCompare(b.d)), out = [], net = new Map(), lastOf = new Map();
  for (let i = 1; i < h.length; i++) {
    const di = (h[i].invest || 0) - (h[i - 1].invest || 0), dm = (h[i].total - (h[i].invest || 0)) - (h[i - 1].total - (h[i - 1].invest || 0));
    if (Math.abs(di) >= 1000) out.push({ d: h[i].d, v: di, src: "coin", label: "Đầu tư Coin (giá + lãi/lỗ)" });
    const cc = CALC_CHANGES[h[i].d];
    if (cc) out.push({ d: h[i].d, v: cc.v, src: "calc", label: cc.label });
    const dm2 = cc ? dm - cc.v : dm;
    const span = BAD_SPANS.find(([a, b]) => h[i].d >= a && h[i].d <= b);
    if (span) {
      net.set(span, (net.get(span) || 0) + dm2); lastOf.set(span, h[i].d);
      if (Math.abs(dm2) >= 1000) out.push({ d: h[i].d, v: dm2, src: "manual", skip: true, label: "Số dư quỹ đang nhập lại, app ghi nhầm" });
      continue;
    }
    if (Math.abs(dm2) >= 1000) out.push({ d: h[i].d, v: dm2, src: "manual", label: "Quỹ cá nhân & khoản nhập tay" });
  }
  for (const [span, v] of net) if (Math.abs(v) >= 1000) out.push({ d: lastOf.get(span), v, src: "calc", label: "Sửa số quỹ cho khớp ngân hàng (11–14/12)" });
  return out;
}

// 25/12: hôm nay lấy số ĐANG HIỆN ở đầu trang (mốc ngày chỉ ghi lại sau 30 phút) → tổng tháng trong lịch luôn bằng dòng "so với tháng trước"
export const withToday = (daily, row) => (row ? [...(daily || []).filter((x) => x.d !== row.d), row] : daily);

export default function Assets() {
  const { isOwner, assets = [], assetHistory = [], assetDaily = [], coins = [], addAsset, updateAsset, deleteAsset, snapAssets, snapAssetDay, setToast } = useData();
  const inv = useInvestTotal(!!isOwner, coins);
  const vnd = useUsdVnd();
  const investVnd = Math.round((Number(inv.usd) || 0) * vnd);
  const bank = useBankAccounts(!!isOwner);
  // 07/12: số dư mọi quỹ cá nhân (Techcombank + MoMo, gồm quỹ thành viên) tự cộng vào tài sản — không nhập tay nữa
  const funds = useMemo(() => ownFunds(bank.accounts), [bank.accounts]);
  const fundsVnd = useMemo(() => Math.round(ownFundsTotal(bank.accounts)), [bank.accounts]);
  const S = useMemo(() => assetSummary(assets, investVnd, fundsVnd), [assets, investVnd, fundsVnd]);
  const [modal, setModal] = useState(null);
  const [openLog, setOpenLog] = useState(null); // khoản đang xem lịch sử thay đổi
  // 20/12 (sếp: "mấy quỹ tiết kiệm thêm vào không sửa lại được à"): sửa tên / số dư, ẩn, thêm quỹ ngay tại đây (trước chỉ sửa được ở tab Quỹ)
  const [fundEdit, setFundEdit] = useState(null); // { tail, name, value }
  const [momoAdd, setMomoAdd] = useState(false);
  const saveFund = async () => {
    const e = fundEdit; if (!e) return;
    const cur = (bank.data?.accounts || []).find((a) => a.tail === e.tail) || null;
    const name = e.name.trim(), n = num(e.value);
    setFundEdit(null);
    try {
      if (name && name !== (cur?.name || "")) await saveAccount(e.tail, { name });
      if (e.value !== "" && n !== Math.round(Number(e.cur) || 0)) await saveBalanceSnapshot(e.tail, n, new Date().toISOString(), "sửa tay", {}, cur);
      setToast?.({ text: "Đã lưu quỹ" });
    } catch (err) { setToast?.({ text: "Chưa lưu được quỹ: " + (err?.message || err) }); }
    bank.reload();
  };
  const hideFund = async (f) => {
    if (!(await ask(`Ẩn quỹ "${f.name}" khỏi danh sách? Số dư quỹ này cũng thôi cộng vào tổng tài sản.`, { danger: true, ok: "Ẩn quỹ" }))) return;
    try { await saveAccount(f.tail, { hidden: true }); setToast?.({ text: `Đã ẩn quỹ "${f.name}"` }); } catch (err) { setToast?.({ text: "Chưa ẩn được: " + (err?.message || err) }); }
    bank.reload();
  };
  const addFund = async ({ name, balance }) => {
    const tail = nextMomoTail(bank.data?.accounts), at = new Date().toISOString();
    const extra = { bank: MOMO, name, kind: "group", sort: 30 + (bank.accounts || []).filter(isMomo).length };
    try { await saveBalanceSnapshot(tail, balance, at, "nhập tay", extra, null); setToast?.({ text: `Đã thêm quỹ "${name}"` }); } catch (err) { setToast?.({ text: "Chưa thêm được quỹ: " + (err?.message || err) }); }
    bank.reload();
  };

  // 07/12: sếp yêu cầu bỏ các khoản "Ngân hàng / tiết kiệm" đã nhập tay (nay lấy từ quỹ). Chỉ dọn SAU khi đã đọc xong số dư quỹ,
  // để tổng không tụt giữa chừng. Tên + số tiền cũ ghi trong thông báo.
  useEffect(() => {
    if (!isOwner || !bank.data) return;
    const old = assets.filter(isLegacyBank);
    if (!old.length) return;
    old.forEach((a) => deleteAsset(a.id));
    setToast?.({ text: `Đã gỡ ${old.length} khoản ngân hàng / tiết kiệm nhập tay (đã lấy từ quỹ): ${old.map((a) => `${a.name} ${formatShort(toAmount(a.amount))}`).join(" · ")}`, at: Date.now() });
  }, [isOwner, bank.data, assets]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ghi mốc tháng này khi số đầu tư đã tải xong (ví lỗi vẫn ghi phần nhập tay + coin nhập tay)
  // 03/12: chỉ ghi khi cần (shouldSnap) — trước giá coin nhảy mỗi phút là ghi lại khối dữ liệu
  useEffect(() => {
    // 07/12: chờ đọc xong số dư quỹ — chưa đọc thì tổng thiếu phần quỹ, ghi mốc sẽ thành một vết tụt giả
    if (!isOwner || !inv.ready || inv.missing || !bank.data || (!assets.length && !investVnd && !fundsVnd)) return;
    const now = Date.now(), m = monthNow(), d = vnToday(now);
    if (now - bank.at > BANK_FRESH_MS) return; // số dư quỹ đã cũ (chưa đọc lại được) → chờ đọc mới rồi ghi
    const row = { total: S.net, invest: investVnd, at: now };
    if (shouldSnap(assetHistory.find((x) => x.m === m), row, now)) snapAssets?.({ m, ...row });
    if (shouldSnap(assetDaily.find((x) => x.d === d), row, now)) snapAssetDay?.({ d, ...row });
  }, [isOwner, inv.ready, inv.missing, S.net, investVnd, !!bank.data, bank.at]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveModal = (v) => {
    if (!modal?.id) return addAsset(withAssetLog(null, v, "thêm"));
    const patch = diffPatch(modal, v); // chỉ gửi trường đã đổi → máy khác vừa sửa trường khác không bị ghi đè
    const live = assets.find((a) => a.id === modal.id) || modal; // lịch sử nối vào bản MỚI NHẤT (máy khác có thể vừa thêm dòng)
    if (Object.keys(patch).length) updateAsset(modal.id, withAssetLog(live, patch));
  };

  const liveOk = inv.ready && !inv.missing && !!bank.data;
  const calItems = useMemo(() => assetCalItems(withToday(assetDaily, liveOk ? { d: vnToday(), total: S.net, invest: investVnd } : null)), [assetDaily, liveOk, S.net, investVnd]);

  if (!isOwner) return <Card className="py-10 text-center text-sm text-slate-500">Trang Tài sản chỉ chủ workspace xem được.</Card>;

  const hist = [...assetHistory].sort((a, b) => a.m.localeCompare(b.m)).slice(-12);
  const prev = [...assetHistory].filter((h) => h.m < monthNow()).sort((a, b) => b.m.localeCompare(a.m))[0];
  const delta = prev ? S.net - prev.total : null;
  const calcDelta = calItems.filter((x) => x.src === "calc" && x.d.startsWith(monthNow())).reduce((t, x) => t + x.v, 0); // phần do sửa số quỹ, không phải lãi/lỗ
  const hMax = Math.max(1, ...hist.map((h) => Math.abs(h.total)));
  // Cơ cấu (chỉ phần tài sản, không gồm nợ): Đầu tư Coin + từng loại nhập tay — 03/12: % cộng đúng 100
  const { parts } = assetParts(S, investVnd);
  const groups = ASSET_TYPES.map((t) => ({ ...t, items: assets.filter((a) => !isLegacyBank(a) && (TYPE[a.type] ? a.type : "vehicle") === t.k).sort((a, b) => toAmount(b.amount) - toAmount(a.amount)) })).filter((g) => g.items.length);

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
                {delta != null && <> · <b className={delta >= 0 ? "text-emerald-300" : "text-rose-300"}>{delta >= 0 ? "+" : "−"}{formatShort(Math.abs(delta))}</b> so với {mLabel(prev.m)}{Math.abs(calcDelta) >= 1000 ? ` (gồm ${calcDelta < 0 ? "−" : "+"}${formatShort(Math.abs(calcDelta))} do sửa số quỹ)` : ""}</>}
              </div>
            </div>
            <button onClick={() => setModal({})} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-bold text-white hover:bg-white/20"><Plus size={15} /> Thêm khoản</button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Tiền & tiết kiệm", S.by.cash + S.funds], ["Đầu tư", investVnd + S.by.invest + S.by.gold], ["Nhà, xe, cho vay", S.by.property + S.by.vehicle + S.by.receivable], ["Khoản nợ", -S.debt]].map(([l, v]) => (
              <div key={l} className="min-w-0 rounded-xl bg-white/10 p-2.5">
                <div className="truncate text-[10.5px] font-bold uppercase text-indigo-200">{l}</div>
                <div className={`truncate text-base font-extrabold tabular-nums ${v < 0 ? "text-rose-300" : ""}`}>{v < 0 ? "−" + formatShort(-v) : formatShort(v)}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 07/12: quỹ cá nhân tự đồng bộ (Techcombank + MoMo) — thay cho khoản "Ngân hàng / tiết kiệm" nhập tay */}
      <Card>
        <SectionTitle action={<button onClick={bank.reload} disabled={bank.busy} aria-label="Đọc lại số dư quỹ" title="Đọc lại số dư quỹ" className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-60">{bank.busy ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Đọc lại</button>}>Quỹ cá nhân · tự đồng bộ</SectionTitle>
        {bank.err && <div className="mb-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-semibold text-amber-700">Chưa đọc được số dư quỹ ({bank.err}) — bấm Đọc lại. Tổng tài sản tạm chưa gồm các quỹ.</div>}
        {!bank.data && !bank.err ? <div className="flex items-center gap-2 py-3 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang đọc số dư các quỹ…</div> : funds.length === 0 && !bank.err ? (
          <div className="py-2 text-sm text-slate-400">Chưa có quỹ nào có số dư. Vào tab <Link to="/quy" className="font-bold text-indigo-600 hover:underline">Quỹ</Link> để cập nhật số dư hoặc thêm quỹ MoMo.</div>
        ) : (
          <div className="space-y-1.5">
            {funds.map((f) => (fundEdit?.tail === f.tail ? (
              <form key={f.tail} className="space-y-1.5 rounded-xl bg-slate-50 p-2" onSubmit={(e) => { e.preventDefault(); saveFund(); }}>
                <input id={`fund-name-${f.tail}`} aria-label="Tên quỹ" value={fundEdit.name} onChange={(e) => setFundEdit({ ...fundEdit, name: e.target.value })} className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold" />
                <div className="flex items-center gap-1.5">
                  <label className="min-w-0 flex-1"><span className="sr-only">Số dư hiện tại</span><MoneyInput value={fundEdit.value} onChange={(v) => setFundEdit({ ...fundEdit, value: v })} autoFocus placeholder="Số dư hiện tại" className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm font-bold" /></label>
                  <button type="submit" className="rounded-lg bg-emerald-600 px-3 py-1.5 text-[12px] font-bold text-white">Lưu</button>
                  <button type="button" onClick={() => setFundEdit(null)} className="rounded-lg bg-slate-200 px-3 py-1.5 text-[12px] font-bold text-slate-600">Huỷ</button>
                </div>
              </form>
            ) : (
              <div key={f.tail} className="flex items-baseline gap-2 text-sm">
                <span className="min-w-0 flex-1 break-words font-semibold text-slate-700">{f.name}<span className="block text-[11px] font-normal text-slate-400">{bankTail(f)}</span></span>
                <span className="shrink-0 tabular-nums font-bold text-slate-800">{formatVND(Math.round(f.balance))}</span>
                <button type="button" onClick={() => setFundEdit({ tail: f.tail, name: f.name, value: Math.round(f.balance), cur: f.balance })} aria-label={`Sửa quỹ ${f.name}`} title="Sửa tên / số dư" className="shrink-0 self-center rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><Pencil size={13} /></button>
                {f.kind !== "main" || isMomo(f) || !f.last ? <button type="button" onClick={() => hideFund(f)} aria-label={`Ẩn quỹ ${f.name}`} title="Ẩn quỹ (thôi cộng vào tài sản)" className="shrink-0 self-center rounded-lg p-1 text-slate-300 hover:bg-rose-50 hover:text-rose-500"><Trash2 size={13} /></button> : <span aria-hidden="true" className="w-[21px] shrink-0" />}
              </div>
            )))}
            <button type="button" onClick={() => setMomoAdd(true)} className="inline-flex items-center gap-1 text-[12px] font-bold text-indigo-600 hover:underline"><Plus size={12} /> Thêm quỹ tiết kiệm</button>
            <div className="flex items-baseline justify-between gap-2 border-t border-slate-100 pt-2"><span className="text-sm font-extrabold text-slate-700">Cộng vào tổng tài sản</span><b className="tabular-nums text-sky-600">{formatVND(fundsVnd)}</b></div>
          </div>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Đầu tư tự cập nhật */}
        <Card>
          <SectionTitle action={<button onClick={() => inv.sync()} disabled={inv.syncing} className="flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-bold text-slate-600 hover:bg-slate-200 disabled:opacity-60">{inv.syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />} Đồng bộ</button>}>Tiền đầu tư Coin</SectionTitle>
          {!inv.ready ? <div className="flex items-center gap-2 py-4 text-sm text-slate-400"><Loader2 size={15} className="animate-spin" /> Đang lấy ví Binance và giá…</div> : (
            <div className="space-y-2">
              <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold text-slate-600">Ví Binance (Spot + Earn + Funding + Futures)</span><span className="text-right"><b className="tabular-nums text-slate-800">{fmtUsd(inv.binance)}</b><span className="block whitespace-nowrap text-[11px] text-slate-400">≈ {formatVND(Math.round(inv.binance * vnd))}</span></span></div>
              {inv.manual > 0 && <div className="flex items-baseline justify-between gap-2"><span className="text-sm font-semibold text-slate-600">Coin nhập tay (ngoài Binance)</span><span className="text-right"><b className="tabular-nums text-slate-800">{fmtUsd(inv.manual)}</b><span className="block whitespace-nowrap text-[11px] text-slate-400">≈ {formatVND(Math.round(inv.manual * vnd))}</span></span></div>}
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
                  <span className="min-w-0 flex-1 break-words font-semibold leading-snug text-slate-700">{p.l}</span>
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
                      <div className="truncate text-[11px] text-slate-400">{[a.note, a.updatedAt ? `cập nhật ${ago(a.updatedAt)}` : ""].filter(Boolean).join(" · ")}</div>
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
            <span>Nhập tay {formatShort(S.gross - investVnd - S.funds)}</span><span>+ Quỹ {formatShort(S.funds)}</span><span>+ Coin {investVnd < 0 ? "−" : ""}{formatShort(Math.abs(investVnd))}</span><span>− Nợ {formatShort(S.debt)}</span><span>= <b className={S.net < 0 ? "text-rose-600" : "text-slate-800"}>{S.net < 0 ? "−" : ""}{formatShort(Math.abs(S.net))}</b></span>
          </div>
        )}
      </Card>

      <PnlCalendar title="Lịch biến động tài sản" items={calItems} base="VND" rate={vnd} unit="lần đổi" word="Biến động" sources={[{ k: "coin", l: "Đầu tư Coin" }, { k: "manual", l: "Quỹ & khoản nhập tay" }, { k: "calc", l: "Đổi cách tính" }]}
        empty="Bắt đầu ghi từ hôm nay — mỗi ngày anh mở trang Tài sản app ghi 1 mốc, lịch hiện chênh lệch so với mốc trước."
        note="Mỗi lần mở trang ghi 1 mốc/ngày. Ngày không mở trang thì phần thay đổi dồn vào ngày mở kế tiếp. 07/12: ~−17,1tr là do đổi cách tính (ngân hàng nhập tay → số dư quỹ), không phải mất tiền. Ngày có chấm vàng (11–14/12): số dư quỹ đang nhập lại nên từng ngày không tính, phần chênh sau khi nhập xong ghi 1 dòng ở ngày cuối." />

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
      <details className="px-1 text-[11px] text-slate-400">
        <summary className="cursor-pointer font-bold">Cách tính tài sản</summary>
        <p className="mt-1 leading-relaxed">Giá trị nhà đất, xe, vàng là số anh tự nhập — nhớ sửa khi giá thay đổi. Tiền đầu tư Coin tính theo giá Binance lúc mở trang. Tiền ngân hàng / tiết kiệm lấy tự động từ các quỹ cá nhân (Techcombank + MoMo). Quỹ phân bổ lợi nhuận trong Kế toán là phần chia lợi nhuận (nằm sẵn trong tài khoản ngân hàng) nên không cộng thêm để tránh tính trùng.</p>
      </details>

      {momoAdd && <MomoAddModal existing={(bank.accounts || []).map((a) => a.name)} onClose={() => setMomoAdd(false)} onSave={addFund} />}
      {modal && <AssetModal initial={modal.id || modal.name ? modal : null} assets={assets} onClose={() => setModal(null)} onSave={saveModal} />}
    </div>
  );
}
