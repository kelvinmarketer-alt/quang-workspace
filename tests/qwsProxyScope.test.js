// 03/12: kiểm thử phạm vi thành viên PHÍA MÁY CHỦ (supabase/functions/qws-proxy/scope.js) — trước không có bài kiểm nào.
// Dữ liệu giả: khách / thương hiệu / page / web đều là tên mẫu.
import { describe, it, expect } from "vitest";
import {
  squash, featureOf, accessOf, findMember, inScope, linked, domainOf, propDomain, inScopeProp, inScopePage, inScopeAdAcc,
  buildScope, selectedBrands, GRAPH_PARAMS, setParams, stripParams, asksToken, fbPathOk, fbadsPathOk, graphPath, scrub,
  isTokenError, batchBody, batchItem,
} from "../supabase/functions/qws-proxy/scope.js";

const customers = [{ id: "c1", name: "Quán Mẫu Một" }, { id: "c2", name: "Cửa Hàng Hai" }];
const brands = [
  { id: "b1", name: "Quán Mẫu", keywords: "quanmau, mau mot", qws_customer_id: null, client_id: "k1" },
  { id: "b2", name: "Thương hiệu Khác", keywords: "khac", qws_customer_id: "c1", client_id: "k2" },
  { id: "b3", name: "Cửa Hàng Hai", keywords: "", qws_customer_id: "c2", client_id: "k3" },
];
const scopeC1 = (over = {}) => buildScope({ all: false, customers: ["c1"] }, { customers, brands, refs: ["act_111"], ...over });

describe("squash — bỏ dấu, bỏ khoảng trắng", () => {
  it("tiếng Việt có dấu, đ", () => expect(squash("Đồ Ăn  Ngon-Số 1")).toBe("doanngonso1"));
  it("rỗng / null", () => { expect(squash(null)).toBe(""); expect(squash(undefined)).toBe(""); });
});

describe("featureOf / accessOf — quyền kiểu mới + kiểu cũ (perms[])", () => {
  it("hành động → mục quyền", () => {
    expect(featureOf("google_batch")).toBe("web");
    expect(featureOf("google_props")).toBe("web");
    expect(featureOf("fbads")).toBe("ads");
    expect(featureOf("fbads_batch")).toBe("ads");
    expect(featureOf("fb")).toBe("fanpage");
    expect(featureOf("fb_pages")).toBe("fanpage");
    expect(featureOf(undefined)).toBe("fanpage");
  });
  it("access[] (mới) thắng perms[] (cũ)", () => {
    expect(accessOf({ access: { ads: "none" }, perms: ["ads"] }, "ads")).toBe("none");
    expect(accessOf({ access: { web: "edit" } }, "web")).toBe("edit");
  });
  it("chỉ có perms[] → có tên mục = xem", () => {
    expect(accessOf({ perms: ["fanpage"] }, "fanpage")).toBe("view");
    expect(accessOf({ perms: ["fanpage"] }, "web")).toBe("none");
  });
  it("không phải thành viên → none", () => { expect(accessOf(null, "ads")).toBe("none"); expect(accessOf({}, "ads")).toBe("none"); });
  it("findMember không phân biệt hoa thường", () => {
    const m = [{ email: "NV@Example.com", perms: ["web"] }];
    expect(findMember(m, "nv@example.com")).toBe(m[0]);
    expect(findMember(m, "khac@example.com")).toBe(null);
    expect(findMember(null, "nv@example.com")).toBe(null);
  });
});

describe("buildScope — dựng phạm vi thành viên", () => {
  it("không giới hạn (all !== false) → null", () => {
    expect(buildScope({ all: true, customers: ["c1"] }, { customers })).toBe(null);
    expect(buildScope(null, { customers })).toBe(null);
    expect(buildScope({ all: false }, { customers })).toBe(null);
  });
  it("từ khoá: tên khách + thương hiệu khớp tên + thương hiệu gắn id + keywords (≥3 ký tự)", () => {
    const s = scopeC1();
    expect(s.custs.has("c1")).toBe(true);
    expect(s.keys).toEqual(expect.arrayContaining(["quanmaumot", "quanmau", "maumot", "thuonghieukhac", "khac"]));
    expect(s.keys).not.toContain("cuahanghai");
    expect(s.refs.has("111")).toBe(true); // bỏ tiền tố act_
  });
  it("selectedBrands: gắn qws_customer_id hoặc tên chứa nhau", () => {
    const ids = new Set(["c1"]);
    expect(selectedBrands(ids, ["Quán Mẫu Một"], brands).map((b) => b.id)).toEqual(["b1", "b2"]);
  });
});

describe("inScope / linked — gắn tay thắng đoán tên", () => {
  it("scope null = không giới hạn", () => expect(inScope(null, "bất kỳ")).toBe(true));
  it("khớp ref nguồn (có/không act_)", () => { expect(inScope(scopeC1(), "tên lạ", "act_111")).toBe(true); expect(inScope(scopeC1(), "tên lạ", "111")).toBe(true); });
  it("khớp từ khoá trong tên (không dấu)", () => expect(inScope(scopeC1(), "TKQC Quán mẫu - tháng 12")).toBe(true));
  it("không khớp", () => expect(inScope(scopeC1(), "Cửa hàng hai", "222")).toBe(false));
  it("linked: none = không thuộc ai · id khách được giao · id khách khác · chưa gắn = null", () => {
    const s = scopeC1({ links: { page: { p1: "none", p2: "c1", p3: "c2" } } });
    expect(linked(s, "page", "p1")).toBe(false);
    expect(linked(s, "page", "p2")).toBe(true);
    expect(linked(s, "page", "p3")).toBe(false);
    expect(linked(s, "page", "p4")).toBe(null);
  });
});

describe("inScopePage / inScopeProp / inScopeAdAcc", () => {
  const s = scopeC1({ links: { page: { "900": "none", "901": "c1" }, web: { "mau-mot.vn": "c1", "quanmau.vn": "none" } }, webGa: { "mau-mot.vn": "properties/77" } });
  it("page: gắn none chặn kể cả tên khớp", () => expect(inScopePage(s, { page_id: "900", name: "Quán Mẫu" })).toBe(false));
  it("page: gắn tay cho khách được giao → thấy dù tên lạ", () => expect(inScopePage(s, { page_id: "901", name: "Tên lạ" })).toBe(true));
  it("page: chưa gắn → đoán theo tên", () => { expect(inScopePage(s, { page_id: "902", name: "Quán mẫu chi nhánh" })).toBe(true); expect(inScopePage(s, { page_id: "903", name: "Tiệm bánh xa lạ" })).toBe(false); });
  it("web GSC: gắn none chặn dù domain chứa từ khoá", () => expect(inScopeProp(s, { kind: "gsc", prop_id: "sc-domain:quanmau.vn", name: "quanmau.vn" })).toBe(false));
  it("web GA4: domain lấy từ ghép tay webGa", () => {
    expect(propDomain(s, { kind: "ga4", prop_id: "properties/77", name: "Tên property lạ" })).toBe("mau-mot.vn");
    expect(inScopeProp(s, { kind: "ga4", prop_id: "properties/77", name: "Tên property lạ" })).toBe(true);
  });
  it("web: scope null → luôn thấy", () => expect(inScopeProp(null, { kind: "gsc", prop_id: "x" })).toBe(true));
  it("TK quảng cáo: gắn Dự án thắng tên", () => {
    expect(inScopeAdAcc(s, "c2", "Quán Mẫu", "333")).toBe(false);
    expect(inScopeAdAcc(s, "c1", "Tên lạ", "333")).toBe(true);
    expect(inScopeAdAcc(s, null, "Quán Mẫu QC", "333")).toBe(true);
    expect(inScopeAdAcc(null, "c2", "x", "1")).toBe(true);
  });
  it("domainOf", () => {
    expect(domainOf("sc-domain:Mau.VN")).toBe("mau.vn");
    expect(domainOf("https://www.mau.vn/abc")).toBe("mau.vn");
    expect(domainOf("mau.vn - GA4")).toBe("mau.vn");
  });
});

describe("Tham số Graph cho phép (chỉ đọc)", () => {
  it("chỉ giữ tham số trong danh sách, đối tượng → JSON", () => {
    const u = new URL("https://graph.facebook.com/v23.0/act_1/insights");
    setParams(u, { fields: "spend", time_range: { since: "2026-01-01", until: "2026-01-02" }, access_token: "LẠ", redirect: "x", limit: 5 });
    expect(u.searchParams.get("fields")).toBe("spend");
    expect(JSON.parse(u.searchParams.get("time_range"))).toEqual({ since: "2026-01-01", until: "2026-01-02" });
    expect(u.searchParams.get("limit")).toBe("5");
    expect(u.searchParams.has("access_token")).toBe(false);
    expect(u.searchParams.has("redirect")).toBe(false);
  });
  it("stripParams bỏ token cũ trong URL next", () => {
    const u = new URL("https://graph.facebook.com/v23.0/9/published_posts?access_token=CU&after=abc&callback=x");
    stripParams(u);
    expect([...u.searchParams.keys()]).toEqual(["after"]);
  });
  it("danh sách không có token / tham số ghi", () => {
    for (const k of ["access_token", "method", "batch", "redirect_uri"]) expect(GRAPH_PARAMS.has(k)).toBe(false);
  });
  it("asksToken chặn fields=access_token", () => {
    const u = new URL("https://graph.facebook.com/v23.0/9/published_posts?fields=id,Access_Token");
    expect(asksToken(u)).toBe(true);
  });
  it("nhánh cho phép", () => {
    expect(fbPathOk("9", "9/insights")).toBe(true);
    expect(fbPathOk("9", "9/feed")).toBe(false);
    expect(fbPathOk("9", "8/insights")).toBe(false);
    expect(fbadsPathOk("1", "act_1/campaigns")).toBe(true);
    expect(fbadsPathOk("1", "act_2/ads")).toBe(false);
    expect(fbadsPathOk("1", "act_1/adcreatives")).toBe(false);
    expect(graphPath(new URL("https://graph.facebook.com/v23.0/9/insights/"))).toBe("9/insights");
  });
});

describe("scrub / lỗi token / batch", () => {
  it("scrub bỏ access_token ở mọi tầng", () => {
    expect(scrub({ a: 1, access_token: "x", data: [{ access_token: "y", id: 2 }] })).toEqual({ a: 1, data: [{ id: 2 }] });
  });
  it("isTokenError: mã 190 / chữ access token", () => {
    expect(isTokenError({ error: { code: 190, message: "x" } })).toBe(true);
    expect(isTokenError({ error: { code: 1, message: "Error validating access token: Session has expired" } })).toBe(true);
    expect(isTokenError({ error: { code: 17, message: "User request limit reached" } })).toBe(false);
    expect(isTokenError(null)).toBe(false);
  });
  it("batchBody mã hoá tham số vào relative_url", () => {
    const b = JSON.parse(batchBody([{ path: "act_1/campaigns", params: { fields: "id,name", filtering: [{ field: "id" }] } }, { path: "act_2/ads" }]));
    expect(b[0].method).toBe("GET");
    expect(b[0].relative_url.startsWith("act_1/campaigns?fields=id%2Cname&filtering=")).toBe(true);
    expect(decodeURIComponent(b[0].relative_url.split("filtering=")[1])).toBe('[{"field":"id"}]');
    expect(b[1].relative_url).toBe("act_2/ads");
  });
  it("batchItem: thành công / lỗi Graph / quá thời gian (null)", () => {
    expect(batchItem({ code: 200, body: '{"data":[1]}' })).toEqual({ status: 200, data: { data: [1] } });
    expect(batchItem({ code: 400, body: '{"error":{"message":"x","code":100}}' }).status).toBe(400);
    expect(batchItem(null).status).toBe(504);
    expect(batchItem({ code: 200, body: "không phải json" }).status).toBe(400);
  });
});
