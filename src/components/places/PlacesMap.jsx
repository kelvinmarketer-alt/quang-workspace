// Bản đồ OpenStreetMap (Leaflet) — 0đ, không cần khoá. Hai chế độ: xem nhiều điểm, hoặc chấm 1 điểm (onPick).
import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { KINDS, hasPos } from "../../lib/places.js";

const VN_CENTER = [20.99, 105.85]; // chưa có điểm nào → Hà Nội
const pinIcon = (emoji, muted) => L.divIcon({ className: "", iconSize: [34, 34], iconAnchor: [17, 17], html: `<div class="place-pin${muted ? " place-pin-muted" : ""}">${emoji}</div>` });
const meIcon = L.divIcon({ className: "", iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="place-me"></div>' });

export default function PlacesMap({ places = [], here = null, onSelect, pin = null, onPick, className = "h-72" }) {
  const box = useRef(null), map = useRef(null), layer = useRef(null), fitted = useRef("");
  const cb = useRef({}); cb.current = { onSelect, onPick };
  const picking = !!onPick;
  const [shown, setShown] = useState(false); // khung đang ẩn (tab Danh sách trên điện thoại) thì chưa canh — canh lúc rộng 0 ra khung sai

  useEffect(() => {
    // Bản đồ nhỏ trong form tắt hiệu ứng phóng: đóng hộp thoại giữa lúc đang phóng làm Leaflet văng lỗi (khung đã gỡ)
    const m = L.map(box.current, { zoomControl: false, zoomAnimation: !cb.current.onPick }).setView(VN_CENTER, 11, { animate: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>' }).addTo(m);
    L.control.zoom({ zoomInTitle: "Phóng to", zoomOutTitle: "Thu nhỏ" }).addTo(m);
    layer.current = L.layerGroup().addTo(m);
    m.on("click", (e) => cb.current.onPick?.({ lat: +e.latlng.lat.toFixed(7), lng: +e.latlng.lng.toFixed(7) }));
    map.current = m;
    // khung đổi kích thước (mở hộp thoại, đổi tab, xoay máy) → Leaflet phải đo lại, không thì ô bản đồ xám
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => { m.invalidateSize(); setShown(!!box.current?.offsetWidth); }) : null;
    ro?.observe(box.current);
    return () => { ro?.disconnect(); m.remove(); map.current = null; fitted.current = ""; };
  }, []);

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
        L.marker([p.lat, p.lng], { icon: pinIcon(KINDS[p.kind]?.emoji || "📍", p.status === "muon"), title: p.name, alt: p.name }).addTo(g).on("click", () => cb.current.onSelect?.(p.id));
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
    if (hasPos(here)) m.setView([here.lat, here.lng], 14, { animate: false });
    else if (pts.length === 1) m.setView(pts[0], 15, { animate: false });
    else m.fitBounds(pts, { padding: [32, 32], maxZoom: 15, animate: false });
  }, [places, here, pin, picking, shown]);

  return <div ref={box} className={`place-map isolate w-full overflow-hidden rounded-2xl border border-slate-200 ${className}`} aria-label={picking ? "Chạm vào bản đồ để đặt ghim" : "Bản đồ địa điểm"} />;
}
