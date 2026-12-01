// 28/11 → 01/12 (CLS): lúc mới mở, chủ app chưa xác định (ownerId đang tải) → đoán theo lần trước trên máy này,
// CHỈ để giữ chỗ giao diện (thanh tab, khung chờ) cho trang khỏi nhảy. Quyền/dữ liệu vẫn theo isOwner thật.
import { useEffect } from "react";
import { useData } from "./store.jsx";

export function useOwnerUi() {
  const { isOwner, ownerId, myEmail = "" } = useData();
  const key = `qws_dash_owner_${myEmail}`;
  const ownerUi = ownerId ? isOwner : (() => { try { const v = localStorage.getItem(key); return v == null ? isOwner : v === "1"; } catch { return isOwner; } })();
  useEffect(() => { if (ownerId && myEmail) { try { localStorage.setItem(key, isOwner ? "1" : "0"); } catch { /* máy chặn bộ nhớ */ } } }, [ownerId, isOwner, myEmail, key]);
  return { ownerUi, pending: !ownerId };
}
