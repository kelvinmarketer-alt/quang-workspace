// Bản đồ OpenStreetMap (Leaflet) — 0đ, không cần khoá. Hai chế độ: xem nhiều điểm, hoặc chấm 1 điểm (onPick).
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { KINDS, hasPos, distanceKm, fmtPrice, pinPrice } from "../../lib/places.js";

const VN_CENTER = [20.99, 105.85]; // chưa có điểm nào → Hà Nội
const pinIcon = (emoji) => L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17], html: `<div class="place-pin">${emoji}</div>` });
// Ghim của quán: biểu tượng + giá + tên. Tên do người dùng gõ nên gắn bằng textContent, không ghép chuỗi HTML.
const placeIcon = (p, q) => {
  const el = document.createElement("div"); el.className = "place-spot";
  const add = (cls, text) => { const x = document.createElement("span"); x.className = cls; x.textContent = text; el.append(x); };
  add(`place-pin${p.status === "muon" ? " place-pin-muted" : ""}`, KINDS[p.kind]?.emoji || "📍");
  const price = fmtPrice(pinPrice(p, q)); if (price) add("place-price", price);
  add("place-name", p.name);
  return L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17], html: el });
};
const NEAR_KM = 15;
const meIcon = L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="place-me"></div>' });

export default function PlacesMap({ places = [], here = null, onSelect, pin = null, onPick, q = "", center = null, onMove, recenter = 0, className = "h-72" }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), fitted = useRef("");
  const cb = useRef({}); cb.current = { onSelect, onPick, onMove };
  const picking = !!onPick;
  const [shown, setShown] = useState(false); // khung đang ẩn (tab Danh sách trên điện thoại) thì chưa canh — canh lúc rộng 0 ra khung sai

  useEffect(() => {
    // Bản đồ nhỏ trong form tắt hiệu ứng phóng: đóng hộp thoại giữa lúc đang phóng làm Leaflet văng lỗi (khung đã gỡ)
    const m = L.map(box.current, { zoomControl: false, zoomAnimation: !cb.current.onPick }).setView(hasPos(center) ? [center.lat, center.lng] : VN_CENTER, hasPos(center) ? 14 : 11, { animate: false });
    m.attributionControl.setPrefix(false);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(m);
    L.control.zoom({ zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e) => cb.current.onPick?.({ lat: +e.latlng.lat.toFixed(7), lng: +e.latlng.lng.toFixed(7) }));
    m.on("moveend", () => { const c = m.getCenter(); cb.current.onMove?.({ lat: c.lat, lng: c.lng }); });
    // phóng đủ gần mới hiện tên quán, không thì chữ đè lên nhau
    const names = () => box.current?.classList.toggle("place-show-names", m.getZoom() >= 14);
    m.on("zoomend", names); names();
    map.current = m;
    // khung đổi kích thước (mở hộp thoại, đổi tab, xoay máy) → Leaflet phải đo lại, không thì ô bản đồ xám
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { m.invalidateSize(); setShown(!!box.current?.offsetWidth); }) : null;
    ro?.observe(box.current);
    return () => { ro?.disconnect(); m.remove(); map.current = null; fitted.current = ""; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const m = map.current, g = layer.current; if (!m || !g) return;
    g.clearLayers();
    const pts = [];
    if (picking) {
      if (hasPos(pin)) {
        const mk = L.marker([pin.lat, pin.lng], { draggable: true, icon: pinIcon("📍") }).addTo(g);
        mk.on("dragend", () => { const p = mk.getLatLng(); cb.current.onPick?.({ lat: +p.lat.toFixed(7), lng: +p.lng.toFixed(7) }); });
        pts.push([pin.lat, pin.lng]);
      }
    } else {
      for (const p of places.filter(hasPos)) {
        L.marker([p.lat, p.lng], { icon: placeIcon(p, q), riseOnHover: true, title: p.name, alt: p.name }).addTo(g).on("click", () => cb.current.onSelect?.(p.id));
        pts.push([p.lat, p.lng]);
      }
      if (hasPos(here)) L.marker([here.lat, here.lng], { icon: meIcon, title: "Vị trí của anh", alt: "Vị trí của anh", interactive: false }).addTo(g);
    }
    // Chỉ tự canh khung khi TẬP ĐIỂM đổi (không giật bản đồ mỗi lần vẽ lại); đang chọn điểm thì giữ mức phóng người dùng chỉnh
    const key = JSON.stringify([pts, !picking && hasPos(here) ? [here.lat, here.lng] : null]);
    if (key === fitted.current || !pts.length || !box.current?.offsetWidth) return;
    m.invalidateSize();
    fitted.current = key;
    if (picking) { if (!m.getBounds().contains(pts[0]) || m.getZoom() < 14) m.setView(pts[0], 16, { animate: false }); return; }
    // Lọc xong phải THẤY kết quả: có quán quanh đây thì canh theo các quán đó + chỗ đang đứng, không thì canh hết
    const near = hasPos(here) ? pts.filter(([lat, lng]) => distanceKm(here, { lat, lng }) <= NEAR_KM) : [];
    if (near.length) m.fitBounds([...near, [here.lat, here.lng]], { padding: [44, 44], maxZoom: 16, animate: false });
    else if (pts.length === 1) m.setView(pts[0], 15, { animate: false });
    else m.fitBounds(pts, { padding: [44, 44], maxZoom: 15, animate: false });
  }, [places, here, pin, picking, shown, q]);

  useEffect(() => { if (recenter && hasPos(here)) map.current?.setView([here.lat, here.lng], 15, { animate: false }); }, [recenter]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={box} className={`place-map isolate w-full overflow-hidden rounded-2xl border border-slate-200 ${className}`} aria-label={picking ? "Chạm vào bản đồ để đặt ghim" : "Bản đồ địa điểm"} />;
}
