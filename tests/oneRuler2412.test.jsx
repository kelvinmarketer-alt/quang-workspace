// 24/12/2026: các chỗ "hai trang hai số" đã sửa — 1 thước chấm quảng cáo, kỳ 7/30 ngày, lịch Tài sản, lỗi hệ thống, chữ dính, cặp yếu.
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ WORKSPACE_TABLE: "w", supabase: { from: () => ({}), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} } }));
import { brandKpiMap, withBrandTargets } from "../src/lib/brandKpi.js";
import { periodRange } from "../src/pages/Web.jsx";
import { assetCalItems, withToday } from "../src/pages/Assets.jsx";
import { systemFault } from "../src/office/lib/healthText.js";
import { evalMetric } from "../src/office/lib/kpi.js";
import { tidyExcerpt } from "../src/lib/library.js";
import { weightTrend, weightSeries, dayKeyOf } from "../src/lib/health.js";
import { buildSites } from "../src/lib/webData.js";
import { diagnose } from "../src/lib/adsDiagnose.js";
import { reportPeriod, buildBrandRows } from "../src/lib/reports.js";

describe("chỉ tiêu quảng cáo của thương hiệu", () => {
  const B = [{ name: "VĐG", qws_customer_id: "c1" }, { name: "Lina", qws_customer_id: "c2" }], P = [{ id: 1, brand: "VĐG" }, { id: 2, brand: "Lina" }];
  it("chỉ lấy chỉ tiêu ĐÃ DUYỆT", () => {
    expect(brandKpiMap(B, P, [{ project_id: 1, metric: "ads.cpr", target: 96900, approved: true }, { project_id: 2, metric: "ads.cpr", target: 8000, approved: false }])).toEqual({ c1: 96900 });
  });
  it("KPI đặt riêng cho tài khoản được ưu tiên hơn chỉ tiêu thương hiệu", () => {
    const t = withBrandTargets({ a1: { cpr: 50000 } }, [{ id: "a1" }, { id: "a2" }, { id: "a3" }], { c1: 96900 }, (a) => (a.id === "a3" ? "khac" : "c1"));
    expect(t.a1).toEqual({ cpr: 50000 });
    expect(t.a2).toMatchObject({ cpr: 96900, fromBrand: true });
    expect(t.a3).toBeUndefined();
  });
});

describe("kỳ 7 / 30 ngày giống nhau ở mọi trang", () => {
  it("kết thúc hôm qua, đúng số ngày, trùng kỳ của Trung tâm báo cáo", () => {
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const y = new Date(); y.setDate(y.getDate() - 1);
    for (const [k, n] of [["7d", 7], ["30d", 30]]) {
      const r = periodRange(k);
      expect(r.until).toBe(iso(y));
      expect(Math.round((new Date(r.until) - new Date(r.since)) / 864e5) + 1).toBe(n);
    }
    const r30 = periodRange("30d"), rp = reportPeriod(30);
    expect([rp.since ?? rp.from, rp.until ?? rp.to]).toEqual([r30.since, r30.until]);
  });
});

describe("lịch Tài sản cộng lại bằng số ở đầu trang", () => {
  it("các ngày số quỹ sai không bị bỏ mất phần chênh thật", () => {
    const d = [["2026-12-10", 100e6], ["2026-12-11", 300e6], ["2026-12-12", 50e6], ["2026-12-14", 92e6], ["2026-12-15", 95e6]].map(([d, total]) => ({ d, total, invest: 0 }));
    const it2 = assetCalItems(d), sum = it2.filter((x) => !x.skip).reduce((s, x) => s + x.v, 0);
    expect(sum).toBe(-5e6);
    expect(it2.find((x) => x.src === "calc")).toMatchObject({ d: "2026-12-14", v: -8e6 });
  });
  it("hôm nay lấy số đang hiện, không lấy mốc lưu 30 phút trước", () => {
    const d = [["2026-11-28", 380140127, 48719762], ["2026-12-25", 333484040, 48885492]].map(([d, total, invest]) => ({ d, total, invest }));
    const sum = (x) => assetCalItems(x).reduce((s, y) => s + y.v, 0);
    expect(sum(withToday(d, { d: "2026-12-25", total: 333777344, invest: 49178796 }))).toBe(333777344 - 380140127);
    expect(sum(withToday(d, { d: "2026-12-26", total: 334000000, invest: 49401452 }))).toBe(334000000 - 380140127);
    expect(withToday(d, null)).toBe(d);
  });
});

describe("lỗi hệ thống nói đúng chỗ hỏng", () => {
  it("trang vẫn mở được mà bot hỏng → không báo 'không mở được'", () => {
    const f = systemFault({ name: "NSTT CRM", kind: "app", last_status: "Mở được (200) · bot: Báo cáo Telegram lần chạy 24/12 LỖI" });
    expect(f.state).toBe("bot"); expect(f.text).toMatch(/vẫn mở được/); expect(f.text).not.toMatch(/không mở được/);
    expect(systemFault({ name: "Web A", kind: "app", last_status: "HTTP 500" }).state).toBe("bad");
  });
});

describe("chỉ tiêu tiền ở Thương hiệu dùng đúng ngưỡng của trang Quảng cáo", () => {
  it("vượt 8% vẫn là sát mức, vượt 80% là cao hơn mức", () => {
    const txt = (v) => JSON.stringify(evalMetric({ metric: "ads.cpr", target: 100000 }, { fb_ads: [], gads: [{ cost: v, spend: v, conversions: 1 }] }, {}));
    expect(txt(108000)).toMatch(/Sát mức/);
    expect(txt(180000)).toMatch(/Cao hơn mức/);
  });
});

describe("Kho tài liệu: tách chữ dính của tài liệu cũ", () => {
  it("dính nhiều chỗ → tách; bài bình thường và tên riêng giữ nguyên", () => {
    expect(tidyExcerpt("Câu trả lờiSơ đồ tư duyÁp dụngĐọc có chọn lọc")).toBe("Câu trả lời · Sơ đồ tư duy · Áp dụng · Đọc có chọn lọc");
    expect(tidyExcerpt("Đăng TikTok, YouTube, GitHub, iPhone, WordPress mỗi ngày")).toBe("Đăng TikTok, YouTube, GitHub, iPhone, WordPress mỗi ngày");
    expect(tidyExcerpt("NguồnTỔNG HỢP TikTokBài mộtBài hai")).toBe("Nguồn · TỔNG HỢP TikTokBài một · Bài hai");
    expect(tidyExcerpt("Phim 3D, tivi 4K, 09/11/2026Con người")).toBe("Phim 3D, tivi 4K, 09/11/2026Con người");
    expect(tidyExcerpt("Câu trả lờiBản đồ10 ý chínhNhận thức")).toBe("Câu trả lời · Bản đồ · 10 ý chính · Nhận thức");
    expect(tidyExcerpt(null)).toBe("");
  });
});

describe("Sức khoẻ: 1 lần cân không thành xu hướng", () => {
  it("cân 1 lần → chưa kết luận; 2 lần cách 5 ngày → có", () => {
    const now = Date.now(), k = (n) => dayKeyOf(now - n * 864e5);
    expect(weightTrend(weightSeries({ [k(2)]: { weight: 80 } }, 14, now))).toBeNull();
    expect(weightTrend(weightSeries({ [k(6)]: { weight: 80 }, [k(1)]: { weight: 79 } }, 14, now))).not.toBeNull();
  });
});

describe("Website: 1 web chỉ 1 dòng", () => {
  const P = [{ kind: "gsc", prop_id: "https://cth.net.vn/", name: "cth.net.vn" }, { kind: "ga4", prop_id: "1", name: "CTH Việt Nam" }, { kind: "ga4", prop_id: "2", name: "NSTT - Cổng đối tác (doitac)" }];
  it("GA4 đặt theo tên thương hiệu ghép đúng web; không khớp thì để riêng; sếp chọn không ghép thì thôi", () => {
    const s = buildSites(P, null).sites;
    expect(s.length).toBe(2);
    expect(s.find((x) => x.domain === "cth.net.vn").ga).toBe("1");
    expect(buildSites(P, null, { gaOverride: { "cth.net.vn": "none" } }).sites.find((x) => x.domain === "cth.net.vn").ga).toBeNull();
  });
});

describe("Google đổi cách đếm chuyển đổi", () => {
  const acc = (cur, prev) => [{ id: "a", name: "PT", platform: "google", group: "conv", totals: { spend: cur * 11, results: 11, cpr: cur }, prev: { spend: prev * 200, results: 200, cpr: prev }, campaigns: [] }];
  const V = (c, p, targets = {}) => diagnose(acc(c, p), { since: "2026-11-24", until: "2026-12-23", targets }).accounts[0].verdict;
  it("lệch 100 lần → 'Cách đếm đổi', không kết tội đắt; lệch 2 lần vẫn báo đắt; có KPI thì chấm theo KPI", () => {
    expect(V(109000, 970).label).toBe("Cách đếm đổi");
    expect(V(109000, 50000).key).toBe("bad");
    expect(V(109000, 970, { a: { cpr: 50000 } }).key).toBe("bad");
  });
});

describe("Báo cáo: % cạnh 'tiếp cận' là của tiếp cận", () => {
  it("tin nhắn giảm 82%, tiếp cận giảm 90% → ô Fanpage chỉ nói 90%", () => {
    const [r] = buildBrandRows({ customers: [{ id: "c1", name: "CTH" }], data: { at: 1, pages: [{ id: "p1", name: "CTH", messages: 18, prevMessages: 100, reach: 1000, prevReach: 10000, verdict: "down" }], ads: [], web: [] }, links: { page: { p1: "c1" } } });
    expect(Math.round(r.cells.fp.d)).toBe(-90);
    if (r.cells.fp.t === "b") expect(r.cells.fp.why).toBe("tiếp cận giảm 90%");
  });
});
