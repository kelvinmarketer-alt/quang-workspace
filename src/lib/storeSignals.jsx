// 02/12: thông báo nổi (toast) + trạng thái lưu (syncStatus) tách khỏi context dữ liệu chính (store.jsx).
// Trước đây 2 giá trị này nằm chung useData() → mỗi lần hiện/tắt thông báo hay đổi "Đang lưu" là CẢ APP vẽ lại.
// Giờ chỉ thành phần nào cần mới đăng ký: useToast() (ToastHost) · useSyncStatus() (huy hiệu lưu, Cài đặt).
// File riêng (không nằm trong store.jsx) để các bài kiểm thử giả lập store.jsx vẫn dùng được giá trị mặc định.
import { createContext, useContext } from "react";

const noop = () => {};
export const ToastCtx = createContext({ toast: null, setToast: noop, undoLast: noop });
export const SyncCtx = createContext("idle"); // idle | saving | error

export function useToast() { return useContext(ToastCtx); }
export function useSyncStatus() { return useContext(SyncCtx); }
