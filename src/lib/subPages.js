import { Gem, PiggyBank, BarChart3, HandCoins, Moon, Dumbbell, Utensils, CalendarDays } from "lucide-react";

// Thẻ con của các trang, để ô tìm kiếm (⌘K) mở thẳng đúng chỗ. `words`: chữ hay gõ, KHÔNG dấu, khớp theo đầu từ.
const openKt = (tab) => () => { // /ke-toan nhớ thẻ xem lần trước → ghi trước thẻ cần mở, và báo cho trang đang mở sẵn
  try { localStorage.setItem("qws_kt_tab", tab); } catch { /* bỏ qua */ }
  window.dispatchEvent(new CustomEvent("qws-kt-tab", { detail: tab }));
};
const SUB = [
  { nav: "/ke-toan", to: "/tai-san", label: "Tài sản", parent: "Kế toán", icon: Gem, owner: true, words: "tai san rong tiet kiem khoan no vay vang nha xe" },
  { nav: "/ke-toan", to: "/quy", label: "Thu chi", parent: "Kế toán", icon: PiggyBank, words: "thu chi phi quy tieu ngan hang tpbank momo sepay danh muc an uong giao dich so du" },
  { nav: "/ke-toan", to: "/ke-toan", label: "Thu nhập", parent: "Kế toán", icon: BarChart3, words: "thu nhap doanh loi nhuan luong", before: openKt("report") },
  { nav: "/ke-toan", to: "/cong-no", label: "Công nợ", parent: "Kế toán", icon: HandCoins, words: "cong no khach thu hoi" },
  { nav: "/suc-khoe", to: "/suc-khoe?tab=ngu", label: "Giấc ngủ", parent: "Sức khoẻ", icon: Moon, owner: true, words: "giac ngu nhat ky nhip tim" },
  { nav: "/suc-khoe", to: "/suc-khoe?tab=gym", label: "Tập gym", parent: "Sức khoẻ", icon: Dumbbell, owner: true, words: "tap gym lich bai buoc chan" },
  { nav: "/suc-khoe", to: "/suc-khoe?tab=an", label: "Ăn uống", parent: "Sức khoẻ", icon: Utensils, owner: true, words: "an uong calo mon can nang nuoc" },
  { nav: "/cong-viec", to: "/lich", label: "Lịch", parent: "Công việc & Lịch", icon: CalendarDays, words: "cong viec lich su kien gio sinh nhat am nhac" },
];

// tokens: chữ đã bỏ dấu, tách theo khoảng trắng. Mọi chữ phải là ĐẦU một từ trong `words` (gõ "no" không ra "nông", "nội").
export function findSubPages(tokens, { navItems = [], isOwner = false }) {
  if (!tokens.length || tokens.join("").length < 2) return [];
  return SUB.filter((s) => (!s.owner || isOwner) && navItems.some((n) => n.to === s.nav) && tokens.every((t) => ` ${s.words}`.includes(` ${t}`)));
}
