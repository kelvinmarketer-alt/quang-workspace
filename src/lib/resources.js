// Nhận diện loại tài nguyên online từ link + icon/màu tương ứng
import { FileSpreadsheet, FileText, Presentation, HardDrive, Folder, Youtube, Facebook, Palette, BookOpen, Globe, Image } from "lucide-react";

export const RES_TYPES = {
  sheet: { label: "Google Sheet", icon: FileSpreadsheet, tone: "emerald" },
  doc: { label: "Google Doc", icon: FileText, tone: "sky" },
  slide: { label: "Slide", icon: Presentation, tone: "amber" },
  drive: { label: "Google Drive", icon: HardDrive, tone: "indigo" },
  figma: { label: "Figma", icon: Palette, tone: "violet" },
  canva: { label: "Canva", icon: Palette, tone: "teal" },
  notion: { label: "Notion", icon: BookOpen, tone: "slate" },
  youtube: { label: "YouTube", icon: Youtube, tone: "rose" },
  facebook: { label: "Facebook", icon: Facebook, tone: "sky" },
  image: { label: "Ảnh", icon: Image, tone: "pink" },
  folder: { label: "Thư mục", icon: Folder, tone: "amber" },
  web: { label: "Web / Khác", icon: Globe, tone: "slate" },
};
export const RES_TYPE_KEYS = Object.keys(RES_TYPES);

// 03/12: link mở được an toàn — thiếu "https://" thì thêm (trước "drive.google.com/…" mở thành đường dẫn trong app),
// scheme lạ (javascript:, data:, file:…) hoặc chữ không phải link → "" (không mở). Dùng cho Tài nguyên + Thương hiệu 360.
export function safeHref(url) {
  const u = String(url || "").trim();
  if (!u) return "";
  if (/^https?:\/\/[^\s/]+\.[^\s]+/i.test(u) || /^https?:\/\/localhost/i.test(u)) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u) && !/^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(u)) return "";
  return /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#][^\s]*)?$/.test(u) ? "https://" + u : "";
}

export function hostOf(url) {
  try { return new URL(/^https?:\/\//i.test(url) ? url : "https://" + url).hostname.replace(/^www\./, ""); }
  catch { return ""; }
}

export function detectResType(url) {
  const u = (url || "").toLowerCase();
  const has = (s) => u.includes(s);
  if (has("docs.google.com/spreadsheets") || has("/spreadsheets/")) return "sheet";
  if (has("docs.google.com/document") || has("/document/d/")) return "doc";
  if (has("docs.google.com/presentation") || has("/presentation/")) return "slide";
  if (has("drive.google.com")) return has("/folders/") ? "folder" : "drive";
  if (has("figma.com")) return "figma";
  if (has("canva.com")) return "canva";
  if (has("notion.so") || has("notion.site")) return "notion";
  if (has("youtube.com") || has("youtu.be")) return "youtube";
  if (has("facebook.com") || has("fb.com") || has("fb.watch")) return "facebook";
  if (has("dropbox.com") || has("mega.nz") || has("mega.io") || has("mediafire") || has("1drv.ms") || has("onedrive")) return "folder";
  if (/\.(png|jpe?g|gif|webp|svg|heic)(\?|$)/i.test(u)) return "image";
  return "web";
}

// 03/12: kiểm + chuẩn hoá form 1 tài nguyên trước khi lưu → { data } hoặc { error } (câu tiếng Việt).
// Link tuỳ chọn (tài khoản app không có URL vẫn lưu được) nhưng đã nhập thì phải là link mở được.
export function normalizeResource(f) {
  const raw = String(f?.url || "").trim(), title = String(f?.title || "").trim(), user = String(f?.username || "").trim();
  if (!raw && !title && !user) return { error: "Cần ít nhất link, tên gọi hoặc tài khoản" };
  const url = raw ? safeHref(raw) : "";
  if (raw && !url) return { error: "Link chưa đúng — dán link dạng https://… (hoặc bỏ trống nếu chỉ lưu tài khoản)" };
  return { data: { ...f, url, title: title || (url ? guessTitle(url) : user || "Tài khoản") } };
}

// Dán nhiều dòng "Tên | link" hoặc "link" → { items, bad } — dòng không phải link vào `bad` (báo cho người dán, không lưu)
export function parseResourceLines(text) {
  const items = [], bad = [];
  for (const line of String(text || "").split("\n").map((l) => l.trim()).filter(Boolean)) {
    let title = "", raw = line;
    const m = line.split("|"); if (m.length >= 2) { title = m[0].trim(); raw = m.slice(1).join("|").trim(); }
    const url = safeHref(raw);
    if (!url) { bad.push(line); continue; }
    items.push({ title: title || guessTitle(url), url, type: detectResType(url) });
  }
  return { items, bad };
}

// Gợi ý tiêu đề từ link (khi user dán mà chưa đặt tên)
export function guessTitle(url) {
  const h = hostOf(url);
  const t = RES_TYPES[detectResType(url)]?.label || "Link";
  return h ? `${t} · ${h}` : t;
}
