// 01/12/2026 sếp báo: bấm dòng gập/mở mấy lần không mở — do bấm đúp (mở rồi đóng ngay). Chặn chung cả app.
import { describe, it, expect, vi, afterEach } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { ChevronDown } from "lucide-react";
import { installToggleGuard, makeGuard, toggleOf } from "../src/lib/toggleGuard.js";

installToggleGuard(document);
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
let T = 1000;
const at = (ms) => vi.spyOn(performance, "now").mockReturnValue(ms);

function Row({ aria = true }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} {...(aria ? { "aria-expanded": open } : {})}>Cài đặt bot <ChevronDown size={14} /></button>
      {open && <div>NỘI DUNG</div>}
      <button onClick={() => setOpen((o) => !o)}>Nút thường</button>
    </div>
  );
}

describe("bấm 1 lần là mở", () => {
  it("bấm đúp (lần 2 có detail=2) → vẫn MỞ, không tự đóng lại", () => {
    render(<Row />);
    T += 5000; at(T); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    at(T + 120); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 2 });
    expect(screen.getByText("NỘI DUNG")).toBeTruthy();
  });
  it("bấm dồn trong 350ms (máy bận) → chỉ tính 1 lần; bấm lại sau đó → đóng bình thường", () => {
    render(<Row />);
    T += 5000; at(T); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    at(T + 5); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    at(T + 9); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    expect(screen.getByText("NỘI DUNG")).toBeTruthy();
    at(T + 1000); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    expect(screen.queryByText("NỘI DUNG")).toBeNull();
  });
  it("nút có mũi tên xổ xuống nhưng thiếu aria-expanded cũng được bảo vệ", () => {
    render(<Row aria={false} />);
    T += 5000; at(T); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 1 });
    at(T + 100); fireEvent.click(screen.getByText("Cài đặt bot"), { detail: 2 });
    expect(screen.getByText("NỘI DUNG")).toBeTruthy();
  });
  it("nút thường (không phải gập/mở) KHÔNG bị chặn: bấm nhanh vẫn ăn đủ", () => {
    render(<Row />);
    expect(toggleOf(screen.getByText("Nút thường"))).toBeNull();
    T += 5000; at(T); fireEvent.click(screen.getByText("Nút thường"), { detail: 1 });
    at(T + 50); fireEvent.click(screen.getByText("Nút thường"), { detail: 2 });
    expect(screen.queryByText("NỘI DUNG")).toBeNull(); // 2 lần = mở rồi đóng, đúng như nút thường
  });
  it("<summary> bấm đúp → vẫn mở", () => {
    render(<details><summary>Vùng nguy hiểm</summary><p>xoá</p></details>);
    const s = screen.getByText("Vùng nguy hiểm");
    T += 5000; at(T); fireEvent.click(s, { detail: 1 });
    at(T + 100); fireEvent.click(s, { detail: 2 });
    expect(s.parentElement.open).toBe(true);
  });
  it("makeGuard: phím Enter (detail=0) vẫn bật/tắt được", () => {
    const g = makeGuard(350), el = {};
    expect(g(el, 0, 0)).toBe(false);
    expect(g(el, 0, 400)).toBe(false);
  });
});
