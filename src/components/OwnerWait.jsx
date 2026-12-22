// 22/12: chưa tải xong "ai là chủ" thì trang riêng của chủ CHỜ, không đoán là "không có quyền" (trước chớp màn sai 0,3–1,5 giây).
import { useSyncStatus } from "../lib/storeSignals.jsx";

export default function OwnerWait() {
  const sync = useSyncStatus();
  return (
    <div role="status" className="flex flex-col items-center gap-3 py-24">
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-200 border-t-indigo-500" />
      <div className="text-[13px] font-semibold text-slate-500">{sync === "error" ? "Chưa nối được máy chủ, đang thử lại…" : "Đang tải dữ liệu…"}</div>
    </div>
  );
}
