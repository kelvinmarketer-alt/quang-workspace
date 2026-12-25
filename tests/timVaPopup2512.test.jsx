// 25/12: ô tìm ra thẻ con (Tài sản, Quỹ, Công nợ, Giấc ngủ…); thẻ Bán hàng ẩn khi phễu đứng số; mọi cửa sổ nhập liệu có khai báo dialog + tên
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, act, fireEvent } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";
import { makeData } from "./fixture.js";

let OVER = {};
vi.mock("../src/lib/store.jsx", () => ({ useData: () => makeData(OVER) }));
import { findSubPages } from "../src/lib/subPages.js";
import { salesLive, ordersKnown } from "../src/office/lib/salesLive.js";
import CommandPalette, { normVI } from "../src/components/CommandPalette.jsx";

afterEach(() => { cleanup(); OVER = {}; localStorage.clear(); });
const NAV = [{ to: "/ke-toan", label: "Kế toán & Chi phí" }, { to: "/suc-khoe", label: "Sức khoẻ" }, { to: "/cong-viec", label: "Lịch" }, { to: "/ket-noi", label: "Vận hành & Kết nối" }];
const find = (q, o = {}) => findSubPages(normVI(q).split(" "), { navItems: NAV, isOwner: true, ...o }).map((s) => s.label);

describe("ô tìm: thẻ con", () => {
  it("gõ tên thẻ con thì ra đúng thẻ", () => {
    expect(find("tài sản")).toEqual(["Tài sản"]);
    expect(find("quỹ")).toEqual(["Thu chi"]);
    expect(find("công nợ")).toEqual(["Công nợ"]);
    expect(find("giấc ngủ")).toEqual(["Giấc ngủ"]);
    expect(find("công việc")).toEqual(["Lịch"]);
    expect(find("ăn uống")).toEqual(["Thu chi", "Ăn uống"]);
  });
  it("chỉ khớp đầu từ; không có quyền trang cha hoặc không phải chủ thì không ra", () => {
    expect(find("ội")).toEqual([]);
    expect(find("zzz")).toEqual([]);
    expect(find("tài sản", { isOwner: false })).toEqual([]);
    expect(find("giấc ngủ", { isOwner: false })).toEqual([]);
    expect(find("công nợ", { navItems: [] })).toEqual([]);
  });
  it("trên ô tìm thật: bấm Công nợ mở /cong-no, gõ 'lịch' không ra 2 dòng Lịch", async () => {
    OVER = { isOwner: true, perms: ["ketoan", "tasks"] };
    let where = ""; const Probe = () => { where = useLocation().pathname; return null; };
    await act(async () => { render(<MemoryRouter><CommandPalette open setOpen={() => {}} navItems={NAV} /><Probe /></MemoryRouter>); });
    const inp = screen.getByRole("combobox");
    await act(async () => { fireEvent.change(inp, { target: { value: "lịch" } }); });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Lịch"]);
    await act(async () => { fireEvent.change(inp, { target: { value: "ăn uống" } }); }); // trùng tên đứng trước trùng từ khoá
    expect(screen.getAllByRole("option").slice(0, 2).map((o) => o.textContent)).toEqual(["Ăn uốngTrong Sức khoẻ", "Thu chiTrong Kế toán"]);
    await act(async () => { fireEvent.change(inp, { target: { value: "cong no" } }); });
    await act(async () => { fireEvent.click(screen.getByText("Công nợ")); });
    expect(where).toBe("/cong-no");
  });
});

describe("thẻ Bán hàng", () => {
  it("chỉ có SĐT từ tin nhắn, chưa có đơn → không coi là bán được 0 đồng", () => {
    expect(ordersKnown([{ date: "2026-12-20", m: { leads: 9, customers: 0, orders: 0, revenue: 0 } }])).toBe(false);
    expect(ordersKnown([{ date: "2026-08-01", m: { orders: 1, revenue: 100 } }])).toBe(true);
    expect(ordersKnown(undefined)).toBe(false);
  });
  it("vẽ thật: chỉ có SĐT thì không có ô Khách mua / Doanh thu / Tỉ lệ chốt; có đơn thì đủ", async () => {
    Element.prototype.scrollTo ||= () => {}; // jsdom không có
    const { default: BrandDashboard } = await import("../src/office/components/BrandDashboard.jsx");
    const day = new Date(Date.now() + 7 * 3600_000 - 86400_000).toISOString().slice(0, 10);
    const draw = async (m) => { cleanup(); location.hash = "#ban-hang"; await act(async () => { render(<MemoryRouter><BrandDashboard audience="owner" data={{ brand: { id: "b", name: "Mẫu" }, cats: [], items: [], sales: [{ date: day, m }], client: { sources: [], metrics: [] } }} /></MemoryRouter>); }); return document.body.textContent; };
    const a = await draw({ leads: 12, conversations: 30, customers: 0, orders: 0, revenue: 0 });
    expect(a).toContain("Khách tiềm năng (SĐT)"); expect(a).not.toMatch(/Khách mua|Doanh thu|Tỉ lệ chốt|Số đơn/);
    const b = await draw({ leads: 12, customers: 3, orders: 3, revenue: 900000 });
    for (const t of ["Khách mua", "Doanh thu", "Tỉ lệ chốt", "Số đơn"]) expect(b).toContain(t);
    location.hash = "";
  });
  const R28 = { from: "2026-11-28", to: "2026-12-25" }, today = { from: "2026-12-25", to: "2026-12-25" }, R90 = { from: "2026-09-27", to: "2026-12-25" };
  it("phễu đứng số hoặc chỉ có hội thoại → ẩn ở mọi kỳ", () => {
    const old = [{ date: "2026-08-13", m: { leads: 2 } }, { date: "2026-10-28", m: { leads: 0, conversations: 1 } }];
    for (const R of [R28, today, R90]) expect(salesLive(old, R)).toBe(false);
    expect(salesLive([], R28)).toBe(false); expect(salesLive(undefined, R28)).toBe(false);
  });
  it("còn bán trong 28 ngày → xem Hôm nay chưa có đơn vẫn hiện; xem lại kỳ cũ có số thì hiện", () => {
    expect(salesLive([{ date: "2026-12-10", m: { revenue: 5 } }], today)).toBe(true);
    expect(salesLive([{ date: "2026-08-13", m: { leads: 2 } }], { from: "2026-08-01", to: "2026-08-31" })).toBe(true);
  });
});

it("mọi cửa sổ phủ màn hình đều khai báo role=dialog và có tên", () => {
  const files = []; const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (p.endsWith(".jsx")) files.push(p); });
  walk("src");
  const OK = ["LiveProChart.jsx", "BrandReport.jsx"]; // biểu đồ toàn màn · lớp bấm-ra-ngoài của menu in, không phải cửa sổ
  const miss = [];
  for (const f of files) {
    if (OK.includes(path.basename(f))) continue;
    const L = fs.readFileSync(f, "utf8").split("\n");
    L.forEach((l, i) => { if (l.includes("fixed inset-0") && l.includes("<div")) { const b = L.slice(i, i + 5).join("\n"); if (!/role="dialog"/.test(b) || !/aria-label/.test(b)) miss.push(`${f}:${i + 1}`); } });
  }
  expect(miss).toEqual([]);
});
