// 25/12: chỉ báo lỗi mới / nặng hơn, lỗi cũ nhắc mỗi tuần · hết tiền quảng cáo luôn đứng đầu · đếm sự kiện từ đầu ngày
import { describe, expect, it } from "vitest";
import { alertActive, alertRows, alertSeen, decideAlerts, holdTopup, seedState, topupPending } from "../supabase/functions/qws-meta-ads/alerts.js";
import { alertAt, moneyAlerts, moneyNote, sortAlerts, topPerAccount } from "../src/lib/adsAlerts.js";
import { generateCalendarEvents, upcomingEvents } from "../src/lib/events.js";
import { FEATURE_TOGGLES } from "../src/lib/features.js";

const H = 3600000, D = 24 * H, T0 = Date.parse("2026-12-25T07:00:00+07:00");
const day = (t) => new Date(t + 7 * H).toISOString().slice(0, 10);
const f = (t, acc, type, text) => ({ key: `${day(t)}|${acc}|${type}`, text });
const issues = (t, n = 2) => f(t, "1", "issues", `🚫 A: ${n} quảng cáo bị từ chối/có vấn đề`);
// soát mỗi 15 phút, 7:00–22:45, trong nhiều ngày → số lần báo
function run(days, foundAt, st = null) {
  const sent = [];
  for (let d = 0; d < days; d++) for (let q = 0; q < 64; q++) {
    const t = T0 + d * D + q * 15 * 60000, r = decideAlerts(foundAt(t, d, q), st, t);
    st = r.state; r.push.forEach((p) => sent.push({ d, q, text: p.text }));
  }
  return { sent, st };
}

describe("khi nào thì báo", () => {
  it("lỗi y nguyên 14 ngày → báo 2 lần (trước 14 lần), lần sau ghi rõ vẫn chưa xử lý", () => {
    const { sent } = run(14, (t) => [issues(t)]);
    expect(sent.map((x) => x.d)).toEqual([0, 7]);
    expect(sent[1].text).toMatch(/vẫn chưa xử lý$/);
  });
  it("nặng hơn thì báo ngay: 2 → 3 quảng cáo bị từ chối", () => {
    expect(run(3, (t, d) => [issues(t, d < 2 ? 2 : 3)]).sent.map((x) => x.d)).toEqual([0, 2]);
  });
  it("sắp hết tiền → hết tiền: báo ngay; nạp rồi 1 ngày sau lại hết: báo lại", () => {
    const at = (t, d, q) => (d === 0 ? [f(t, "g1", "balance", "💰 A: còn 41.000đ")] : d === 1 ? (q < 8 ? [f(t, "g1", "balance0", "🛑 A: HẾT tiền")] : []) : d === 2 && q > 30 ? [f(t, "g1", "balance0", "🛑 A: HẾT tiền")] : []);
    expect(run(3, at).sent.map((x) => [x.d, x.q])).toEqual([[0, 0], [1, 0], [2, 31]]);
  });
  it("số dư nhảy qua lại quanh mốc trong ngày → không báo liên tục", () => {
    const { sent } = run(1, (t, d, q) => [q % 2 ? f(t, "g1", "balance", "💰 A: còn 5đ") : f(t, "g1", "balance0", "🛑 A: HẾT tiền")]);
    expect(sent).toHaveLength(1);
  });
  it("giá lên xuống trong ngày → 1 lần, cao vọt thêm mới báo tiếp", () => {
    const p = [150, 40, 160, 90, 320, 200];
    expect(run(1, (t, d, q) => [f(t, "1", "cpr_msg", `📈 A: chi phí / tin nhắn hôm nay 9đ (+${p[q % 6]}% so với TB 7 ngày 1đ)`)]).sent.map((x) => x.q)).toEqual([0, 4]);
  });
  it("lần chạy đầu dựng sổ từ tin đã gửi → không bắn lại lỗi cũ, vẫn báo khi nặng hơn", () => {
    const now = T0 + 14 * H, rows = [{ ...issues(T0), sent_at: new Date(T0).toISOString() }, { ...f(T0, "g2", "balance", "💰 B: còn 41đ"), sent_at: new Date(T0).toISOString() }];
    const r = decideAlerts([issues(now), f(now, "g2", "balance0", "🛑 B: HẾT tiền")], seedState(rows, now), now);
    expect(r.push.map((x) => x.text)).toEqual(["🛑 B: HẾT tiền"]);
  });
  it("tin gấp nhất đứng đầu (thông báo đẩy chỉ hiện 4 dòng)", () => {
    const r = decideAlerts([f(T0, "1", "cpr_msg", "📈"), issues(T0), f(T0, "g9", "balance0", "🛑")], null, T0);
    expect(r.push.map((x) => x.key.split("|")[2])).toEqual(["balance0", "issues", "cpr_msg"]);
  });
  it("nạp tiền xong → lần soát sau dòng hết tiền không còn đúng", () => {
    const x = f(T0, "g1", "balance0", "🛑 A: HẾT tiền"), a = decideAlerts([x], null, T0).state;
    expect(alertActive(x.key, a)).toBe(true);
    expect(alertActive(x.key, decideAlerts([], a, T0 + 2 * H).state)).toBe(false);
    expect(alertActive(x.key, null)).toBe(null);
  });
});

describe("vừa nạp Google mà số dư chưa về", () => {
  const iso = (t) => new Date(t).toISOString(), now = T0 + 2 * H;
  const found = [f(now, "g1", "balance0", "🛑 A: HẾT tiền"), f(now, "g2", "budget10", "💰 B"), f(now, "1", "issues", "🚫 C"), f(now, "g1", "cpr", "📈 A")];
  const sync = { g1: iso(now - 40 * 60000), g2: iso(now - 5 * 60000) }, top = { at: iso(now - 20 * 60000), amount: 2000000 };
  it("chỉ hoãn tin hết tiền của tài khoản có số cũ hơn lần nạp", () => {
    expect(holdTopup(found, sync, top, now).map((x) => x.key.split("|").slice(1).join("|"))).toEqual(["g2|budget10", "1|issues", "g1|cpr"]);
    expect(holdTopup(found, sync, null, now)).toHaveLength(4);
  });
  it("số mới về mà vẫn hết, hoặc chờ quá 3 giờ → báo", () => {
    expect(topupPending(iso(now - 10 * 60000), top, now)).toBe(false);
    expect(topupPending(sync.g1, top, now + 4 * H)).toBe(false);
  });
  it("trang chủ ghi giờ của số, có lần nạp thì nói đang chờ", () => {
    const x = { ...found[0], sent_at: iso(now), active: true, syncAt: "2026-12-25T02:16:00Z", topup: null };
    expect(moneyNote(moneyAlerts([x], undefined, now))).toBe("Số lúc 09:16");
    const y = moneyAlerts([{ ...x, topup: { at: "2026-12-25T02:21:00Z", amount: 2000000 } }], undefined, now);
    expect(moneyNote(y).replace(/\u00a0/g, " ")).toMatch(/^Thẻ vừa trả Google 2 tr lúc 09:21, chờ số mới$/);
  });
});

describe("trong app", () => {
  const now = T0 + 3 * H, sent_at = new Date(T0).toISOString();
  const list = [
    { ...f(T0, "1", "cpr_sdt", "📈 NSTT: chi phí"), sent_at }, { ...f(T0, "g1", "budget10", "💰 VTY Logistics: còn 2 tr"), sent_at },
    { ...f(T0, "2", "issues", "🚫 TKQC 1: 2 quảng cáo"), sent_at }, { ...f(T0, "g3", "balance", "💰 Nhậu Phi Trường: còn 41.000đ — sắp hết tiền"), sent_at },
    { ...f(T0, "g2", "balance0", "🛑 Vua Đóng Gói: HẾT tiền quảng cáo"), sent_at }, { ...f(T0 - D, "g2", "cpr", "📈 Vua Đóng Gói: chi phí"), sent_at: new Date(T0 - D).toISOString() },
  ];
  it("hết tiền trên cùng, mỗi tài khoản 1 dòng nặng nhất", () => {
    expect(sortAlerts(list, now).map((x) => x.key.split("|")[2])).toEqual(["balance0", "balance", "issues", "budget10", "cpr_sdt", "cpr"]);
    expect(topPerAccount(list, now)).toHaveLength(5);
  });
  it("dòng đầu trang chủ: hết + sắp hết, bỏ tài khoản đã nạp", () => {
    expect(moneyAlerts(list, undefined, now)).toMatchObject({ out: ["Vua Đóng Gói"], soon: ["Nhậu Phi Trường"] });
    expect(moneyAlerts(list.map((x) => ({ ...x, active: false })), undefined, now)).toBe(null);
    expect(moneyAlerts(list, undefined, now + D)).toBe(null); // máy chủ bản cũ: dòng hôm qua không coi là đang hết
  });
  it("sự kiện của hôm nay vẫn được đếm khi mở app giữa ngày", () => {
    const at = new Date("2026-12-25T09:30:00"), to = new Date(at.getTime() + 7 * D);
    const a = generateCalendarEvents(at, to, []);
    expect(a.some((e) => e.date === "2026-12-25")).toBe(true);
    expect(a.length).toBe(upcomingEvents([], at, 7).filter((e) => !e.done && e.daysUntil >= 0 && e.daysUntil <= 7).length);
  });
  it("Kho tài liệu + Ăn gì tắt được khỏi menu", () => expect(FEATURE_TOGGLES.map((x) => x.key)).toEqual(expect.arrayContaining(["/kho-tai-lieu", "/an-gi"])));
});

describe("số trong cảnh báo theo lần soát gần nhất (25/12 chiều)", () => {
  const key = "2026-12-25|g1|budget10";
  it("số đổi → ghi lại câu mới nhưng không tính là cảnh báo mới; không đổi → không ghi", () => {
    const saved = [{ key, text: "💰 VTY: còn 2.249.830đ" }];
    expect(alertRows([{ key, text: "💰 VTY: còn 3.542.592đ" }], saved)).toEqual({ rows: [{ key, text: "💰 VTY: còn 3.542.592đ", account_id: "g1" }], fresh: [] });
    expect(alertRows(saved, saved)).toEqual({ rows: [], fresh: [] });
    expect(alertRows([{ key: "2026-12-25|2|cap", text: "a" }], saved).fresh).toEqual(["2026-12-25|2|cap"]);
  });
  it("giờ hiện = giờ của số; đã hết thì giữ lúc báo", () => {
    const now = Date.parse("2026-12-25T07:20:00Z"), seen = now - 300000;
    const st = { at: now, items: { "g1|money": { type: "budget10", lv: 1, plv: 1, at: now, seen } } };
    expect(alertSeen(key, st)).toBe(new Date(seen).toISOString());
    expect(alertSeen("2026-12-24|g1|budget10", st)).toBe(null);
    const x = { key, sent_at: "2026-12-25T00:00:00Z", active: true, seenAt: "2026-12-25T07:15:00Z" };
    expect(alertAt(x, now)).toBe(x.seenAt);
    expect(alertAt({ ...x, syncAt: "2026-12-25T07:16:00Z" }, now)).toBe("2026-12-25T07:16:00Z");
    expect(alertAt({ ...x, active: false, seenAt: null, syncAt: "2026-12-25T07:16:00Z" }, now)).toBe(x.sent_at);
  });
});
