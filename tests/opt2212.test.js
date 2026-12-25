// 22/12: 8 việc tối ưu — số cũ khi lỗi, gộp dòng nhắc nợ, chữ hiện sớm, tải sẵn bản mới, tiền về chưa ghi đợt
import { describe, it, expect } from "vitest";
import { okStamps, staleAt, adsSpendSummary } from "../src/lib/reports.js";
import { groupReceivables } from "../src/lib/selectors.js";
import { missingInstallments, monthBook, receiptInstallment, txTitle, jobName } from "../src/lib/tpbank.js";
import { pickPreload } from "../src/lib/preloadNew.js";
import { cssAfterShell } from "../vite.routePreload.js";

describe("số cũ kèm giờ khi kênh lỗi", () => {
  const old = { at: 1000, failed: [], ads: [{ spend: 100, prevSpend: 80 }], web: [], pages: [] };
  it("nhóm lỗi giữ giờ cũ, nhóm tải được lấy giờ mới", () => {
    const v = okStamps(old, { failed: ["ads"], web: [], pages: [] }, 5000);
    expect(v).toEqual({ ads: 1000, web: 5000, pages: 5000 });
  });
  it("có số cũ → trả số + giờ; chưa từng có → vẫn không có số", () => {
    const data = { ads: old.ads, errors: ["Quảng cáo: x"], failed: ["ads"], okAt: { ads: 1000 } };
    expect(adsSpendSummary(data)).toEqual({ spend: 100, prev: 80, error: true, staleAt: 1000 });
    expect(staleAt(data)).toBe(1000);
    const none = { ads: [], errors: ["Quảng cáo: x"], failed: ["ads"], okAt: {} };
    expect(adsSpendSummary(none)).toEqual({ spend: null, prev: null, error: true });
    expect(staleAt(none)).toBeNull();
  });
});

describe("gộp dòng nhắc thu nợ", () => {
  it("2 đợt cùng khách + dự án → 1 dòng, cộng tiền, ngày cũ nhất", () => {
    const g = groupReceivables([
      { customerName: "A", projectName: "P", debt: 450, date: "2026-07-24" },
      { customerName: "A", projectName: "P", debt: 450, date: "2026-09-17" },
      { customerName: "B", projectName: "P", debt: 10, date: "2026-10-01" },
    ]);
    expect(g.length).toBe(2);
    expect(g[0]).toMatchObject({ debt: 900, count: 2, date: "2026-07-24" });
  });
});

describe("tiền về chưa ghi đợt", () => {
  const tx = (id, amount, cat) => ({ id, msg_id: "sepay:" + id, account_tail: "8888", amount, content: "x", sent_at: "2026-12-16T10:00:00+07:00", cat });
  const P = [
    { id: "a", customerName: "A", name: "j", installments: [{ date: "2026-11-05", amount: 500, collected: 200 }] },
    { id: "b", customerName: "B", name: "j", installments: [{ date: "2026-12-01", amount: 100, collected: 100 }] },
    { id: "c", customerName: "C", name: "j", installments: [{ date: "2026-11-01", amount: 100, collected: 100, payments: [{ date: "2026-12-10", amount: 100 }] }] },
  ];
  it("chỉ báo job không có đợt và không có lần thu trong tháng", () => {
    const txs = [tx(1, 1000, "job:a"), tx(2, 100, "job:b"), tx(3, 100, "job:c")];
    const list = missingInstallments(monthBook(txs, P, "2026-12"), P, "2026-12");
    expect(list.map((x) => [x.id, x.amount, x.date, x.debt])).toEqual([["a", 1000, "2026-12-16", 300]]);
  });
  it("đợt tạo ra: đã nhận đủ, không ghi lần thu (tránh cộng đôi với ngân hàng)", () => {
    const i = receiptInstallment(4200000, "2026-12-16", " ghi ");
    expect(i).toMatchObject({ label: "Th12/2026", amount: 4200000, collected: 4200000, note: "ghi" });
    expect(i.payments).toBeUndefined();
  });
});

describe("chữ 'Đang mở…' hiện trước khi CSS tải xong", () => {
  it("CSS chính chuyển xuống cuối body, sau vòng chờ", () => {
    const html = '<head>\n    <script type="module" crossorigin src="/assets/index-a.js"></script>\n    <link rel="stylesheet" crossorigin href="/assets/index-b.css">\n  </head>\n  <body>\n    <div id="root">Đang mở…</div>\n  </body>';
    const out = cssAfterShell(html);
    expect(out.indexOf("index-b.css")).toBeGreaterThan(out.indexOf("Đang mở"));
    expect(out.match(/index-b\.css/g).length).toBe(1);
  });
});

describe("tải sẵn bản mới", () => {
  it("chỉ tải file mới của những phần máy này đã dùng", () => {
    const list = ["/assets/Dashboard-bbbbbbbb.js", "/assets/Coin-cccccccc.js", "/assets/react-same1234.js", "/assets/index-n_-w1234.css"];
    const cached = ["/assets/Dashboard-aaaaaaaa.js", "/assets/react-same1234.js", "/assets/index-old-1234.css"];
    expect(pickPreload(list, cached)).toEqual(["/assets/Dashboard-bbbbbbbb.js", "/assets/index-n_-w1234.css"]);
  });
});

describe("nội dung giao dịch rút gọn", () => {
  const out = (content) => txTitle({ content, amount: -1000 });
  it("nạp ví / quẹt thẻ / câu chuyển tiền mặc định → chữ ngắn", () => {
    expect(out("NAP TIEN VI MOMO - 0900000000 - 163381578149")).toBe("Nạp ví MoMo");
    expect(out("GIAO DICH THE 1234 TAI MM* GOOGLE *ADWS12281063VN")).toBe("Google Ads");
    expect(out("GIAO DICH THE 1234 TAI OPENAI*CHATGPT")).toBe("OPENAICHATGPT");
    expect(out("NGUYEN VAN AN CHUYEN KHOAN-241226-10:56:51 663")).toBe("Chuyển tiền"); // mã ngày giờ cuối câu
    expect(out("Nguyen Van An chuyen tien QR")).toBe("Chuyển tiền QR");
    expect(out("NGUYEN VAN AN chuyen tien")).toBe("Chuyển tiền");
  });
  it("nội dung có ý nghĩa và khoản tiền VÀO giữ nguyên", () => {
    expect(out("Tra no anh Nam chuyen tien")).toBe("Tra no anh Nam chuyen tien");
    expect(out("ban quang chuc mung")).toBe("ban quang chuc mung");
    expect(txTitle({ content: "NGUYEN VAN AN chuyen tien", amount: 5000 })).toBe("NGUYEN VAN AN chuyen tien");
    expect(txTitle({ content: "", amount: -1 })).toBe("—");
  });
});

describe("tên job không lặp tên khách", () => {
  it("dự án trùng hoặc đã chứa tên khách → chỉ hiện tên dự án", () => {
    expect(jobName("Nông sản A", "Nông sản A")).toBe("Nông sản A");
    expect(jobName("VTY", "GG ads - VTY")).toBe("GG ads - VTY");
    expect(jobName("XKLĐ VHC", "GG ads VHC")).toBe("XKLĐ VHC · GG ads VHC");
  });
});
