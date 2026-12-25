// 25/12: 3 lỗi lần chấm điểm — ô Fanpage báo giảm khi đang tăng, nút trong thẻ bị che trên điện thoại, cảnh báo đã hết không có nhãn.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
vi.mock("../src/lib/supabase.js", () => ({ WORKSPACE_TABLE: "w", supabase: { from: () => ({}), channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} } }));
import { buildBrandRows } from "../src/lib/reports.js";
import { alertText, endedNote, isStopped } from "../src/lib/adsAlerts.js";

const page = (id, reach, prevReach, verdict, more = {}) => ({ id, name: id, reach, prevReach, messages: 1, verdict, ...more });
const fp = (pages) => buildBrandRows({ customers: [{ id: "c", name: "NSTT" }], data: { at: 1, ads: [], web: [], pages }, links: { page: Object.fromEntries(pages.map((p) => [p.id, "c"])) } })[0].cells.fp;
const web = (list) => buildBrandRows({ customers: [{ id: "c", name: "NSTT" }], data: { at: 1, ads: [], pages: [], web: list }, links: { web: Object.fromEntries(list.map((s) => [s.domain, "c"])) } })[0].cells.web;

describe("ô Fanpage / Website chấm theo tổng của thương hiệu", () => {
  it("page phụ gần như không chạy bị tụt, tổng tăng 31% → xanh, không có chữ giảm", () => {
    const c = fp([page("chinh", 193000, 147000, "up"), page("phu", 1, 40, "down")]);
    expect(c.t).toBe("g"); expect(c.why).toBeUndefined(); expect(Math.round(c.d)).toBe(31);
  });
  it("page lớn (≥ 20%) đi xuống mà tổng vẫn tăng → vàng", () => expect(fp([page("a", 200, 100, "up"), page("b", 40, 60, "down")]).t).toBe("w"));
  it("tổng giảm thật → đỏ, ghi đúng số", () => { const c = fp([page("a", 10, 100, "down")]); expect(c.t).toBe("b"); expect(c.why).toBe("tiếp cận giảm 90%"); });
  it("tiếp cận tăng nhưng tương tác giảm mạnh → đỏ vì tương tác, không đổ cho tiếp cận", () => { const c = fp([page("a", 110, 100, "down", { engagement: 50, prevEngagement: 100 })]); expect(c.t).toBe("b"); expect(c.why).toBe("tương tác giảm 50%"); });
  it("lỗi số / không hoạt động → không chấm", () => expect(fp([page("a", null, null, "na"), page("b", 0, 0, "off")]).t).toBe("n"));
  it("web: web phụ tụt không kéo đỏ; chuyển đổi giảm thì nói chuyển đổi; chỉ có GA thì nói người xem", () => {
    const s = (domain, clicks, prevClicks, verdict, m = {}) => ({ domain, clicks, prevClicks, users: null, prevUsers: null, conv: null, prevConv: null, verdict, ...m });
    expect(web([s("a.vn", 1000, 900, "flat"), s("b.vn", 1, 9, "down")]).t).toBe("g");
    expect(web([s("a.vn", 70, 100, "down")]).why).toBe("click Google giảm 30%");
    expect(web([s("a.vn", 100, 100, "down", { conv: 5, prevConv: 10 })]).why).toBe("chuyển đổi giảm 50%");
    expect(web([s("a.vn", null, null, "down", { users: 50, prevUsers: 100 })]).why).toBe("người xem giảm 50%");
  });
});

describe("nhãn cảnh báo cũ", () => {
  const x = (key, active) => ({ key, active, text: "", sent_at: "2026-12-25T03:00:00Z" });
  it("đang còn không nhãn; hết hẳn 'Đã qua'; lỗi còn ở dòng mới 'Lần trước'; chưa rõ 'Tin cũ'", () => {
    const now = Date.parse("2026-12-25T05:00:00Z"), live = x("2026-12-25|g1|balance0", true), old = x("2026-12-24|g1|balance", false), gone = x("2026-12-24|2|cpr", false), unk = x("2026-12-24|3|cpr", undefined);
    const L = [live, old, gone, unk];
    expect(L.map((y) => endedNote(y, L, now))).toEqual([null, "Lần trước", "Đã qua", "Tin cũ"]);
    expect(L.map((y) => isStopped(y, now))).toEqual([true, false, false, false]);
  });
});

describe("chữ cảnh báo trong app", () => {
  it("bỏ biểu tượng đầu dòng; tin đã qua bỏ lời nhắc nạp tiền", () => {
    const t = "💰 XKLĐ VHC: còn 358.421đ — cần nạp tiền", up = "📈 A — B: chi phí / tin nhắn 31.486đ · 4 tin nhắn";
    expect(alertText(t, null)).toBe("XKLĐ VHC: còn 358.421đ — cần nạp tiền");
    expect(alertText(t, "Đã qua")).toBe("XKLĐ VHC: còn 358.421đ");
    expect(alertText(up, "Đã qua")).toBe("A — B: chi phí / tin nhắn 31.486đ · 4 tin nhắn");
  });
});

it("vùng bấm mở rộng không phủ lên nút nằm trong thẻ", () => {
  const css = readFileSync("src/index.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = css.split("\n").find((l) => l.includes("::after") && l.includes("inset: -6px"));
  expect(rule).toContain("button, a[href]");
  expect(rule).not.toMatch(/[ (,]\[role="button"\]/);
});
