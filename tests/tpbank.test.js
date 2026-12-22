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
  it("tổng hợp tháng: thu gồm cả khoản chưa gán, nội bộ không tính; cần gán lấy cả tháng trước; tài khoản khác (14/12) cũng tính", () => {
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
    expect(b.thu).toBe(13000000); // gồm cả 9 triệu ở tài khoản ••2666 (từ 14/12 nối nhiều tài khoản)
    expect(b.chi).toBe(500000);
    expect(b.noiBo).toBe(500000);
    expect(b.byJob).toEqual({ p1: 3000000 });
    expect(b.byCat).toEqual({ "Đi lại": 300000 });
    expect(b.pending.map((r) => r.t.id).sort()).toEqual([2, 3, 6, 7]);
    expect(b.pending.at(-1).t.id).toBe(6); // khoản cũ nhất (tháng 11) nằm cuối
    expect(b.rows).toHaveLength(6);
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

  // 14/12: nhiều tài khoản (TPBank ••8888 + BIDV + MB…) gộp thống kê; chuyển giữa các tài khoản = nội bộ
  it("nhiều tài khoản: thu/chi gộp, xem riêng từng tài khoản được", () => {
    const B = (id, amount, content, tail, at = "2026-12-05T10:00:00+07:00", extra = {}) => ({ id, account_tail: tail, msg_id: `sepay:${id}`, amount, content, sent_at: at, ...extra });
    const txs = [B(1, 3000000, "NHAU PHI TRUONG", "8888"), B(2, 800000, "NAP XU 2BKIN", "4158"), B(3, -150000, "GRAB", "1234", undefined, { cat: "Đi lại" })];
    const all = monthBook(txs, P, "2026-12");
    expect(all.thu).toBe(3800000); expect(all.chi).toBe(150000);
    const bidv = monthBook(txs, P, "2026-12", "4158");
    expect(bidv.thu).toBe(800000); expect(bidv.rows).toHaveLength(1);
    expect(monthBook(txs, P, "2026-12", "1234").byCat).toEqual({ "Đi lại": 150000 });
  });
  it("chuyển giữa 2 tài khoản của sếp (−X rồi +X trong 3 phút) = nội bộ, không tính thu/chi — kể cả khi chỉ xem 1 tài khoản", () => {
    const B = (id, amount, tail, at) => ({ id, account_tail: tail, msg_id: `sepay:${id}`, amount, content: "CK", sent_at: at });
    const txs = [B(1, -5000000, "8888", "2026-12-06T10:00:00+07:00"), B(2, 5000000, "4158", "2026-12-06T10:01:00+07:00"), B(3, 1000000, "4158", "2026-12-06T12:00:00+07:00", )];
    const all = monthBook(txs, P, "2026-12");
    expect(all.noiBo).toBe(10000000); expect(all.thu).toBe(1000000); expect(all.chi).toBe(0);
    const one = monthBook(txs, P, "2026-12", "8888");
    expect(one.chi).toBe(0); expect(one.rows[0].kind).toBe("noibo");
  });
});

// 22/12: gán 1 khoản "TRINH XUAN QUANG chuyen tien" là Ăn uống từng kéo 21 khoản chuyển tiền khác (9,48tr) thành Ăn uống
describe("không học từ nội dung mặc định của app ngân hàng", () => {
  const book = (txs) => Object.fromEntries(monthBook(txs, P, "2026-12").rows.map((r) => [r.t.id, r]));
  it("chuyển tiền tên chính chủ: khoản khác để Cần xếp, khoản đã gán tay giữ nguyên", () => {
    const r = book([
      T(1, -330000, "TRINH XUAN QUANG chuyen tien", undefined, { cat: "Ăn uống" }),
      T(2, -5100000, "TRINH XUAN QUANG chuyen tien"),
      T(3, -499000, "Trinh Xuan Quang chuyen tien QR"),
    ]);
    expect(r[1]).toMatchObject({ kind: "chi", cat: "Ăn uống", auto: false });
    expect(r[2].kind).toBe("can");
    expect(r[3].kind).toBe("can");
  });
  it("tiền vào mang tên chính chủ không tự gán job; nội dung mặc định của khách vẫn học được", () => {
    const r = book([
      T(1, -50000, "TRINH XUAN QUANG chuyen tien"), T(2, -60000, "TRINH XUAN QUANG chuyen tien"),
      T(3, 19000000, "TRINH XUAN QUANG chuyen tien", undefined, { cat: "job:p2" }),
      T(4, 49051, "TRINH XUAN QUANG chuyen"),
      T(5, 6000000, "DO VAN LUAN chuyen tien", undefined, { cat: "job:p3" }),
      T(6, 6000000, "DO VAN LUAN chuyen tien"),
    ]);
    expect(r[4].kind).toBe("can");
    expect(r[6]).toMatchObject({ kind: "job", jobId: "p3", auto: true });
  });
  it("quẹt thẻ học theo nơi mua; nạp ví không học", () => {
    const r = book([
      T(1, -1000000, "GIAO DICH THE 2883 TAI OPENAI+14158799686US", undefined, { cat: "Tools" }),
      T(2, -500000, "GIAO DICH THE 1762 TAI OPENAI+14158799686US"),
      T(3, -90000, "GIAO DICH THE 2883 TAI PLX_HA NOI_CH 53HA NOIVN"),
      T(4, -34000, "NAP TIEN VI MOMO - 0900000000 - 111", undefined, { cat: "Ăn uống" }),
      T(5, -98000, "NAP TIEN VI MOMO - 0900000000 - 222"),
    ]);
    expect(r[2]).toMatchObject({ kind: "chi", cat: "Tools", auto: true });
    expect(r[3].kind).toBe("can");
    expect(r[5].kind).toBe("can");
  });
});

describe("22/12 khách trả gộp / qua tháng không cộng đôi", () => {
  const job = (id, cust, payments) => ({ id, customerId: cust, customerName: cust, name: id, status: "doing", installments: [{ id: "i1", amount: 0, payments }] });
  const bank = (id, amount, sent_at) => ({ id, account_tail: "8888", msg_id: `sepay:${id}`, amount, content: "CK", sent_at });
  it("2 đợt 5tr + 3tr, khách chuyển 1 lần 8tr → chỉ tính 8tr", () => {
    const PJ = [job("j1", "c1", [{ id: "a", amount: 5000000, date: "2026-12-05" }, { id: "b", amount: 3000000, date: "2026-12-06" }])];
    const b = monthBook([bank(1, 8000000, "2026-12-06T09:00:00+07:00")], PJ, "2026-12");
    expect(b.fromProject).toBe(0);
    expect(b.thu).toBe(8000000);
  });
  it("tổng trùng khớp nhưng là 2 khách khác nhau → không gộp", () => {
    const PJ = [job("j1", "c1", [{ id: "a", amount: 5000000, date: "2026-12-05" }]), job("j2", "c2", [{ id: "b", amount: 3000000, date: "2026-12-06" }])];
    expect(monthBook([bank(1, 8000000, "2026-12-06T09:00:00+07:00")], PJ, "2026-12").fromProject).toBe(8000000);
  });
  it("1 khoản ngân hàng không khớp được 2 lần thu ở 2 tháng", () => {
    const PJ = [job("j1", "c1", [{ id: "a", amount: 2000000, date: "2026-11-28" }, { id: "b", amount: 2000000, date: "2026-12-03" }])];
    const tx = [bank(1, 2000000, "2026-11-29T09:00:00+07:00")];
    expect(monthBook(tx, PJ, "2026-11").fromProject).toBe(0);
    expect(monthBook(tx, PJ, "2026-12").fromProject).toBe(2000000);
  });
});
