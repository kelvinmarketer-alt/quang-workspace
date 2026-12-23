import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";

const rows = new Map();
const chain = () => { const q = { eq: () => q, like: () => q, in: () => q, gt: () => q, then: (ok) => Promise.resolve({ data: [...rows.values()], error: null }).then(ok) }; return q; };
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => ({ select: chain, delete: chain, upsert: async (r) => { r.forEach((x) => rows.set(x.k, x)); return { error: null }; } }) } }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
let TOAST = null;
const setToast = vi.fn((t) => { TOAST = t; });
vi.mock("../src/lib/store.jsx", () => ({ useData: () => ({ setToast }) }));
vi.mock("../src/lib/storeSignals.jsx", () => ({ useToast: () => ({ toast: TOAST, setToast, undoLast: vi.fn() }) }));
vi.mock("../src/components/places/PlacesMap.jsx", () => ({ default: () => null }));

import Places from "../src/pages/Places.jsx";
import { ToastHost } from "../src/components/Toast.jsx";
import { ConfirmHost } from "../src/components/ConfirmDialog.jsx";
import { __resetPlaces } from "../src/lib/placesStore.js";

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const last = (t) => screen.getAllByRole("button", { name: t }).at(-1);

describe("Ăn gì, ở đâu — giao diện", () => {
  beforeEach(() => { rows.clear(); localStorage.clear(); TOAST = null; __resetPlaces(); });

  it("thêm quán đã đi từ trước → không tự ghi 'hôm nay'; xoá rồi hoàn tác thì quán về lại", async () => {
    render(<><Places /><ConfirmHost /></>); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    fireEvent.change(screen.getByPlaceholderText(/^VD/), { target: { value: "Bún chả A" } });
    fireEvent.click(last("Lưu")); await tick(700);
    const saved = () => [...rows.values()].map((r) => r.data).find((d) => d.name === "Bún chả A");
    expect(saved().lastAt).toBe("");
    fireEvent.click(last("Xoá")); await tick(); fireEvent.click(last("Xoá")); await tick(700);
    expect(saved().deleted).toBe(true);
    render(<ToastHost />);
    fireEvent.click(last("Hoàn tác")); await tick(700);
    expect(saved().deleted).toBe(false);
    expect(screen.getByText("Bún chả A")).toBeTruthy();
  });

  it("chấm sao rồi chạm ra ngoài form → hỏi lại, không mất nội dung", async () => {
    render(<><Places /><ConfirmHost /></>); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    fireEvent.click(screen.getByRole("button", { name: "5 sao" }));
    fireEvent.click(screen.getByRole("dialog").parentElement.querySelector(".absolute.inset-0")); await tick();
    expect(screen.getByText(/Bỏ nội dung đang nhập/)).toBeTruthy();
    fireEvent.click(last("Huỷ")); await tick();
    expect(screen.getByRole("dialog", { name: "Thêm địa điểm" })).toBeTruthy();
  });
});
