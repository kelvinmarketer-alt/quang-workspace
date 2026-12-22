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
});
