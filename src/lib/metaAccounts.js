// 02/12: lưu TK Meta tìm thấy từ token. TK mới → config_save (đủ tên/nhóm). TK ĐÃ CÓ → chỉ đổi token
// (trước config_save ghi đè luôn tên, nhóm "Thương hiệu", trạng thái tắt, thứ tự sếp đã sửa — nhãn lại ghi "lưu sẽ cập nhật token").
export async function saveFoundAccounts(call, token, accounts) {
  const fresh = accounts.filter((a) => !a.added), old = accounts.filter((a) => a.added);
  if (fresh.length) await call({ mode: "config_save", token, accounts: fresh });
  for (const a of old) await call({ mode: "config_update", id: String(a.id).replace(/^act_/, ""), patch: { token } });
}
