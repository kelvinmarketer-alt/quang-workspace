// CHỮ TIẾNG VIỆT DÙNG CHUNG (web + runner) — gộp 14/11/2026 từ ~12 bản chép y hệt.
// foldVi: bỏ dấu + đ→d + chữ thường (so khớp tên không phân biệt dấu). foldViSpace: thêm gộp khoảng trắng + cắt 2 đầu.
export const foldVi = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
export const foldViSpace = (s) => foldVi(s).replace(/\s+/g, " ").trim();
