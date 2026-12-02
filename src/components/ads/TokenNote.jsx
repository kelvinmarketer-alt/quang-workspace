// Tách 03/12 — dùng chung Cài đặt (AdsAccounts) + thẻ khách (BrandConnections).
// a.office (máy chủ qws-meta-ads config_list): null = Văn phòng AI chưa có TK này · { tail, same } · undefined = máy chủ cũ chưa trả
// 03/12: token Meta ở 2 nơi — ghi rõ token này dùng cho gì và bên Văn phòng AI đang dùng token nào cho đúng TK
export default function TokenNote({ a, className = "" }) {
  const o = a.office;
  return (
    <span className={`block text-[11px] leading-snug text-slate-400 ${className}`}>
      Token ở đây dùng cho số liệu <b>Quảng cáo</b>.{" "}
      {o === undefined ? null : !o ? "Văn phòng AI chưa kết nối tài khoản này." : o.same ? <span className="font-semibold text-emerald-600">Văn phòng AI dùng cùng token.</span> : <span className="font-semibold text-amber-600">Văn phòng AI dùng token khác ({o.tail}) cho danh sách quảng cáo &amp; mục tiêu chiến dịch.</span>}
      {" "}Lưu token mới ở đây sẽ cập nhật luôn bên Văn phòng AI nếu cùng System User; token bên nào hết hạn, máy chủ tự dùng token còn sống của bên kia.
    </span>
  );
}

