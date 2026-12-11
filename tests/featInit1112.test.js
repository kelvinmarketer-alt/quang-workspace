// 11/12: sếp bảo bỏ tab Thụ động + ẩn Văn phòng AI — chạy 1 lần, sếp bật lại thì không bị tắt lại
import { describe, it, expect, vi } from "vitest";
vi.mock("../src/lib/supabase.js", () => ({ supabase: { auth: { onAuthStateChange: () => {}, getSession: async () => ({ data: {} }) }, from: () => ({}) }, WORKSPACE_TABLE: "x", cloudEnabled: false }));
import { migrate } from "../src/lib/store.jsx";

describe("ẩn Thụ động + Văn phòng AI", () => {
  it("lần đầu: thêm vào featOff, giữ công tắc cũ", () => {
    const m = migrate({ settings: { featOff: ["/fanpage"] } });
    expect(m.settings.featOff.sort()).toEqual(["/fanpage", "/van-phong/", "passive"].sort());
    expect(m.settings.featInit1112).toBe(true);
  });
  it("đã chạy rồi, sếp bật lại Văn phòng AI → không tắt lại", () => {
    const m = migrate({ settings: { featOff: ["passive"], featInit1112: true } });
    expect(m.settings.featOff).toEqual(["passive"]);
  });
});
