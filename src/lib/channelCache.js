// 02/12: danh sách kênh của thẻ khách (BrandConnections) nhớ 1 lần / phiên. Trang khác đổi kênh (Cài đặt → Quảng cáo,
// Ẩn web/page, ghép GA4) gọi dropChannelCache() → lần mở thẻ khách sau tải lại, không hiện gắn cũ. Tách file để trang khác không kéo cả BrandConnections.
let ver = 0;
export const dropChannelCache = () => { ver++; };
export const channelCacheVer = () => ver;
