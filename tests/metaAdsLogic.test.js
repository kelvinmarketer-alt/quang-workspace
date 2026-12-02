// 03/12: kiểm thử logic thuần của hàm máy chủ qws-meta-ads (supabase/functions/qws-meta-ads/logic.js).
// Số liệu giả. Quan trọng nhất: gom Graph batch KHÔNG đổi bộ số (accountSpecs giữ đúng lệnh / số trang như bản gọi lẻ cũ).
import { describe, it, expect } from "vitest";
import {
  MSG, metrics, derive, sumMetrics, mapService, timeArgs, prevPeriod, accountSpecs, EMPTY_OF, shapeAccount, batchBody, batchItem, chunk,
  isTokenMsg, tokenCovers, tail, splitByType, inScopeAcc, adsAccessOf, READ_MODES, runSpecsWith,
} from "../supabase/functions/qws-meta-ads/logic.js";

// fetch giả của Graph: POST gốc = batch (trả theo hàm `item`), GET = gọi lẻ / trang sau
const G = "https://graph.example/v21.0/";
const res = (body, ok = true, status = 200) => ({ ok, status, json: async () => body });
function fakeGraph({ item, batchTop, get } = {}) {
  const log = { post: 0, get: [] };
  const f = async (url, opt) => {
    if (opt?.method === "POST") {
      log.post++;
      if (batchTop) return res(batchTop);
      const reqs = JSON.parse(opt.body.get("batch"));
      return res(reqs.map((r, i) => item(r.relative_url, i)));
    }
    log.get.push(String(url));
    return res(get ? get(String(url)) : { data: [] });
  };
  return { f, log };
}
const ok = (body) => ({ code: 200, body: JSON.stringify(body) });

const row = (o = {}) => ({ spend: "100000", impressions: "20000", reach: "15000", frequency: "1.3", cpm: "5000", ctr: "1.5", cpc: "333", clicks: "300", actions: [{ action_type: MSG, value: "8" }, { action_type: "lead", value: "2" }, { action_type: "link_click", value: "40" }], ...o });

describe("metrics / derive", () => {
  it("kết quả = tin nhắn + lead, giá/KQ", () => {
    const m = metrics(row());
    expect(m.msgs).toBe(8); expect(m.leads).toBe(2); expect(m.results).toBe(10); expect(m.cpr).toBe(10000);
    expect(m.clickToResult).toBe(25);
  });
  it("không có kết quả → cpr null; hàng rỗng → 0", () => {
    expect(metrics(row({ actions: [] })).cpr).toBe(null);
    expect(metrics(null).spend).toBe(0);
  });
  it("lead_grouped dùng khi không có lead", () => expect(metrics(row({ actions: [{ action_type: "onsite_conversion.lead_grouped", value: "3" }] })).leads).toBe(3));
  it("mua hàng: lấy loại đầu tiên khác 0 (không cộng trùng)", () => {
    const m = metrics(row({ actions: [{ action_type: "purchase", value: "2" }, { action_type: "omni_purchase", value: "2" }], action_values: [{ action_type: "purchase", value: "500000" }] }));
    expect(m.purchases).toBe(2); expect(m.cpp).toBe(50000); expect(m.roas).toBe(5);
  });
  it("sumMetrics tính lại CPM / CTR / CPC từ tổng", () => {
    const s = sumMetrics([metrics(row()), metrics(row())]);
    expect(s.spend).toBe(200000); expect(s.cpm).toBe(5000); expect(s.ctr).toBe(1.5); expect(s.cpc).toBeCloseTo(333.33, 1);
    expect(derive({ msgs: 0, leads: 0, spend: 1, firstReply: 0, linkClicks: 0, purchases: 0 }).replyRate).toBe(null);
  });
});

describe("mapService (tên chiến dịch → dịch vụ)", () => {
  it("nhận dạng", () => {
    expect(mapService("Phun mày nam - T12")).toBe("Xăm mày nam");
    expect(mapService("MÔI NỮ tháng 12")).toBe("Xăm môi nữ");
    expect(mapService("Đào tạo học viên")).toBe("Đào tạo");
    expect(mapService("Chiến dịch mẫu - Bản sao 2")).toBe("Chiến dịch mẫu");
  });
});

describe("kỳ / thời gian", () => {
  it("timeArgs hôm nay dùng date_preset", () => { expect(timeArgs("today", "today")).toEqual({ date_preset: "today" }); expect(JSON.parse(timeArgs("2026-01-01", "2026-01-07").time_range)).toEqual({ since: "2026-01-01", until: "2026-01-07" }); });
  it("kỳ trước cùng độ dài liền trước (qua đầu tháng/năm)", () => {
    expect(prevPeriod("2026-03-01", "2026-03-07")).toEqual({ since: "2026-02-22", until: "2026-02-28" });
    expect(prevPeriod("2026-01-01", "2026-01-01")).toEqual({ since: "2025-12-31", until: "2025-12-31" });
  });
});

describe("accountSpecs — giữ đúng 11 lệnh như bản gọi lẻ", () => {
  const acc = { id: "123", group: "conv" };
  it("đầy đủ (conv + kỳ trước): 11 lệnh, đúng số trang", () => {
    const s = accountSpecs(acc, "2026-01-01", "2026-01-07", { since: "2025-12-25", until: "2025-12-31" });
    expect(s).toHaveLength(11);
    expect(s.every(Boolean)).toBe(true);
    expect(s.map((x) => x.max)).toEqual([0, 1, 4, 3, 2, 1, 1, 2, 2, 2, 2]);
    expect(s.map((x) => !!x.optional)).toEqual([false, false, false, false, false, true, false, true, true, true, true]);
    expect(s[0].path).toBe("act_123");
    expect(s[2].params.time_increment).toBe("1");
    expect(JSON.parse(s[6].params.time_range)).toEqual({ since: "2025-12-25", until: "2025-12-31" });
    expect(s[9].params.breakdowns).toBe("age,gender");
  });
  it("nhóm Thương hiệu: không gọi nhóm QC / tuổi / vị trí", () => {
    const s = accountSpecs({ id: "1", group: "brand" }, "today", "today", null);
    expect(s.map((x) => !!x)).toEqual([true, true, true, true, true, true, false, true, false, false, false]);
  });
  it("light (cron): chỉ info + tổng + QC bị từ chối", () => {
    const s = accountSpecs(acc, "today", "today", null, true);
    expect(s.map((x) => !!x)).toEqual([true, true, false, false, false, true, false, false, false, false, false]);
  });
  it("ô không gọi: kỳ trước = null, còn lại = []", () => { expect(EMPTY_OF(6)).toBe(null); expect(EMPTY_OF(2)).toEqual([]); });
});

describe("shapeAccount — bộ số tài khoản", () => {
  const acc = { id: "123", name: "TK mẫu", brand: "Mẫu", group: "conv", services: true, cust: "c1" };
  const raw = [
    { currency: "VND", account_status: 1, amount_spent: "5000000", spend_cap: "0", balance: "200000", is_prepay_account: false, timezone_name: "Asia/Ho_Chi_Minh" },
    [row()],
    [{ date_start: "2026-01-01", ...row() }, { date_start: "2026-01-02", ...row({ spend: "0" }) }],
    [{ campaign_id: "k1", campaign_name: "Phun mày nam", ...row() }, { campaign_id: "k2", campaign_name: "Môi nữ", ...row({ spend: "300000" }) }],
    [{ ad_id: "a1", ad_name: "QC 1", campaign_name: "Phun mày nam", quality_ranking: "AVERAGE", ...row() }],
    [{ name: "QC lỗi", effective_status: "DISAPPROVED" }],
    [row({ spend: "50000" })],
    [{ id: "k1", effective_status: "ACTIVE", objective: "OUTCOME_ENGAGEMENT", daily_budget: "200000" }, { id: "k3", name: "Đang bật không tiêu", effective_status: "ACTIVE", daily_budget: "100000" }, { id: "k4", name: "Tắt", effective_status: "PAUSED" }],
    [{ adset_id: "s1", adset_name: "Nhóm 1", campaign_name: "Phun mày nam", ...row() }],
    [{ age: "25-34", gender: "female", ...row() }, { age: "35-44", gender: "male", ...row({ spend: "0" }) }],
    [{ publisher_platform: "facebook", platform_position: "feed", ...row() }],
  ];
  const a = shapeAccount(acc, raw);
  it("tổng, kỳ trước, theo ngày", () => {
    expect(a.totals.spend).toBe(100000); expect(a.prev.spend).toBe(50000); expect(a.daily.map((d) => d.date)).toEqual(["2026-01-01", "2026-01-02"]);
    expect(a.owed).toBe(200000); expect(a.currency).toBe("VND"); expect(a.cust).toBe("c1");
  });
  it("chiến dịch xếp theo chi tiêu, gắn ngân sách (VND không chia 100), thêm chiến dịch bật mà không tiêu", () => {
    expect(a.campaigns.map((c) => c.id)).toEqual(["k2", "k1", "k3"]);
    expect(a.campaigns[1].dailyBudget).toBe(200000);
    expect(a.campaigns[2].idle).toBe(true);
    expect(a.campaigns.some((c) => c.id === "k4")).toBe(false);
  });
  it("gom dịch vụ theo chi tiêu (chiến dịch không tiêu không tính)", () => expect(a.services.map((s) => s.name)).toEqual(["Xăm môi nữ", "Xăm mày nam"]));
  it("nhóm Chuyển đổi có nhóm QC / tuổi (bỏ dòng 0đ) / vị trí", () => {
    expect(a.adsets).toHaveLength(1); expect(a.byAgeGender).toHaveLength(1); expect(a.byPlacement[0].platform).toBe("facebook");
    expect(a.issues).toEqual([{ name: "QC lỗi", status: "DISAPPROVED" }]);
  });
  it("tiền USD: ngân sách chia 100", () => {
    const r = [...raw]; r[0] = { ...raw[0], currency: "USD" };
    expect(shapeAccount(acc, r).campaigns.find((c) => c.id === "k1").dailyBudget).toBe(2000);
  });
  it("light: không có nhóm QC / tuổi / vị trí", () => {
    const b = shapeAccount(acc, [raw[0], raw[1], [], [], [], [], null, [], [], [], []], { light: true });
    expect(b.adsets).toBeUndefined(); expect(b.prev).toBe(null); expect(b.campaigns).toEqual([]);
  });
});

describe("runSpecsWith — 11 lệnh / TK gom 1 lượt batch, kết quả giống gọi lẻ", () => {
  const specs = () => accountSpecs({ id: "5", group: "conv" }, "2026-01-01", "2026-01-07", { since: "2025-12-25", until: "2025-12-31" });
  it("1 lượt POST cho cả 11 lệnh; info là đối tượng, còn lại là danh sách", async () => {
    const { f, log } = fakeGraph({ item: (u) => ok(u.startsWith("act_5?") ? { currency: "VND" } : { data: [{ u }] }) });
    const v = await runSpecsWith(f, G, specs(), "TOKEN_GIA");
    expect(log.post).toBe(1);
    expect(log.get).toEqual([]);
    expect(v[0]).toEqual({ currency: "VND" });
    expect(v[1]).toHaveLength(1);
    expect(v).toHaveLength(11);
  });
  it("trang sau theo paging.next, tối đa max trang (theo ngày = 4)", async () => {
    const { f, log } = fakeGraph({
      item: (u, i) => ok(i === 2 ? { data: [1], paging: { next: G + "next?p=2" } } : u.startsWith("act_5?") ? {} : { data: [] }),
      get: (u) => ({ data: [Number(u.split("p=")[1])], paging: { next: G + "next?p=" + (Number(u.split("p=")[1]) + 1) } }),
    });
    const v = await runSpecsWith(f, G, specs(), "TOKEN_GIA");
    expect(v[2]).toEqual([1, 2, 3, 4]);
    expect(log.get).toHaveLength(3);
  });
  it("lệnh optional lỗi → [] ; lệnh bắt buộc lỗi → ném lỗi (cả TK báo lỗi)", async () => {
    const bad = { code: 400, body: JSON.stringify({ error: { message: "Lỗi quyền mẫu" } }) };
    const a = fakeGraph({ item: (u, i) => (i === 9 ? bad : ok(u.startsWith("act_5?") ? {} : { data: [] })) });
    const v = await runSpecsWith(a.f, G, specs(), "TOKEN_GIA");
    expect(v[9]).toEqual([]);
    const b = fakeGraph({ item: (u, i) => (i === 1 ? bad : ok({ data: [] })) });
    await expect(runSpecsWith(b.f, G, specs(), "TOKEN_GIA")).rejects.toThrow("Lỗi quyền mẫu");
  });
  it("lệnh quá thời gian (null) → gọi lẻ lại đúng lệnh đó", async () => {
    const { f, log } = fakeGraph({ item: (u, i) => (i === 3 ? null : ok(u.startsWith("act_5?") ? {} : { data: [] })), get: () => ({ data: ["lẻ"] }) });
    const v = await runSpecsWith(f, G, specs(), "TOKEN_GIA");
    expect(v[3]).toEqual(["lẻ"]);
    expect(log.get).toHaveLength(1);
    expect(log.get[0]).toContain("level=campaign");
  });
  it("token hỏng (Graph trả lỗi cả gói) → mọi lệnh cùng lỗi, KHÔNG gọi lẻ 11 lần", async () => {
    const { f, log } = fakeGraph({ batchTop: { error: { message: "Error validating access token", code: 190 } } });
    await expect(runSpecsWith(f, G, specs(), "TOKEN_GIA")).rejects.toThrow(/access token/);
    expect(log.get).toEqual([]);
  });
  it("lệnh không gọi (null) giữ giá trị rỗng như cũ", async () => {
    const { f } = fakeGraph({ item: () => ok({ data: [] }) });
    const v = await runSpecsWith(f, G, accountSpecs({ id: "5", group: "brand" }, "today", "today", null, true), "TOKEN_GIA");
    expect(v[2]).toEqual([]); expect(v[6]).toBe(null);
  });
});

describe("Graph batch", () => {
  it("batchBody: GET + query mã hoá", () => {
    const b = JSON.parse(batchBody([{ path: "act_1/insights", params: { level: "account", time_range: '{"since":"2026-01-01"}' } }]));
    expect(b).toEqual([{ method: "GET", relative_url: "act_1/insights?level=account&time_range=%7B%22since%22%3A%222026-01-01%22%7D" }]);
  });
  it("batchItem: ok / lỗi / quá thời gian", () => {
    expect(batchItem({ code: 200, body: '{"data":[]}' })).toEqual({ ok: true, data: { data: [] } });
    expect(batchItem({ code: 400, body: '{"error":{"message":"Lỗi mẫu"}}' })).toEqual({ ok: false, err: "Lỗi mẫu" });
    expect(batchItem(null).timeout).toBe(true);
  });
  it("chunk ≤ 50", () => expect(chunk(Array.from({ length: 120 }, (_, i) => i), 50).map((c) => c.length)).toEqual([50, 50, 20]));
});

describe("token 2 nơi", () => {
  it("isTokenMsg", () => {
    expect(isTokenMsg("Error validating access token: Session has expired on Tuesday")).toBe(true);
    expect(isTokenMsg("(#17) User request limit reached")).toBe(false);
  });
  it("03/12: tokenCovers — không kiểm được token cũ (lỗi mạng/giới hạn) → KHÔNG thay", () => {
    expect(tokenCovers({ valid: false, unknown: true, scopes: [] }, { valid: true, scopes: ["ads_read"] })).toBe(false);
    expect(tokenCovers({ valid: false, scopes: [] }, { valid: true, scopes: ["ads_read"] })).toBe(true);
    expect(tokenCovers({ valid: true, scopes: ["ads_read"] }, { valid: false, unknown: true })).toBe(false);
  });
  it("tokenCovers: token mới đủ quyền token cũ, hoặc token cũ đã hỏng", () => {
    expect(tokenCovers({ valid: true, scopes: ["ads_read", "pages_read_engagement"] }, { valid: true, scopes: ["ads_read"] })).toBe(false);
    expect(tokenCovers({ valid: true, scopes: ["ads_read"] }, { valid: true, scopes: ["ads_read", "pages_read_engagement"] })).toBe(true);
    expect(tokenCovers({ valid: false, scopes: [] }, { valid: true, scopes: ["ads_read"] })).toBe(true);
    expect(tokenCovers({ valid: false }, { valid: false })).toBe(false);
  });
  it("tail chỉ 6 ký tự cuối", () => { expect(tail("ABCDEFGHIJ")).toBe("…EFGHIJ"); expect(tail("")).toBe(""); });
});

describe("cảnh báo / phạm vi", () => {
  it("splitByType: tiền nhóm nào chia kết quả nhóm đó", () => {
    const today = [{ id: "1", objective: "OUTCOME_ENGAGEMENT", spend: 100, msgs: 2, leads: 0 }, { id: "2", objective: "OUTCOME_LEADS", spend: 50, msgs: 0, leads: 0 }];
    const s = splitByType(today, []);
    expect(s.today.msg).toEqual({ spend: 100, n: 2 });
    expect(s.today.lead).toEqual({ spend: 50, n: 0 });
  });
  it("inScopeAcc: gắn Dự án thắng tên", () => {
    const sc = { keys: ["quanmau"], refs: new Set(), custs: new Set(["c1"]) };
    expect(inScopeAcc(sc, { name: "Quán Mẫu", cust: "c2" })).toBe(false);
    expect(inScopeAcc(sc, { name: "Tên lạ", cust: "c1" })).toBe(true);
    expect(inScopeAcc(sc, { name: "TK Quán mẫu", id: "9" })).toBe(true);
    expect(inScopeAcc(null, { name: "x" })).toBe(true);
  });
  it("adsAccessOf: perms cũ có ads = edit (như bản trước) · chỉ chế độ đọc cho thành viên", () => {
    expect(adsAccessOf({ perms: ["ads"] })).toBe("edit");
    expect(adsAccessOf({ access: { ads: "view" }, perms: ["ads"] })).toBe("view");
    expect(adsAccessOf(null)).toBe("none");
    expect(READ_MODES).toEqual(["report", "alerts_list", "balance_list"]);
  });
});
