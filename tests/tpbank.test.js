// 11/12: Quỹ công ty = TPBank ••8888 — tiền vào tự gán job, tiền ra tự xếp loại, chưa được thì vào "Cần anh gán"
import { describe, it, expect } from "vitest";
import { matchJob, classify, monthBook, projectReceipts, learnJobs, learnCats, NOI_BO, THU_KHAC } from "../src/lib/tpbank.js";

const P = [
  { id: "p1", customerId: "c1", customerName: "Nhậu Phi Trường", name: "Ads tháng 12", status: "doing", installments: [{ amount: 8000000, collected: 0 }] },
  { id: "p2", customerId: "c2", customerName: "Mê Philippines", name: "SEO web", status: "done", installments: [] },
  { id: "p3", customerId: "c3", customerName: "Lina", name: "Ads Lina T11", status: "done", installments: [{ amount: 5000000, collected: 5000000 }] },
  { id: "p4", customerId: "c3", customerName: "Lina", name: "Ads Lina T12", status: "doing", installments: [{ amount: 6000000, collected: 0 }] },
];
const T = (id, amount, content, sent_at = "2026-12-05T10:00:00+07:00", extra = {}) => ({ id, account_tail: "8888", msg_id: `sepay:${id}`, amount, content, sent_at, ...extra });

describe("Quỹ công ty TPBank", () => {
  it("tiền vào: khớp tên khách (không dấu, chữ hoa) → gán đúng job", () => {
    expect(matchJob(T(1, 3000000, "NHAU PHI TRUONG CK TIEN ADS"), P, new Map())).toEqual({ id: "p1", how: "tên" });
  });
  it("tên job chung chung không làm khớp nhầm khách khác", () => {
    const P2 = [{ id: "a", customerId: "x", customerName: "Nhậu Phi Trường", name: "Ads tháng 12", status: "doing", installments: [] }, { id: "b", customerId: "y", customerName: "Lina", name: "Ads Lina T12", status: "doing", installments: [] }];
    expect(matchJob(T(20, 6000000, "LINA CHUYEN TIEN ADS THANG 12"), P2, new Map())).toEqual({ id: "b", how: "tên" });
    expect(matchJob(T(21, 6000000, "CHUYEN TIEN ADS THANG 12"), P2, new Map())).toBeNull();
  });
  it("cùng khách nhiều job: ưu tiên job còn nợ đúng số tiền, rồi job đang làm", () => {
    expect(matchJob(T(2, 6000000, "LINA THANH TOAN"), P, new Map())).toEqual({ id: "p4", how: "số tiền" });
    expect(matchJob(T(3, 1234000, "LINA THANH TOAN"), P, new Map())).toEqual({ id: "p4", how: "đang làm" });
  });
  it("không khớp gì → null; tên khách khác nhau cùng xuất hiện → chỉ gợi ý, không tự gán", () => {
    expect(matchJob(T(4, 500000, "NGUYEN VAN A CHUYEN TIEN"), P, new Map())).toBeNull();
    const m = matchJob(T(5, 500000, "NHAU PHI TRUONG VA ME PHILIPPINES"), P, new Map());
    expect(m.id).toBeUndefined(); expect(m.candidates.sort()).toEqual(["p1", "p2"]);
  });
  it("học từ khoản đã gán tay: nội dung giống → tự gán job đó", () => {
    const learned = learnJobs([T(6, 2000000, "NGUYEN VAN A CHUYEN TIEN", undefined, { cat: "job:p2" })]);
    expect(matchJob(T(7, 900000, "NGUYEN VAN A chuyen tien lan 2"), P, learned)).toEqual({ id: "p2", how: "học" });
  });
  it("phân loại: gán tay thắng tự động; Nội bộ / Thu khác; tiền ra học danh mục", () => {
    const ctx = { projects: P, learnedJobs: new Map(), learnedCats: learnCats([T(8, -50000, "GRAB FOOD 123", undefined, { cat: "Ăn uống" })]) };
    expect(classify(T(9, 3000000, "NHAU PHI TRUONG", undefined, { cat: "job:p3" }), ctx)).toMatchObject({ kind: "job", jobId: "p3", auto: false });
    expect(classify(T(10, 100000, "HOAN TIEN", undefined, { cat: THU_KHAC }), ctx).kind).toBe("khac");
    expect(classify(T(11, -100000, "CK sang MoMo", undefined, { cat: NOI_BO }), ctx).kind).toBe("noibo");
    expect(classify(T(12, -70000, "GRAB FOOD 456"), ctx)).toMatchObject({ kind: "chi", cat: "Ăn uống", auto: true });
    expect(classify(T(13, -70000, "THANH TOAN QR"), ctx).kind).toBe("can");
  });
  it("tổng hợp tháng: thu gồm cả khoản chưa gán, nội bộ không tính; cần gán lấy cả tháng trước; TK khác bỏ qua", () => {
    const txs = [
      T(1, 3000000, "NHAU PHI TRUONG"),
      T(2, 1000000, "AI DO CHUYEN"),
      T(3, -200000, "MUA DO"),
      T(4, -500000, "CK sang tiet kiem", undefined, { cat: NOI_BO }),
      T(5, -300000, "GRAB", undefined, { cat: "Đi lại" }),
      T(6, 700000, "KHACH CU", "2026-11-20T10:00:00+07:00"),
      { ...T(7, 9000000, "TCB khac"), account_tail: "2666" },
      { ...T(8, null, "Chốt số dư"), msg_id: "snap:8888:x", balance: 1 },
    ];
    const b = monthBook(txs, P, "2026-12");
    expect(b.thu).toBe(4000000);
    expect(b.chi).toBe(500000);
    expect(b.noiBo).toBe(500000);
    expect(b.byJob).toEqual({ p1: 3000000 });
    expect(b.byCat).toEqual({ "Đi lại": 300000 });
    expect(b.pending.map((r) => r.t.id).sort()).toEqual([2, 3, 6]);
    expect(b.pending.at(-1).t.id).toBe(6); // khoản cũ nhất (tháng 11) nằm cuối
    expect(b.rows).toHaveLength(5);
  });

  // 14/12: tiền sếp đã nhận ghi ở dự án nhưng SePay chưa báo vẫn phải hiện ở Thu theo job
  it("lần thu ghi ở dự án (chưa có tiền về TPBank) vẫn tính vào thu tháng, gắn đúng job", () => {
    const PJ = [{ id: "p9", customerName: "Khách Z", name: "Ads Z", installments: [{ id: "i1", amount: 5000000, payments: [{ id: "a", date: "2026-12-08", amount: 2000000, note: "tiền mặt" }, { id: "b", date: "2026-11-30", amount: 900000 }] }] }];
    expect(projectReceipts(PJ, "2026-12")).toHaveLength(1);
    const b = monthBook([T(1, 3000000, "AI DO CHUYEN")], PJ, "2026-12");
    expect(b.thu).toBe(5000000);
    expect(b.byJob).toEqual({ p9: 2000000 });
    expect(b.fromProject).toBe(2000000);
    expect(b.rows.find((r) => r.fromProject)).toMatchObject({ kind: "job", jobId: "p9", dir: "in" });
  });
  it("lần thu ở dự án đã có khoản tiền vào cùng số tiền từ ngân hàng → không cộng đôi", () => {
    const PJ = [{ id: "p9", customerName: "Khách Z", name: "Ads Z", installments: [{ id: "i1", amount: 5000000, payments: [{ id: "a", date: "2026-12-08", amount: 2000000 }] }] }];
    const b = monthBook([T(1, 2000000, "KHACH Z CK", "2026-12-09T10:00:00+07:00")], PJ, "2026-12");
    expect(b.thu).toBe(2000000);
    expect(b.fromProject).toBe(0);
    expect(b.rows).toHaveLength(1);
  });
});
