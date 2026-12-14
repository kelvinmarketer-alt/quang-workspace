// 14/12: Chi theo loại = biểu đồ tròn theo %, rê vào miếng/dòng thì hiện số tiền
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import DonutChart, { pctText } from "../src/components/funds/DonutChart.jsx";
import { isStat, toBankTxRow, isManualTx, isZaloTx } from "../src/lib/bank.js";

describe("DonutChart", () => {
  const items = [["Ăn uống", 600000], ["Đi lại", 300000], ["Chưa xếp loại", 100000, true]];
  it("hiện % từng phần và tổng; rê vào dòng → giữa vòng hiện tên + số tiền + %", () => {
    const { container } = render(<DonutChart items={items} />);
    expect(screen.getByText("Tổng chi")).toBeTruthy();
    expect(screen.getAllByText("60%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("10%").length).toBeGreaterThan(0);
    expect(container.querySelectorAll("svg circle").length).toBe(4); // nền + 3 miếng
    fireEvent.mouseEnter(screen.getByRole("button", { name: /Đi lại/ }));
    expect(screen.queryByText("Tổng chi")).toBeNull();
    expect(container.textContent).toMatch(/Đi lại[\s\S]*300\.000/);
    fireEvent.mouseLeave(screen.getByRole("button", { name: /Đi lại/ }));
    expect(screen.getByText("Tổng chi")).toBeTruthy();
  });
  it("rỗng → báo chưa có khoản nào", () => {
    render(<DonutChart items={[]} />);
    expect(screen.getByText(/Chưa có khoản nào/)).toBeTruthy();
  });
  it("% làm tròn: dưới 10% giữ 1 số lẻ", () => {
    expect(pctText(50, 1000)).toBe("5%");
    expect(pctText(55, 1000)).toBe("5,5%");
    expect(pctText(1, 0)).toBe("0%");
  });
});

describe("Khoản chi ghi tay để thống kê (tk:)", () => {
  it("mã tk:, tính là khoản sếp thêm, không phải tin Zalo, không đổi số dư", () => {
    const r = toBankTxRow({ type: "out", amount: 500000, date: "2026-12-10", note: "ChatGPT", cat: "AI", tail: "8888", bank: "TPB", stat: true });
    expect(r.msg_id.startsWith("tk:")).toBe(true);
    expect(r.amount).toBe(-500000);
    expect(r.cat).toBe("AI");
    expect(isStat(r) && isManualTx(r) && !isZaloTx(r)).toBe(true);
  });
});
