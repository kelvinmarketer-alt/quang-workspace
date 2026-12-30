// Đổ dữ liệu vào series của lightweight-charts. Giá nhảy realtime chỉ đổi điểm CUỐI → update() 1 điểm
// thay vì setData() cả nghìn nến mỗi giây (máy yếu / điện thoại bị khựng khi đang kéo, phóng biểu đồ).
const same = (a, b) => a.time === b.time && a.value === b.value && a.open === b.open && a.high === b.high && a.low === b.low && a.close === b.close && a.color === b.color;

export function makeFeeder() {
  const last = new WeakMap(); // series → dữ liệu đã đổ lần trước (series dựng lại = đối tượng mới = đổ lại từ đầu)
  return (series, data) => {
    const prev = last.get(series), n = data.length;
    let i = 0;
    const comparable = !!prev && prev.length === n;
    if (comparable) while (i < n && same(prev[i], data[i])) i++;
    if (comparable && i === n) return; // không đổi gì
    last.set(series, data);
    if (comparable && i === n - 1 && prev[n - 1].time === data[n - 1].time) series.update(data[n - 1]);
    else series.setData(data);
  };
}
