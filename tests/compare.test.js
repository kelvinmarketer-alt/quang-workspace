import { describe, it, expect } from "vitest";
import { alignTo, mergeBars } from "../src/lib/compare.js";

const main = [100, 200, 300, 400].map((time) => ({ time }));
describe("so sánh mã", () => {
  it("chỉ lấy đúng mốc giờ của biểu đồ chính, thiếu thì giữ giá gần nhất", () => {
    const other = [{ time: 100, close: 1 }, { time: 200, close: 2 }, { time: 250, close: 2.5 }, { time: 400, close: 4 }];
    expect(alignTo(main, other)).toEqual([{ time: 100, value: 1 }, { time: 200, value: 2.5 }, { time: 300, value: 2.5 }, { time: 400, value: 4 }]);
  });
  it("mã mới hơn biểu đồ chính: đoạn đầu để trống", () => {
    expect(alignTo(main, [{ time: 300, close: 3 }])).toEqual([{ time: 100 }, { time: 200 }, { time: 300, value: 3 }, { time: 400, value: 3 }]);
  });
  it("làm mới không cắt mất lịch sử đã tải", () => {
    const prev = [{ time: 1, close: 1 }, { time: 2, close: 2 }, { time: 3, close: 3 }];
    expect(mergeBars(prev, [{ time: 3, close: 30 }, { time: 4, close: 4 }]).map((b) => b.close)).toEqual([1, 2, 30, 4]);
  });
});
