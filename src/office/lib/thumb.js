// Ảnh thu nhỏ tạo ngay trên trình duyệt khi tải ảnh lên (logo, ảnh nhận diện, ảnh bìa) → trang mở nhanh, không phải tải ảnh gốc vài trăm KB.
// Trả về Blob (webp, hoặc jpeg nếu trình duyệt không xuất được webp) hoặc null nếu không phải ảnh / ảnh đã nhỏ.
export async function makeThumb(file, max = 256, minBytes = 60_000) {
  if (!/^image\/(png|jpe?g|webp)$/.test(file.type) || file.size < minBytes) return null;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, "image/webp", 0.85));
    return out && out.type === "image/webp" ? out : await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  } catch { return null; }
}
// Tải ảnh gốc + ảnh thu nhỏ (path.thumb.webp); trả về thumb_path hoặc null
export async function uploadThumb(supabase, path, file, max) {
  const t = await makeThumb(file, max);
  if (!t) return null;
  const tp = `${path}.thumb.${t.type === "image/webp" ? "webp" : "jpg"}`;
  const { error } = await supabase.storage.from("office-files").upload(tp, t, { contentType: t.type, upsert: true });
  return error ? null : tp;
}
