import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ToastCtx, SyncCtx } from "./storeSignals.jsx";
import { SEED_TASKS, SEED_FAMILY, SEED_CUSTOMERS, SEED_PROJECTS, SEED_SETTINGS, SEED_EXPENSES, SEED_FUNDS, SEED_FUND_TX, SEED_FUND_SCHEDULES, SEED_SPEND_CATS } from "../data/seed.js";
import { useAuth } from "./auth.jsx";
import { supabase, WORKSPACE_TABLE } from "./supabase.js";
import { ALL_FEATURES, ALL_KEYS, FEATURE_WRITES, OWNER_ONLY_WRITES, memberAccess, memberScope, SCOPE_BLOCKED } from "./permissions.js";
import { merge3, deepEqual } from "./merge.js";
import { normPassive } from "./passive.js";
import { toLuongProject } from "./selectors.js";
// Trường TÍNH SẴN của dòng khách ở trang Khách (Customers.jsx rows) — không được lưu vào customerList
const CUST_CALC = ["projects", "debt", "revenue", "grossProfit", "projectCount", "lastIncome", "jobs"];
const stripCustCalc = (c) => { if (!CUST_CALC.some((k) => k in c)) return c; const o = { ...c }; for (const k of CUST_CALC) delete o[k]; return o; };
import { deriveKey, encryptJSON, decryptJSON, newSalt, PIN_ITER } from "./crypto.js";

const PRIVATE_TABLE = "qws_private";
// Gỡ dữ liệu bí mật khỏi khối CHUNG (thành viên tải được khối chung) — vault + OpenAI key nằm ở kho riêng của chủ
function stripSecrets(s) {
  const { vault, ...rest } = s; // eslint-disable-line no-unused-vars
  const { openaiKey, ...settings } = rest.settings || {}; // eslint-disable-line no-unused-vars
  return { ...rest, settings };
}

// 14/11: so sánh sâu không phụ thuộc thứ tự khoá (Postgres jsonb tự xếp lại khoá → so chuỗi JSON luôn lệch)
function sameData(a, b) {
  if (a === b) return true;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return a === b || (Number.isNaN(a) && Number.isNaN(b));
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameData(a[i], b[i])) return false; return true; }
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  if (ka.length !== kb.length) return false;
  for (const k of ka) if (!sameData(a[k], b[k])) return false;
  return true;
}

const KEY = "quang-workspace-v4";
// Bản sửa CHƯA lên cloud (mạng yếu / tắt app giữa chừng): lưu cờ + bản cloud gốc (base) để lần mở sau GỘP thay vì bị cloud đè mất.
const PEND = "quang-workspace-pending";
const readPending = (uid) => { try { const p = JSON.parse(localStorage.getItem(PEND) || "null"); return p && p.uid === uid ? p : null; } catch { return null; } };
const writePending = (p) => { try { localStorage.setItem(PEND, JSON.stringify(p)); } catch { /* đầy bộ nhớ → bỏ qua */ } };
const clearPending = () => { try { localStorage.removeItem(PEND); } catch { /* bỏ qua */ } };
// Nhãn cho thông báo "Đã xoá … · Hoàn tác"
const DELETE_LABELS = {
  deleteTask: "công việc", deleteFamily: "sự kiện", deleteFamilyMany: "các sự kiện", deleteCustomer: "khách hàng (kèm dự án & tài nguyên)", deleteCustomers: "các khách hàng (kèm dự án & tài nguyên)",
  deleteProject: "dự án (kèm tài nguyên)", deleteInstallment: "đợt thu", deleteExpense: "chi phí", deleteAsset: "khoản tài sản", deletePassiveSource: "nguồn thu thụ động", deletePassiveIncome: "khoản thu thụ động", deleteExpensesMany: "các chi phí", deleteFund: "quỹ", deleteSpendCat: "danh mục",
  deleteFundTx: "giao dịch quỹ", deleteFundSchedule: "lịch chuyển quỹ", deleteCoin: "coin", deleteAdsResult: "kết quả quảng cáo", deleteResource: "tài nguyên", deleteResources: "các tài nguyên",
};
const Ctx = createContext(null);

// 01/11: bản nhớ trong máy TÁCH THEO TỪNG TÀI KHOẢN (trước dùng chung 1 khoá → nhân viên đăng nhập trên máy chủ thấy số của chủ)
const cacheKey = (uid) => `qws-cache:${uid || "anon"}`;
// Bản cloud máy này thấy gần nhất (làm "gốc" khi gộp bản sửa trước lúc tải xong cloud — 01/11: trước gốc rỗng → máy cũ đè số mới)
const baseKey = (uid) => `qws-cache:base:${uid || "anon"}`;
const readBase = (uid) => { try { return JSON.parse(localStorage.getItem(baseKey(uid)) || "null"); } catch { return null; } };
const saveBase = (uid, b) => { try { if (uid && b) localStorage.setItem(baseKey(uid), JSON.stringify(b)); } catch { /* đầy bộ nhớ */ } };
// (Đăng xuất xoá các khoá này — xem clearLocalData ở auth.jsx)

function load(uid) {
  try {
    let raw = localStorage.getItem(cacheKey(uid));
    // Bản cũ (khoá chung) chỉ nhận khi có bản sửa chưa lưu CỦA CHÍNH tài khoản này; còn lại bỏ đi
    if (!raw && localStorage.getItem(KEY)) { if (readPending(uid)) raw = localStorage.getItem(KEY); localStorage.removeItem(KEY); }
    if (raw) return migrate(JSON.parse(raw));
  } catch {}
  const today = new Date();
  const iso = (off) => {
    const d = new Date(today.getTime() + off * 86400000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  return {
    tasks: SEED_TASKS.map((t, i) => ({ ...t, date: iso(i) })),
    family: SEED_FAMILY,
    customerList: SEED_CUSTOMERS, // {id, name, phone, zalo, note}
    projects: SEED_PROJECTS, // nguồn dữ liệu chính — xem seed.js
    expenses: SEED_EXPENSES, // chi phí vận hành công ty
    funds: SEED_FUNDS, // quỹ phân bổ dòng tiền
    fundTx: SEED_FUND_TX, // giao dịch nạp/rút quỹ
    fundSchedules: SEED_FUND_SCHEDULES, // lịch chuyển quỹ định kỳ
    spendCats: SEED_SPEND_CATS, // danh mục chi tiêu
    vault: [], // kho tài khoản/thẻ/thanh toán (CHỈ chủ) — {id,type,title,...fields}
    resources: [], // tài liệu/tài nguyên online (LINK) — {id,title,url,type,projectId,customerId,tags,note}
    settings: { ...SEED_SETTINGS }, // cấu hình app (key OpenAI…) — sẽ đồng bộ DB
  };
}

// Bù field cho state cũ (tránh undefined sau nâng cấp)
export function migrate(s) { // export để test
  const base = { tasks: [], family: [], customerList: SEED_CUSTOMERS, projects: SEED_PROJECTS, expenses: SEED_EXPENSES, funds: SEED_FUNDS, fundTx: SEED_FUND_TX, fundSchedules: SEED_FUND_SCHEDULES, spendCats: SEED_SPEND_CATS, settings: { ...SEED_SETTINGS } };
  const merged = { ...base, ...s };
  if (!Array.isArray(merged.customerList)) merged.customerList = [];
  if (!Array.isArray(merged.projects)) merged.projects = [];
  if (!Array.isArray(merged.expenses)) merged.expenses = [];
  // Quỹ: lần đầu (chưa có key) → nạp bộ quỹ mẫu; đã có (kể cả rỗng do user xoá hết) → giữ nguyên
  if (!Array.isArray(merged.funds)) merged.funds = s.funds === undefined ? SEED_FUNDS : [];
  if (!Array.isArray(merged.fundTx)) merged.fundTx = [];
  if (!Array.isArray(merged.fundSchedules)) merged.fundSchedules = [];
  // Quỹ công ty mặc định (nguồn = Lợi nhuận gộp) — thêm vào đầu nếu chưa có
  if (Array.isArray(merged.funds) && merged.funds.length > 0 && !merged.funds.some((f) => f.role === "company")) {
    merged.funds = [{ id: "fund-company", name: "Quỹ công ty", color: "indigo", percent: 0, role: "company", note: "Lợi nhuận gộp — nguồn phân bổ hằng tháng" }, ...merged.funds];
  }
  // 11/12/2026 sếp: bỏ tab Thu nhập thụ động + ẩn Văn phòng AI (chạy 1 lần; bật lại được ở Cài đặt → Tính năng)
  if (merged.settings && !merged.settings.featInit1112) {
    const off = new Set(merged.settings.featOff || []);
    off.add("passive"); off.add("/van-phong/");
    merged.settings = { ...merged.settings, featOff: [...off], featInit1112: true };
  }
  // Danh mục chi tiêu: lần đầu (chưa có key) → nạp bộ mẫu; đã có → giữ nguyên
  if (!Array.isArray(merged.spendCats)) merged.spendCats = s.spendCats === undefined ? SEED_SPEND_CATS : [];
  if (!Array.isArray(merged.vault)) merged.vault = [];
  if (!Array.isArray(merged.resources)) merged.resources = [];
  if (!Array.isArray(merged.adsResults)) merged.adsResults = [];
  if (!Array.isArray(merged.assets)) merged.assets = [];
  if (!Array.isArray(merged.assetHistory)) merged.assetHistory = [];
  if (!Array.isArray(merged.assetDaily)) merged.assetDaily = [];
  // Gộp về 5 danh mục chính (1 LẦN): remap danh mục các khoản chi cũ + thay danh sách danh mục.
  // Sau khi chạy, catsV5=true → user tự thêm/sửa/xoá danh mục thoải mái, migrate không đụng nữa.
  if (!merged.catsV5) {
    const CAT_MAP = {
      "Ăn uống": "Chi Tiêu", "Mua sắm": "Chi Tiêu", "Du lịch": "Chi Tiêu", "Giải trí": "Chi Tiêu", "Đi chợ": "Chi Tiêu",
      "Đi lại": "Hoá Đơn", "Hoá đơn": "Hoá Đơn",
      "Sức khoẻ": "Sức Khoẻ",
      "gia đình": "Gia Đình", "Gia đình": "Gia Đình",
      "Khác": "Khác",
    };
    merged.fundTx = (merged.fundTx || []).map((t) => (t.cat ? { ...t, cat: CAT_MAP[t.cat] || t.cat } : t));
    merged.spendCats = SEED_SPEND_CATS;
    merged.catsV5 = true;
  }
  merged.settings = { ...SEED_SETTINGS, ...(merged.settings || {}) };
  // 02/12: "Sửa khách" từng lưu cả số tính sẵn (bản sao dự án, công nợ…) vào khách → khối dữ liệu phình ~140KB. Dọn khi tải.
  if ((merged.customerList || []).some((c) => CUST_CALC.some((k) => k in c))) merged.customerList = merged.customerList.map(stripCustCalc);
  // 13/11: mọi dự án → loại Lương, số tiền đợt = LN gộp cũ (xem toLuongProject). Lần đầu đổi: giữ bản sao số cũ
  // ở projectsBak1311 (chỉ các dự án bị đổi) để đối chiếu / khôi phục nếu cần.
  if (merged.projects.some((p) => p.category !== "Lương")) {
    if (!merged.projectsBak1311) merged.projectsBak1311 = { at: new Date().toISOString(), projects: merged.projects.filter((p) => p.category !== "Lương") };
    merged.projects = merged.projects.map(toLuongProject);
  }
  // Lương: tên đợt luôn theo tháng của ngày thu (sửa dữ liệu cũ bị giữ label sai khi nhân bản)
  const monthLabel = (iso) => { const [y, m] = (iso || "").split("-"); return m ? `Th${Number(m)}/${y}` : "Lương"; };
  merged.projects = merged.projects.map((p) =>
    // 03/12: KHÔNG tự gắn id cho đợt thiếu id ở đây — bản gốc dùng để gộp 2 máy (baseRef) là bản thô, gắn id làm gộp bỏ mất thay đổi máy kia.
    // Đợt thiếu id: selectors dùng khoá dự phòng, thu nợ trên đợt thiếu id bị chặn (dữ liệu thật 03/12: 0 đợt thiếu id).
    p.category === "Lương" ? { ...p, installments: (p.installments || []).map((i) => ({ ...i, label: monthLabel(i.date) })) } : p
  );
  // Sự kiện "1 lần" chưa có năm → gắn năm hiện tại để KHÔNG bị trôi sang năm sau (đã qua = hoàn thành)
  const nowY = new Date().getFullYear();
  merged.family = (merged.family || []).map((f) => (f.repeat === "once" && !f.baseYear ? { ...f, baseYear: nowY } : f));
  // Đổi danh mục chi phí cũ → bộ mới (AI / App / Khác)
  const EXP_NEW = ["AI", "App", "Khác"];
  const EXP_MAP = { "Phần mềm / AI": "AI", "Tool / Plugin": "App", "Hosting / Tên miền": "Khác", "Quảng cáo": "Khác", "Văn phòng": "Khác", "Nhân sự / Thuê ngoài": "Khác" };
  merged.expenses = (merged.expenses || []).map((e) => (EXP_NEW.includes(e.category) ? e : { ...e, category: EXP_MAP[e.category] || "Khác" }));
  return merged;
}

export function DataProvider({ children }) {
  const { user } = useAuth();
  const [state, setState] = useState(() => load(user?.id));
  const [synced, setSynced] = useState(false);
  const [syncStatus, setSyncStatus] = useState("idle"); // idle | saving | error
  const [reloadTick, setReloadTick] = useState(0);
  const skipSave = useRef(false);
  const saveTimer = useRef(null);
  const retryTimer = useRef(null);
  const stateRef = useRef(state);
  const dirty = useRef(false);
  const firstRun = useRef(true);
  stateRef.current = state;
  // Thông báo nổi dùng chung (Hoàn tác sau khi xoá, "chỉ có quyền xem"…)
  const [toast, setToast] = useState(null);
  const undoRef = useRef(null);
  const lsWarned = useRef(false);
  // Chủ workspace: mặc định = chính mình; nếu là THÀNH VIÊN (được chia sẻ) thì = user_id của chủ.
  const [ownerId, setOwnerId] = useState(null);
  const ownerRef = useRef(null);
  // Chống ghi đè: bản cloud lần đọc/ghi gần nhất + mốc updated_at để lưu có kiểm tra phiên bản (RPC qws_save)
  const baseRef = useRef(null);
  const baseAtRef = useRef(null);
  const casOff = useRef(false);
  // 22/10: tài khoản phụ đọc/ghi qua hàm máy chủ (supabase/SETUP-MEMBER-SCOPE.sql) — máy chủ lọc theo quyền + phạm vi dự án.
  // null = chưa biết · true = dùng hàm máy chủ · false = máy chủ chưa có hàm (đọc thẳng kiểu cũ)
  const memberRpc = useRef(null);
  const isMemberRef = useRef(false);
  const readRemote = async (owner) => {
    if (isMemberRef.current && memberRpc.current) {
      const { data, error } = await supabase.rpc("qws_member_load");
      const row = Array.isArray(data) ? data[0] : data;
      return error ? { error } : row ? { data: { data: row.data, updated_at: row.updated_at } } : { error: new Error("Không còn quyền xem dữ liệu chung") };
    }
    return supabase.from(WORKSPACE_TABLE).select("data,updated_at").eq("user_id", owner).single();
  };
  const pushing = useRef(false);
  const pendingPush = useRef(false);
  // KHO RIÊNG của chủ (qws_private): vault + OpenAI key. privAvail: null=chưa biết/không phải chủ, true=dùng kho riêng, false=chưa tạo bảng (giữ cách cũ)
  const [privAvail, setPrivAvail] = useState(null);
  const privAvailRef = useRef(null);
  privAvailRef.current = privAvail;
  const privRef = useRef({});
  const [vaultMem, setVaultMem] = useState(null); // mảng đã giải mã (null = đang khoá)
  const vaultMemRef = useRef(null);
  vaultMemRef.current = vaultMem;
  const [vaultLocked, setVaultLocked] = useState(false);
  const [vaultHasPin, setVaultHasPin] = useState(false);
  const [openaiKey, setOpenaiKey] = useState("");
  const pinKeyRef = useRef(null);
  const pendingLegacyVault = useRef([]);
  const privTimer = useRef(null);
  const privBaseRef = useRef(null); // bản kho riêng trên cloud lần đọc/ghi gần nhất (để gộp khi 2 máy cùng sửa)
  const outgoing = (s) => (privAvailRef.current ? stripSecrets(s) : s);

  // Đẩy state hiện tại lên Supabase (dùng chung cho debounce / flush / retry).
  // Lưu CÓ KIỂM TRA PHIÊN BẢN: nếu nơi khác vừa sửa → tải bản mới, GỘP 3 chiều rồi lưu lại (không đè mất của nhau).
  const pushCloud = async () => {
    if (!user) return;
    if (pushing.current) { pendingPush.current = true; return; }
    pushing.current = true;
    setSyncStatus("saving");
    try {
      const owner = ownerRef.current || user.id;
      let saved = false, pushedState = null;
      for (let attempt = 0; attempt < 4; attempt++) {
        pushedState = stateRef.current;
        const local = outgoing(stateRef.current);
        if (isMemberRef.current && memberRpc.current) { // máy chủ chỉ nhận phần được quyền Sửa
          const { data, error } = await supabase.rpc("qws_member_save", { p_owner: owner, p_data: local, p_expect: baseAtRef.current });
          if (error) throw error;
          const row = Array.isArray(data) ? data[0] : data;
          if (row?.ok) { baseRef.current = local; baseAtRef.current = row.updated_at; saved = true; break; }
          const rem = await readRemote(owner);
          if (rem.error) throw rem.error;
          const merged = migrate(merge3(baseRef.current, outgoing(stateRef.current), rem.data.data || {})); // bản mới nhất (sửa trong lúc chờ mạng không mất)
          baseRef.current = rem.data.data; baseAtRef.current = rem.data.updated_at;
          stateRef.current = merged; skipSave.current = true; setState(stateRef.current);
          continue;
        }
        if (casOff.current || !baseAtRef.current) {
          const { data, error } = await supabase.from(WORKSPACE_TABLE).upsert({ user_id: owner, data: local }).select("updated_at").maybeSingle();
          if (error) throw error;
          baseRef.current = local; baseAtRef.current = data?.updated_at || null;
          saved = true; break;
        }
        const { data, error } = await supabase.rpc("qws_save", { p_owner: owner, p_data: local, p_expect: baseAtRef.current });
        if (error) {
          // Chưa chạy SQL tạo hàm qws_save → lưu kiểu cũ
          if (error.code === "PGRST202" || /qws_save/.test(error.message || "")) { casOff.current = true; continue; }
          throw error;
        }
        const row = Array.isArray(data) ? data[0] : data;
        if (row?.ok) { baseRef.current = local; baseAtRef.current = row.updated_at; saved = true; break; }
        // XUNG ĐỘT: nơi khác đã lưu trước → gộp
        const rem = await readRemote(owner);
        if (rem.error) throw rem.error;
        // 02/12: gộp bằng bản MỚI NHẤT trên máy, không phải bản chụp trước 2 lượt chờ mạng — trước sửa/xoá trong lúc đó bị mất (xoá xong lại hiện)
        const merged = migrate(merge3(baseRef.current, outgoing(stateRef.current), rem.data.data || {}));
        baseRef.current = rem.data.data; baseAtRef.current = rem.data.updated_at;
        stateRef.current = merged;
        skipSave.current = true;
        setState(stateRef.current);
        setToast({ text: "Vừa có thay đổi từ thiết bị/người khác — đã gộp, không mất dữ liệu của ai", at: Date.now() });
      }
      // 01/11: 4 lần liền xung đột mà chưa lưu được → coi là LỖI (tự thử lại), không báo "đã lưu"
      if (!saved) throw new Error("Xung đột liên tục với thiết bị khác — sẽ thử lại");
      saveBase(user.id, baseRef.current);
      // Có sửa mới trong lúc đang lưu → giữ cờ "chưa lưu" để lượt sau đẩy tiếp (không xoá cờ sớm)
      if (stateRef.current === pushedState) { dirty.current = false; clearPending(); }
      setSyncStatus("idle");
    } catch (e) {
      console.warn("Lưu Supabase lỗi:", e?.message || e);
      setSyncStatus("error");
      clearTimeout(retryTimer.current);
      retryTimer.current = setTimeout(pushCloud, 5000); // tự thử lại
    } finally {
      pushing.current = false;
      if (pendingPush.current) { pendingPush.current = false; pushCloud(); }
    }
  };

  // Kéo bản mới từ cloud (nơi khác vừa sửa) — chỉ khi máy này KHÔNG có bản sửa chưa lưu
  const pullCloud = async () => {
    if (!user || !ownerRef.current || dirty.current || pushing.current) return;
    const owner = ownerRef.current;
    const head = isMemberRef.current && memberRpc.current
      ? await supabase.rpc("qws_member_head", { p_owner: owner }).then((r) => ({ error: r.error, data: r.data ? { updated_at: r.data } : null }))
      : await supabase.from(WORKSPACE_TABLE).select("updated_at").eq("user_id", owner).maybeSingle();
    if (head.error || !head.data || head.data.updated_at === baseAtRef.current) return;
    const rem = await readRemote(owner);
    if (rem.error || dirty.current || pushing.current) return;
    baseRef.current = rem.data.data; baseAtRef.current = rem.data.updated_at;
    saveBase(user.id, baseRef.current);
    const next = migrate(rem.data.data || {});
    if (deepEqual(outgoing(next), outgoing(stateRef.current))) return;
    skipSave.current = true;
    setState(next);
  };

  // ===== KHO RIÊNG (chỉ chủ) =====
  const savePrivate = async () => {
    if (!user || privAvailRef.current !== true) return;
    let P = { ...privRef.current };
    if (P.lock) {
      if (pinKeyRef.current && vaultMemRef.current) P.vaultEnc = await encryptJSON(pinKeyRef.current, vaultMemRef.current);
      delete P.vault;
    } else {
      P.vault = vaultMemRef.current || P.vault || [];
      delete P.vaultEnc;
    }
    // Kiểm tra nơi khác (thiết bị khác) vừa sửa kho → gộp theo id thay vì ghi đè mất mục của nhau
    try {
      const cur = await supabase.from(PRIVATE_TABLE).select("data").eq("user_id", user.id).maybeSingle();
      const R = cur.data?.data, B = privBaseRef.current;
      if (!cur.error && R && B && !deepEqual(R, B)) {
        const listOf = async (X) => (X?.lock ? (X.vaultEnc && pinKeyRef.current ? await decryptJSON(pinKeyRef.current, X.vaultEnc) : null) : X?.vault || []);
        const [rl, bl] = [await listOf(R), await listOf(B)];
        if (rl && bl && vaultMemRef.current) {
          const mergedVault = merge3(bl, vaultMemRef.current, rl);
          vaultMemRef.current = mergedVault; setVaultMem(mergedVault);
          if (P.lock) P.vaultEnc = await encryptJSON(pinKeyRef.current, mergedVault); else P.vault = mergedVault;
        } else if (!vaultMemRef.current) { // đang khoá (không sửa kho) → giữ nguyên kho trên cloud, không đè bản cũ trong máy
          if (R.vaultEnc) P.vaultEnc = R.vaultEnc; if (R.vault) P.vault = R.vault; if (R.lock && !P.lock) P.lock = R.lock;
        }
        if (!P.openaiKey && R.openaiKey) P.openaiKey = R.openaiKey;
      }
    } catch (e) { // không giải mã được bản trên cloud (đổi PIN ở máy khác…) → KHÔNG ghi đè, báo lỗi
      console.warn("Gộp kho riêng lỗi:", e?.message || e); setSyncStatus("error");
      setToast({ text: "Kho Tài khoản & Thẻ vừa được sửa ở thiết bị khác (có thể đổi PIN) — tải lại app rồi sửa lại", at: Date.now() });
      return;
    }
    privRef.current = P;
    const { error } = await supabase.from(PRIVATE_TABLE).upsert({ user_id: user.id, data: P });
    if (error) {
      console.warn("Lưu kho riêng lỗi:", error.message); setSyncStatus("error");
      clearTimeout(privTimer.current); privTimer.current = setTimeout(savePrivate, 5000); // tự thử lại
      return;
    }
    privBaseRef.current = P;
  };
  const schedulePrivate = () => { clearTimeout(privTimer.current); privTimer.current = setTimeout(savePrivate, 500); };

  const loadPrivate = async (blob) => {
    const r = await supabase.from(PRIVATE_TABLE).select("data").eq("user_id", user.id).maybeSingle();
    if (r.error) { setPrivAvail(false); return; } // bảng chưa tạo → giữ cách cũ (vault trong khối chung)
    let P = r.data?.data || null;
    const legacyVault = Array.isArray(blob?.vault) ? blob.vault : [];
    const legacyKey = (blob?.settings?.openaiKey || "").trim();
    let changed = false;
    if (!P) {
      P = { vault: legacyVault, openaiKey: legacyKey };
      const w = await supabase.from(PRIVATE_TABLE).upsert({ user_id: user.id, data: P });
      if (w.error) { setPrivAvail(false); return; }
    } else {
      // App cũ (chưa cập nhật) lỡ ghi lại vào khối chung → gộp vào kho riêng
      if (!P.openaiKey && legacyKey) { P = { ...P, openaiKey: legacyKey }; changed = true; }
      if (legacyVault.length) {
        if (P.lock) pendingLegacyVault.current = legacyVault;
        else {
          const ids = new Set((P.vault || []).map((x) => x.id));
          const add = legacyVault.filter((x) => !ids.has(x.id));
          if (add.length) { P = { ...P, vault: [...add, ...(P.vault || [])] }; changed = true; }
        }
      }
    }
    privRef.current = P;
    privBaseRef.current = r.data?.data || P;
    privAvailRef.current = true;
    setPrivAvail(true);
    setOpenaiKey(P.openaiKey || "");
    setVaultHasPin(!!P.lock);
    setVaultLocked(!!P.lock);
    setVaultMem(P.lock ? null : P.vault || []);
    vaultMemRef.current = P.lock ? null : P.vault || [];
    if (changed) savePrivate();
    // Gỡ bí mật khỏi khối chung (+ cờ aiEnabled để tài khoản phụ biết AI dùng được) → effect lưu sẽ đẩy bản sạch lên
    setState((s) => {
      // 14/11: không có gì để gỡ + cờ AI không đổi → giữ nguyên state. Trước đây luôn tạo object mới → MỖI LẦN MỞ APP
      // lại đẩy cả khối 226 KB lên cloud (qws_save), điện thoại mạng yếu phải tải lên + máy khác phải tải lại.
      const ai = !!(P.openaiKey || "").trim();
      if (!s.vault?.length && !s.settings?.openaiKey && !!s.settings?.aiEnabled === ai) return s;
      const clean = stripSecrets(s);
      return { ...clean, settings: { ...clean.settings, aiEnabled: !!(P.openaiKey || "").trim() } };
    });
  };

  // Tải dữ liệu từ Supabase khi đăng nhập (đám mây là nguồn chính)
  useEffect(() => {
    if (!user) return;
    let alive = true;
    setSynced(false);
    (async () => {
      isMemberRef.current = false;
      // 1) Thử dòng của CHÍNH MÌNH (chủ workspace)
      const own = await supabase.from(WORKSPACE_TABLE).select("user_id,data,updated_at").eq("user_id", user.id).maybeSingle();
      if (!alive) return;
      if (own.error) {
        // ĐỌC LỖI (mạng/token/RLS): TUYỆT ĐỐI không ghi gì để tránh đè dữ liệu thật bằng bản local/rỗng.
        setSyncStatus("error");
        setTimeout(() => { if (alive) setReloadTick((t) => t + 1); }, 4000);
        return;
      }
      let owner = user.id, blob = own.data?.data, blobAt = own.data?.updated_at || null;
      if (!own.data) {
        // 2) Không có dòng riêng → có thể là THÀNH VIÊN: máy chủ trả dữ liệu của CHỦ đã lọc theo quyền (hàm chưa có → đọc thẳng kiểu cũ)
        let shared = await supabase.rpc("qws_member_load");
        memberRpc.current = !(shared.error && (shared.error.code === "PGRST202" || /qws_member_load/.test(shared.error.message || "")));
        if (!memberRpc.current) shared = await supabase.from(WORKSPACE_TABLE).select("user_id,data,updated_at").neq("user_id", user.id).limit(1);
        if (!alive) return;
        if (shared.error) { // lỗi mạng khi dò dòng được chia sẻ → KHÔNG tự coi là chủ (tránh tách thành bản dữ liệu riêng), thử lại sau
          setSyncStatus("error");
          setTimeout(() => { if (alive) setReloadTick((t) => t + 1); }, 4000);
          return;
        }
        if (shared.data && shared.data[0]) { owner = shared.data[0].user_id; blob = shared.data[0].data; blobAt = shared.data[0].updated_at; isMemberRef.current = true; }
      }
      ownerRef.current = owner;
      setOwnerId(owner);
      baseRef.current = blob || null;
      baseAtRef.current = blobAt;
      const pend = readPending(user.id);
      let pendSame = false; // bản "chưa lưu" thực ra y hệt cloud → bỏ cờ, không gộp/đẩy lại (14/11)
      if (blob && pend) { try { pendSame = sameData(stripSecrets(stateRef.current), stripSecrets(blob)); } catch { /* bỏ qua */ } if (pendSame) clearPending(); }
      if (blob && Object.keys(blob).length > 0 && pend && !pendSame) {
        // Máy này còn bản sửa CHƯA lên cloud (lần trước mạng yếu / tắt app) → GỘP 3 chiều, không để cloud đè mất
        const merged = migrate(merge3(pend.base ?? readBase(user.id) ?? undefined, stateRef.current, blob));
        skipSave.current = true;
        setState(owner === user.id ? merged : stripSecrets(merged));
        dirty.current = true;
        setTimeout(pushCloud, 1500);
        setToast({ text: "Đã khôi phục các thay đổi chưa kịp lưu lần trước và gộp với dữ liệu mới nhất", at: Date.now() });
      } else if (blob && Object.keys(blob).length > 0) {
        skipSave.current = true;
        const next = migrate(blob);
        // Tài khoản phụ: không bao giờ giữ vault/key trong máy
        setState(owner === user.id ? next : stripSecrets(next));
      } else if (owner === user.id) {
        // CHỈ chủ mới tạo dòng mới (thành viên không có dòng riêng → không tạo, tránh tách dữ liệu)
        // 02/12: không bật skipSave ở đây (không có setState theo sau → cờ nuốt mất lần sửa đầu tiên của tài khoản mới)
        const ins = await supabase.from(WORKSPACE_TABLE).upsert({ user_id: user.id, data: stateRef.current }).select("updated_at").maybeSingle();
        baseRef.current = stateRef.current; baseAtRef.current = ins.data?.updated_at || null;
      }
      if (owner === user.id && alive) await loadPrivate(blob);
      saveBase(user.id, baseRef.current);
      setSynced(true);
      // Khối chung trên cloud còn sót vault/key (bản cũ) → đẩy ngay bản đã gỡ bí mật
      if (privAvailRef.current === true && (blob?.vault?.length || blob?.settings?.openaiKey)) {
        dirty.current = true;
        setTimeout(pushCloud, 800);
      }
      setSyncStatus("idle");
    })();
    return () => { alive = false; };
  }, [user?.id, reloadTick]);

  // Cache localStorage ngay mỗi lần state đổi
  useEffect(() => {
    if (!user?.id) return;
    try { localStorage.setItem(cacheKey(user.id), JSON.stringify(state)); }
    catch { if (!lsWarned.current) { lsWarned.current = true; setToast({ text: "Bộ nhớ trình duyệt đầy — dữ liệu vẫn lưu lên đám mây nhưng mở lại khi mất mạng sẽ không có bản mới nhất", at: Date.now() }); } }
  }, [state, user?.id]);

  // Đẩy Supabase (debounce) — chỉ khi đã đọc xong cloud lần đầu (synced)
  useEffect(() => {
    if (firstRun.current) { firstRun.current = false; return; } // lần render đầu (đọc từ máy) không phải bản sửa
    if (!user) return;
    if (skipSave.current) { skipSave.current = false; return; }
    // Đánh dấu "có bản sửa chưa lên cloud" (sống qua tắt app). Giữ base cũ nếu đã có cờ.
    // 14/11: nội dung y hệt bản cloud (state chỉ đổi object, không đổi dữ liệu) → không đánh dấu, không lưu. Trước đây MỖI LẦN MỞ APP
    // đều đẩy lại cả khối ~226 KB (chỉ đổi updated_at) → điện thoại phải tải lên + máy khác thấy "có bản mới" và tải lại.
    try { if (!dirty.current && baseRef.current && sameData(stripSecrets(state), stripSecrets(baseRef.current))) { if (synced) clearPending(); return; } } catch { /* so không được → lưu như cũ */ }
    if (!readPending(user.id)) writePending({ uid: user.id, base: baseRef.current, at: Date.now() });
    if (!synced) return; // chưa tải xong cloud → lúc tải xong sẽ GỘP bản sửa này
    dirty.current = true;
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(pushCloud, 700);
  }, [state, user?.id, synced]);

  // Flush write đang treo khi ẩn tab / đóng tab / unmount (tránh mất bản sửa trong 700ms)
  useEffect(() => {
    const flush = () => {
      if (!dirty.current || !user || !synced) return;
      clearTimeout(saveTimer.current);
      pushCloud();
    };
    const onHide = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("beforeunload", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("beforeunload", flush);
      document.removeEventListener("visibilitychange", onHide);
      flush(); // flush khi đổi user / unmount
    };
  }, [user?.id, synced]);

  // Tự TẢI LẠI dữ liệu cloud khi quay lại tab (đồng bộ đa thiết bị / nhiều tab) —
  // bỏ qua nếu đang có bản sửa chưa lưu (tránh đè mất). Đã flush khi ẩn tab nên lúc hiện lại thường sạch.
  useEffect(() => {
    if (!user) return;
    let hiddenAt = 0;
    const onVisible = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      // Ẩn app > 5 phút → khoá lại kho Tài khoản & Thẻ (nếu có PIN)
      if (hiddenAt && Date.now() - hiddenAt > 5 * 60000 && privRef.current?.lock) { pinKeyRef.current = null; setVaultMem(null); setVaultLocked(true); }
      if (synced) pullCloud();
    };
    document.addEventListener("visibilitychange", onVisible);
    // Thấy thay đổi từ thiết bị/người khác trong ~20s (chỉ hỏi mốc updated_at — rất nhẹ)
    const t = setInterval(() => { if (synced && document.visibilityState === "visible") pullCloud(); }, 20000);
    return () => { document.removeEventListener("visibilitychange", onVisible); clearInterval(t); };
  }, [user?.id, synced]);

  const api = useMemo(() => {  
    const uid = () => Math.random().toString(36).slice(2, 9);
    const normUrl = (u) => { u = (u || "").trim(); return u && !/^https?:\/\//i.test(u) ? "https://" + u : u; };
    // Vault: kho riêng (đã mở khoá) hoặc kiểu cũ trong khối chung (khi chưa tạo bảng qws_private)
    const vaultSet = (fn) => {
      if (privAvailRef.current === true) {
        if (!vaultMemRef.current) return; // đang khoá → không sửa được
        const next = fn(vaultMemRef.current);
        vaultMemRef.current = next;
        setVaultMem(next);
        schedulePrivate();
        return;
      }
      setState((s) => ({ ...s, vault: fn(s.vault || []) }));
    };
    const o = {
      // state LUÔN đã ở dạng migrate (load()/fetch đã migrate) → không migrate lại mỗi render (tốn CPU + phá tham chiếu)
      ...state,
      // TASKS
      addTask: (t) => setState((s) => ({ ...s, tasks: [{ id: "t" + uid(), status: "todo", ...t }, ...s.tasks] })),
      updateTask: (id, patch) =>
        setState((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) })),
      deleteTask: (id) => setState((s) => ({ ...s, tasks: s.tasks.filter((t) => t.id !== id) })),
      toggleTask: (id) =>
        setState((s) => ({
          ...s,
          tasks: s.tasks.map((t) =>
            t.id === id ? { ...t, status: t.status === "done" ? "todo" : "done" } : t
          ),
        })),
      // FAMILY / SỰ KIỆN (giỗ, sinh nhật, kỷ niệm, lễ, nhắc việc)
      addFamily: (f) => setState((s) => ({ ...s, family: [{ id: "f" + uid(), ...f }, ...s.family] })),
      updateFamily: (id, patch) => setState((s) => ({ ...s, family: s.family.map((f) => (f.id === id ? { ...f, ...patch } : f)) })),
      deleteFamily: (id) => setState((s) => ({ ...s, family: s.family.filter((f) => f.id !== id) })),
      deleteFamilyMany: (ids) => setState((s) => ({ ...s, family: s.family.filter((f) => !ids.includes(f.id)) })),
      updateFamilyMany: (ids, patch) => setState((s) => ({ ...s, family: s.family.map((f) => (ids.includes(f.id) ? { ...f, ...patch } : f)) })),
      // Nhập nhiều sự kiện, bỏ trùng theo (title|day|month|calendar)
      addFamilyMany: (arr) => setState((s) => {
        const key = (e) => `${(e.title || "").trim().toLowerCase()}|${e.day}|${e.month}|${e.calendar}`;
        const seen = new Set(s.family.map(key));
        const add = arr.filter((e) => e.title && !seen.has(key(e))).map((e) => ({ id: "f" + uid(), ...e }));
        return { ...s, family: [...add, ...s.family] };
      }),
      // CUSTOMERS (bản ghi thật)
      addCustomer: (c) =>
        setState((s) => ({ ...s, customerList: [{ id: "c" + uid(), name: "", phone: "", zalo: "", note: "", active: true, ...c }, ...s.customerList] })),
      addCustomers: (arr) =>
        setState((s) => ({ ...s, customerList: [...arr.map((c) => ({ id: "c" + uid(), name: "", phone: "", zalo: "", note: "", active: true, ...c })), ...s.customerList] })),
      updateCustomer: (id, patch) =>
        setState((s) => ({
          ...s,
          customerList: s.customerList.map((c) => (c.id === id ? stripCustCalc({ ...c, ...patch }) : c)),
          // Đổi tên khách → đồng bộ luôn customerName đã lưu trong các dự án (tránh kẹt tên cũ)
          projects: patch.name ? s.projects.map((p) => (p.customerId === id ? { ...p, customerName: patch.name } : p)) : s.projects,
        })),
      // Xoá khách → xoá luôn dự án + tài nguyên của khách đó (tránh mồ côi)
      deleteCustomer: (id) =>
        setState((s) => ({ ...s, customerList: s.customerList.filter((c) => c.id !== id), projects: s.projects.filter((p) => p.customerId !== id), resources: (s.resources || []).filter((r) => r.customerId !== id) })),
      deleteCustomers: (ids) =>
        setState((s) => ({ ...s, customerList: s.customerList.filter((c) => !ids.includes(c.id)), projects: s.projects.filter((p) => !ids.includes(p.customerId)), resources: (s.resources || []).filter((r) => !ids.includes(r.customerId)) })),
      // PROJECTS / DỰ ÁN
      addProject: (p) =>
        setState((s) => ({ ...s, projects: [toLuongProject({ id: "p" + uid(), status: "unpaid", ...p }), ...s.projects] })), // 13/11: nhập AI/tin nhắn cũng thành loại Lương
      updateProject: (id, patch) =>
        setState((s) => ({ ...s, projects: s.projects.map((p) => (p.id === id ? { ...p, ...patch } : p)) })),
      deleteProject: (id) =>
        setState((s) => ({ ...s, projects: s.projects.filter((p) => p.id !== id), resources: (s.resources || []).filter((r) => r.projectId !== id) })),
      // INSTALLMENTS / các đợt của 1 dự án
      addInstallment: (projectId, inst) =>
        setState((s) => ({
          ...s,
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, installments: [...(p.installments || []), { id: "i" + uid(), ...inst }] } : p
          ),
        })),
      updateInstallment: (projectId, instId, patch) =>
        setState((s) => ({
          ...s,
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, installments: (p.installments || []).map((x) => (x.id === instId ? { ...x, ...patch } : x)) } : p
          ),
        })),
      deleteInstallment: (projectId, instId) =>
        setState((s) => ({
          ...s,
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, installments: (p.installments || []).filter((x) => x.id !== instId) } : p
          ),
        })),
      // EXPENSES (chi phí vận hành công ty)
      addExpense: (ex) =>
        setState((s) => ({ ...s, expenses: [{ id: "e" + uid(), active: true, recurring: "monthly", ...ex }, ...(s.expenses || [])] })),
      // Thêm NHIỀU chi phí cùng lúc
      addExpensesMany: (arr) =>
        setState((s) => ({ ...s, expenses: [...(arr || []).map((ex) => ({ id: "e" + uid(), active: true, recurring: "monthly", ...ex })), ...(s.expenses || [])] })),
      updateExpense: (id, patch) =>
        setState((s) => ({ ...s, expenses: (s.expenses || []).map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      // ĐỔI GÓI gia hạn: chốt gói cũ (endDate) giữ nguyên các kỳ đã tính + tạo gói MỚI (ngày/phí mới).
      changeExpensePlan: (id, patch) =>
        setState((s) => {
          const ex = (s.expenses || []).find((x) => x.id === id);
          if (!ex) return s;
          const d = new Date();
          const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const ended = { ...ex, endDate: patch.endDate || today }; // gói cũ dừng tại hôm nay (các kỳ trước vẫn tính)
          const fresh = { id: "e" + uid(), name: ex.name, category: ex.category, recurring: patch.recurring || ex.recurring || "monthly", amount: Number(patch.amount) || 0, date: patch.date, note: ex.note || "", active: true };
          return { ...s, expenses: [fresh, ...(s.expenses || []).map((x) => (x.id === id ? ended : x))] };
        }),
      deleteExpense: (id) =>
        setState((s) => ({ ...s, expenses: (s.expenses || []).filter((x) => x.id !== id) })),
      deleteExpensesMany: (ids) =>
        setState((s) => ({ ...s, expenses: (s.expenses || []).filter((x) => !ids.includes(x.id)) })),
      // QUỸ (phân bổ dòng tiền)
      addFund: (fd) =>
        setState((s) => ({ ...s, funds: [...(s.funds || []), { id: "fund" + uid(), color: "indigo", percent: 0, note: "", ...fd }] })),
      updateFund: (id, patch) =>
        setState((s) => ({ ...s, funds: (s.funds || []).map((f) => (f.id === id ? { ...f, ...patch } : f)) })),
      deleteFund: (id) =>
        setState((s) => {
          if ((s.funds || []).find((f) => f.id === id)?.role === "company") return s; // KHÔNG cho xoá quỹ công ty (nguồn phân bổ)
          return {
            ...s,
            funds: (s.funds || []).filter((f) => f.id !== id),
            fundTx: (s.fundTx || []).filter((t) => t.fundId !== id),
            // Xoá luôn lịch chuyển định kỳ trỏ tới quỹ này (tránh lịch mồ côi vẫn nhắc + tạo phiếu vô nghĩa)
            fundSchedules: (s.fundSchedules || []).filter((sc) => sc.fromId !== id && sc.toId !== id),
          };
        }),
      // Giao dịch quỹ: nạp (in) / rút (out)
      addFundTx: (tx) =>
        setState((s) => ({ ...s, fundTx: [{ id: "ft" + uid(), type: "in", ...tx }, ...(s.fundTx || [])] })),
      // Ghi NHIỀU giao dịch cùng lúc (vd chi từ nhiều ảnh biên lai)
      addFundTxMany: (arr) =>
        setState((s) => ({ ...s, fundTx: [...(arr || []).map((tx) => ({ id: "ft" + uid(), type: "out", ...tx })), ...(s.fundTx || [])] })),
      // Sửa 1 giao dịch quỹ. Nếu là phiếu CHUYỂN (có xferId) thì đồng bộ số tiền + ngày cho CẢ 2 chiều.
      updateFundTx: (id, patch) =>
        setState((s) => {
          const list = s.fundTx || [];
          const tx = list.find((t) => t.id === id);
          if (!tx) return s;
          const sib = {}; // patch cho phiếu đối ứng của cặp chuyển (chỉ số tiền/ngày)
          if (tx.xferId) { if (patch.amount != null) sib.amount = patch.amount; if (patch.date != null) sib.date = patch.date; }
          return { ...s, fundTx: list.map((t) => {
            if (t.id === id) return { ...t, ...patch };
            if (tx.xferId && t.id !== id && t.xferId === tx.xferId) return { ...t, ...sib };
            return t;
          }) };
        }),
      // Gắn danh mục HÀNG LOẠT cho các khoản chi: map { [txId]: "Tên danh mục" }
      categorizeFundTx: (map) =>
        setState((s) => ({ ...s, fundTx: (s.fundTx || []).map((t) => (map && map[t.id] != null ? { ...t, cat: map[t.id] } : t)) })),
      // DANH MỤC CHI TIÊU
      addSpendCat: (c) =>
        setState((s) => ({ ...s, spendCats: [...(s.spendCats || []), { id: "sc" + uid(), color: "slate", ...c }] })),
      // 02/12: giao dịch lưu TÊN danh mục (t.cat) → đổi tên / xoá danh mục phải sửa theo giao dịch cũ + giao dịch ngân hàng
      // (trước đổi tên xong thống kê vẫn gom dưới tên cũ; xoá xong giao dịch không về "chưa phân loại" để gắn lại)
      updateSpendCat: (id, patch) => {
        const old = (stateRef.current.spendCats || []).find((c) => c.id === id)?.name;
        const nn = patch.name != null ? String(patch.name).trim() : null;
        const ren = old && nn && nn !== old;
        setState((s) => ({ ...s, spendCats: (s.spendCats || []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
          ...(ren ? { fundTx: (s.fundTx || []).map((t) => (t.cat === old ? { ...t, cat: nn } : t)) } : {}) }));
        if (ren) import("./bank.js").then((m) => m.renameBankCat(old, nn)).catch(() => {});
      },
      deleteSpendCat: (id) => {
        const old = (stateRef.current.spendCats || []).find((c) => c.id === id)?.name;
        setState((s) => ({ ...s, spendCats: (s.spendCats || []).filter((c) => c.id !== id),
          ...(old ? { fundTx: (s.fundTx || []).map((t) => (t.cat === old ? { ...t, cat: "" } : t)) } : {}) }));
        // giao dịch ngân hàng (bảng riêng) giữ tên cũ: nút "Hoàn tác" chỉ khôi phục khối dữ liệu app, không khôi phục được bảng đó
      },
      // Chuyển tiền giữa 2 quỹ = 1 phiếu rút (nguồn) + 1 phiếu nạp (đích), liên kết bằng xferId
      transferFund: (fromId, toId, amount, date, note) =>
        setState((s) => {
          const amt = Number(amount) || 0;
          if (!fromId || !toId || fromId === toId || amt <= 0) return s;
          const funds = s.funds || [];
          const nameOf = (id) => funds.find((f) => f.id === id)?.name || "quỹ";
          const xid = "xf" + uid();
          const extra = note ? ` · ${note}` : "";
          const out = { id: "ft" + uid(), fundId: fromId, amount: amt, date, type: "out", note: `Chuyển sang ${nameOf(toId)}${extra}`, xferId: xid };
          const inn = { id: "ft" + uid(), fundId: toId, amount: amt, date, type: "in", note: `Nhận từ ${nameOf(fromId)}${extra}`, xferId: xid };
          return { ...s, fundTx: [out, inn, ...(s.fundTx || [])] };
        }),
      // Chuyển NHIỀU khoản 1 lúc từ 1 quỹ nguồn sang nhiều quỹ đích. entries=[{toId, amount, note}]
      transferFundMany: (fromId, entries, date) =>
        setState((s) => {
          const funds = s.funds || [];
          const nameOf = (id) => funds.find((f) => f.id === id)?.name || "quỹ";
          const add = [];
          for (const e of entries || []) {
            const amt = Number(e.amount) || 0;
            if (!fromId || !e.toId || fromId === e.toId || amt <= 0) continue;
            const xid = "xf" + uid();
            const extra = e.note ? ` · ${e.note}` : "";
            add.push({ id: "ft" + uid(), fundId: fromId, amount: amt, date, type: "out", note: `Chuyển sang ${nameOf(e.toId)}${extra}`, xferId: xid });
            add.push({ id: "ft" + uid(), fundId: e.toId, amount: amt, date, type: "in", note: `Nhận từ ${nameOf(fromId)}${extra}`, xferId: xid });
          }
          return { ...s, fundTx: [...add, ...(s.fundTx || [])] };
        }),
      // Xoá 1 giao dịch — nếu là phiếu chuyển quỹ thì xoá cả 2 chiều
      deleteFundTx: (id) =>
        setState((s) => {
          const tx = (s.fundTx || []).find((t) => t.id === id);
          const xid = tx && tx.xferId;
          return { ...s, fundTx: (s.fundTx || []).filter((t) => t.id !== id && (!xid || t.xferId !== xid)) };
        }),
      // LỊCH CHUYỂN QUỸ ĐỊNH KỲ
      addFundSchedule: (sc) =>
        setState((s) => ({ ...s, fundSchedules: [{ id: "fs" + uid(), every: "2week", active: true, lastDone: "", note: "", ...sc }, ...(s.fundSchedules || [])] })),
      updateFundSchedule: (id, patch) =>
        setState((s) => ({ ...s, fundSchedules: (s.fundSchedules || []).map((x) => (x.id === id ? { ...x, ...patch } : x)) })),
      deleteFundSchedule: (id) =>
        setState((s) => ({ ...s, fundSchedules: (s.fundSchedules || []).filter((x) => x.id !== id) })),
      // 11/12/2026: sếp duyệt "sao lưu rồi xoá hết" dữ liệu quỹ cũ (quỹ phân bổ + phiếu quỹ + lịch chuyển). Mảng rỗng = giữ rỗng (migrate không nạp lại mẫu)
      clearFundsAll: (doneAt) =>
        setState((s) => ({ ...s, funds: [], fundTx: [], fundSchedules: [], settings: { ...(s.settings || {}), fundResetAt: doneAt || new Date().toISOString() } })),
      // Thực hiện 1 kỳ của lịch (occIso = ngày kỳ đến hạn): tạo phiếu chuyển 2 chiều + đánh dấu lastDone
      runFundSchedule: (id, occIso) =>
        setState((s) => {
          const sc = (s.fundSchedules || []).find((x) => x.id === id);
          if (!sc) return s;
          const amt = Number(sc.amount) || 0;
          const funds = s.funds || [];
          const nameOf = (fid) => funds.find((f) => f.id === fid)?.name || "quỹ";
          const exists = (fid) => funds.some((f) => f.id === fid);
          let fundTx = s.fundTx || [];
          // Chỉ tạo phiếu khi CẢ 2 quỹ còn tồn tại (tránh phiếu trỏ quỹ đã xoá); vẫn đánh dấu lastDone để thôi nhắc
          if (sc.fromId && sc.toId && sc.fromId !== sc.toId && amt > 0 && exists(sc.fromId) && exists(sc.toId)) {
            const xid = "xf" + uid();
            const extra = sc.note ? ` · ${sc.note}` : "";
            fundTx = [
              { id: "ft" + uid(), fundId: sc.fromId, amount: amt, date: occIso, type: "out", note: `Chuyển định kỳ sang ${nameOf(sc.toId)}${extra}`, xferId: xid },
              { id: "ft" + uid(), fundId: sc.toId, amount: amt, date: occIso, type: "in", note: `Nhận định kỳ từ ${nameOf(sc.fromId)}${extra}`, xferId: xid },
              ...fundTx,
            ];
          }
          return { ...s, fundTx, fundSchedules: (s.fundSchedules || []).map((x) => (x.id === id ? { ...x, lastDone: occIso } : x)) };
        }),
      // Bỏ qua 1 kỳ (không chuyển), chỉ đánh dấu đã xử lý
      skipFundSchedule: (id, occIso) =>
        setState((s) => ({ ...s, fundSchedules: (s.fundSchedules || []).map((x) => (x.id === id ? { ...x, lastDone: occIso } : x)) })),
      // Phân bổ từ QUỸ CÔNG TY ra các quỹ — mỗi entry tạo 1 cặp chuyển (rút quỹ công ty + nạp quỹ đích), gắn alloc=true
      allocateFromCompany: (companyId, entries, date, note) =>
        setState((s) => {
          const funds = s.funds || [];
          const nameOf = (fid) => funds.find((f) => f.id === fid)?.name || "quỹ";
          const add = [];
          for (const e of entries || []) {
            const amt = Number(e.amount) || 0;
            if (amt <= 0 || !e.fundId || e.fundId === companyId) continue;
            const xid = "xf" + uid();
            add.push({ id: "ft" + uid(), fundId: companyId, amount: amt, date, type: "out", note: `${note || "Phân bổ"} → ${nameOf(e.fundId)}`, xferId: xid, alloc: true });
            add.push({ id: "ft" + uid(), fundId: e.fundId, amount: amt, date, type: "in", note: `${note || "Phân bổ"} từ ${nameOf(companyId)}`, xferId: xid, alloc: true });
          }
          return { ...s, fundTx: [...add, ...(s.fundTx || [])] };
        }),
      // IMPORT từ AI (ảnh / chat) — { customers:[], projects:[] }
      importParsed: (parsed) =>
        setState((s) => {
          const n = (v) => Number(String(v ?? "").toString().replace(/[^\d-]/g, "")) || 0;
          const today = new Date();
          const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
          let customerList = [...s.customerList];
          const findOrCreate = (name, phone) => {
            const nm = (name || "").trim() || "Khách";
            let c = customerList.find((x) => x.name.toLowerCase() === nm.toLowerCase());
            if (!c) { c = { id: "c" + uid(), name: nm, phone: phone || "", zalo: "", note: "" }; customerList = [c, ...customerList]; }
            else if (phone && !c.phone) { c = { ...c, phone }; customerList = customerList.map((x) => (x.id === c.id ? c : x)); }
            return c;
          };
          const projects = [...s.projects];
          for (const p of parsed.projects || []) {
            const cust = findOrCreate(p.customerName, p.phone);
            projects.unshift(toLuongProject({ // 02/12: như addProject — trước để nguyên loại, lần tải sau migrate đổi sang Lương và số tiền nhảy
              id: "p" + uid(), customerId: cust.id, customerName: cust.name,
              name: (p.name || "Dự án").trim(), category: p.category || "Khác", status: p.status || "doing", note: p.note || "",
              installments: (p.installments || []).map((i) => ({
                id: "i" + uid(), label: (i.label || "Đợt").toString(), date: i.date || iso,
                amount: n(i.amount), serviceFee: n(i.serviceFee), spend: n(i.spend), refund: n(i.refund),
                carry: n(i.carry), ctv: n(i.ctv), otherCost: n(i.otherCost), collected: n(i.collected),
              })),
            }));
          }
          for (const c of parsed.customers || []) findOrCreate(c.name, c.phone);
          return { ...s, customerList, projects };
        }),
      // SETTINGS (cấu hình app — key OpenAI…)
      setSettings: (patch) => {
        // OpenAI key → kho riêng của chủ (không nằm trong khối chung); khối chung chỉ giữ cờ aiEnabled
        if (privAvailRef.current === true && "openaiKey" in patch) {
          const { openaiKey: k, ...rest } = patch;
          const key = (k || "").trim();
          privRef.current = { ...privRef.current, openaiKey: key };
          setOpenaiKey(key);
          savePrivate();
          setState((s) => ({ ...s, settings: { ...s.settings, ...rest, aiEnabled: !!key } }));
          return;
        }
        setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
      },
      // NGƯỜI DÙNG & PHÂN QUYỀN — thành viên chung workspace, lưu trong data.members=[{email,name,perms:[]}]
      addMember: (m) => setState((s) => {
        const email = (m.email || "").trim().toLowerCase();
        if (!email) return s;
        const others = (s.members || []).filter((x) => (x.email || "").toLowerCase() !== email);
        return { ...s, members: [...others, { email, name: (m.name || "").trim(), access: m.access || {} }] };
      }),
      updateMember: (email, patch) => setState((s) => ({ ...s, members: (s.members || []).map((x) => ((x.email || "").toLowerCase() === (email || "").toLowerCase() ? { ...x, ...patch } : x)) })),
      removeMember: (email) => setState((s) => ({ ...s, members: (s.members || []).filter((x) => (x.email || "").toLowerCase() !== (email || "").toLowerCase()) })),
      // ĐẦU TƯ COIN — danh mục nắm giữ {id, symbol, qty, buyPrice, note}
      // TÀI SẢN CÁ NHÂN (13/11, chỉ chủ): khoản nhập tay {id,name,type,amount(VND),note,updatedAt}; type "debt" = khoản nợ (trừ ra).
      // assetHistory: [{m:"YYYY-MM", total, invest, at}] — mỗi tháng 1 dòng, ghi khi mở trang Tài sản.
      addAsset: (a) => setState((s) => ({ ...s, assets: [{ id: "as" + uid(), updatedAt: Date.now(), ...a }, ...(s.assets || [])] })),
      updateAsset: (id, patch) => setState((s) => ({ ...s, assets: (s.assets || []).map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x)) })),
      deleteAsset: (id) => setState((s) => ({ ...s, assets: (s.assets || []).filter((x) => x.id !== id) })),
      // 02/12: Thu nhập thụ động (lib/passive.js) — state.passive = { sources, income, txMap, goal }, CHỈ chủ
      savePassiveSource: (src) => setState((s) => {
        const p = normPassive(s.passive);
        const sources = src.id && p.sources.some((x) => x.id === src.id) ? p.sources.map((x) => (x.id === src.id ? { ...x, ...src, updatedAt: Date.now() } : x)) : [...p.sources, { active: true, ...src, id: "ps" + uid(), updatedAt: Date.now() }];
        return { ...s, passive: { ...p, sources } };
      }),
      deletePassiveSource: (id) => setState((s) => {
        const p = normPassive(s.passive);
        return { ...s, passive: { ...p, sources: p.sources.filter((x) => x.id !== id), income: p.income.filter((x) => x.sourceId !== id), txMap: Object.fromEntries(Object.entries(p.txMap).filter(([, v]) => v !== id)) } };
      }),
      addPassiveIncome: (r) => setState((s) => { const p = normPassive(s.passive); return { ...s, passive: { ...p, income: [{ id: "pi" + uid(), ...r }, ...p.income] } }; }),
      deletePassiveIncome: (id) => setState((s) => { const p = normPassive(s.passive); return { ...s, passive: { ...p, income: p.income.filter((x) => x.id !== id) } }; }),
      // Gắn giao dịch tiền vào ngân hàng với nguồn: sourceId | "none" (bỏ gắn, không tự ghép lại) | null (về tự ghép theo chữ khoá)
      setPassiveTx: (txId, sourceId) => setState((s) => {
        const p = normPassive(s.passive);
        const txMap = { ...p.txMap };
        if (sourceId == null) delete txMap[txId]; else txMap[txId] = sourceId;
        return { ...s, passive: { ...p, txMap } };
      }),
      setPassiveGoal: (goal) => setState((s) => { const p = normPassive(s.passive); return { ...s, passive: { ...p, goal } }; }),
      snapAssets: (row) => setState((s) => {
        const h = Array.isArray(s.assetHistory) ? s.assetHistory : [];
        const cur = h.find((x) => x.m === row.m);
        if (cur && Math.abs((cur.total || 0) - row.total) < 1000 && Math.abs((cur.invest || 0) - row.invest) < 1000) return s;
        return { ...s, assetHistory: [...h.filter((x) => x.m !== row.m), row].sort((x, y) => x.m.localeCompare(y.m)).slice(-60) };
      }),
      // 13/11: mốc NGÀY cho Lịch biến động tài sản [{d:"YYYY-MM-DD", total, invest, at}] — giữ ~13 tháng
      snapAssetDay: (row) => setState((s) => {
        const h = Array.isArray(s.assetDaily) ? s.assetDaily : [];
        const cur = h.find((x) => x.d === row.d);
        if (cur && Math.abs((cur.total || 0) - row.total) < 1000 && Math.abs((cur.invest || 0) - row.invest) < 1000) return s;
        return { ...s, assetDaily: [...h.filter((x) => x.d !== row.d), row].sort((x, y) => x.d.localeCompare(y.d)).slice(-400) };
      }),
      addCoin: (c) => setState((s) => ({ ...s, coins: [{ id: "co" + uid(), symbol: (c.symbol || "").toUpperCase(), qty: Number(c.qty) || 0, buyPrice: Number(c.buyPrice) || 0, note: c.note || "" }, ...(s.coins || [])] })),
      updateCoin: (id, patch) => setState((s) => ({ ...s, coins: (s.coins || []).map((c) => (c.id === id ? { ...c, ...patch, symbol: ((patch.symbol ?? c.symbol) || "").toUpperCase() } : c)) })),
      deleteCoin: (id) => setState((s) => ({ ...s, coins: (s.coins || []).filter((c) => c.id !== id) })),
      // QUẢNG CÁO — kết quả kinh doanh THẬT nhập tay theo tài khoản QC {id, accountId, date, customers, revenue, note}
      addAdsResult: (r) => setState((s) => ({ ...s, adsResults: [{ id: "ar" + uid(), accountId: r.accountId, date: r.date, customers: Number(r.customers) || 0, revenue: Number(r.revenue) || 0, note: r.note || "" }, ...(s.adsResults || [])] })),
      deleteAdsResult: (id) => setState((s) => ({ ...s, adsResults: (s.adsResults || []).filter((x) => x.id !== id) })),
      // KHO TÀI KHOẢN / THẺ / THANH TOÁN (CHỈ CHỦ) — {id,type:"app"|"card"|"bank",title,...fields,note,updatedAt}
      addVaultItem: (v) => vaultSet((list) => [{ id: "v" + uid(), type: v.type || "app", ...v, updatedAt: Date.now() }, ...list]),
      addVaultItems: (arr) => vaultSet((list) => [...(arr || []).map((v) => ({ id: "v" + uid(), type: v.type || "app", ...v, updatedAt: Date.now() })), ...list]),
      updateVaultItem: (id, patch) => vaultSet((list) => list.map((x) => (x.id === id ? { ...x, ...patch, updatedAt: Date.now() } : x))),
      deleteVaultItem: (id) => vaultSet((list) => list.filter((x) => x.id !== id)),
      // TÀI NGUYÊN / TÀI LIỆU ONLINE (LINK) — {id,title,url,type,projectId,customerId,tags,note,createdAt}
      addResource: (r) => setState((s) => ({ ...s, resources: [{ id: "r" + uid(), title: (r.title || "").trim(), url: normUrl(r.url), type: r.type || "web", projectId: r.projectId || "", customerId: r.customerId || "", username: (r.username || "").trim(), password: r.password || "", tags: r.tags || [], note: r.note || "", createdAt: Date.now() }, ...(s.resources || [])] })),
      addResources: (arr) => setState((s) => ({ ...s, resources: [...(arr || []).map((r) => ({ id: "r" + uid(), title: (r.title || "").trim(), url: normUrl(r.url), type: r.type || "web", projectId: r.projectId || "", customerId: r.customerId || "", username: (r.username || "").trim(), password: r.password || "", tags: r.tags || [], note: r.note || "", createdAt: Date.now() })), ...(s.resources || [])] })),
      updateResource: (id, patch) => setState((s) => ({ ...s, resources: (s.resources || []).map((x) => (x.id === id ? { ...x, ...patch, ...(patch.url != null ? { url: normUrl(patch.url) } : {}) } : x)) })),
      deleteResource: (id) => setState((s) => ({ ...s, resources: (s.resources || []).filter((x) => x.id !== id) })),
      deleteResources: (ids) => setState((s) => ({ ...s, resources: (s.resources || []).filter((x) => !ids.includes(x.id)) })),
      // BACKUP
      exportData: () => JSON.stringify(state, null, 2),
      importData: (json) => {
        try {
          let parsed = typeof json === "string" ? JSON.parse(json) : json;
          // File tải từ "Sao lưu tự động" có dạng { backupAt, data, private } → lấy phần data (01/11: trước ghi đè cả object sai)
          if (parsed && parsed.data && typeof parsed.data === "object" && !parsed.customerList && !parsed.projects) parsed = parsed.data;
          if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || !["customerList", "projects", "tasks", "settings"].some((k) => k in parsed)) return false;
          // Giữ danh sách thành viên HIỆN TẠI: khôi phục bản cũ không trả lại quyền cho người đã bị gỡ
          setState((cur) => ({ ...migrate(parsed), members: cur.members || [] }));
          return true;
        } catch {
          return false;
        }
      },
      // RESET
      reset: () => {
        localStorage.removeItem(cacheKey(user?.id));
        setState(load(user?.id));
      },
    };
    // XOÁ CÓ HOÀN TÁC: chụp bản trước khi xoá → thông báo "Đã xoá … · Hoàn tác" 10 giây (gộp 3 chiều nên không mất sửa khác trong lúc đó)
    for (const [k, label] of Object.entries(DELETE_LABELS)) {
      const orig = o[k]; if (!orig) continue;
      o[k] = (...args) => {
        const prev = stateRef.current;
        orig(...args);
        setTimeout(() => {
          const after = stateRef.current; if (after === prev) return;
          undoRef.current = { kind: "state", prev, after };
          setToast({ text: `Đã xoá ${label}`, undo: true, at: Date.now() });
        }, 30);
      };
    }
    const delVault = o.deleteVaultItem;
    o.deleteVaultItem = (id) => {
      const item = (vaultMemRef.current || stateRef.current.vault || []).find((x) => x.id === id);
      delVault(id);
      if (item) { undoRef.current = { kind: "vault", item }; setToast({ text: `Đã xoá "${item.title || "mục"}" khỏi Tài khoản & Thẻ`, undo: true, at: Date.now() }); }
    };
    o.undoLast = () => {
      const u = undoRef.current; undoRef.current = null; setToast(null);
      if (!u) return;
      if (u.kind === "vault") vaultSet((list) => (list.some((x) => x.id === u.item.id) ? list : [u.item, ...list]));
      else setState((cur) => migrate(merge3(u.after, cur, u.prev)));
    };
    return o;
  }, [state]);

  // ===== KHOÁ PIN cho Tài khoản & Thẻ (mã hoá AES-GCM ngay trong máy, PIN không lưu ở đâu) =====
  const vaultApi = useMemo(() => ({
    vaultLocked: privAvail === true && vaultLocked,
    vaultHasPin,
    vaultPrivate: privAvail === true,
    unlockVault: async (pin) => {
      const P = privRef.current;
      if (!P?.lock) return true;
      try {
        const key = await deriveKey(pin, P.lock.salt, P.lock.iter || PIN_ITER);
        let list = P.vaultEnc ? await decryptJSON(key, P.vaultEnc) : [];
        pinKeyRef.current = key;
        if (pendingLegacyVault.current.length) {
          const ids = new Set(list.map((x) => x.id));
          list = [...pendingLegacyVault.current.filter((x) => !ids.has(x.id)), ...list];
          pendingLegacyVault.current = [];
          vaultMemRef.current = list;
          savePrivate();
        }
        vaultMemRef.current = list;
        setVaultMem(list);
        setVaultLocked(false);
        return true;
      } catch { return false; }
    },
    lockVault: () => { if (privRef.current?.lock) { pinKeyRef.current = null; vaultMemRef.current = null; setVaultMem(null); setVaultLocked(true); } },
    // Đặt / đổi PIN (cần đang mở khoá) → mã hoá lại toàn bộ kho
    setVaultPin: async (pin) => {
      if (privAvailRef.current !== true || !vaultMemRef.current) return false;
      const salt = newSalt();
      pinKeyRef.current = await deriveKey(pin, salt, PIN_ITER);
      privRef.current = { ...privRef.current, lock: { salt, iter: PIN_ITER } };
      await savePrivate();
      setVaultHasPin(true);
      // 01/11: xoá bản RÕ của kho khỏi các bản sao lưu tự động cũ (hàm máy chủ SETUP-VAULT-PIN-0111.sql)
      try { await supabase.rpc("qws_backups_scrub_vault"); } catch { /* hàm chưa có → bản cũ tự hết sau 30 ngày */ }
      return true;
    },
    removeVaultPin: async () => {
      if (privAvailRef.current !== true || !vaultMemRef.current) return false;
      const { lock, vaultEnc, ...rest } = privRef.current; // eslint-disable-line no-unused-vars
      privRef.current = rest;
      pinKeyRef.current = null;
      await savePrivate();
      setVaultHasPin(false);
      return true;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [privAvail, vaultLocked, vaultHasPin, user?.id]);

  // Quyền & phạm vi chỉ phụ thuộc người dùng + danh sách thành viên → tính riêng (không tạo mảng/hàm mới mỗi lần sửa dữ liệu)
  const accessInfo = useMemo(() => {
    const email = (user?.email || "").toLowerCase();
    const isOwner = !!user && !!ownerId && ownerId === user.id;
    const me = (state.members || []).find((m) => (m.email || "").toLowerCase() === email);
    const access0 = isOwner || !ownerId ? null : memberAccess(me);
    // Phạm vi dự án: null = tất cả; mảng id khách = chỉ thấy các khách đó (và dự án, tài nguyên của họ)
    const scope = isOwner || !ownerId ? null : memberScope(me);
    const access = access0 && scope ? { ...access0, ...Object.fromEntries(SCOPE_BLOCKED.map((k) => [k, "none"])) } : access0;
    // Chưa resolve owner → tạm full (tránh chớp). Chủ → full. Thành viên → theo access (none/view/edit).
    const perms = !ownerId || isOwner ? ALL_KEYS : ALL_KEYS.filter((k) => access[k] && access[k] !== "none"); // gồm cả quyền từng tab Coin
    const editable = !ownerId || isOwner ? ALL_FEATURES : ALL_FEATURES.filter((k) => access[k] === "edit");
    const canEdit = (f) => editable.includes(f);
    return { email, isOwner, scope, perms, editable, canEdit };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, user?.email, ownerId, state.members]);

  // Kho riêng: settings có openaiKey (chỉ chủ, trong bộ nhớ) + aiReady cho mọi người — giữ nguyên object khi settings không đổi
  const settingsView = useMemo(() => {
    const key = privAvail === true ? openaiKey : (state.settings?.openaiKey || "");
    return { ...state.settings, openaiKey: accessInfo.isOwner || !ownerId ? key : "", aiReady: !!(key || "").trim() || !!state.settings?.aiEnabled };
  }, [state.settings, privAvail, openaiKey, accessInfo.isOwner, ownerId]);

  // LỌC THEO PHẠM VI ngay tại kho dữ liệu → mọi trang tự chỉ thấy khách / dự án / tài nguyên được giao
  const scopedView = useMemo(() => {
    const { scope } = accessInfo;
    if (!scope) return { scoped: {}, scopeNames: null };
    const cs = new Set(scope);
    const custs = (state.customerList || []).filter((c) => cs.has(c.id));
    return {
      scopeNames: custs.map((c) => c.name).filter(Boolean),
      scoped: {
        customerList: custs,
        projects: (state.projects || []).filter((p) => cs.has(p.customerId)),
        resources: (state.resources || []).filter((r) => cs.has(r.customerId)),
      },
    };
  }, [accessInfo, state.customerList, state.projects, state.resources]);

  // 02/12: toast + syncStatus KHÔNG nằm trong value nữa (đã tách sang ToastCtx / SyncCtx) → hiện thông báo / "Đang lưu" không vẽ lại cả app
  const value = useMemo(() => {
    const { email, isOwner, scope, perms, editable, canEdit } = accessInfo;
    // CHẶN GHI: thành viên không có quyền Sửa (hoặc cài đặt dữ liệu/bảo mật) → method thành no-op.
    let guarded = api;
    if (ownerId && !isOwner) {
      // Chỉ báo khi CHÍNH người dùng bấm/gõ (không báo khi trang tự gọi lúc mở)
      const noop = () => { const ev = typeof window !== "undefined" ? window.event : null; if (ev && /click|submit|key|change|input|pointer|touch/.test(ev.type)) setToast({ text: "Bạn chỉ có quyền XEM mục này — nhờ chủ cấp quyền Sửa nếu cần", at: Date.now() }); };
      guarded = { ...api };
      for (const m of OWNER_ONLY_WRITES) if (m in guarded) guarded[m] = noop;
      for (const [feat, methods] of Object.entries(FEATURE_WRITES)) {
        if (!editable.includes(feat)) for (const m of methods) if (m in guarded) guarded[m] = noop;
      }
    }
    // Kho riêng: vault lấy từ bản đã giải mã
    const vault = privAvail === true ? vaultMem || [] : state.vault || [];
    const vApi = isOwner ? vaultApi : { vaultLocked: false, vaultHasPin: false, vaultPrivate: false };
    const { scoped, scopeNames } = scopedView;
    if (scope) {
      // Không được tạo / xoá khách mới (ngoài phạm vi chủ giao)
      for (const m of ["addCustomer", "addCustomers", "deleteCustomer", "deleteCustomers", "importParsed"]) if (m in guarded) guarded = { ...guarded, [m]: () => setToast({ text: "Bạn chỉ làm việc trong dự án được giao — nhờ chủ thêm khách mới", at: Date.now() }) };
    }
    // 22/12: đã đăng nhập mà chưa tải xong "ai là chủ" → trang riêng của chủ phải chờ (OwnerWait), đừng coi là thiếu quyền
    const ownerPending = !!user && !ownerId;
    return { ...guarded, ...scoped, ...vApi, vault, settings: settingsView, isOwner, ownerPending, perms, editable, canEdit, scope, scopeNames, myEmail: email, ownerId, setToast, undoLast: api.undoLast };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, vaultApi, vaultMem, privAvail, ownerId, accessInfo, settingsView, scopedView]);

  // Hoàn tác ổn định (không đổi theo dữ liệu) cho ToastCtx — luôn gọi bản undoLast mới nhất
  const undoRefFn = useRef(api.undoLast);
  undoRefFn.current = api.undoLast;
  const undoStable = useCallback(() => undoRefFn.current?.(), []);
  const toastValue = useMemo(() => ({ toast, setToast, undoLast: undoStable }), [toast, undoStable]);
  return (
    <SyncCtx.Provider value={syncStatus}>
      <ToastCtx.Provider value={toastValue}>
        <Ctx.Provider value={value}>{children}</Ctx.Provider>
      </ToastCtx.Provider>
    </SyncCtx.Provider>
  );
}

// Toast / trạng thái lưu: dùng useToast() / useSyncStatus() (lib/storeSignals.jsx)
export { useToast, useSyncStatus } from "./storeSignals.jsx";

export function useData() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useData must be inside DataProvider");
  return ctx;
}
