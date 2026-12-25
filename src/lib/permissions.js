// Phân quyền theo TÍNH NĂNG (trang). Chủ workspace = toàn quyền.
// Thành viên được cấp danh sách "feature key" nào thì thấy/vào trang đó.
export const FEATURES = [
  ["dashboard", "Tổng quan"],
  ["customers", "Khách & Dự án"],
  ["resources", "Tài nguyên"],
  ["ads", "Quảng cáo"],
  ["web", "Hiệu quả Website"],
  ["fanpage", "Hiệu quả Fanpage"],
  ["ketoan", "Kế toán & Chi phí"],
  ["coin", "Đầu tư Coin"],
  ["tasks", "Công việc & Lịch"],
  ["library", "Kho tài liệu"],
];
// Mô tả ngắn từng quyền (hiện ở Cài đặt → Người dùng & phân quyền)
export const FEATURE_HINT = {
  dashboard: "Bảng Hôm nay, doanh thu/lợi nhuận tổng",
  customers: "Khách hàng, dự án, đợt thu, công nợ",
  resources: "Link tài liệu + tài khoản đăng nhập của từng khách",
  ads: "Số liệu Meta/Google Ads, chấm điểm, AI. Sửa = nhập khách chốt/doanh thu",
  web: "Search Console + GA4 các web đang bật bên Văn phòng AI (chỉ xem)",
  fanpage: "Tiếp cận, tương tác, bài đăng các page đang bật bên Văn phòng AI (chỉ xem)",
  ketoan: "Doanh thu, công nợ, chi phí vận hành, quỹ & dòng tiền",
  coin: "Chọn riêng từng tab bên dưới",
  tasks: "Công việc, lịch âm/dương, giỗ, sinh nhật",
  library: "Đọc / tải báo cáo, tài liệu trong kho (chỉ xem — không tải lên, sửa, xoá, không dùng Hỏi đáp AI). Giới hạn phạm vi dự án thì chỉ thấy tài liệu gắn khách được giao",
};
// Mức tối đa cấp được cho từng quyền (mặc định không giới hạn). Kho tài liệu: thành viên chỉ XEM (09/11).
export const FEATURE_MAX = { library: ["none", "view"] };
// Quyền TỪNG TAB của Đầu tư Coin (21/10): chủ chọn ai được xem danh mục & vốn, ai chỉ xem Demo / Bot thật.
// [key, nhãn, mô tả, các mức cho phép]. Demo + Bot thật CHỈ XEM (điều khiển bot luôn chỉ chủ).
// 01/11 sếp chốt: THÀNH VIÊN KHÔNG XEM TIỀN COIN — "Đầu tư (ví, tiền nạp, lãi/lỗ)" + "Bot thật" chỉ chủ, không cấp được.
export const COIN_SUBS = [
  ["coinMarket", "Thị trường & AI", "Biểu đồ, chỉ báo, phân tích AI", ["none", "view"]],
  ["coinDemo", "Demo tự động", "Kết quả, lịch sử lệnh demo bằng vốn ảo (chỉ xem — không dừng/sửa được)", ["none", "view"]],
];
export const COIN_OWNER_KEYS = ["coinInvest", "coinLive"]; // có tiền thật → chỉ chủ
export const COIN_SUB_KEYS = [...COIN_OWNER_KEYS, ...COIN_SUBS.map(([k]) => k)];
// Chỉ CHỦ, không cấp được: Tài khoản & Thẻ (dữ liệu nhạy cảm), Cài đặt dữ liệu/bảo mật, tab Tổng quan Coin.
export const ALL_FEATURES = FEATURES.map(([k]) => k);
export const ALL_KEYS = [...ALL_FEATURES, ...COIN_SUB_KEYS]; // dùng cho perms (chủ = có hết)

// map route path → feature key (để lọc menu + chặn route). Trang không có key = ai cũng vào (VD Cài đặt).
export const ROUTE_FEATURE = {
  "/": "dashboard",
  "/bao-cao": "dashboard",
  "/khach-hang": "customers",
  "/du-an": "customers",
  "/don-hang": "customers",
  "/ke-toan": "ketoan",
  "/chi-phi": "ketoan",
  "/cong-no": "ketoan",
  "/cong-viec": "tasks",
  "/lich": "tasks",
  "/coin": "coin",
  "/thi-truong": "coinMarket", // 01/12: trang Thị trường riêng — quyền "Thị trường & AI"
  "/quang-cao": "ads",
  "/tai-nguyen": "resources",
  "/website": "web",
  "/fanpage": "fanpage",
  "/quy": "ketoan",
  "/quy-thong-ke": "ketoan",
  "/kho-tai-lieu": "library",
  "/tai-san": "ketoan", // 17/11: tab Tài sản nằm trong Kế toán (tab vẫn chỉ chủ thấy)
};

export const featLabel = (k) => (FEATURES.find(([key]) => key === k) || [k, k])[1];

// ⚠️ 22/10: máy chủ lọc dữ liệu cho tài khoản phụ theo DANH SÁCH CHO PHÉP (supabase/SETUP-MEMBER-SCOPE.sql → qws_member_view / qws_member_save).
// Thêm khoá dữ liệu mới (state.xxx / settings.xxx) mà tài khoản phụ cần thấy / sửa → khai báo thêm ở 2 hàm đó, không thì họ không thấy.
// Các method GHI của store theo từng tính năng — để CHẶN khi thành viên chỉ có quyền Xem.
export const FEATURE_WRITES = {
  customers: ["addCustomer", "addCustomers", "updateCustomer", "deleteCustomer", "deleteCustomers", "addProject", "updateProject", "deleteProject", "addInstallment", "updateInstallment", "deleteInstallment", "importParsed"],
  resources: ["addResource", "addResources", "updateResource", "deleteResource", "deleteResources"],
  ketoan: ["addExpense", "addExpensesMany", "updateExpense", "deleteExpense", "deleteExpensesMany", "changeExpensePlan", "addFund", "updateFund", "deleteFund", "addFundTx", "addFundTxMany", "updateFundTx", "deleteFundTx", "categorizeFundTx", "addSpendCat", "updateSpendCat", "deleteSpendCat", "transferFund", "transferFundMany", "allocateFromCompany", "addFundSchedule", "updateFundSchedule", "deleteFundSchedule", "runFundSchedule", "skipFundSchedule"],
  tasks: ["addTask", "updateTask", "deleteTask", "toggleTask", "addFamily", "addFamilyMany", "updateFamily", "updateFamilyMany", "deleteFamily", "deleteFamilyMany"],
  coin: ["addCoin", "updateCoin", "deleteCoin"],
  ads: ["addAdsResult", "deleteAdsResult"],
};
// Cài đặt DỮ LIỆU / BẢO MẬT — chỉ CHỦ (admin) được: quản lý user, đổi cấu hình, backup/restore/reset.
export const OWNER_ONLY_WRITES = ["addAsset", "updateAsset", "deleteAsset", "snapAssets", "addMember", "updateMember", "removeMember", "setSettings", "importData", "reset", "addVaultItem", "addVaultItems", "updateVaultItem", "deleteVaultItem", "setVaultPin", "removeVaultPin", "unlockVault", "lockVault", "savePassiveSource", "deletePassiveSource", "addPassiveIncome", "deletePassiveIncome", "setPassiveTx", "setPassiveGoal"];

// Quyền của 1 thành viên theo tính năng: { feat: "none" | "view" | "edit" }. Tương thích ngược schema cũ (perms[]=edit).
export function memberAccess(member) {
  let a;
  if (member && member.access) a = { ...member.access };
  else { a = {}; for (const [k] of FEATURES) a[k] = ((member && member.perms) || []).includes(k) ? "edit" : "none"; }
  // Quyền mới tách ra sau: chưa đặt thì kế thừa từ quyền cũ tương ứng (Tài nguyên ← Khách & Dự án); Website/Fanpage mặc định không
  if (a.resources == null) a.resources = a.customers || "none";
  for (const [k] of FEATURES) if (a[k] == null) a[k] = "none";
  if (a.library === "edit") a.library = "view"; // kho tài liệu: thành viên chỉ xem, hồ sơ lỡ để "Sửa" vẫn bị hạ
  // Tab Coin chưa đặt riêng → kế thừa quyền cũ: Thị trường + Demo theo "coin"; danh mục & vốn, Bot thật mặc định KHÔNG (trước đây chỉ chủ)
  if (a.coinMarket == null) a.coinMarket = a.coin !== "none" ? "view" : "none";
  if (a.coinDemo == null) a.coinDemo = a.coin !== "none" ? "view" : "none";
  for (const k of COIN_OWNER_KEYS) a[k] = "none"; // kể cả hồ sơ cũ đã lỡ cấp — tiền thật chỉ chủ xem (01/11)
  // Module Coin hiện khi có ít nhất 1 tab (thành viên chỉ xem)
  a.coin = COIN_SUB_KEYS.some((k) => a[k] !== "none") ? "view" : "none";
  return a;
}

// ===== PHẠM VI DỰ ÁN (21/10) — mỗi nhân viên chỉ thấy các khách / thương hiệu được giao =====
// member.scope = { all: true } (mặc định) | { customers: [customerId, …] }
// Áp cho: Khách & Dự án, Tài nguyên, Tổng quan (chỉ số của dự án được giao), Quảng cáo / Website / Fanpage (khớp theo tên thương hiệu),
// và Văn phòng AI (thương hiệu cùng tên). Bị giới hạn phạm vi thì KHÔNG cấp được Kế toán (sổ thu chi toàn công ty).
export function memberScope(member) {
  const sc = member && member.scope;
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  return sc.customers.filter(Boolean);
}
export const SCOPE_BLOCKED = ["ketoan"]; // không cấp được khi đã giới hạn phạm vi
// So khớp tên thương hiệu không phân biệt hoa thường / dấu: "Nông sản Tuấn Tú" ~ "NÔNG SẢN TUẤN TÚ HÀ NỘI"
export const normBrand = (x) => String(x || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
export function brandMatch(text, names) {
  if (!names) return true; // không giới hạn
  const t = normBrand(text);
  return names.some((n) => { const k = normBrand(n); return k && (t.includes(k) || (t && k.includes(t))); });
}

// ===== 03/12: MẪU QUYỀN NHANH cho thành viên (chủ bấm 1 nút thay vì chỉnh 10 dòng) =====
// Chỉ phần A (module). Coin luôn "Không" (thành viên không xem tiền thật; tab Thị trường/Demo chủ tự bật riêng nếu cần).
export const MEMBER_PRESETS = [
  ["sale", "Kinh doanh", { dashboard: "view", customers: "edit", resources: "edit", tasks: "edit" }],
  ["marketing", "Marketing", { dashboard: "view", customers: "view", resources: "view", ads: "edit", web: "view", fanpage: "view", tasks: "edit", library: "view" }],
  ["ketoan", "Kế toán", { dashboard: "view", customers: "view", ketoan: "edit", tasks: "view" }],
  ["viewer", "Chỉ xem", { dashboard: "view", customers: "view", resources: "view", ads: "view", web: "view", fanpage: "view", ketoan: "view", tasks: "view", library: "view" }],
];
// → access đủ mọi khoá (FEATURES + tab Coin), đã hạ theo FEATURE_MAX; đang giới hạn phạm vi dự án thì bỏ Kế toán (SCOPE_BLOCKED)
export function presetAccess(id, { scoped = false } = {}) {
  const p = MEMBER_PRESETS.find(([k]) => k === id);
  if (!p) return null;
  const a = {};
  for (const [k] of FEATURES) {
    let v = p[2][k] || "none";
    const max = FEATURE_MAX[k];
    if (max && !max.includes(v)) v = v !== "none" && max.includes("view") ? "view" : "none";
    if (scoped && SCOPE_BLOCKED.includes(k)) v = "none";
    a[k] = v;
  }
  for (const [k] of COIN_SUBS) a[k] = "none";
  for (const k of COIN_OWNER_KEYS) a[k] = "none";
  a.coin = "none";
  return a;
}

// 03/12: kiểm email khi thêm người → { email } (đã chuẩn hoá) hoặc { error } (câu tiếng Việt)
export function checkMemberEmail(raw, existing = [], ownerEmail = "") {
  const e = String(raw || "").trim().toLowerCase();
  if (!e) return { error: "Nhập email người mới" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return { error: "Email chưa đúng dạng (vd ten@congty.com)" };
  if (ownerEmail && e === String(ownerEmail).trim().toLowerCase()) return { error: "Đây là email của chủ workspace — chủ đã có toàn quyền" };
  if (existing.map((x) => String(x || "").toLowerCase()).includes(e)) return { error: "Email này đã có trong danh sách — bấm vào tên để sửa quyền" };
  return { email: e };
}
