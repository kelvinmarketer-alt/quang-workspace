// 02/12: kết nối WebSocket giá (Binance) dùng chung cho nến realtime / giá danh sách theo dõi / lệnh lớn:
// - ẨN TAB (document.hidden) → đóng kết nối, không tốn pin/mạng; hiện lại → mở lại ngay.
// - Rớt kết nối → nối lại với thời gian chờ tăng dần 1s, 2s, 4s… tối đa ~60s (trước: nối lại cố định 3–5s mãi mãi, kể cả khi sàn chặn).
// Không dùng cho bot (botShared/CoinLive có kết nối riêng).

const hidden = () => typeof document !== "undefined" && document.hidden;

// Độ trễ lần nối lại thứ n (0,1,2…): base·2^n, có dao động ±20% để nhiều ô không nối lại cùng lúc; luôn ≤ cap
export function backoffDelay(n, base = 1000, cap = 60000, rnd = Math.random) {
  const d = Math.min(cap, base * 2 ** Math.max(0, n));
  return Math.min(cap, Math.round(d * (0.8 + rnd() * 0.4)));
}

// Mở luồng: onMessage(ev) như ws.onmessage. Trả về hàm đóng hẳn.
export function openStream(url, onMessage, { base = 1000, cap = 60000 } = {}) {
  let ws = null, dead = false, retry = null, attempt = 0;
  const drop = () => {
    const s = ws; ws = null;
    if (!s) return;
    s.onopen = s.onmessage = s.onclose = s.onerror = null;
    try { s.close(); } catch { /* đã đóng */ }
  };
  const schedule = () => {
    if (dead || retry || hidden()) return;
    retry = setTimeout(() => { retry = null; connect(); }, backoffDelay(attempt++, base, cap));
  };
  function connect() {
    if (dead || ws || hidden()) return;
    let s;
    try { s = new WebSocket(url); } catch { schedule(); return; }
    ws = s;
    let openedAt = 0;
    s.onopen = () => { openedAt = Date.now(); };
    s.onmessage = onMessage;
    s.onclose = () => { if (openedAt && Date.now() - openedAt > 10_000) attempt = 0; if (ws === s) ws = null; schedule(); }; // mở rồi đóng ngay → vẫn giãn dần, không thử lại mỗi giây
  }
  const onVis = () => {
    if (hidden()) { clearTimeout(retry); retry = null; drop(); }
    else { attempt = 0; connect(); }
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  connect();
  return () => {
    dead = true; clearTimeout(retry); retry = null;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis);
    drop();
  };
}

// Gọi fn khi tab hiện lại (dùng để tải bù nến REST bị lỡ trong lúc luồng tạm dừng). Trả về hàm huỷ.
export function onResume(fn) {
  if (typeof document === "undefined") return () => {};
  const h = () => { if (!document.hidden) fn(); };
  document.addEventListener("visibilitychange", h);
  return () => document.removeEventListener("visibilitychange", h);
}
