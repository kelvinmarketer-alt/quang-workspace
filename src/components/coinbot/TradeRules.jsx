// 13/12/2026 (sếp duyệt bản xem trước v2): mỗi lệnh SW3/D hiện ĐỦ luật — ① vào lệnh (tiêu chí + số đo), ② cắt lỗ (luật dời SL),
// ③ chốt lời (luật TP), kèm trạng thái từng bước + nhật ký lệnh. CHỈ HIỂN THỊ — không đụng logic bot (paperBot.js / qws-live-bot).
// Luật B+ (bot đang chạy): SL = 2 ATR H4 đặt lên sàn ngay · +0,75R chốt 20% bằng lệnh giới hạn đặt sẵn → SL về giá vào ·
// mỗi nến H4 đóng (TỪ LÚC VÀO, không đợi chốt) SL dời theo đáy/đỉnh 20 nến, chỉ theo hướng có lợi · không TP cố định, không đóng theo thời gian.
import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import { TFS, loadKlines, symOf } from "../../lib/paperBot.js";
import { SW3_TP, sw3Targets } from "../../lib/sw3Targets.js";
import { fmtNum } from "../../lib/format.js";
import { viReason } from "../../lib/glossary.js";
import { partPct, restPct } from "../../lib/botPart.js";
import { Term } from "../Term.jsx";
import { dt, exitWhyText, px, rr } from "./botShared.jsx";

const H4 = TFS["4h"].ms;
const num = (s) => (s == null ? null : Number(String(s).replace(",", ".")));
const pctTo = (from, to, side) => (from > 0 ? ((to - from) / from) * 100 * side : null);
const p2 = (v) => fmtNum(v, 2, 2);

// Mốc đáy/đỉnh 20 nến H4 đã đóng (khi không có sẵn từ phiên Demo) — dùng chung bộ đệm nến với "Thị trường thực tế"
function useTrailLevel(t, lv, klFrom) {
  const [x, setX] = useState(null);
  const need = !lv && t.exitAt == null && t.coin;
  useEffect(() => {
    if (!need) return undefined;
    let off = false;
    const from = Number.isFinite(klFrom) ? Math.min(klFrom, t.entryAt - 260 * H4) : t.entryAt - 260 * H4;
    loadKlines(symOf(t.coin), "4h", from).then((K) => {
      if (off || !Array.isArray(K)) return;
      const C = K.filter((k) => k[0] + H4 <= Date.now()).slice(-20);
      if (C.length < 20) return;
      setX({ barAt: C[C.length - 1][0], lo: Math.min(...C.map((k) => k[3])), hi: Math.max(...C.map((k) => k[2])) });
    }).catch(() => {});
    return () => { off = true; };
  }, [need, t.coin, t.entryAt, klFrom]);
  return lv || x;
}

// Trạng thái: 2 = đã làm · 1 = đang chờ / đang áp dụng · 0 = chưa tới · -1 = không có dữ liệu
const ICON = { 2: ["✓", "bg-emerald-100 text-emerald-700"], 1: ["●", "bg-indigo-100 text-indigo-600"], 0: ["·", "bg-slate-100 text-slate-400"], "-1": ["?", "bg-amber-100 text-amber-700"] };
function Rule({ s, children, sub, v, vt = "text-slate-700" }) {
  const [ic, cls] = ICON[s] || ICON[0];
  return (
    <div className="flex items-start gap-2 border-t border-slate-100 py-1.5 first:border-t-0">
      <span className={`mt-0.5 grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${cls}`}>{ic}</span>
      <div className="min-w-0 flex-1"><div className={s === 0 ? "text-slate-500" : "text-slate-700"}>{children}</div>{sub && <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>}</div>
      {v != null && <b className={`shrink-0 text-right tabular-nums ${vt}`}>{v}</b>}
    </div>
  );
}
const Sec = ({ title, right, children }) => (
  <div className="rounded-lg bg-white/80 px-2.5 py-2 ring-1 ring-slate-100">
    <div className="mb-0.5 flex items-center gap-2"><b className="text-[12px] text-slate-800">{title}</b>{right && <span className="ml-auto text-[11px] text-slate-400">{right}</span>}</div>
    {children}
  </div>
);
const Cell = ({ label, v, sub, vt }) => (
  <div className="min-w-0 bg-white px-2.5 py-2">
    <div className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">{label}</div>
    <div className={`truncate text-[14px] font-extrabold tabular-nums ${vt}`}>{v}</div>
    {sub && <div className="text-[10.5px] leading-snug text-slate-400">{sub}</div>}
  </div>
);

// Tiêu chí vào lệnh đọc từ why3 bot ghi lúc vào (phá vượt x ATR · volume y× · trên/dưới EMA200 H4 · BTC trên/dưới EMA50 D1)
export function entryChecks(t) {
  const w = String(t.why3 || ""), L = t.side === 1, m = (re) => (w.match(re) || [])[1];
  const brk = num(m(/phá vượt ([\d.,-]+) ATR/)), vol = num(m(/volume ([\d.,]+)×/)), h4 = m(/(trên|dưới) EMA200 H4/), btc = m(/BTC (trên|dưới|chưa rõ) EMA50 D1/);
  if (brk == null && vol == null && !h4) return null; // lệnh cũ / lệnh nhận theo Demo: không có số đo
  const thr = partPct(t) === 20 ? 0.5 : 0.3, want = L ? "trên" : "dưới"; // B+ (chốt 20%) cần ≥ 0,5 ATR; bản cũ (1/3) cần ≥ 0,3
  return [
    { ok: true, txt: <>Nến H4 đóng {L ? "phá lên trên đỉnh" : "phá xuống dưới đáy"} 30 nến gần nhất</> },
    { ok: brk == null ? null : brk >= thr, txt: <>Phá vượt ≥ {fmtNum(thr, 1, 1)} lần biên độ nến (ATR)</>, v: brk == null ? "—" : `${p2(brk)} ATR` },
    { ok: vol == null ? null : vol >= 1.3, txt: <>Khối lượng ≥ 1,3 lần trung bình 20 nến</>, v: vol == null ? "—" : `${p2(vol)}×` },
    { ok: h4 ? h4 === want : null, txt: <>Giá {want} đường TB 200 nến H4 (thuận xu hướng của mã)</>, v: h4 || "—" },
    { ok: btc ? btc === want : null, txt: <>BTC {want} đường TB 50 nến ngày (thị trường chung cùng hướng)</>, v: btc || "—" },
    { ok: true, txt: <>Là cú phá vỡ đầu tiên của nhịp (không đuổi cú thứ 2, 3)</> },
  ];
}

// t: lệnh dạng Demo { coin, side, entry, sl (SL gốc), curSl, tp, part, pf|partFrac, be, fill, why3, entryAt, signalAt?, exitAt, exit, reason, last, slLock?, tpMan?, beOnly?, adopt? }
export default function TradeRules({ t, lv, klFrom }) {
  const L = t.side === 1, side = t.side, nb = L ? "đáy" : "đỉnh";
  const sl0 = Number.isFinite(t.sl) ? t.sl : t.curSl, cur = Number.isFinite(t.curSl) ? t.curSl : sl0, risk = Math.abs(t.entry - sl0);
  const R = (p) => (risk > 0 && Number.isFinite(p) ? ((p - t.entry) * side) / risk : null);
  const closed = t.exitAt != null, part = !!t.part, PF = partPct(t) / 100, tpR = R(t.tp) ?? 0.75;
  const lvl0 = useTrailLevel(t, lv, klFrom), lvl = lvl0 ? (L ? lvl0.lo : lvl0.hi) * (t.k || 1) : null;
  const slR = R(cur), atBe = slR != null && slR > -0.005, moved = Math.abs(cur - sl0) > risk * 0.005;
  const hitR = slR == null ? null : part && !t.beOnly && !t.adopt ? PF * tpR + (1 - PF) * slR : slR; // chạm SL bây giờ thì cả lệnh còn bao nhiêu R (chưa trừ phí)
  const last = Number(t.last), toTp = pctTo(last, t.tp, side), nextH4 = Math.ceil(Date.now() / H4) * H4;
  const checks = entryChecks(t), nOk = checks ? checks.filter((c) => c.ok).length : 0, g = sw3Targets(t.entry, side, risk);
  const [openIn, setOpenIn] = useState(false);

  // Nhật ký — chỉ các mốc bot có lưu (bot chưa ghi giờ từng lần dời SL)
  const log = [];
  if (t.signalAt) log.push({ at: t.signalAt, c: "bg-slate-300", txt: <>Nến H4 tín hiệu đóng · đạt {checks ? `${nOk}/6` : ""} tiêu chí</> });
  if (t.entryAt) log.push({ at: t.entryAt, c: "bg-indigo-500", txt: <>Khớp lệnh {L ? "MUA" : "BÁN"} @ <b>{px(t.entry)}</b>{t.fill === "lim" ? " (lệnh chờ M15)" : t.fill === "mkt" ? " (giá thị trường sau 4 giờ)" : ""} · đặt cắt lỗ gốc <b>{px(sl0)}</b> trên sàn</> });
  if (part) log.push({ at: t.partAt, c: "bg-emerald-500", txt: t.beOnly ? <>Chạm {px(t.tp)} · lệnh nhỏ không chốt được → cắt lỗ về giá vào</> : t.adopt ? <>Demo đã chốt {partPct(t)}% trước khi bot vào — bot giữ toàn bộ khối lượng</> : <>Chốt {partPct(t)}% @ <b>{px(t.tp)}</b> · cắt lỗ về giá vào {px(t.entry)}</> });
  if (moved && !closed) log.push({ c: "bg-sky-500", txt: <>Cắt lỗ hiện ở <b>{px(cur)}</b> ({rr(slR)}) {atBe ? "— đã hoà vốn / khoá lời" : `— đã dời theo ${nb} 20 nến, lỗ tối đa còn ${rr(slR)}`}</> });
  if (closed) log.push({ at: t.exitAt, c: (t.r ?? 0) >= 0 ? "bg-emerald-600" : "bg-rose-500", txt: <>Đóng: <b>{viReason(t.reason) || "đóng lệnh"}</b> @ {px(t.exit)}{t.r != null ? ` · ${rr(t.r)}` : ""}{exitWhyText(t) ? <span className="block text-slate-400">{exitWhyText(t)}</span> : null}</> });

  const trailSub = t.slLock ? "Sếp đã khoá cắt lỗ bằng tay — bot không tự dời."
    : closed ? null
    : lvl != null && isFinite(lvl) ? ((lvl - cur) * side > 0 ? <>Mốc {nb} 20 nến hiện <b className="tabular-nums">{px(lvl)}</b> → bot dời cắt lỗ tới mốc này ở lần kiểm kế.</> : <>Mốc {nb} 20 nến hiện <b className="tabular-nums">{px(lvl)}</b> — chưa {L ? "cao" : "thấp"} hơn cắt lỗ {px(cur)} nên giữ nguyên. Tính lại lúc nến H4 đóng {dt(nextH4).slice(6)}.</>)
    : <>Tính lại sau mỗi nến H4 đóng (kế tiếp {dt(nextH4).slice(6)}).</>;

  return (
    <div className="space-y-2 text-[11.5px] leading-snug">
      {/* Tóm tắt 3 ô: cắt lỗ đang đặt · chốt lời kế tiếp · chạm SL thì còn */}
      <div className="grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-slate-100 ring-1 ring-slate-100">
        {closed ? <>
          <Cell label="Cắt lỗ cuối" v={px(cur)} vt="text-rose-600" sub={moved ? (atBe ? "đã hoà vốn / khoá lời" : "đã dời theo 20 nến") : "cắt lỗ gốc"} />
          <Cell label="Đóng ở" v={px(t.exit)} vt="text-slate-800" sub={viReason(t.reason)} />
          <Cell label="Kết quả" v={rr(t.r)} vt={(t.r ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"} sub={part ? `có chốt ${partPct(t)}%` : "không chốt phần đầu"} />
        </> : <>
          <Cell label="Cắt lỗ đang đặt" v={px(cur)} vt="text-rose-600" sub={t.slLock ? "khoá tay" : moved ? (atBe ? "đã hoà vốn / khoá lời" : `đã dời · ${rr(slR)}`) : "cắt lỗ gốc · −1R"} />
          <Cell label="Chốt lời kế tiếp" v={t.tpMan ? px(t.tpMan) : part ? "Theo SL" : px(t.tp)} vt="text-emerald-600" sub={t.tpMan ? "đặt tay" : part ? `${restPct(t)}% chạy theo cắt lỗ` : `chốt ${partPct(t)}%${toTp != null ? ` · còn ${p2(toTp)}%` : ""}`} />
          <Cell label="Chạm SL thì còn" v={rr(hitR)} vt={(hitR ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"} sub="cả lệnh, chưa trừ phí" />
        </>}
      </div>

      {/* 1. Vào lệnh — thu gọn mặc định */}
      <div className="rounded-lg bg-white/80 ring-1 ring-slate-100">
        <button type="button" onClick={() => setOpenIn((v) => !v)} aria-expanded={openIn} className="flex w-full items-center gap-2 px-2.5 py-2 text-left">
          <b className="text-[12px] text-slate-800">1. Vào lệnh</b>
          {checks ? <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${nOk === 6 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{nOk === 6 ? "✓" : "!"} {nOk}/6 đạt</span>
            : <span className="text-[11px] text-slate-400">{t.adopt ? "theo lệnh Demo đang mở" : "chưa có số đo lúc vào"}</span>}
          <span className="ml-auto flex items-center gap-0.5 text-[11px] font-bold text-indigo-500">{openIn ? "thu gọn" : "xem số đo"}<ChevronDown size={12} className={openIn ? "rotate-180" : ""} /></span>
        </button>
        {openIn && <div className="border-t border-slate-100 px-2.5 pb-2">
          {checks ? checks.map((c, i) => <Rule key={i} s={c.ok == null ? -1 : c.ok ? 2 : 0} v={c.v} vt={c.ok === false ? "text-rose-600" : "text-slate-700"}>{c.txt}</Rule>)
            : <p className="py-1.5 text-slate-500">{t.why3 || "Lệnh này không lưu số đo tiêu chí lúc vào."}</p>}
          <Rule s={2} sub={t.fill === "lim" ? "Giá hồi lại 0,25 biên độ trong 4 giờ → khớp giá đẹp hơn." : t.fill === "mkt" ? "Giá không hồi trong 4 giờ → vào giá thị trường để không lỡ cú chạy." : null} v={px(t.entry)}>
            Điểm vào: lệnh chờ cách giá đóng 0,25 ATR trên M15, quá 4 giờ chưa khớp thì vào giá thị trường
          </Rule>
        </div>}
      </div>

      {/* 2. Cắt lỗ · luật dời SL */}
      <Sec title="2. Cắt lỗ · luật dời SL" right={`1R = ${px(risk)}`}>
        <Rule s={2} v={px(sl0)} vt="text-rose-600" sub="Đặt lên sàn ngay khi khớp — chạm thì lỗ đúng 1R đã tính trước.">Cắt lỗ gốc = giá vào {L ? "−" : "+"} 2 lần biên độ nến H4 (ATR 14)</Rule>
        <Rule s={part || atBe ? 2 : closed ? 0 : 1} v={px(t.tp)} vt="text-slate-700"
          sub={part || atBe ? "Đã dời — lệnh không còn lỗ." : closed ? "Lệnh đóng trước khi tới mức này." : toTp != null ? `Chờ giá chạm ${px(t.tp)} (còn ${p2(toTp)}%).` : `Chờ giá chạm ${px(t.tp)}.`}>
          Lời +{fmtNum(tpR, 2, 2)}R → dời cắt lỗ về giá vào (hoà vốn)
        </Rule>
        <Rule s={t.slLock ? 0 : closed ? 2 : 1} v={closed ? null : lvl != null && isFinite(lvl) ? px(lvl) : null} vt="text-sky-700" sub={trailSub}>
          Mỗi nến H4 đóng: dời cắt lỗ theo {L ? "đáy thấp nhất" : "đỉnh cao nhất"} 20 nến, chỉ dời theo hướng có lợi — áp dụng ngay từ lúc vào lệnh
        </Rule>
      </Sec>

      {/* 3. Chốt lời · luật đặt TP */}
      <Sec title="3. Chốt lời · luật đặt TP">
        {t.beOnly ? <Rule s={2} v={px(t.tp)} sub="Khối lượng chia ra làm tròn bằng 0 nên sàn không nhận lệnh chốt một phần.">Lệnh nhỏ: không chốt được {partPct(t)}% — chạm mức này chỉ dời cắt lỗ về hoà vốn</Rule>
          : t.adopt && part ? <Rule s={2} v={px(t.tp)} sub="Bot giữ toàn bộ khối lượng, không có lãi phần này.">Demo đã chốt {partPct(t)}% trước khi bot vào lệnh</Rule>
          : <Rule s={part ? 2 : closed ? 0 : 1} v={px(t.tp)} vt="text-emerald-600" sub={part ? "Đã khớp." : closed ? "Chưa tới mức này." : `Lệnh giới hạn đặt sẵn trên sàn${toTp != null ? ` · còn ${p2(toTp)}%` : ""}.`}>Chốt {partPct(t)}% ở +{fmtNum(tpR, 2, 2)}R bằng lệnh giới hạn đặt sẵn</Rule>}
        {t.tpMan ? <Rule s={1} v={px(t.tpMan)} vt="text-teal-600" sub="Sếp đặt tay — chạm thì đóng toàn bộ phần còn lại.">Chốt lời toàn bộ đặt tay</Rule>
          : <Rule s={closed ? 2 : 1} sub={`Thoát khi giá quay lại chạm cắt lỗ đang dời theo ${nb} 20 nến. Lãi của chiến lược đến từ số ít lệnh chạy rất xa.`}>{t.beOnly || (t.adopt && part) ? "Cả lệnh" : `${restPct(t)}% còn lại`}: không đặt chốt lời cố định</Rule>}
        <Rule s={2}>Không đóng theo thời gian, không đóng khi tiêu chí vào thay đổi</Rule>
        {g && !closed && <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 border-t border-slate-100 pt-1.5 text-[11px] tabular-nums text-slate-500">
          <span>Tham khảo: <Term k="tpExp">Chốt lời kỳ vọng</Term> <b className="text-emerald-600">{px(g.avg)}</b> (+{fmtNum(SW3_TP.avgR, 1, 1)}R)</span>
          <span><Term k="tpFar" align="right" /> <b className="text-teal-600">{px(g.far)}</b> (+{fmtNum(SW3_TP.farR, 1, 1)}R)</span>
        </div>}
      </Sec>

      {/* Nhật ký lệnh */}
      <Sec title="Nhật ký lệnh" right="bot chưa lưu giờ từng lần dời SL">
        <ol className="mt-1 space-y-1.5">{log.map((e, i) => (
          <li key={i} className="flex gap-2"><span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${e.c}`} /><span className="w-[72px] shrink-0 tabular-nums text-slate-400">{e.at ? dt(e.at) : "—"}</span><span className="min-w-0 text-slate-600">{e.txt}</span></li>
        ))}</ol>
      </Sec>
    </div>
  );
}
