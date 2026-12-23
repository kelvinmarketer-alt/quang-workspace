import { kindOfOsm, rankHits } from "./places.js";

// Phần có gọi mạng của "Ăn gì, ở đâu": vị trí đang đứng, mở link rút gọn (hàm /api/ban-do), tìm địa chỉ (OpenStreetMap Nominatim, miễn phí).

export function getHere() {
  return new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail(new Error("Máy này không cho lấy vị trí."));
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: +p.coords.latitude.toFixed(7), lng: +p.coords.longitude.toFixed(7) }),
      (e) => fail(new Error(e.code === 1 ? "Anh đang chặn quyền vị trí. Bật lại trong cài đặt trình duyệt." : "Chưa lấy được vị trí, thử lại ở chỗ thoáng.")),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

export async function resolveShort(url) {
  const res = await fetch(`/api/ban-do?u=${encodeURIComponent(url)}`).catch(() => null);
  const data = await res?.json().catch(() => null);
  if (!data?.url) throw new Error(data?.error || "Không mở được link rút gọn. Kiểm tra mạng rồi thử lại.");
  return data.url;
}

// Chỉ tìm khi bấm nút (quy định Nominatim: không gợi ý theo từng chữ, tối đa 1 lượt/giây).
// Địa chỉ Việt dài hay không khớp trọn → bỏ dần đoạn đầu (số nhà, ngõ) rồi thử lại, tối đa 3 lượt.
export async function searchAddress(primary, fallback) {
  const parts = String(primary || "").split(",").map((s) => s.trim()).filter(Boolean);
  const tries = [...new Set([parts.join(", "), parts.slice(1).join(", "), String(fallback || "")].filter(Boolean))].slice(0, 3);
  for (let i = 0; i < tries.length; i++) {
    if (i) await new Promise((r) => setTimeout(r, 1100));
    const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=vn&accept-language=vi&q=${encodeURIComponent(tries[i])}`).catch(() => null);
    if (!res?.ok) throw new Error("Dịch vụ tìm địa chỉ đang bận. Chạm vào bản đồ để chấm vị trí.");
    const list = await res.json();
    if (list.length) return list.map((x) => ({ lat: +x.lat, lng: +x.lon, label: x.display_name }));
  }
  return [];
}

const getJson = (url) => fetch(url, { signal: AbortSignal.timeout(8000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const join = (...a) => a.filter(Boolean).join(", ");
const HANOI = { lat: 21.0245, lng: 105.8412 };

// Tìm quán theo TÊN: hỏi song song 2 nguồn miễn phí của OpenStreetMap (Photon ưu tiên chỗ gần, Nominatim khớp chữ chặt), gộp lại rồi xếp.
// Cả hai cùng thiếu nhiều quán nhỏ → trả [] và form mời sang Google Maps tìm.
export async function searchPlaces(q, near) {
  const at = near || HANOI, e = encodeURIComponent(q);
  const [a, b] = await Promise.all([
    getJson(`https://photon.komoot.io/api/?limit=15&lang=default&lat=${at.lat}&lon=${at.lng}&q=${e}`),
    getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=10&countrycodes=vn&accept-language=vi&q=${e}`),
  ]);
  if (!a && !b) throw new Error("Dịch vụ tìm quán đang bận. Thử lại hoặc tìm bên Google Maps.");
  const hits = [
    ...(a?.features || []).filter((f) => f.properties?.countrycode === "VN").map(({ properties: p, geometry: g }) => ({
      name: p.name || join([p.housenumber, p.street].filter(Boolean).join(" ")), addr: join([p.housenumber, p.street].filter(Boolean).join(" "), p.district, p.city || p.state),
      lat: g.coordinates[1], lng: g.coordinates[0], kind: kindOfOsm(p.osm_value),
    })),
    ...(b || []).map((x) => ({ name: x.name || x.display_name.split(",")[0], addr: x.display_name.split(", ").filter((s, i) => !(i === 0 && s === x.name) && !/^\d{5}$|^Việt Nam$|^Tổ dân phố/.test(s)).join(", "), lat: +x.lat, lng: +x.lon, kind: kindOfOsm(x.type) })),
  ];
  const best = rankHits(q, hits, at);
  if (best.length || !/\d|,/.test(q)) return best;
  await new Promise((r) => setTimeout(r, 1100)); // giống địa chỉ (có số nhà / dấu phẩy) → thử tìm theo địa chỉ, bỏ dần số nhà
  return (await searchAddress(q, "").catch(() => [])).map((x) => ({ lat: x.lat, lng: x.lng, name: "", addr: x.label, kind: "", km: null }));
}
