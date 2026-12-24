import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, fireEvent } from "@testing-library/react";
import { capitalInfo } from "../src/lib/coinShared.js";
import { adsNames, rawToName, renameAlert, withAdsNames } from "../src/lib/adsNames.js";
import { bankTail, tailLabel } from "../src/lib/bank.js";
import { gioNgay } from "../src/lib/format.js";
import { RangePicker, makePeriod } from "../src/pages/Web.jsx";

afterEach(cleanup);
describe("25/12: sửa 3 nhóm", () => {
  it("vốn Coin trừ tiền đã rút ra ví ngoài, chỉ tính từ ngày đã chọn", () => {
    const bn = { extra: { deposits: { items: [] }, withdrawals: { items: [{ asset: "USDT", amount: 3.09, fee: 0.01, time: 50 }, { asset: "USDT", amount: 900, time: 5 }] }, cardBuys: { items: [] } } };
    const c = capitalInfo(bn, { depVnd: 26000000, vnd: 26000, fromTs: 10, px: () => null });
    expect(c.inUsd).toBeCloseTo(996.9, 5);
    expect(c.onchain).toBeCloseTo(-3.1, 5);
    expect(capitalInfo(null, { depVnd: 26000, vnd: 26000, px: () => null }).inUsd).toBe(1);
  });
  const cs = [{ id: "v", name: "VTY Logistics" }, { id: "n", name: "Nông sản Tuấn Tú" }];
  const accs = [{ id: "g1", name: "Vạn Thiên Ý", cust: "v" }, { id: "m1", name: "NSTT · Sản phẩm", cust: "n" }, { id: "m2", name: "NSTT · Tuyển dụng", cust: "n" }, { id: "m3", name: "Lạ", cust: null }, { id: "m4", name: "VTY Logistics cũ", cust: "none" }];
  it("tài khoản quảng cáo mang tên khách; khách nhiều tài khoản vẫn phân biệt được", () => {
    expect(adsNames(accs, cs)).toEqual({ g1: "VTY Logistics", m1: "Nông sản Tuấn Tú · Sản phẩm", m2: "Nông sản Tuấn Tú · Tuyển dụng", m3: "Lạ", m4: "VTY Logistics cũ" });
    expect(adsNames(accs, undefined).g1).toBe("Vạn Thiên Ý");
  });
  it("cảnh báo đổi theo tên hiện, phần còn lại giữ nguyên", () => {
    const m = rawToName(withAdsNames({ accounts: accs }, cs).accounts);
    expect(renameAlert("💰 Vạn Thiên Ý: còn 3đ — cần nạp", m)).toBe("💰 VTY Logistics: còn 3đ — cần nạp");
    expect(renameAlert("🚫 Lạ: 2 lỗi", m)).toBe("🚫 Lạ: 2 lỗi");
    expect(renameAlert("không có dấu", m)).toBe("không có dấu");
  });
  it("mã quỹ nội bộ không hiện thành đuôi tài khoản; giờ ngày kiểu 24/12", () => {
    expect(bankTail({ bank: "VIETTIN BANK", tail: "nh1" })).toBe("VIETTIN BANK");
    expect(bankTail({ bank: "TPB", tail: "1234" })).toBe("TPBank ••1234");
    expect(tailLabel({ bank: "SAVE", tail: "tk1" })).toBe("Tiết kiệm");
    expect(gioNgay("2026-12-24T04:30:00Z")).toBe("11:30 24/12");
    expect(gioNgay(null)).toBe("—");
  });
  it("điện thoại: ô chọn khoảng ngày đổi kỳ, Tuỳ chọn mở 2 ô ngày", () => {
    let v = makePeriod("7d");
    const view = render(<RangePicker value={v} onChange={(x) => { v = x; }} />);
    const sel = screen.getByLabelText("Khoảng ngày");
    fireEvent.change(sel, { target: { value: "month" } });
    expect(v.key).toBe("month");
    view.rerender(<RangePicker value={v} onChange={(x) => { v = x; }} />);
    fireEvent.change(sel, { target: { value: "custom" } });
    expect(sel.value).toBe("custom");
    expect(screen.getByRole("button", { name: "Xem" })).toBeTruthy();
  });
});
