// 03/12: LOGIC THUẦN của qws-proxy (phạm vi dự án thành viên, tham số Graph cho phép, đổi quyền kiểu cũ → mới)
// tách khỏi index.ts để kiểm thử tự động (vitest — tests/qwsProxyScope.test.js). JS thuần, không gọi mạng / DB.
// index.ts import file này (Deno đọc được .js) → khi deploy tay nhớ gửi KÈM file này.

// Bỏ dấu, bỏ khoảng trắng / ký tự lạ, chữ thường: "Nông Sản A" → "nongsana"
export const squash = (x) => String(x || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().replace(/[^a-z0-9]+/g, "");

// Hành động → mục quyền: google* = "web" · fbads / fbads_batch = "ads" · còn lại (fb, fb_pages) = "fanpage"
export const featureOf = (action) => {
  const a = String(action || "");
  return a.startsWith("google") ? "web" : a === "fbads" || a === "fbads_batch" ? "ads" : "fanpage";
};

// Mức quyền của thành viên với 1 mục: access[feature] (kiểu mới: "none" | "view" | "edit")
// hoặc perms[] (kiểu cũ: có tên mục = được xem). Không phải thành viên → "none".
export const accessOf = (mem, feature) => {
  if (!mem) return "none";
  const a = mem.access?.[feature];
  if (a != null) return String(a);
  return Array.isArray(mem.perms) && mem.perms.includes(feature) ? "view" : "none";
};

// Tìm thành viên theo email (không phân biệt hoa thường) trong members[] của dòng workspace CHỦ
export const findMember = (members, email) => {
  const e = String(email || "").toLowerCase();
  return (Array.isArray(members) ? members : []).find((x) => String(x?.email || "").toLowerCase() === e) || null;
};

// Có nằm trong phạm vi không: scope null = không giới hạn · ref (id nguồn đã gắn bên Văn phòng AI) khớp · hoặc từ khoá nằm trong tên
export const inScope = (scope, text, ref) =>
  !scope || (ref != null && scope.refs.has(String(ref).replace(/^act_/, ""))) || scope.keys.some((k) => squash(text).includes(k));

// 02/12: ƯU TIÊN gắn tay của chủ (settings.reportLinks, "none" = không thuộc khách nào). Chưa gắn → null (để đoán theo tên).
export const linked = (scope, kind, key) => {
  const v = scope?.links?.[kind]?.[key];
  if (v === "none") return false;
  return v ? scope.custs.has(String(v)) : null;
};

export const domainOf = (x) => {
  const t = String(x || "").toLowerCase().replace(/^sc-domain:/, "").replace(/^https?:\/\//, "").replace(/^www\./, "").trim();
  const m = t.match(/(?:[a-z0-9-]+\.)+[a-z]{2,}/);
  return m ? m[0] : t.replace(/\/.*$/, "");
};
// Tên miền của 1 property: GA4 → tên miền chủ đã ghép tay (settings.webGa) hoặc đoán từ tên · GSC → từ prop_id
export const propDomain = (scope, pr) => (pr.kind === "ga4" ? Object.keys(scope?.webGa || {}).find((d) => scope.webGa[d] === pr.prop_id) || domainOf(pr.name) : domainOf(pr.prop_id));
export const inScopeProp = (scope, pr) => { if (!scope) return true; const l = linked(scope, "web", propDomain(scope, pr)); return l ?? inScope(scope, `${pr.name || ""} ${pr.prop_id || ""}`, pr.prop_id); };
export const inScopePage = (scope, pg) => { if (!scope) return true; const l = linked(scope, "page", String(pg.page_id)); return l ?? inScope(scope, pg.name, pg.page_id); };
// TK quảng cáo: đã gắn "Dự án" (qws_ads_accounts.qws_customer_id) → theo gắn đó; chưa gắn → đoán theo tên / nguồn
export const inScopeAdAcc = (scope, cust, name, acc) => (!scope ? true : cust ? scope.custs.has(String(cust)) : inScope(scope, name, acc));

// Dựng phạm vi từ dữ liệu đã đọc (không gọi DB): sc = members[].scope · customerList · office_brands · ref nguồn · reportLinks · webGa
// Trả null khi không giới hạn (scope.all !== false hoặc thiếu danh sách khách).
export function buildScope(sc, { customers = [], brands = [], refs = [], links = {}, webGa = {} } = {}) {
  if (!sc || sc.all !== false || !Array.isArray(sc.customers)) return null;
  const ids = new Set(sc.customers.map(String));
  const names = (Array.isArray(customers) ? customers : []).filter((c) => ids.has(String(c.id))).map((c) => String(c.name || ""));
  const sel = selectedBrands(ids, names, brands);
  const keys = [...names, ...sel.flatMap((b) => [b.name, ...String(b.keywords || "").split(/[,;\n]/)])].map(squash).filter((k) => k.length >= 3);
  return {
    keys: [...new Set(keys)], refs: new Set((refs || []).map((r) => String(r || "").replace(/^act_/, ""))), custs: ids,
    links: links && typeof links === "object" ? links : {}, webGa: webGa && typeof webGa === "object" ? webGa : {},
  };
}
// Thương hiệu (office_brands) của các khách được giao: gắn qws_customer_id, hoặc tên khách ↔ tên thương hiệu chứa nhau
export function selectedBrands(ids, names, brands) {
  return (brands || []).filter((b) => (b.qws_customer_id && ids.has(String(b.qws_customer_id))) || names.some((n) => { const a = squash(n), c = squash(b.name); return a && c && (a.includes(c) || c.includes(a)); }));
}

// Tham số Graph được phép (chỉ đọc số liệu) — 02/12: trước nhận MỌI tham số (trừ token)
export const GRAPH_PARAMS = new Set(["fields", "date_preset", "time_range", "time_increment", "level", "limit", "metric", "period", "since", "until", "breakdowns", "filtering", "effective_status", "after", "before", "action_attribution_windows", "action_breakdowns", "sort", "summary", "use_account_attribution_setting", "__paging_token", "__previous"]);
export const setParams = (u2, params) => {
  for (const [k, v] of Object.entries(params || {})) if (GRAPH_PARAMS.has(k)) u2.searchParams.set(k, typeof v === "string" ? v : JSON.stringify(v));
};
// URL "next" của Facebook: chỉ giữ tham số cho phép (bỏ access_token cũ và mọi tham số lạ)
export const stripParams = (u2) => { for (const k of [...u2.searchParams.keys()]) if (!GRAPH_PARAMS.has(k)) u2.searchParams.delete(k); };
// Cấm xin lại token qua fields (vd fields=access_token)
export const asksToken = (u2) => /access_token/i.test(u2.searchParams.get("fields") || "");

// Nhánh Graph được phép
export const fbPathOk = (pageId, path) => [`${pageId}/insights`, `${pageId}/published_posts`].includes(path);
export const fbadsPathOk = (acc, path) => [`act_${acc}/ads`, `act_${acc}/insights`, `act_${acc}/campaigns`].includes(path);
export const graphPath = (u2) => u2.pathname.replace(/^\/v\d+\.\d+\//, "").replace(/\/$/, "");

// Không bao giờ trả token về trình duyệt (kể cả khi Graph trả lồng trong dữ liệu)
export const scrub = (x) => (Array.isArray(x) ? x.map(scrub) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== "access_token").map(([k, v]) => [k, scrub(v)])) : x);

// Lỗi Graph do token (hết hạn / bị thu hồi / sai) → mã 190 hoặc 102 / chữ "access token"
export const isTokenError = (err) => {
  const e = err?.error || err;
  if (!e) return false;
  return Number(e.code) === 190 || Number(e.code) === 102 || /access token|session has expired|session is invalid|error validating/i.test(String(e.message || e));
};

// Graph batch: [{ path, params }] → body "batch" (JSON) cho POST https://graph.facebook.com/vXX/  (≤ 50 lệnh / lần)
export const batchBody = (reqs) => JSON.stringify(reqs.map((r) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(r.params || {})) q.set(k, typeof v === "string" ? v : JSON.stringify(v));
  const qs = q.toString();
  return { method: "GET", relative_url: r.path + (qs ? "?" + qs : "") };
}));
// 1 phần tử kết quả batch → { status, data } (null = Facebook quá thời gian cho lệnh đó)
export const batchItem = (it) => {
  if (!it) return { status: 504, data: { error: { message: "Facebook không trả kết quả (quá thời gian)" } } };
  let data;
  try { data = typeof it.body === "string" ? JSON.parse(it.body) : it.body || {}; } catch { data = { error: { message: "Facebook trả dữ liệu lỗi" } }; }
  const status = Number(it.code) || 500;
  return { status: status === 200 && !data?.error ? 200 : status === 200 ? 400 : status, data };
};
