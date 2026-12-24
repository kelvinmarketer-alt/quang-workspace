// 25/12: bảng Báo cáo trên điện thoại — kênh có vấn đề bày đủ, kênh ổn gom 1 dòng
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { makeData } from "./fixture.js";

const DATA = makeData();
vi.mock("../src/lib/store.jsx", () => ({ useData: () => DATA, DataProvider: ({ children }) => children }));
vi.mock("../src/lib/reports.js", async (orig) => {
  const m = await orig();
  const data = { at: 1, errors: [], ads: [], pages: [], web: [{ domain: "thuonghieua.vn", clicks: 30, prevClicks: 60, impressions: 900, prevImpressions: 800, position: 8, users: 50, conv: 2, daily: [], verdict: "down", hasGsc: true, hasGa: true }] };
  return { ...m, useReportData: () => ({ data, loading: false, period: m.reportPeriod(30), reload() {} }) };
});
afterEach(cleanup);

describe("Báo cáo điện thoại", () => {
  it("website tụt → bày đủ + lý do; SEO ổn → nằm ở dòng gom", async () => {
    const C = (await import("../src/pages/Reports.jsx")).default;
    let r;
    await act(async () => { r = render(<MemoryRouter initialEntries={["/bao-cao"]}><C /></MemoryRouter>); });
    const row = [...r.container.querySelectorAll("button")].find((b) => /click Google giảm 50%/.test(b.textContent));
    expect(row).toBeTruthy();
    const last = row.lastElementChild;
    expect(last.textContent).toBe("SEO VT 8");
    expect(row.textContent).not.toContain("SEO (hiển thị)");
  });
});
