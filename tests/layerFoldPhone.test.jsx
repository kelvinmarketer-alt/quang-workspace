// 30/12 (sếp: "quá rối, gộp thành 1 nút dạng dropdown, mặc định ẩn"): điện thoại chỉ còn 1 nút, bấm mới hiện tấm chọn
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, it, expect, afterEach, vi } from "vitest";
import { LayerFold } from "../src/components/CoinCharts.jsx";

const media = (phone) => vi.stubGlobal("matchMedia", (q) => ({ matches: phone && q.includes("max-width: 639px"), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
const view = () => render(<LayerFold legend={<button>BTC · 4 khung</button>}><button>TB 20 nến</button></LayerFold>);

afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); });

describe("Lớp trên biểu đồ", () => {
  it("điện thoại: mặc định đóng dù máy đã từng mở, bấm mới hiện, bấm ngoài thì đóng", () => {
    media(true);
    localStorage.setItem("qws_mkt_layers", "true");
    view();
    expect(screen.queryByText("TB 20 nến")).toBeNull();
    expect(screen.queryByText("BTC · 4 khung")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Lớp trên biểu đồ/ }));
    expect(screen.getByRole("dialog", { name: "Lớp trên biểu đồ" }).textContent).toContain("TB 20 nến");
    expect(screen.getByText("BTC · 4 khung")).toBeTruthy();
    fireEvent.pointerDown(screen.getByRole("dialog").previousSibling);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("máy tính: giữ như cũ — chú thích luôn hiện, không có tấm nổi", () => {
    media(false);
    view();
    expect(screen.getByText("BTC · 4 khung")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Lớp trên biểu đồ/ }));
    expect(screen.getByText("TB 20 nến")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
