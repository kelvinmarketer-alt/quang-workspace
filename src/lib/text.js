// So chữ không phân biệt dấu / hoa thường: "Đóng Gói" ↔ "dong goi".
// fold: chữ thường, bỏ dấu (NFD), đ → d. Dùng cho ô tìm kiếm và so tên.
export const fold = (s) => String(s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

// true khi `hay` chứa `needle` (bỏ dấu, không phân biệt hoa thường). needle rỗng → true.
export const foldIncludes = (hay, needle) => fold(hay).includes(fold(needle).trim());
