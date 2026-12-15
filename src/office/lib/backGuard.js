// Nút Back khi popup còn nội dung chưa gửi: chặn trước router, quay lại chỗ cũ rồi mới hỏi.
// Phải nạp TRƯỚC router (dòng import đầu của main.jsx): trình duyệt gọi listener popstate theo thứ tự đăng ký, router chạy trước thì popup đã đóng rồi.
let guard = null; // hàm của popup đang giữ: trả về { to: idx } để chặn, null để cho đi
let undoing = false; // lần popstate kế là do chính bộ chặn quay lại → không báo cho router
if (typeof window !== "undefined") window.addEventListener("popstate", (e) => {
  if (undoing) { undoing = false; e.stopImmediatePropagation(); return; }
  const stay = guard?.();
  if (!stay) return;
  e.stopImmediatePropagation();
  undoing = true;
  const now = window.history.state?.idx;
  if (Number.isInteger(stay.to) && Number.isInteger(now) && stay.to !== now) window.history.go(stay.to - now); else window.history.forward();
}, true);
export const setBackGuard = (fn) => { guard = fn; return () => { if (guard === fn) guard = null; }; };
