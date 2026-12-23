import { describe, it, expect, vi } from "vitest";
import { parseMapUrl, splitPasted, isShortLink, posFromFeatureId, filterPlaces, sortPlaces, pickOne, distanceKm, fmtPrice, directionsUrl } from "../src/lib/places.js";
import { newer } from "../src/lib/placesStore.js";
import { onRequestGet } from "../functions/api/ban-do.js";

describe("đọc link Google Maps", () => {
  it("ưu tiên toạ độ của ghim (!3d!4d) hơn tâm khung nhìn (@)", () => {
    const r = parseMapUrl("https://www.google.com/maps/place/B%C3%BAn+ch%E1%BA%A3+X/@21.01,105.80,17z/data=!3m1!4b1!4m6!3m5!1s0x1!8m2!3d21.0188888!4d105.8522222");
    expect(r).toMatchObject({ name: "Bún chả X", lat: 21.0188888, lng: 105.8522222, approx: false });
  });
  it("chỉ có @ → toạ độ gần đúng", () => {
    expect(parseMapUrl("https://www.google.com/maps/place/Quan/@21.01,105.8,17z")).toMatchObject({ lat: 21.01, lng: 105.8, approx: true });
  });
  it("cặp số dán thẳng và ?q=", () => {
    expect(parseMapUrl("20.98, 105.85")).toMatchObject({ lat: 20.98, lng: 105.85 });
    expect(parseMapUrl("https://maps.google.com/?q=20.98,105.85")).toMatchObject({ lat: 20.98, lng: 105.85 });
    expect(parseMapUrl("https://www.google.com/maps?q=Ph%E1%BB%9F+Th%C3%ACn")).toMatchObject({ name: "Phở Thìn", lat: null });
  });
  it("trang không phải Google → không đọc", () => {
    expect(parseMapUrl("https://evil.example.com/maps/place/x/@21,105")).toMatchObject({ name: "", lat: null });
  });
  it("tách chữ dán từ iPhone: tên, địa chỉ, link", () => {
    const r = splitPasted("Phở Bát Đàn\n49 Bát Đàn, Hoàn Kiếm\nhttps://maps.app.goo.gl/abc123");
    expect(r).toEqual({ url: "https://maps.app.goo.gl/abc123", name: "Phở Bát Đàn", addr: "49 Bát Đàn, Hoàn Kiếm" });
    expect(isShortLink(r.url)).toBe(true);
    expect(isShortLink("https://www.google.com/maps/place/a")).toBe(false);
  });
});

const list = [
  { id: "a", name: "Bún chả Hương", kind: "an", status: "roi", price: 45000, rating: 5, lat: 21.0, lng: 105.85, dishes: [{ id: "1", name: "Bún chả", rating: 5 }], createdAt: 1, lastAt: "2026-12-22" },
  { id: "b", name: "Quán B", kind: "an", status: "muon", price: 120000, rating: 0, lat: 21.2, lng: 105.85, dishes: [{ id: "2", name: "Bún chả nem", rating: 3 }], createdAt: 2 },
  { id: "c", name: "Khách sạn C", kind: "ks", status: "roi", price: 800000, rating: 4, createdAt: 3 },
];

describe("tìm, xếp, chọn hộ", () => {
  it("gõ món không dấu vẫn ra quán; lọc giá và trạng thái", () => {
    expect(filterPlaces(list, { q: "bun cha" }).map((p) => p.id)).toEqual(["a", "b"]);
    expect(filterPlaces(list, { q: "bun cha", maxPrice: 50000 }).map((p) => p.id)).toEqual(["a"]);
    expect(filterPlaces(list, { status: "muon" }).map((p) => p.id)).toEqual(["b"]);
  });
  it("gần tôi: chỗ không có toạ độ xuống cuối", () => {
    expect(sortPlaces(list, "gan", { here: { lat: 21.21, lng: 105.85 } }).map((p) => p.id)).toEqual(["b", "a", "c"]);
  });
  it("chọn hộ: 'tất cả' chỉ gồm ăn + cà phê, không lặp lại quán vừa gợi ý", () => {
    for (const r of [0, 0.5, 0.999]) expect(["a", "b"]).toContain(pickOne(list, { kind: "all", today: "2026-12-23", rnd: () => r }).id);
    expect(pickOne(list, { kind: "all", today: "2026-12-23", rnd: () => 0, not: "a" }).id).toBe("b");
    expect(pickOne([], { kind: "all", today: "2026-12-23" })).toBeNull();
  });
  it("chọn hộ: biết vị trí thì lấy quán gần, không gợi ý quán chê, không có quán gần thì vẫn chọn", () => {
    const l = [{ id: "gan", kind: "an", rating: 3, lat: 21, lng: 105.85 }, { id: "xa", kind: "an", rating: 5, lat: 20.86, lng: 106.68 }, { id: "che", kind: "an", rating: 1, lat: 21, lng: 105.85 }];
    for (const r of [0, 0.5, 0.999]) expect(pickOne(l, { here: { lat: 21.01, lng: 105.85 }, rnd: () => r }).id).toBe("gan");
    expect(pickOne(l, { here: { lat: 10.8, lng: 106.6 }, rnd: () => 0.999 }).id).toBe("xa");
    expect(pickOne([l[2]], {}).id).toBe("che");
  });
  it("khoảng cách, giá, chỉ đường", () => {
    expect(distanceKm({ lat: 21, lng: 105 }, { lat: 22, lng: 105 })).toBeCloseTo(111, 0);
    expect(fmtPrice(45000)).toBe("45k");
    expect(directionsUrl(list[0])).toContain("destination=21,105.85");
  });
});

describe("link điện thoại không kèm toạ độ + gộp 2 máy", () => {
  it("suy vị trí gần đúng từ mã địa điểm; mã ra ngoài Việt Nam thì bỏ", () => {
    const p = posFromFeatureId("0x3135ab9bd9861ca1");
    expect(distanceKm(p, { lat: 21.028, lng: 105.834 })).toBeLessThan(1);
    expect(posFromFeatureId("0x62f824405a5ec8e5")).toBeNull();
    expect(parseMapUrl("https://maps.google.com/?q=Ph%E1%BB%9F,%2013%20L%C3%B2%20%C4%90%C3%BAc&ftid=0x3135ab9bd9861ca1:0xe7887f7b72ca17a9")).toMatchObject({ name: "Phở", addr: "13 Lò Đúc", approx: true });
  });
  it("bản sửa sau thắng, thiếu ảnh đại diện thì mượn; đã xoá ảnh thì không mượn", () => {
    expect(newer({ updatedAt: 2, name: "mới" }, { updatedAt: 1, name: "cũ", thumb: "x" })).toEqual({ updatedAt: 2, name: "mới", thumb: "x" });
    expect(newer({ updatedAt: 2, thumb: "" }, { updatedAt: 1, thumb: "x" }).thumb).toBe("");
  });
});

describe("/api/ban-do", () => {
  const call = (u) => onRequestGet({ request: new Request(`https://x.test/api/ban-do?u=${encodeURIComponent(u)}`) });
  it("chỉ nhận link rút gọn của Google, không gọi mạng với link khác", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    for (const u of ["https://evil.example.com/a", "https://www.google.com/maps", "http://169.254.169.254/", ""]) expect((await call(u)).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
    f.mockRestore();
  });
  it("chuyển hướng ra ngoài Google thì dừng, không đi theo", async () => {
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(null, { status: 302, headers: { location: "https://evil.example.com/x" } }));
    expect((await call("https://maps.app.goo.gl/abc")).status).toBe(422);
    expect(f).toHaveBeenCalledTimes(1);
    f.mockRestore();
  });
});
