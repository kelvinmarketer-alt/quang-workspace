// 25/12: tên tài khoản quảng cáo trong thông báo / tin Telegram (máy chủ) phải Y HỆT tên hiện trong app
import { describe, expect, it } from "vitest";
import { adsNames } from "../src/lib/adsNames.js";
import { displayNames } from "../supabase/functions/qws-meta-ads/logic.js";

const customers = [{ id: "c1", name: "VTY Logistics" }, { id: "c2", name: "Nông sản Tuấn Tú" }, { id: "c3", name: "Nhậu Phi Trường" }, { id: "c4", name: "Vua Đóng Gói" }, { id: "c5", name: "CTH Việt Nam" }];
const accounts = [
  { id: "g1", name: "Vạn Thiên Ý", cust: "c1" }, { id: "2", name: "NSTT · Sản phẩm", cust: "c2" }, { id: "3", name: "TKQC 1", cust: "c2" },
  { id: "g4", name: "Nhậu Phi Trường", cust: null }, { id: "g5", name: "Vua Đóng Gói · Google", cust: "c4" }, { id: "6", name: "CTH Viet Nam", cust: null },
  { id: "7", name: "Vua Đóng Gói", cust: "none" }, { id: "8", name: "Lạ", cust: "khach-da-xoa" }, { id: "9", name: "AB", cust: null },
];
describe("tên tài khoản quảng cáo trong thông báo", () => {
  it("ra đúng tên khách, nhiều tài khoản thì có phần riêng", () => {
    const m = displayNames(accounts, customers);
    expect(m).toMatchObject({ g1: "VTY Logistics", 2: "Nông sản Tuấn Tú · Sản phẩm", 3: "Nông sản Tuấn Tú · TKQC 1", g4: "Nhậu Phi Trường", g5: "Vua Đóng Gói", 6: "CTH Việt Nam", 7: "Vua Đóng Gói", 8: "Lạ", 9: "AB" });
  });
  it("giống hệt tên hiện trong app", () => expect(displayNames(accounts, customers)).toEqual(adsNames(accounts, customers)));
  it("không có danh sách khách → giữ tên gốc", () => expect(displayNames(accounts, [])).toEqual(Object.fromEntries(accounts.map((a) => [a.id, a.name]))));
});
