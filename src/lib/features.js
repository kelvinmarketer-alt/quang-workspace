// 10/11: mục ít dùng tự ẩn cho gọn app, bật lại được (lưu trong settings — chủ quyết định, áp cho mọi tài khoản).
// Công việc: chưa có việc nào và chưa bật tay → ẩn tab Công việc, menu chỉ còn "Lịch". Có việc (hoặc bật tay) → hiện như cũ.
export const tasksOn = (settings, tasks) => settings?.showTasks ?? (tasks || []).length > 0;

// 09/12 (đợt 3): CÔNG TẮC TÍNH NĂNG ở Cài đặt → Tính năng. Tắt = ẩn khỏi menu / thanh tab, KHÔNG xoá dữ liệu, link cũ vẫn mở được.
// Lưu settings.featOff = [key…] (chủ quyết định, áp cho mọi tài khoản). key = đường dẫn menu, hoặc "passive" (tab Kế toán).
export const FEATURE_TOGGLES = [
  { key: "/cong-viec", label: "Công việc", hint: "Tắt thì menu chỉ còn Lịch", tasks: true },
  { key: "/quang-cao", label: "Quảng cáo", hint: "Tab trong Báo cáo" },
  { key: "/website", label: "Hiệu quả Website", hint: "Tab trong Báo cáo" },
  { key: "/fanpage", label: "Hiệu quả Fanpage", hint: "Tab trong Báo cáo" },
  { key: "passive", label: "Thu nhập thụ động", hint: "Tab trong Kế toán" },
  { key: "/coin", label: "Đầu tư Coin", hint: "Nhóm Đầu tư" },
  { key: "/thi-truong", label: "Thị trường", hint: "Nhóm Đầu tư" },
  { key: "/kho-tai-lieu", label: "Kho tài liệu", hint: "Tab trong Kho" },
  { key: "/tai-nguyen", label: "Tài nguyên", hint: "Tab trong Kho" },
  { key: "/suc-khoe", label: "Sức khoẻ", hint: "Nhóm Cá nhân" },
  { key: "/an-gi", label: "Ăn gì, ở đâu", hint: "Nhóm Cá nhân" },
  { key: "/van-phong/", label: "Văn phòng AI", hint: "Nhóm Kinh doanh" },
];
export const featOn = (settings, key) => !(settings?.featOff || []).includes(key);
export const toggleFeat = (settings, key) => { const off = settings?.featOff || []; return { featOff: off.includes(key) ? off.filter((k) => k !== key) : [...off, key] }; };
