// So sánh mã (30/12): chồng đường giá đóng của mã thứ hai lên biểu đồ, trục giá chuyển sang %.
// Đường so sánh chỉ lấy đúng các mốc giờ của biểu đồ chính — thêm mốc lạ (vd coin chạy cuối tuần, vàng nghỉ) sẽ làm nến chính bị hở.
export function alignTo(main, other) {
  const n = main.length, step = n > 1 ? main[n - 1].time - main[n - 2].time : 60;
  let j = 0;
  return main.map((c) => {
    while (j < other.length && other[j].time < c.time + step) j++;
    return j ? { time: c.time, value: other[j - 1].close } : { time: c.time };
  });
}
// Đoạn mới tải đè lên đuôi cũ, giữ phần lịch sử đã có
export function mergeBars(prev, fresh) {
  if (!fresh?.length) return prev;
  if (!prev?.length) return fresh;
  return [...prev.filter((b) => b.time < fresh[0].time), ...fresh, ...prev.filter((b) => b.time > fresh[fresh.length - 1].time)];
}
