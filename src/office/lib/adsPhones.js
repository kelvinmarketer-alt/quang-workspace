// SĐT THEO TỪNG CHIẾN DỊCH QUẢNG CÁO FACEBOOK (sếp yêu cầu 06/11/2026: link khách phải thấy mỗi chiến dịch ra bao nhiêu số điện thoại).
// - Có Pancake: Pancake gắn hội thoại với mã quảng cáo (extra pancake detail_<kỳ>.ads = [ad_id, account_id, SĐT, tin]) → nối ad_id → chiến dịch (extra fb_ads ad_camp).
// - Không Pancake: hộp thư Meta (extra fb_page inbox_daily: hội thoại + hội thoại có SĐT theo ngày). API Meta không cho biết hội thoại đến từ quảng cáo nào
//   → SĐT từng chiến dịch = tin nhắn chiến dịch × tỉ lệ SĐT / hội thoại của page (ƯỚC TÍNH, ghi rõ trên bảng).
// Chỉ số đếm, không có SĐT / tên khách.
export const baseName = (n) => String(n || "").replace(/\s*[-–]\s*(bản sao|copy)\b.*$/i, "").trim() || "(không tên)";
const NO_CAMP = "(quảng cáo chưa gắn được chiến dịch)";

// Đánh giá so với giá / SĐT trung bình của chính tài khoản (chưa có ngưỡng sếp chốt cho từng thương hiệu)
export function judge(r, avg, by) {
  if (!avg || r.spend <= 0) return { label: "—", tone: "slate" };
  const small = r.spend < avg * 0.5 && (by === "phone" ? r.phones < 2 : r.messages < 3);
  if (small) return { label: "Chưa đủ số", tone: "slate", reason: "Chi ít, chưa đủ kết quả để kết luận" };
  const cost = by === "phone" ? (r.phones ? r.spend / r.phones : Infinity) : r.messages ? r.spend / r.messages : Infinity;
  const k = cost / avg, unit = by === "phone" ? "SĐT" : "tin nhắn";
  if (k <= 0.8) return { label: "Tốt", tone: "emerald", reason: `Giá / ${unit} thấp hơn trung bình tài khoản ${Math.round((1 - k) * 100)}%` };
  if (k >= 1.3) return { label: "Kém", tone: "rose", reason: isFinite(k) ? `Giá / ${unit} cao hơn trung bình tài khoản ${Math.round((k - 1) * 100)}%` : `Đã chi nhưng chưa có ${unit}` };
  return { label: "Trung bình", tone: "amber", reason: `Giá / ${unit} gần trung bình tài khoản` };
}

// views: nguồn của 1 khách (buildSourceViews / view của cổng khách); dk: kỳ chi tiết (7, 28, 90, this_month…); R: { from, to } để lọc hộp thư Meta theo ngày
export function adsPhones(views, dk, R) {
  const of = (k) => views.filter((v) => v.s.kind === k && !v.s.archived);
  const pcs = of("pancake"), pages = of("fb_page");
  const pkRows = pcs.flatMap((v) => v.extra?.[`detail_${dk}`]?.ads || []);
  const pkReady = pcs.some((v) => v.extra?.[`detail_${dk}`]?.ads);
  const inbox = pages.map((v) => v.extra?.inbox_daily).filter(Boolean);
  let rate = null, inboxN = 0, inboxP = 0;
  if (!pcs.length && inbox.length) {
    for (const ib of inbox) for (const [d, o] of Object.entries(ib.days || {})) if (!R || (d >= R.from && d <= R.to)) { inboxN += o.n || 0; inboxP += o.p || 0; }
    rate = inboxN ? inboxP / inboxN : null;
  }
  const mode = pcs.length ? "pancake" : inbox.length ? "meta" : null;
  if (!mode) return { mode, estimate: false, rate, inboxN, inboxP, accounts: [], why: pages.length ? "Hộp thư Meta của fanpage chưa được quét (chờ lượt cập nhật số tới) → chưa đếm được SĐT theo chiến dịch." : "Chưa nối Pancake hay fanpage nhận tin của quảng cáo → chưa đếm được SĐT theo chiến dịch." };
  const accounts = of("fb_ads").map((v) => {
    const det = v.extra?.[`detail_${dk}`], map = v.extra?.ad_camp, acc = String(v.s.ref_id);
    const out = { key: acc, name: v.s.name || v.extra?.info?.name || acc, currency: v.extra?.info?.currency, rows: [], total: null, reason: null };
    if (!det?.campaigns) { out.reason = "Chưa có bảng chiến dịch của kỳ này."; return out; }
    const G = new Map(), meta = map?.meta || {};
    const grp = (n) => G.get(n) || G.set(n, { name: n, copies: 0, spend: 0, messages: 0, phones: 0, goals: new Set(), ads: new Map(), cids: new Set() }).get(n);
    // Mẫu QC trong chiến dịch: mẫu cùng tên (bản sao) gộp 1 dòng
    const adOf = (g, id, name, adset) => {
      const k = baseName(name || meta[id]?.[0] || `Mã QC …${String(id).slice(-6)}`);
      const m = g.ads.get(k) || g.ads.set(k, { name: k, ids: new Set(), adsets: new Set(), spend: 0, messages: 0, phones: 0, goals: new Set() }).get(k);
      m.ids.add(id); const s = adset || meta[id]?.[1]; if (s) m.adsets.add(s);
      return m;
    };
    const adRows = det.ad_rows; // có từ lượt cập nhật 06/11/2026: đủ mọi mẫu → chi / tin của chiến dịch = tổng các mẫu
    const campName = Object.fromEntries(det.campaigns.map((c) => [c.id, c.name]));
    for (const c of det.campaigns) { const g = grp(baseName(c.name)); g.copies++; g.cids.add(c.id); if (c.goal) g.goals.add(c.goal); if (!adRows) { g.spend += +c.spend || 0; g.messages += +c.messages || 0; } }
    if (adRows) for (const [id, cid, name, adset, spend, msg, goal] of adRows) {
      const cn = campName[cid] ?? map?.names?.[cid];
      const g = grp(cn != null ? baseName(cn) : NO_CAMP);
      if (cid && !g.cids.has(cid)) { g.cids.add(cid); g.copies++; } // chiến dịch ngoài 40 dòng đầu của bảng chiến dịch
      const m = adOf(g, id, name, adset);
      g.spend += spend; g.messages += msg; m.spend += spend; m.messages += msg; if (goal) m.goals.add(goal);
    }
    if (mode === "pancake") {
      if (!map) out.reason = "Đang chờ lượt cập nhật số tới để nối quảng cáo với chiến dịch.";
      else for (const [ad, a, ph] of pkRows) {
        if (!ph || (a && a !== acc) || (!a && !map.ads?.[ad])) continue; // SĐT của TK quảng cáo khác
        const cid = map.ads?.[ad], g = grp(cid ? baseName(map.names?.[cid]) : NO_CAMP);
        g.phones += ph;
        if (adRows) adOf(g, ad).phones += ph;
      }
      if (!pkReady && !out.reason) out.reason = "Pancake chưa có số theo quảng cáo của kỳ này (chờ lượt cập nhật tới).";
    } else if (mode === "meta" && rate != null) for (const g of G.values()) g.phones = g.messages * rate;
    const rows = [...G.values()].filter((g) => g.spend > 0 || g.phones > 0).sort((a, b) => b.spend - a.spend);
    const T = rows.reduce((t, r) => ({ spend: t.spend + r.spend, messages: t.messages + r.messages, phones: t.phones + r.phones }), { spend: 0, messages: 0, phones: 0 });
    // Chỉ chấm chiến dịch chạy tin nhắn / lead (hoặc có tin / SĐT); chiến dịch tiếp cận, video, lượt thích không chấm theo SĐT và không tính vào mức trung bình
    const rated = (r) => (mode === "pancake" && r.phones > 0) || (r.goals.size ? [...r.goals].some((g) => g === "msg" || g === "lead") : r.messages > 0 || r.phones > 0);
    const RT = rows.filter(rated).reduce((t, r) => ({ spend: t.spend + r.spend, messages: t.messages + r.messages, phones: t.phones + r.phones }), { spend: 0, messages: 0, phones: 0 });
    const by = T.phones > 0 ? "phone" : "msg", avg = by === "phone" ? RT.spend / RT.phones : RT.messages ? RT.spend / RT.messages : null;
    const other = { label: "Mục tiêu khác", tone: "slate", reason: "Không chạy tin nhắn (tiếp cận / video / lượt thích…) nên không chấm theo SĐT" };
    // Mẫu QC: SĐT giảm dần rồi chi giảm dần; hộp thư Meta không biết SĐT từng mẫu → chỉ chi / tin, chấm theo giá / tin (không chia ước tính xuống mẫu)
    const avgMsg = RT.messages ? RT.spend / RT.messages : null;
    const adList = (g) => [...g.ads.values()].filter((m) => m.spend > 0 || m.phones > 0).map(({ ids, adsets, goals, ...m }) => {
      const st = [...ids].map((id) => meta[id]?.[2]).filter(Boolean), ok = !goals.size || [...goals].some((x) => x === "msg" || x === "lead") || m.phones > 0;
      const phones = mode === "pancake" ? m.phones : null, mBy = mode === "pancake" ? by : "msg";
      return { ...m, phones, copies: ids.size, adset: adsets.size > 1 ? `${adsets.size} nhóm QC` : [...adsets][0] || null,
        status: st.length ? (st.includes("ACTIVE") ? "on" : "off") : null, thumb: [...ids].map((id) => meta[id]?.[3]).find(Boolean) || null,
        verdict: ok ? judge({ ...m, phones: m.phones }, mBy === by ? avg : avgMsg, mBy) : other };
    }).sort((a, b) => (b.phones || 0) - (a.phones || 0) || b.spend - a.spend);
    out.rows = rows.map(({ goals, ads, cids, ...r }) => ({ ...r, ads: adRows ? adList({ ads }) : null, verdict: rated({ ...r, goals }) ? judge(r, avg, by) : other }));
    out.total = T; out.by = by;
    if (!rows.length && !out.reason) out.reason = "Không có chiến dịch chi tiền trong kỳ này.";
    if (!out.reason && mode && T.messages > 20 && !T.phones) out.reason = mode === "pancake" ? "Pancake chưa ghi nhận SĐT nào từ quảng cáo của tài khoản này trong kỳ (page nhận tin chưa nối Pancake, hoặc SĐT nước ngoài Pancake chưa nhận) — tạm đánh giá theo giá / tin nhắn." : "Hộp thư chưa có SĐT trong kỳ — tạm đánh giá theo giá / tin nhắn.";
    return out;
  }).filter((a) => a.rows.length || a.reason);
  // Page Pancake khách nước ngoài: SĐT do runner tự dò trong tin nhắn khách (Pancake không nhận số nước ngoài)
  const scan = pcs.some((v) => v.extra?.[`detail_${dk}`]?.scan);
  return { mode, estimate: mode === "meta", scan, rate, inboxN, inboxP, accounts, why: null };
}
