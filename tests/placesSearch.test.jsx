import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, act, cleanup } from "@testing-library/react";

const MAP = [];
vi.mock("../src/components/places/PlacesMap.jsx", () => ({ default: (p) => { if (!p.onPick) MAP.push(p); return null; } }));
const rows = new Map();
const chain = () => { const q = { eq: () => q, like: () => q, in: () => q, gt: () => q, then: (ok) => Promise.resolve({ data: [...rows.values()], error: null }).then(ok) }; return q; };
vi.mock("../src/lib/supabase.js", () => ({ supabase: { from: () => ({ select: chain, delete: chain, upsert: async (r) => { r.forEach((x) => rows.set(x.k, x)); return { error: null }; } }) } }));
vi.mock("../src/lib/auth.jsx", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("../src/lib/store.jsx", () => ({ useData: () => ({ setToast: () => {} }) }));

import Places from "../src/pages/Places.jsx";
import { rankHits, pinPrice, isGoogleMapsLink } from "../src/lib/places.js";
import { __resetPlaces, savePlace } from "../src/lib/placesStore.js";

const tick = (ms = 30) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const last = (t) => screen.getAllByRole("button", { name: t }).at(-1);
const hit = (name, addr = "", kind = "an", lat = 21.02, lng = 105.84) => ({ name, addr, kind, lat, lng });
const HN = { lat: 21.02, lng: 105.84 };

describe("xếp kết quả tìm quán", () => {
  it("tôn trọng dấu: không nhận nhầm tên gần giống; gõ không dấu vẫn ra", () => {
    expect(rankHits("Phở Bát Đàn", [hit("Phố Bát Đàn", "", "")], HN)).toEqual([]);
    expect(rankHits("Xôi Yến", [hit("Xôi Yên"), hit("Xôi Yến")], HN).map((x) => x.name)).toEqual(["Xôi Yến"]);
    expect(rankHits("nhau phi truong", [hit("Hồ Phi Trường", "", "")], HN)).toEqual([]);
    expect(rankHits("pho ga nguyet", [hit("Phở Gà Nguyệt")], HN)).toHaveLength(1);
    expect(rankHits("Phở gà Nguyệt", [hit("Pho Ga Nguyet")], HN)).toHaveLength(1);
    expect(rankHits("Phở Hoà", [hit("Phở Hòa")], HN)).toHaveLength(1);
  });
  it("cùng tên thì gần lên trước, bỏ trùng giữa hai nguồn, chữ chung chung không tính", () => {
    const r = rankHits("quán Cộng Cà Phê", [hit("Cộng Cà Phê", "Đà Nẵng", "cafe", 16.06, 108.2), hit("Cộng Cà Phê", "Hà Nội", "cafe"), hit("Cộng Cà Phê", "HN", "cafe", 21.0201, 105.8401)], HN);
    expect(r.map((x) => x.addr)).toEqual(["Hà Nội", "Đà Nẵng"]);
  });
  it("đã có quán đúng trọn tên thì bỏ quán chỉ trùng nhờ tên đường", () => {
    expect(rankHits("Cà phê Giảng", [hit("Cà Phê Mộc", "187 Giảng Võ", "cafe"), hit("Cà Phê Giảng", "", "cafe")], HN).map((x) => x.name)).toEqual(["Cà Phê Giảng"]);
    expect(rankHits("Phở Thìn Lò Đúc", [hit("Phở Thìn Lò Đúc", "Bắc Ninh"), hit("Quán Phở Thìn", "13 Phố Lò Đúc")], HN)).toHaveLength(2);
    expect(rankHits("Khách sạn Metropole Hà Nội", [hit("Khách Sạn Hà Nội 123", "34 Nam Ngư", "ks")], HN)).toEqual([]);
    expect(rankHits("Bún riêu Hàng Lược", [hit("Bún riêu Cô Hoàn", "14 Phố Hàng Lược")], HN)).toHaveLength(1);
  });
  it("giá trên ghim lấy theo món đang tìm", () => {
    const p = { price: 90000, dishes: [{ name: "Bún chả", price: 45000 }] };
    expect(pinPrice(p, "bun cha")).toBe(45000);
    expect(pinPrice(p, "")).toBe(90000);
  });
  it("nhận đúng link Google Maps", () => {
    expect(isGoogleMapsLink("https://maps.app.goo.gl/x")).toBe(true);
    expect(isGoogleMapsLink("https://facebook.com/quan")).toBe(false);
    expect(isGoogleMapsLink("https://google.com.evil.test/")).toBe(false);
  });
});

describe("Ăn gì, ở đâu — tìm quán và bản đồ", () => {
  let features;
  beforeEach(() => {
    rows.clear(); localStorage.clear(); __resetPlaces(); MAP.length = 0; features = [];
    vi.stubGlobal("fetch", vi.fn(async (u) => ({ ok: true, json: async () => (String(u).includes("photon") ? { features } : []) })));
  });
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
  const box = () => screen.getByPlaceholderText(/Gõ tên quán, hoặc dán link/);

  it("gõ tên quán rồi Enter → ra kết quả, chọn thì điền tên, địa chỉ, loại và vị trí", async () => {
    features = [{ properties: { name: "Cà Phê Giảng", housenumber: "39", street: "Nguyễn Hữu Huân", city: "Hà Nội", countrycode: "VN", osm_value: "cafe" }, geometry: { coordinates: [105.854, 21.033] } }];
    render(<Places />); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    fireEvent.change(box(), { target: { value: "cà phê giảng" } });
    fireEvent.keyDown(box(), { key: "Enter" }); await tick();
    fireEvent.click(screen.getByRole("button", { name: /Cà Phê Giảng/ }));
    fireEvent.click(last("Lưu")); await tick(700);
    expect([...rows.values()][0].data).toMatchObject({ name: "Cà Phê Giảng", kind: "cafe", addr: "39 Nguyễn Hữu Huân, Hà Nội", lat: 21.033, lng: 105.854 });
  });

  it("chọn quán này rồi tìm quán khác → không giữ tên, địa chỉ, vị trí của quán trước; tên tự gõ thì giữ", async () => {
    const g = { properties: { name: "Cà Phê Giảng", street: "Nguyễn Hữu Huân", countrycode: "VN", osm_value: "cafe" }, geometry: { coordinates: [105.854, 21.033] } };
    features = [g];
    render(<Places />); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    const seek = async (v) => { fireEvent.change(box(), { target: { value: v } }); fireEvent.click(last("Tìm")); await tick(); };
    await seek("cà phê giảng"); fireEvent.click(screen.getByRole("button", { name: /Cà Phê Giảng/ }));
    features = []; await seek("Nhậu Phi Trường");
    expect(screen.getByPlaceholderText(/^VD/).value).toBe("Nhậu Phi Trường");
    fireEvent.change(screen.getByPlaceholderText(/^VD/), { target: { value: "Quán ruột" } });
    features = [g]; await seek("cà phê giảng"); fireEvent.click(screen.getByRole("button", { name: /Cà Phê Giảng/ }));
    fireEvent.click(last("Lưu")); await tick(700);
    expect([...rows.values()][0].data).toMatchObject({ name: "Quán ruột", addr: "Nguyễn Hữu Huân", lat: 21.033 });
  });

  it("không thấy quán → có lối sang Google Maps với đúng tên, tên vẫn được giữ", async () => {
    render(<Places />); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    fireEvent.change(box(), { target: { value: "Nhậu Phi Trường" } });
    fireEvent.click(last("Tìm")); await tick();
    const a = screen.getByRole("link", { name: /Tìm trên Google Maps/ });
    expect(decodeURIComponent(a.href)).toContain("query=Nhậu Phi Trường");
    fireEvent.click(a);
    expect(screen.getByRole("button", { name: "Dán link vừa chép" })).toBeTruthy();
    expect(screen.getByPlaceholderText(/^VD/).value).toBe("Nhậu Phi Trường");
  });

  it("quán không có trên Google Maps: giữ link Facebook, lưu được, báo chưa ghim", async () => {
    render(<Places />); await tick();
    fireEvent.click(last("Thêm địa điểm"));
    fireEvent.change(box(), { target: { value: "https://facebook.com/quanvia" } });
    fireEvent.click(last("Tìm")); await tick();
    fireEvent.change(screen.getByPlaceholderText(/^VD/), { target: { value: "Quán vỉa hè" } });
    fireEvent.click(last("Lưu")); await tick(700);
    expect([...rows.values()][0].data).toMatchObject({ name: "Quán vỉa hè", url: "https://facebook.com/quanvia", lat: null });
    expect(screen.getByText("Mở link của quán")).toBeTruthy();
    expect(screen.getByText(/1 chỗ chưa ghim/)).toBeTruthy();
  });

  it("lọc món và giá → bản đồ nhận đúng các quán còn lại; chưa có quán nào bản đồ vẫn hiện", async () => {
    const view = render(<Places />); await tick();
    expect(MAP.at(-1).places).toEqual([]);
    await act(async () => {
      savePlace({ name: "A", kind: "an", status: "roi", price: 45000, lat: 21, lng: 105.8, dishes: [{ id: "1", name: "Bún chả" }] });
      savePlace({ name: "B", kind: "an", status: "roi", price: 150000, lat: 21, lng: 105.9, dishes: [{ id: "2", name: "Lẩu" }] });
    });
    await tick();
    expect(MAP.at(-1).places).toHaveLength(2);
    fireEvent.change(screen.getByLabelText("Giá mỗi người"), { target: { value: "50000" } });
    expect(MAP.at(-1).places.map((p) => p.name)).toEqual(["A"]);
    fireEvent.change(screen.getByLabelText("Giá mỗi người"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Tìm món hoặc địa điểm"), { target: { value: "lau" } });
    expect(MAP.at(-1).places.map((p) => p.name)).toEqual(["B"]);
    view.unmount();
  });
});
