// 02/12 rà nút: các thao tác xoá / sửa phải GIỮ ĐƯỢC sau khi gộp đồng bộ
import { describe, it, expect } from "vitest";
import { mergeDay } from "../src/lib/healthStore.js";

describe("Sức khoẻ — xoá không hồi sinh khi gộp", () => {
  const remote = { meals: [{ id: "a", t: 1 }, { id: "b", t: 2 }], water: [{ t: 5, ml: 250 }, { t: 6, ml: 250 }], gym: { ex: [{ name: "Squat" }] } };
  it("bữa ăn đã xoá không quay lại", () => expect(mergeDay({ meals: [{ id: "b", t: 2 }], _rm: ["m:a"] }, remote).meals.map((m) => m.id)).toEqual(["b"]));
  it("ly nước đã bỏ không quay lại", () => expect(mergeDay({ water: [{ t: 5, ml: 250 }], _rm: ["w:6:250"] }, remote).water).toEqual([{ t: 5, ml: 250 }]));
  it("buổi tập đã xoá (null) không lấy lại bản máy khác", () => expect(mergeDay({ gym: null }, remote).gym).toBe(null));
  it("chưa có buổi tập → lấy bản máy khác", () => expect(mergeDay({ meals: [] }, remote).gym).toEqual(remote.gym));
  it("mục thêm mới 2 bên vẫn gộp đủ", () => expect(mergeDay({ meals: [{ id: "c", t: 3 }] }, remote).meals.map((m) => m.id)).toEqual(["a", "b", "c"]));
});
