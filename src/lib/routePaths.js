// Đường dẫn → trang. Dùng chung cho app (routes.js: tải sẵn khi bấm) và lúc build (vite.routePreload.js: xin mã trang ngay từ index.html).
export const PATH_PAGE = { "": "Dashboard", "bao-cao": "Reports", "khach-hang": "Customers", "du-an": "Customers", "don-hang": "Customers", "ke-toan": "Ketoan", "chi-phi": "Ketoan", "quy": "Ketoan", "quy-thong-ke": "Ketoan", "tai-san": "Ketoan", "cong-viec": "Tasks", "lich": "Tasks", "coin": "Coin", "thi-truong": "Market", "quang-cao": "Ads", "tai-nguyen": "Resources", "website": "Web", "fanpage": "Fanpage", "tai-khoan": "Vault", "kho-tai-lieu": "Library", "suc-khoe": "Health", "an-gi": "Places", "cai-dat": "Settings", "thuong-hieu": "OfficePage", "tien-do": "OfficePage", "ket-noi": "OfficePage", "automation": "AutomationAdmin", "2bkin-edit": "EditAdmin" };

// File nguồn (trong src/) mà mỗi trang cần ngay khi mở — gồm cả trang con mặc định
export const PAGE_FILES = {
  Dashboard: ["pages/Dashboard.jsx"], Customers: ["pages/Customers.jsx"], Ketoan: ["pages/Ketoan.jsx"], Tasks: ["pages/Tasks.jsx"],
  Coin: ["pages/Coin.jsx", "pages/CoinOverview.jsx"], Market: ["pages/Market.jsx", "pages/CoinMarket.jsx"], Ads: ["pages/Ads.jsx"],
  Vault: ["pages/Vault.jsx"], Resources: ["pages/Resources.jsx"], Settings: ["pages/Settings.jsx"], Web: ["pages/Web.jsx"],
  Fanpage: ["pages/Fanpage.jsx"], Reports: ["pages/Reports.jsx"], Library: ["pages/Library.jsx"], Health: ["pages/Health.jsx"], Places: ["pages/Places.jsx"],
  OfficePage: ["office/OfficePage.jsx"], AutomationAdmin: ["pages/AutomationAdmin.jsx"], EditAdmin: ["pages/EditAdmin.jsx"],
};
// Đường dẫn mở thẳng vào một thẻ con tải riêng
export const PATH_EXTRA = { "quy": ["pages/Funds.jsx"], "tai-san": ["pages/Assets.jsx"] };
