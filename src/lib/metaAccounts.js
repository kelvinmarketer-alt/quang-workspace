// 02/12: lưu TK Meta tìm thấy từ token. TK mới → config_save (đủ tên/nhóm). TK ĐÃ CÓ → chỉ đổi token
// (trước config_save ghi đè luôn tên, nhóm "Thương hiệu", trạng thái tắt, thứ tự sếp đã sửa — nhãn lại ghi "lưu sẽ cập nhật token").
// 03/12: trả số kết nối Facebook bên Văn phòng AI máy chủ đã cập nhật luôn token (cùng System User) — để UI báo rõ.
export async function saveFoundAccounts(call, token, accounts) {
  const fresh = accounts.filter((a) => !a.added), old = accounts.filter((a) => a.added);
  let synced = 0;
  if (fresh.length) synced = Math.max(synced, Number((await call({ mode: "config_save", token, accounts: fresh }))?.officeSynced) || 0);
  for (const a of old) synced = Math.max(synced, Number((await call({ mode: "config_update", id: String(a.id).replace(/^act_/, ""), patch: { token } }))?.officeSynced) || 0);
  return synced;
}
