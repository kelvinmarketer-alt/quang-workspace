// @vitest-environment jsdom
// 22/12: số trong ô ngày của lịch phải đủ ngắn để không bị cắt trên điện thoại (ô ~44px)
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, cleanup, fireEvent } from "@testing-library/react";
import PnlCalendar from "../src/components/PnlCalendar.jsx";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("PnlCalendar — số trong ô ngày", () => {
  it("làm tròn gọn theo triệu, bấm vào ngày vẫn thấy số đầy đủ", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T05:00:00Z"));
    const items = [
      ["2026-12-01", 12_640_000], ["2026-12-02", -19_970_000], ["2026-12-03", 2_670_000],
      ["2026-12-04", -3_000_000], ["2026-12-05", 984_000], ["2026-12-06", 999_800],
    ].map(([d, v]) => ({ d, v, src: "a" }));
    const { container, getByText } = render(<PnlCalendar items={items} base="VND" />);
    const cells = [...container.querySelectorAll("button > span:nth-child(2)")].map((e) => e.textContent);
    expect(cells).toEqual(["+13tr", "-20tr", "+2,7tr", "-3tr", "+984K", "+1tr"]);
    fireEvent.click(getByText("+13tr").closest("button"));
    expect(container.textContent).toContain("+12.640.000 đ");
  });

  it("khoản ghi nhầm (skip): không cộng vào tổng, ngày có chấm vàng, bấm vào vẫn thấy số app đã ghi", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-20T05:00:00Z"));
    const items = [
      { d: "2026-12-11", v: -312_000_000, src: "a", skip: true, label: "Ghi nhầm" },
      { d: "2026-12-11", v: -480_000, src: "a" },
      { d: "2026-12-14", v: 274_000_000, src: "a", skip: true, label: "Ghi nhầm" },
    ];
    const { container, getByText, getAllByLabelText } = render(<PnlCalendar items={items} base="VND" />);
    expect(getAllByLabelText("Số ghi nhầm, không tính")).toHaveLength(2);
    expect(container.textContent).toContain("Cả tháng -480.000 đ");
    expect(container.textContent).not.toContain("+274tr");
    fireEvent.click(getByText("14").closest("button"));
    expect(container.textContent).toContain("Không tính · app ghi +274.000.000 đ");
  });
});
