// 25/12: bot chỉ báo "giá tăng" khi đủ số · ô Giá / kết quả không so tài khoản đổi cách đếm
import { describe, expect, it } from "vitest";
import { costVerdict, FEW_FULL, googleSilent } from "../supabase/functions/qws-meta-ads/alerts.js";
import { prevCost } from "../src/lib/adsDiagnose.js";

const week = { spend: 18646 * 100, n: 100 }; // TB 18.646đ
describe("giá tăng: đủ số mới báo", () => {
  it("2 tin nhắn, giá +44% (tin 11:00 ngày 25/12) → không báo", () => expect(costVerdict({ spend: 53558, n: 2 }, week)).toBe(null));
  it("đủ 5 kết quả mà vẫn đắt → báo; đắt dưới 30% → không", () => {
    expect(costVerdict({ spend: 134000, n: 5 }, week)).toBe("up");
    expect(costVerdict({ spend: 110000, n: 5 }, week)).toBe(null);
  });
  it("tiêu gấp 5 lần giá thường ngày mà mới 1 kết quả → báo ngay", () => expect(costVerdict({ spend: 100000, n: 1 }, week)).toBe("up"));
  it("tiêu nhiều mà chưa có kết quả nào → vẫn báo như trước", () => {
    expect(costVerdict({ spend: 100000, n: 0 }, week)).toBe("zero");
    expect(costVerdict({ spend: 90000, n: 0 }, week)).toBe(null);
  });
  it("ngày đã trọn: 1 SĐT giá gấp 3 lần → báo; nền dưới 3 kết quả → không so", () => {
    expect(costVerdict({ spend: 363307, n: 1 }, { spend: 116046 * 10, n: 10 }, FEW_FULL)).toBe("up");
    expect(costVerdict({ spend: 363307, n: 1 }, { spend: 200000, n: 2 }, FEW_FULL)).toBe(null);
  });
  it("Google trong ngày: 0 chuyển đổi chỉ báo khi đã chi 5 lần giá thường ngày", () => {
    const b = { spend: 122320 * 50, n: 50 };
    expect(googleSilent({ spend: 157916, results: 0 }, b)).toBe(false);
    expect(googleSilent({ spend: 620000, results: 0 }, b)).toBe(true);
    expect(googleSilent({ spend: 620000, results: 1 }, b)).toBe(false);
    expect(googleSilent({ spend: 120000, results: 0 }, { spend: 0, n: 0 })).toBe(true); // tài khoản mới, chưa có nền
  });
});

describe("kỳ trước của ô Giá / kết quả", () => {
  const acc = (name, platform, s1, n1, s0, n0, x) => ({ name, platform, totals: { spend: s1, results: n1, cpr: s1 / n1 }, prev: { spend: s0, results: n0, cpr: s0 / n0 }, ...x });
  const npt = acc("Nhậu Phi Trường", "google", 1197446, 11, 2117145, 2219), vdg = acc("Vua Đóng Gói", "google", 32819728, 311, 35782172, 284);
  it("bỏ tài khoản đổi cách đếm và nêu tên", () => {
    const r = prevCost([npt, vdg]);
    expect(Math.round(r.cpr)).toBe(125994);
    expect(r.skip).toEqual(["Nhậu Phi Trường"]);
  });
  it("không ai đổi → cộng đủ; ngoại tệ, lỗi, thiếu kỳ trước → bỏ", () => {
    expect(prevCost([vdg, acc("USD", "meta", 5, 1, 5, 1, { currency: "USD" }), { name: "x", error: "e" }, { name: "y" }])).toEqual({ cpr: 35782172 / 284, skip: [] });
    expect(prevCost([npt]).cpr).toBe(null);
  });
});
