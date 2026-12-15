import { useEffect, useState } from "react";
import { Sparkles, Send, X, FileSpreadsheet } from "lucide-react";
import { supabase } from "../lib/supabase.js";
import { createTask } from "../lib/data.jsx";
import { useAttachments, AttachButton, AttachList } from "./Attachments.jsx";
import { toast } from "./dialog.jsx";

// AI LẬP CHỈ TIÊU & KẾ HOẠCH THEO KÊNH TỪ KẾ HOẠCH SẾP GỬI (sếp góp ý 14/10/2026): ảnh / file / mô tả / link Google Sheet
// → giao NV Chiến lược MKT đọc, điền mục tiêu từng kênh (+ lịch việc theo ngày nếu có) bằng `office.mjs brand plan` → hiện ở đây dạng CHỜ SẾP DUYỆT.
// Chỉ tiêu đã duyệt không bị đè: mức mới hiện "AI đề xuất: X [Áp dụng] [Bỏ]".
const AGENT = "11-chien-luoc-mkt";
const input = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400";

export const planTaskText = ({ brand, desc, sheet, redo }) => `${redo ? "Làm lại" : "Lập"} chỉ tiêu & kế hoạch theo kênh cho ${brand} từ kế hoạch sếp gửi
${desc ? `\nSếp ghi: ${desc}\n` : ""}${sheet ? `\nGoogle Sheet kế hoạch: ${sheet}\nĐọc: \`node ../../runner/office.mjs sheet "${sheet}"\` (thêm --tab "…" nếu cần tab khác)\n` : ""}
Cách làm:
1. Đọc kế hoạch (ảnh / file đính kèm / Sheet / mô tả trên). Xem chỉ tiêu đang có + mã kênh + danh sách chỉ số: \`node ../../runner/office.mjs brand plan "${brand}"\`.
2. Điền từng kênh (web, ads, page, local, video, msg, sale, other):
   - chỉ tiêu SỐ LƯỢNG việc / tháng: {"kenh","loai":"qty","ten","muc"} — tên việc ngắn, giống tên đang có nếu cùng việc;
   - chỉ tiêu HIỆU QUẢ: {"kenh","loai":"metric","chi_so":"<mã trong danh sách>","muc"} — tiền ghi số đồng, % ghi số phần trăm.
   CHỈ lấy số có trong kế hoạch sếp gửi. Mục kế hoạch không ghi số / không khớp chỉ số nào → KHÔNG bịa, liệt kê ở phần trả lời.
3. Kế hoạch có lịch theo ngày → "lich": [{"kenh","hang_muc":"<tên chỉ tiêu số lượng>","ngay":"YYYY-MM-DD","viec","nguoi"}].
4. Lưu: \`node ../../runner/office.mjs brand plan "${brand}" --json-file ke-hoach.json\` ("nguon": mô tả ngắn nguồn kế hoạch). Lưu xong = CHỜ SẾP DUYỆT trên web, không tự duyệt.

Kết quả muốn nhận: trả lời ngắn — mỗi kênh mấy chỉ tiêu (số), mấy việc lên lịch, ≤ 3 mục kế hoạch thiếu số cần sếp bổ sung.`;

export default function PlanImport({ brand, onClose, redo }) {
  const att = useAttachments();
  const [desc, setDesc] = useState(redo ? "Làm lại đề xuất: " : ""), [sheet, setSheet] = useState(""), [sa, setSa] = useState(""), [busy, setBusy] = useState(false);
  useEffect(() => { supabase.from("office_google").select("sa_email").maybeSingle().then(({ data }) => setSa(data?.sa_email || "")); }, []);
  const send = async () => {
    const ok = att.items.some((i) => i.status === "ok");
    if (!desc.trim() && !sheet.trim() && !ok) return toast("Gửi ít nhất 1 thứ: mô tả, ảnh / file, hoặc link Sheet kế hoạch", "err");
    if (sheet && !/docs\.google\.com\/spreadsheets\/d\//.test(sheet)) return toast("Link Sheet phải dạng docs.google.com/spreadsheets/d/…", "err");
    setBusy(true);
    try {
      const t = await createTask({ text: planTaskText({ brand: brand.name, desc: desc.trim(), sheet: sheet.trim(), redo }) + att.markdown(), assignee: AGENT, priority: "thuong", kind: "viec" });
      toast("Đã giao NV Chiến lược MKT — ~5–10 phút chỉ tiêu hiện ở đây dạng chờ duyệt");
      att.clear(); onClose?.(t?.id);
    } catch (e) { toast(e.message, "err"); }
    setBusy(false);
  };
  return (
    <div className="card space-y-2 border-2 border-violet-200 p-4" {...att.bind}>
      <div className="flex items-center gap-2"><Sparkles size={16} className="text-violet-600" /><span className="text-sm font-extrabold text-slate-800">{redo ? "Yêu cầu AI đề xuất lại" : "AI lập chỉ tiêu từ kế hoạch của bạn"}</span>
        <button onClick={() => onClose?.()} aria-label="Đóng" className="ml-auto grid h-9 w-9 place-items-center rounded-lg text-slate-400 hover:bg-slate-100"><X size={16} /></button></div>
      <p className="text-[12px] text-slate-500">Gửi kế hoạch sơ bộ bằng <b>ảnh</b> (chụp / dán Ctrl+V), <b>file</b> (Excel, PDF, Word), <b>link Google Sheet</b> hoặc <b>mô tả</b>. AI đọc rồi điền mục tiêu + kế hoạch từng kênh → hiện ở đây <b>chờ bạn duyệt</b>; chỉ tiêu đã duyệt không bị đè.</p>
      <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={4} placeholder={"Vd: Tháng 11 web 12 bài SEO, 4 bài tối ưu; fanpage 25 bài + 8 reels; QC ngân sách 15tr, 80 tin nhắn, chi phí/tin ≤ 150k…\n(dán ảnh kế hoạch vào đây cũng được)"} className={input} />
      <div className="flex flex-wrap items-center gap-2">
        <AttachButton att={att} />
        <div className="flex min-w-0 flex-[1_1_260px] items-center gap-1.5"><FileSpreadsheet size={16} className="shrink-0 text-emerald-600" /><input value={sheet} onChange={(e) => setSheet(e.target.value)} placeholder="Link Google Sheet kế hoạch (không bắt buộc)" aria-label="Link Google Sheet kế hoạch" className={input} /></div>
      </div>
      {sheet && <div className="text-xs text-slate-500">Sheet cần chia sẻ quyền <b>Người xem</b> cho email máy: <b className="select-all break-all font-mono">{sa || "(kết nối Google ở Kết nối → Google)"}</b></div>}
      <AttachList att={att} />
      <div className="flex justify-end">
        <button disabled={busy || att.uploading} onClick={send} className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-violet-600 px-4 text-sm font-bold text-white disabled:opacity-50"><Send size={15} />{busy ? "Đang gửi…" : att.uploading ? "Đang tải file…" : "Gửi cho AI lập kế hoạch"}</button>
      </div>
    </div>
  );
}
