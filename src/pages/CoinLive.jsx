import { useEffect, useMemo, useRef, useState } from "react";
import { sw3Targets, SW3_TP } from "../lib/sw3Targets.js";
import { Term } from "../components/Term.jsx";
import { viReason } from "../lib/glossary.js";
import { Radio, Square, Play, Loader2, RefreshCw, ShieldAlert, Server, Settings2, KeyRound, ChevronDown, XOctagon, ListChecks, BarChart3, BellRing, X, Plus, ScrollText, Activity, Table2 } from "lucide-react";
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, Cell, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine } from "recharts";
import { Card, Badge } from "../components/ui.jsx";
import { supabase } from "../lib/supabase.js";
import { bookedPart, partPct, restPct } from "../lib/botPart.js";
import { checkManual } from "../lib/botManual.js";
import { parsePx } from "../lib/pxParse.js";
import { ask } from "../components/ConfirmDialog.jsx";
import { useData } from "../lib/store.jsx";
import { useAuth } from "../lib/auth.jsx";
import { fmtUsd, fmtUsdSigned, fmtPx, fmtQty, fmtNum, fmtPct, downloadCSV, timeLeft } from "../lib/format.js";
import { pushSupported, permission, isSubscribed, enablePush } from "../lib/push.js";
import { cfgOf, symOf, MAX_COINS } from "../lib/paperBot.js";
import { normLive, liveSummary, outcomeOf, cfgDiff, rulesText, setupName } from "../lib/liveStats.js";
import { monthOf, monthLabel, MONTH_TARGET, mergeCmd, useUsdVnd, demoFromCache } from "../lib/coinShared.js";
import TradeWhyModal from "../components/coinbot/TradeWhyModal.jsx";
import { usePoll } from "../lib/usePoll.js";
import InfoTip from "../components/InfoTip.jsx";
import PnlCalendar from "../components/PnlCalendar.jsx";
import { Fold, useFoldState } from "../components/Fold.jsx";
import { useLive } from "../components/coinbot/botShared.jsx";
import LiveBoard, { liveCfg } from "../components/coinbot/LiveBoard.jsx";

// Tab "Bot thật": theo dõi bot giao dịch chạy nền trên máy bàn ở nhà (repo qws-live-bot) qua bảng Supabase qws_live_bot
// — bot ghi dòng 'status' mỗi ~30 giây + dòng 'history' (lịch sử lệnh thật); app ghi dòng 'command' (LUÔN gộp với dữ liệu cũ)
// để Dừng / chạy lại / đóng hết / đổi cài đặt. App KHÔNG cầm khoá Binance.
const TF = { "5m": "M5", "15m": "M15", "1h": "H1", "4h": "H4" };
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "vừa xong" : m < 60 ? `${m} phút trước` : `${Math.round(m / 60)} giờ trước`; };
const hms = (t) => (t ? new Date(t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—");
const dt = (t) => { if (t == null) return "—"; const d = new Date(t); return isNaN(d) ? "—" : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const fmtR = (v) => (v == null || !isFinite(v) ? "—" : `${v >= 0 ? "+" : ""}${fmtNum(v, 2)}R`);
const oTone = (t) => { const o = outcomeOf(t); return o == null ? tone(t?.r) : o === 0 ? "text-slate-400" : o > 0 ? "text-emerald-600" : "text-rose-600"; }; // 22/11: màu theo lãi/lỗ $ sau phí (khớp cách đếm thắng/thua)
const tone = (v) => (v == null || !isFinite(v) ? "text-slate-900" : v >= 0 ? "text-emerald-600" : "text-rose-600");
const side = (s) => <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10.5px] font-extrabold text-white ${s === 1 ? "bg-emerald-500" : "bg-rose-500"}`}>{s === 1 ? "MUA" : "BÁN"}</span>;
const EV = { placed: "Đặt lệnh chờ", open: "Khớp lệnh", close: "Đóng lệnh", expired: "Huỷ (giá không về)", skip: "Bỏ tín hiệu", error: "Lỗi", closeAll: "Đóng hết vị thế", cancel: "Huỷ lệnh chờ (tay)", moveSl: "Dời cắt lỗ", partial: "Chốt một phần", be: "Dời hoà vốn (lệnh nhỏ)", test: "Lệnh thử" };
const MODE_L = { testnet: "Testnet", live: "Tiền thật" };
const plain = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toUpperCase().replace(/\s+/g, " ").trim();
const Title = ({ icon: I, children, right }) => <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">{I && <I size={13} className="text-indigo-500" />}{children}{right && <span className="ml-auto normal-case tracking-normal">{right}</span>}</div>;
// 28/11 sếp: trang dài → các mục phụ gập sẵn (luôn mở: số dư, lệnh đang chạy, nút Dừng/Đóng hết); nhớ mục đang mở trên máy
const NS = "qws_live_open";
const evAt = (e) => { if (typeof e?.at === "number") return e.at > 1e9 ? dt(e.at) : ""; const m = String(e?.at || "").match(/^\d{4}-(\d\d)-(\d\d)[ T](\d\d:\d\d)/); return m ? `${m[2]}/${m[1]} ${m[3]}` : String(e?.at || ""); };
const Num = ({ label, v, sub, t = "text-slate-900" }) => <div className="min-w-0 bg-white px-3 py-2.5"><div className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</div><div className={`break-words text-lg font-extrabold leading-snug tabular-nums ${t}`}>{v}</div>{sub && <div className="break-words text-[11px] leading-snug text-slate-400">{sub}</div>}</div>;

// Bản bot đang chạy so với bản mới nhất đã phát hành trên web app (/bot-release/manifest.json) — thấy ngay ở đầu trang
let REL = null;
function VerBadge({ st }) {
  const [rel, setRel] = useState(REL);
  useEffect(() => { fetch("/bot-release/manifest.json", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((m) => { if (m?.sha) { REL = m; setRel(m); } }).catch(() => {}); }, [st.version?.sha]);
  const run = st.version?.sha;
  if (!run) return null;
  const ok = rel?.sha && rel.sha === run;
  return (
    <span title={rel ? `Bản mới nhất: ${rel.sha.slice(0, 7)} — ${rel.msg || ""}` : ""} className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${!rel ? "bg-slate-100 text-slate-500" : ok ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>
      bot {run.slice(0, 7)}{rel ? (ok ? " · mới nhất ✓" : ` · đang chờ cập nhật ${rel.sha.slice(0, 7)} (≤5 phút)`) : ""}
    </span>
  );
}

// Ghi thay đổi ở Bot thật vào CHUNG nhật ký luật với Demo (settings.paperBotLog, ≤ 100 dòng) — xem ở Demo → Tối ưu & bài học
function useBotLog() {
  const { settings = {}, setSettings, myEmail } = useData();
  return (what, reason = "") => setSettings({ paperBotLog: [{ at: Date.now(), by: myEmail || "", what: `Bot thật: ${what}`, src: "bot", ...(reason ? { reason: String(reason).slice(0, 200) } : {}) }, ...(Array.isArray(settings.paperBotLog) ? settings.paperBotLog : [])].slice(0, 100) });
}

export default function CoinLive({ active }) {
  const { settings = {}, isOwner, setSettings } = useData(); // thành viên có quyền "Bot thật": CHỈ XEM — mọi nút điều khiển chỉ chủ
  const logBot = useBotLog();
  const demoSess = settings.paperBot || null; // phiên Demo cũ (09/12 đã bỏ tab Demo — chỉ còn để chép luật 1 lần rồi cất)
  const [st, setSt] = useState(null), [cmd, setCmd] = useState(null), [hist, setHist] = useState(null), [err, setErr] = useState(""), [missing, setMissing] = useState(false), [busy, setBusy] = useState(false);
  // 05/12: 1 luồng giá chung (nến realtime mọi cặp của bot, như tab Demo) — dùng cho bảng giá, bảng tín hiệu, biểu đồ và thẻ lệnh
  const liveC = useMemo(() => liveCfg(st), [st]);
  const { live, shown, ver, status: wsStatus } = useLive(!!active && !!st, liveC.coins, liveC.tfs);
  const livePx = Object.fromEntries(Object.entries(st?.active || {}).map(([sym, a]) => [sym, shown.current[a?.coin]]).filter(([, v]) => v));
  const pxOn = wsStatus === "live";
  const [slow, setSlow] = useState(false), [note, setNote] = useState(null), [closing, setClosing] = useState(false), [closeTxt, setCloseTxt] = useState("");
  // 03/12: nút Làm mới KHÔNG khoá khi đang đọc (lượt treo thì vẫn bấm lại được — lượt mới thay lượt cũ).
  // 03/12: usePoll — ẩn tab không gọi, hiện lại gọi bù ngay; ok() = false khi đã có lượt mới hơn → phản hồi cũ về muộn KHÔNG đè số mới
  // (trước: bấm "Dừng" → đọc nhanh 3 giây/lần, lượt 20 giây cũ về sau có thể hiện lại trạng thái trước khi dừng).
  const [loading, setLoading] = useState(false), [loadedAt, setLoadedAt] = useState(0);
  const loadSeq = useRef(0);
  const load = async (ok = () => true) => {
    const me = ++loadSeq.current; setLoading(true);
    try {
      const { data, error } = await supabase.from("qws_live_bot").select("id,data,updated_at");
      if (!ok()) return;
      if (error) { if (/qws_live_bot|relation|does not exist|schema cache/i.test(error.message)) setMissing(true); else setErr(error.message); return; }
      setMissing(false); setErr("");
      const row = (id) => (data || []).find((r) => r.id === id)?.data || null;
      setSt(row("status")); setCmd(row("command")); setHist(row("history")); setLoadedAt(Date.now());
    } catch (e) { if (ok()) setErr(e.message || String(e)); }
    finally { if (me === loadSeq.current) setLoading(false); } // 03/12: lượt MỚI NHẤT xong là tắt vòng quay (kể cả khi đã ngừng đọc định kỳ)
  };
  // 14/11: vừa bấm Dừng / Chạy lại / Đóng hết / Lưu → đọc trạng thái mỗi 3 giây trong 2 phút (bình thường 20 giây)
  const [fastUntil, setFastUntil] = useState(0);
  const fast = fastUntil > Date.now();
  useEffect(() => { if (!fast) return undefined; const t = setTimeout(() => setFastUntil(0), fastUntil - Date.now()); return () => clearTimeout(t); }, [fastUntil]); // eslint-disable-line react-hooks/exhaustive-deps
  const reload = usePoll(load, fast ? 3000 : 20000, !!active);
  // 09/12/2026 (sếp: "bỏ phần demo tự động hẳn đi, chỉ để nguyên phần tiền thật"): luật + danh sách mã + rủi ro của bot lưu RIÊNG
  // ở command.config.rules = { startAt, cfg } (bot qws-live-bot ≥ 7a87f6d đọc ở đây, chưa có thì đọc phiên Demo).
  const own = cmd?.config?.rules?.cfg ? cmd.config.rules : null;
  const session = own || demoSess;
  const migRef = useRef(false);
  useEffect(() => { // chép luật đang chạy từ phiên Demo sang cấu hình riêng của bot — 1 lần, giữ nguyên mốc bắt đầu (bot chạy y hệt)
    if (!isOwner || !st || !cmd || own || !demoSess?.cfg || migRef.current) return;
    migRef.current = true;
    Promise.resolve().then(() => mergeCmd((cur) => (cur?.config?.rules?.cfg ? {} : { config: { ...(cur.config || {}), rules: { startAt: demoSess.startAt, cfg: demoSess.cfg, at: Date.now(), from: "demo" } } }), cmd))
      .then(({ error }) => { if (error) { migRef.current = false; setErr(error.message); } else { logBot("chép luật + danh sách mã từ phiên Demo sang cấu hình riêng của bot"); reload(); } })
      .catch((e) => { migRef.current = false; setErr(e?.message || String(e)); });
  }, [isOwner, st, cmd, own, demoSess]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { // bot đã báo chạy bằng cấu hình riêng → cất phiên Demo vào bản dự phòng (paperBotArchive), các trang khác hết hiện phần Demo
    if (!isOwner || !own || !demoSess || st?.rules !== "cấu hình bot thật") return;
    setSettings({ paperBotArchive: { session: demoSess, removedAt: Date.now(), why: "tách bot thật khỏi Demo (09/12)" }, paperBot: null });
  }, [isOwner, own, demoSess, st?.rules]); // eslint-disable-line react-hooks/exhaustive-deps
  // Bảng có rồi mà ~20 giây chưa thấy bot báo trạng thái → hiện hướng dẫn kiểm tra (không quay vòng mãi)
  const hasSt = !!st;
  useEffect(() => { if (!active || hasSt) return undefined; const t = setTimeout(() => setSlow(true), 20000); return () => clearTimeout(t); }, [active, hasSt]);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 12000); return () => clearTimeout(t); }, [note]);
  // 21/11: lệnh đã chốt một phần → lấy khớp lệnh THẬT trên sàn (lãi + phí) qua hàm qws-binance, mỗi 60 giây (chỉ chủ, chỉ tiền thật)
  const [fills, setFills] = useState(null);
  const [openPos, setOpenPos] = useState({}); // 06/12: lệnh nào đang mở chi tiết (mặc định thu gọn 1 dòng)
  const [rulesPos, setRulesPos] = useState(null); // 13/12 sếp duyệt: popup đủ luật vào · dời SL · chốt lời của vị thế đang mở
  const fillKey = Object.entries(st?.active || {}).filter(([, a]) => a.stage === "open" && a.partDone && a.openedAt).map(([s, a]) => `${s}:${a.openedAt}`).sort().join(",");
  useEffect(() => {
    if (!active || !isOwner || !fillKey || st?.mode !== "live") return undefined;
    let dead = false;
    const run = async () => {
      if (document.hidden) return;
      const items = fillKey.split(",").map((x) => { const [symbol, t] = x.split(":"); return { symbol, since: Number(t) - 60000 }; });
      const { data, error } = await supabase.functions.invoke("qws-binance", { body: { action: "botFills", items } }).catch((e) => ({ error: e }));
      if (!dead && !error && data?.botFills) setFills(data);
    };
    run(); const t = setInterval(run, 60000);
    return () => { dead = true; clearInterval(t); };
  }, [active, isOwner, fillKey, st?.mode]);
  // 03/12: mở tab KHÔNG còn chạy lại cả phiên Demo (Web Worker + vài chục lượt gọi Binance). Kết quả đó chỉ dùng cho danh sách
  // "điều kiện trước khi bật tiền thật" — sếp đã bỏ hiện danh sách này từ 752f37d nên phần tính (vô hình) được gỡ luôn.
  // So sánh Demo ↔ Thật vẫn chỉ tính khi mở mục "Demo và Thật".
  const setStop = async (stop) => {
    const ans = await ask(stop ? "Dừng bot?\nBot huỷ các lệnh CHỜ và không mở lệnh mới. Vị thế đang mở vẫn giữ nguyên SL/TP." : "Cho bot chạy lại?\nBot sẽ tiếp tục đặt lệnh theo tín hiệu mới.", { ok: stop ? "Dừng bot" : "Chạy lại", danger: stop, input: "Lý do (không bắt buộc)…" }); if (!ans) return;
    setBusy(true);
    const { error } = await mergeCmd({ stop }, cmd);
    setBusy(false); if (error) setErr(error.message); else { setFastUntil(Date.now() + 120000); setNote({ t: stop ? "Đã gửi lệnh Dừng — bot nhận trong vài giây." : "Đã gửi lệnh Chạy lại — bot nhận trong vài giây." }); logBot(stop ? "dừng bot" : "cho bot chạy lại", ans.text); reload(); }
  };
  // Đóng hết: bước 1 = popup giải thích, bước 2 = gõ "ĐÓNG HẾT" ngay trong thẻ rồi mới gửi lệnh
  const startCloseAll = async () => {
    const ok = await ask(`Đóng hết vị thế của bot?\nBot sẽ HUỶ mọi lệnh chờ và ĐÓNG TẤT CẢ vị thế do bot mở (chỉ các cặp của bot trên ví Futures) bằng giá THỊ TRƯỜNG ngay — lãi/lỗ chốt theo giá lúc đóng, có thể trượt giá.\nSau đó bot ở trạng thái DỪNG, không mở lệnh mới cho tới khi bạn bấm "Chạy lại".${st?.mode === "live" ? "\n⚠ Đang chạy TIỀN THẬT." : ""}`, { ok: "Tiếp tục", danger: true });
    if (ok) { setClosing(true); setCloseTxt(""); }
  };
  const closeOk = plain(closeTxt) === "DONG HET";
  const doCloseAll = async () => {
    if (!closeOk) return;
    setBusy(true);
    const { error } = await mergeCmd({ closeAllAt: Date.now(), stop: true }, cmd);
    setBusy(false);
    if (error) setNote({ bad: true, t: error.message });
    else { setClosing(false); setCloseTxt(""); logBot("đóng hết vị thế + dừng bot"); setFastUntil(Date.now() + 120000); reload(); }
  };

  if (missing) return (
    <Card className="!p-4">
      <div className="flex items-center gap-2 text-[15px] font-extrabold text-slate-800"><Server size={17} className="text-indigo-500" /> Bot thật chưa được kết nối</div>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12.5px] leading-snug text-slate-600">
        <li>Chạy file <b>supabase.sql</b> (trong thư mục bot <code>qws-live-bot</code>) ở Supabase → SQL Editor để tạo bảng báo cáo.</li>
        <li>Trên máy bàn bật 24/7: tải bot (repo <code>qws-live-bot</code> → Download ZIP), bấm <b>cai-dat-windows.bat</b>, dán <b>SUPABASE_SERVICE_KEY</b> khi Notepad mở.</li>
        <li>Quay lại đây → <b>Cài đặt bot</b>: chọn Testnet, dán khoá API Binance (mã hoá ngay trên máy này, chỉ máy bot giải được).</li>
        <li>Quay lại đây: trạng thái, lệnh chờ, vị thế và lịch sử lệnh thật sẽ hiện tự động.</li>
      </ol>
    </Card>
  );
  if (!st) {
    // 03/12: lỗi lúc tải lần đầu có nút Thử lại (trước chỉ hiện chữ đỏ, phải tải lại cả trang)
    if (!slow) return <Card><div className="flex flex-wrap items-center justify-center gap-2 py-12 text-sm text-slate-400">{err ? <><span role="alert" className="text-rose-600 [overflow-wrap:anywhere]">Không đọc được trạng thái bot: {err}</span><button onClick={() => { setErr(""); reload(); }} className="flex min-h-[32px] items-center gap-1 rounded-lg border border-slate-200 px-3 text-[12.5px] font-bold text-slate-600"><RefreshCw size={13} /> Thử lại</button></> : <><Loader2 size={16} className="animate-spin" /> Đang chờ bot báo trạng thái…</>}</div></Card>;
    return (
      <div className="space-y-3">
        <Card className="!p-4">
          <div className="flex items-center gap-2 text-[15px] font-extrabold text-slate-800"><Server size={17} className="shrink-0 text-indigo-500" /> Chưa nhận được trạng thái từ máy chạy bot</div>
          <div className="mt-1 text-[12.5px] text-slate-600">Bảng báo cáo đã có nhưng bot chưa gửi trạng thái lần nào. Kiểm tra lần lượt:</div>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[12.5px] leading-snug text-slate-600">
            <li>Máy bàn chạy bot đang bật, có mạng và không ở chế độ ngủ.</li>
            <li>Đã cài bot: repo <code>qws-live-bot</code> → Download ZIP → bấm <b>cai-dat-windows.bat</b>, dán <b>SUPABASE_SERVICE_KEY</b> khi Notepad mở.</li>
            <li>Cửa sổ bot không báo lỗi — bấm <b>xem-log.bat</b> trong thư mục bot để xem nhật ký.</li>
            <li>Bot chạy ~1 phút sẽ tự gửi trạng thái; trang này tự làm mới mỗi 20 giây.</li>
          </ol>
          {err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600">{err}</div>}
          <button onClick={reload} className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-[13px] font-bold text-white disabled:opacity-60"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Kiểm tra lại</button>
        </Card>
        {isOwner && <BotSettings st={{}} cmd={cmd} session={session} onSaved={reload} defaultOpen={false} />}
      </div>
    );
  }

  const online = Date.now() - st.at < 120000, stopped = !!(cmd?.stop || st.stopped);
  const act = Object.entries(st.active || {}).map(([sym, a]) => ({ sym, ...a })).sort((x, y) => (y.stage === "open") - (x.stage === "open")); // 15/12 sếp: lệnh đang mở lên trên, lệnh chờ xuống dưới
  // Lãi phần đã chốt (ĐÃ TRỪ PHÍ) — mọi lệnh đã chốt một phần đều có dòng này; số sàn khi có, không thì ước tính (xem lib/botPart.js)
  const partOf = (a) => bookedPart(a, { fills: fills?.botFills?.[a.sym]?.fills, bnbPx: fills?.bnbPx, uPnl: st.posPnl?.[a.sym]?.uPnl, ev: (st.events || []).find((x) => x.ev === "partial" && x.id === a.id) });
  const nPos = Object.keys(st.positions || {}).length, nLeft = Math.max(act.length, nPos);
  const closes = (st.events || []).filter((e) => e.ev === "close" && e.setup !== "TEST" && !String(e.id || "").startsWith("test-")), wins = closes.filter((e) => e.pnl > 0).length; // bỏ lệnh thử
  const realT = (Array.isArray(hist?.trades) ? hist.trades : []).filter((t) => t && t.setup !== "TEST" && (!t.mode || t.mode === st.mode));
  const lastT = realT.filter((t) => t.exitAt).sort((a, b) => Number(b.exitAt) - Number(a.exitAt))[0];
  const monthN = realT.filter((t) => t.exitAt && monthOf(t.exitAt) === monthOf(Date.now())).length;
  const syncOk = (() => { const demo = session ? cfgOf(session) : null; if (!demo || !st.cfgSummary) return null; const set = st.settings || {}; return !cfgDiff(st.cfgSummary, demo).length && ["riskPct", "maxOpen", "dailyStopPct", "maxLev"].every((k) => set[k] == null || Number(set[k]) === Number(demo[k])) && (!st.rulesHash || !APP_RULES_HASH || st.rulesHash === APP_RULES_HASH) && (!st.learnFrom || Math.abs(st.learnFrom - session.startAt) < 60000); })();
  const closeSent = cmd?.closeAllAt && Date.now() - cmd.closeAllAt < 15 * 60000 ? cmd.closeAllAt : null;
  const todayPnl = st.lastScan?.pnl;
  return (
    <div className="space-y-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center gap-2">
          <Radio size={18} className={online ? "text-emerald-500" : "text-slate-400"} />
          <span className="text-[14px] font-extrabold text-slate-800">Bot thật</span>
          <Badge tone={st.mode === "live" ? "rose" : "sky"}>{st.dry ? "CHẠY THỬ" : st.mode === "live" ? "TIỀN THẬT" : "TESTNET · tiền ảo"}</Badge>
          {online ? <span className="flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" /> Đang chạy</span>
            : <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">Mất liên lạc · báo lần cuối {ago(st.at)}</span>}
          {stopped && <Badge tone="rose">ĐANG DỪNG</Badge>}
          <VerBadge st={st} />
          {syncOk != null && <a href="#bot-rules" className={`inline-flex min-h-6 items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${syncOk ? "bg-emerald-50 text-emerald-700" : "bg-amber-100 text-amber-800"}`}>{syncOk ? (own ? "✓ Bot đúng luật" : "✓ Đồng bộ Demo") : own ? "⚠ Bot chưa nhận luật — xem" : "⚠ Khác Demo — xem"}</a>}
          <div className="ml-auto flex flex-wrap justify-end gap-1.5">
            <button onClick={reload} aria-label="Làm mới trạng thái bot" title={loadedAt ? `Đọc trạng thái lúc ${hms(loadedAt)}` : "Làm mới"} className="flex min-h-[32px] min-w-[32px] items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
            {!isOwner ? <span className="rounded-lg bg-sky-50 px-2.5 py-2 text-[12px] font-bold text-sky-700">Chỉ xem</span> : stopped ? <button disabled={busy} onClick={() => setStop(false)} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"><Play size={13} /> Chạy lại</button>
              : <button disabled={busy} onClick={() => setStop(true)} className="flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-50"><Square size={12} /> Dừng bot</button>}
            {isOwner && <button disabled={busy} onClick={startCloseAll} className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-rose-300 bg-white px-2.5 py-2 text-[12px] font-bold text-rose-700 disabled:opacity-50"><XOctagon size={13} /> Đóng hết vị thế</button>}
          </div>
        </div>
        <div className="mt-1 text-[11.5px] text-slate-500">Rủi ro {fmtNum(st.risk, 2, 0)}%/lệnh{Object.keys(st.cfgSummary?.riskBySetup || {}).length ? ` (${Object.entries(st.cfgSummary?.riskBySetup).map(([k, x]) => `${k} ${fmtNum(Math.min(x, st.risk), 2, 0)}%`).join(", ")})` : ""}{st.riskNow != null && st.riskNow < st.risk ? <b className="text-amber-700"> (đang thua {st.lossRun} lệnh liền → {fmtNum(st.riskNow, 2, 0)}% tới khi thắng lại)</b> : ""} · tối đa {st.maxOpen} lệnh · {Number(st.dailyStop) === 0 ? "không dừng ngày" : `dừng ngày -${fmtNum(st.dailyStop ?? 6, 2, 0)}%`}{st.lastScan ? ` · quét tín hiệu ${ago(st.lastScan.at)}` : ""}{st.lastScan?.halted ? <b className="text-rose-600"> · {st.lastScan.halted}</b> : ""}<span className="text-slate-400"> · app đọc lúc {hms(loadedAt)}{fast ? " (đang đọc nhanh 3 giây/lần)" : ""}</span></div>
        {closing && (
          <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] text-rose-800">
            <b>Bước 2/2 — xác nhận đóng hết:</b> huỷ mọi lệnh chờ + đóng {nLeft ? `${nLeft} lệnh/vị thế` : "mọi vị thế"} của bot bằng giá thị trường, rồi bot DỪNG. Gõ <b>ĐÓNG HẾT</b> vào ô dưới.
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input autoFocus value={closeTxt} onChange={(e) => setCloseTxt(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") doCloseAll(); }} placeholder='Gõ "ĐÓNG HẾT"' className="w-full rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-sm text-slate-800" />
              <div className="flex shrink-0 gap-2">
                <button onClick={() => { setClosing(false); setCloseTxt(""); }} className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 font-bold text-slate-600">Huỷ</button>
                <button disabled={!closeOk || busy} onClick={doCloseAll} className="flex-1 whitespace-nowrap rounded-lg bg-rose-600 px-3 py-2 font-bold text-white disabled:opacity-40">{busy ? "Đang gửi…" : "Đóng hết ngay"}</button>
              </div>
            </div>
          </div>
        )}
        {closeSent && !closing && (
          <div className={`mt-2 rounded-lg p-2 text-[12px] font-bold ${st.closeAllDoneAt >= closeSent || !nLeft ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800"}`}>
            Lệnh ĐÓNG HẾT gửi lúc {dt(closeSent)} — {st.closeAllDoneAt >= closeSent ? "bot đã xử lý xong." : nLeft ? `đang chờ máy chạy bot xử lý (thường 3–6 giây, còn ${nLeft} lệnh/vị thế)…` : "✓ bot không còn lệnh chờ / vị thế nào."} Bot giữ trạng thái DỪNG cho tới khi bấm “Chạy lại”.
          </div>
        )}
        {note && <div className={`mt-2 rounded-lg p-2 text-[12px] font-bold ${note.bad ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{note.t}</div>}
        {st.waiting && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[12.5px] font-bold text-amber-800">⏸ {st.waiting}</div>}
        {err && <div role="alert" className="mt-2 flex items-center gap-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600"><span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{err} · đang hiện trạng thái đọc lúc {hms(loadedAt)}</span><button onClick={() => { setErr(""); reload(); }} className="flex min-h-[28px] shrink-0 items-center gap-1 rounded-md bg-white px-2 font-bold text-rose-700 ring-1 ring-rose-200"><RefreshCw size={12} /> Thử lại</button></div>}
        {/* 05/12: bảng giá realtime mọi cặp của bot. 09/12: 38 mã chen 1 dòng bị cắt "BTC …" và trùng "Danh sách mã bot quét"
            → chỉ hiện giá các mã ĐANG CÓ LỆNH + đèn trạng thái + số mã đang quét */}
        {liveC.coins.length > 0 && (
          <div className="mt-2 grid grid-cols-3 items-center gap-x-2 gap-y-1 border-t border-slate-100 pt-2 sm:flex sm:flex-wrap sm:gap-x-4">
            {(() => { const w = ({ live: ["bg-emerald-500", "Realtime"], connecting: ["bg-amber-400", "Đang nối giá…"], reconnect: ["bg-amber-400", "Nối lại giá…"], off: ["bg-slate-300", "Giá tạm dừng"] })[wsStatus] || ["bg-slate-300", "Giá tạm dừng"]; return <span className="col-span-3 flex items-center gap-1.5 text-[11px] font-bold text-slate-500"><span className={`h-2 w-2 rounded-full ${w[0]}`} /><Radio size={12} /> {w[1]}</span>; })()}
            {(() => { const nAct = liveC.coins.filter((c) => act.some((a) => a.coin === c)).length; return <span className="col-span-3 text-[11px] text-slate-400 sm:order-last">{nAct ? `giá ${nAct} mã đang có lệnh` : "chưa mã nào có lệnh"} · bot quét {liveC.coins.length} mã</span>; })()}
            {liveC.coins.filter((c) => act.some((a) => a.coin === c)).map((c) => { const s = shown.current[c], fresh = s && Date.now() - s.at < 1500, has = act.some((a) => a.coin === c); return (
              <span key={c} title={s ? `${c} ${fmtPx(s.c)}${has ? " · bot đang có lệnh" : ""}` : c} className={`min-w-0 overflow-hidden text-ellipsis whitespace-nowrap rounded-md px-1 py-0.5 text-[11.5px] font-extrabold leading-4 tabular-nums sm:min-w-[9.5rem]! sm:px-1.5 sm:text-[12.5px] ${fresh ? (s.dir > 0 ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700") : "text-slate-800"} ${has ? "ring-1 ring-amber-300" : ""}`}>
                <span className="mr-1 text-[10px] font-bold text-slate-400 sm:text-[10.5px]">{c}</span>{s ? fmtPx(s.c) : "…"}{s?.dir ? <span className={`hidden align-baseline leading-none sm:inline ${s.dir > 0 ? "text-emerald-500" : "text-rose-500"}`}>{s.dir > 0 ? " ▲" : " ▼"}</span> : null}
              </span>
            ); })}
          </div>
        )}
      </Card>


      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 sm:grid-cols-4">
        {/* 22/11 sếp: thêm "Số dư ký quỹ" = ví + lãi đang chạy, khớp số to trên Binance. Bot gửi wallet.uPnl = 0 → cộng lãi từng vị thế (posPnl) */}
        {st.wallet ? (() => { const up = Number(st.wallet.uPnl) || Object.values(st.posPnl || {}).reduce((s, p) => s + (Number(p?.uPnl) || 0), 0); return <Num label="Số dư ví Futures" v={fmtUsd(st.wallet.balance)}
          sub={<>{up ? <span className="block font-bold text-slate-600">Ký quỹ (gồm lãi đang chạy) {fmtUsd(st.wallet.balance + up)} <span className={tone(up)}>({fmtUsdSigned(up)})</span></span> : null}khả dụng {fmtUsd(st.wallet.avail)}{st.lastScan?.eq != null && Math.abs(st.lastScan.eq - st.wallet.balance - up) > 0.5 ? ` · tính lệnh ${fmtUsd(st.lastScan.eq)}` : ""}</>} />; })()
          : <Num label="Vốn tính lệnh" v={fmtUsd(st.lastScan?.eq)} sub="số dư ví hiện sau khi bot cập nhật bản mới" />}
        <Num label="Lãi/lỗ hôm nay" v={todayPnl == null ? "—" : fmtUsdSigned(todayPnl)} t={tone(todayPnl)} />
        <Num label="Lệnh chờ / đang mở" v={`${act.filter((a) => a.stage === "entry").length} / ${act.filter((a) => a.stage === "open").length}`} />
        <Num label={`Lệnh ${monthLabel(monthOf(Date.now())).toLowerCase()}`} v={<span className={monthN >= MONTH_TARGET ? "text-emerald-600" : undefined}>{monthN}/{MONTH_TARGET}</span>} sub={closes.length ? `gần đây thắng ${fmtPct((wins / closes.length) * 100, 0)}` : "mục tiêu ≥ 10 lệnh/tháng"} />
      </div>

      {(() => { // Tóm tắt 1 dòng như tab Demo: đang làm gì · lệnh gần nhất · nhịp lệnh · tiến độ tháng
        const ent = realT.map((t) => Number(t.openedAt) || Number(t.exitAt)).filter(Number.isFinite), first = ent.length ? Math.min(...ent) : null;
        const lastOpen = act.filter((a) => a.stage === "open").sort((a, b) => (Number(b.openedAt) || 0) - (Number(a.openedAt) || 0))[0];
        const lastE = lastOpen ? { coin: lastOpen.coin, tf: lastOpen.tf, at: Number(lastOpen.openedAt) } : lastT ? { coin: lastT.coin, tf: lastT.tf, at: Number(lastT.openedAt) || Number(lastT.exitAt) } : null;
        const nOpen = act.filter((a) => a.stage === "open").length, nPend = act.length - nOpen;
        return (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-slate-100 bg-white px-3 py-2 text-[12.5px] text-slate-600 shadow-sm">
            <b className={nOpen ? "text-emerald-700" : "text-slate-700"}>{stopped ? "Bot đang dừng" : nOpen ? `Đang mở ${nOpen} lệnh${nPend ? ` · ${nPend} lệnh chờ` : ""}` : nPend ? `${nPend} lệnh chờ khớp` : "Đang chờ tín hiệu"}</b>
            {lastE?.at > 0 && <span>Lệnh gần nhất <b className="text-slate-800">{lastE.coin} {TF[lastE.tf] || lastE.tf}</b> · {dt(lastE.at)}</span>}
            {first && <span>TB <b className="text-slate-800">{fmtNum((realT.length + nOpen) / Math.max(1, (Date.now() - first) / (7 * 86400000)), 1, 0)}</b> lệnh/tuần</span>}
          </div>
        );
      })()}

      <LiveBoard st={st} hist={hist} session={demoSess} live={live} shown={shown} ver={ver} active={!!active} stopped={stopped} />

      <Card className="!p-3">
        <Title right={pxOn && act.length ? <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-600"><span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />giá realtime</span> : null}>Lệnh chờ & vị thế ({act.length})</Title>
        {Object.entries(st.manDone || {}).filter(([id, r]) => r.close && Date.now() - Number(r.doneAt || 0) < 15 * 60000 && !act.some((a) => a.id === id)).map(([id, r]) => (
          <div key={id} className={`mb-1.5 rounded-lg px-2.5 py-1.5 text-[12px] leading-snug ${r.ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}><b>{r.ok ? "✓" : "✖"} {r.coin}:</b> {r.msg} <span className="text-[10.5px] opacity-70">· {dt(Number(r.doneAt))}</span></div>
        ))}
        {act.length ? <div className="space-y-1.5">{act.map((a) => { const bp = partOf(a), u = st.posPnl?.[a.sym]?.uPnl, total = bp?.total ?? null; return (
          <div key={a.sym} className="rounded-xl border border-slate-100 bg-slate-50/60 text-[12px]">
            {(() => { // 06/12 sếp: dòng thu gọn — giá hiện tại, vào, cắt lỗ, chốt, lãi/lỗ $, R, đã chốt $; bấm mới mở chi tiết
              const isOpen = a.stage === "open", pnl = isOpen ? (total ?? u ?? null) : null, R = pnl != null && a.riskUsd > 0 ? pnl / a.riskUsd : null, lp = livePx[a.sym], ex = !!openPos[a.sym];
              const cell = (lbl, v, cls = "text-slate-700") => <span className="flex min-w-0 flex-col leading-tight"><span className="text-[9.5px] font-bold uppercase tracking-wide text-slate-400">{lbl}</span><b className={`truncate tabular-nums ${cls}`}>{v}</b></span>;
              return (
                <button type="button" onClick={() => setOpenPos((o) => ({ ...o, [a.sym]: !o[a.sym] }))} aria-expanded={ex} className="grid w-full grid-cols-4 items-center gap-x-2 gap-y-1.5 rounded-xl p-2.5 text-left hover:bg-slate-100/70 sm:grid-cols-[minmax(150px,1.4fr)_repeat(7,minmax(0,1fr))_16px]">
                  <span className="col-span-3 flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap sm:col-span-1">{side(a.side)}<b className="shrink-0">{a.coin} {TF[a.tf] || a.tf}</b>{isOpen ? <Badge tone="emerald">Đang mở</Badge> : <Badge tone="amber">Chờ</Badge>}{posClosing(a, cmd) && <Badge tone="rose">Đóng…</Badge>}{(a.slMan || a.tpMan || a.slLock) && <span title="Có sửa tay (cắt lỗ / chốt lời / khoá SL)" className="text-[11px]">✍</span>}</span>
                  <ChevronDown size={15} className={`justify-self-end text-slate-400 transition sm:order-last ${ex ? "rotate-180" : ""}`} />
                  {cell("Giá", lp ? <span className={lp.dir > 0 ? "text-emerald-600" : lp.dir < 0 ? "text-rose-600" : ""}>{fmtPx(lp.c)}</span> : "—")}
                  {cell("Vào", fmtPx(a.lim))}
                  {cell("Cắt lỗ", fmtPx(a.sl), "text-rose-500")}
                  {a.tpMan && (a.partDone || !(a.q1 > 0)) ? cell("TP đặt tay", fmtPx(a.tpMan), "text-teal-600") : cell(a.sw3 ? (a.beOnly || a.q1 === 0 ? "Hoà vốn tại" : `Chốt ${partPct(a)}%`) : "Chốt lời", <>{fmtPx(a.tp)}{a.partDone ? " ✓" : ""}</>, "text-emerald-600")}
                  {cell("Lãi/lỗ", pnl != null ? fmtUsdSigned(pnl) : "—", tone(pnl))}
                  {cell("R", R != null ? fmtR(R) : "—", tone(R))}
                  {cell("Đã chốt", bp && bp.src !== "nho" && bp.src !== "demo" && bp.part != null ? fmtUsdSigned(bp.part) : "—", bp?.part != null ? tone(bp.part) : "text-slate-400")}
                </button>
              );
            })()}
            {openPos[a.sym] && <div className="border-t border-slate-100 px-2.5 pb-2.5 pt-1.5">
            <div className="flex items-center gap-2 whitespace-nowrap"><Badge tone={a.stage === "open" ? "emerald" : "amber"}>{a.stage === "open" ? "Đang mở" : "Lệnh chờ"}</Badge>{a.stage === "open" && st.posPnl?.[a.sym] && (total != null ? <span className="ml-auto flex items-baseline gap-1"><span className="text-[10.5px] font-semibold text-slate-400">tổng lệnh</span><b className={`text-[13.5px] tabular-nums ${tone(total)}`}>{fmtUsdSigned(total)}</b></span> : <b className={`ml-auto text-[13.5px] tabular-nums ${tone(u)}`}>{fmtUsdSigned(u)}</b>)}</div>
            {bp?.src === "nho" && <div className="mt-1 rounded-lg bg-amber-50/80 px-2 py-1 text-[11.5px] leading-snug text-slate-600"><b className="text-amber-700">🛡 Lệnh nhỏ — không chốt được {partPct(a)}%</b> · khối lượng {fmtQty(a.filledQty ?? a.qty)} chia {partPct(a)}% làm tròn ra 0 nên sàn không nhận lệnh chốt. Giá đã chạm mức chốt → cắt lỗ dời về giá vào, cả lệnh chạy tiếp (chưa có lãi đã chốt).</div>}
            {bp && bp.src !== "nho" && <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 rounded-lg bg-emerald-50/70 px-2 py-1 text-[11.5px] tabular-nums text-slate-600">
              <span className="font-bold text-emerald-700">✓ Đã chốt {partPct(a)}%</span>
              {bp.src === "demo" ? <span>Demo chốt trước khi bot vào — bot giữ toàn bộ khối lượng, không có lãi phần này</span>
                : bp.part == null ? <span className="text-slate-400">đang lấy lãi đã chốt từ sàn…</span>
                : <><span>Lãi đã chốt: <b className={tone(bp.part)}>{fmtUsdSigned(bp.part)}</b> <span className="text-slate-400">(đã trừ phí {fmtUsd(bp.fees)})</span></span>{bp.rest != null && <span>{restPct(a)}% còn lại: <b className={tone(bp.rest)}>{fmtUsdSigned(bp.rest)}</b></span>}</>}
              {bp.src !== "demo" && bp.part != null && <span className="text-[10.5px] text-slate-400">{bp.src === "san" ? "số thật từ sàn Binance" : "ước tính phí 0,02%"} · vào lịch sử khi đóng hết lệnh</span>}
            </div>}
            <div className="mt-1 flex items-center gap-2 whitespace-nowrap">{livePx[a.sym] && <span className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 font-extrabold tabular-nums ${livePx[a.sym].dir > 0 ? "bg-emerald-50 text-emerald-700" : livePx[a.sym].dir < 0 ? "bg-rose-50 text-rose-700" : "bg-slate-100 text-slate-700"}`} title="Giá hiện tại trên sàn (Binance Futures), cập nhật mỗi giây">Giá {fmtPx(livePx[a.sym].c)}{livePx[a.sym].dir !== 0 && <span className="text-[10px]">{livePx[a.sym].dir > 0 ? "▲" : "▼"}</span>}{pxOn && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}</span>}<span className="ml-auto tabular-nums text-slate-500">rủi ro {fmtUsd(a.riskUsd)}</span></div>
            <div className="mt-1 flex flex-wrap gap-x-3 tabular-nums text-slate-600"><span>Vào {fmtPx(a.lim)}</span><span className="text-rose-500">Cắt lỗ {fmtPx(a.sl)}</span><span className="text-emerald-600">{a.sw3 ? (a.adopt && a.partDone ? `Demo đã chốt ở ${fmtPx(a.tp)} (trước khi bot vào)` : a.beOnly || a.q1 === 0 ? `Lệnh nhỏ: tới ${fmtPx(a.tp)} dời hoà vốn${a.partDone ? " ✓" : ""}` : `Chốt ${partPct(a)}% ${fmtPx(a.tp)}${a.partDone ? " ✓" : ""}`) : `Chốt lời ${fmtPx(a.tp)}`}</span><span>Khối lượng {fmtQty(a.filledQty ?? a.qty)}</span>{a.stage === "entry" && a.until && <span className="text-slate-400"><b className="font-bold text-amber-600">{timeLeft(a.until)}</b> · huỷ nếu chưa khớp lúc {new Date(a.until).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</span>}</div>
            {a.sw3 && a.stage === "open" && (() => { const g = sw3Targets(a.lim, a.side, a.dist); return g && <div className="mt-1 flex flex-wrap gap-x-3 text-[11.5px] tabular-nums"><span className="text-emerald-600"><Term k="tpExp">Chốt lời kỳ vọng</Term> <b>{fmtPx(g.avg)}</b> (+{SW3_TP.avgR.toLocaleString("vi-VN")}R)</span><span className="text-teal-600"><Term k="tpFar" align="right" /> {fmtPx(g.far)} (+{SW3_TP.farR.toLocaleString("vi-VN")}R)</span></div>; })()}
            {a.sw3 && a.stage === "open" && a.adopt && a.partDone && <div className="mt-1 rounded-lg bg-indigo-50/70 px-2 py-1 text-[11px] leading-snug text-slate-600"><b>Vào theo lệnh Demo đang chạy:</b> bot giữ TOÀN BỘ khối lượng, không chốt một phần (Demo đã chốt trước khi bot vào). Cắt lỗ {fmtPx(a.sl)} đặt sẵn trên sàn — {(a.sl - a.lim) * a.side < 0 ? <>chạm thì lỗ khoảng <b>{fmtUsd(a.riskUsd)}</b> (chưa hoà vốn)</> : "đã khoá lời"}. Không có mức chốt lời cố định: sau mỗi nến H4 đóng, cắt lỗ tự dời theo {a.side === 1 ? "đáy" : "đỉnh"} 20 nến, giá quay lại chạm cắt lỗ thì đóng.</div>}
            {a.sw3 && a.stage === "open" && !(a.adopt && a.partDone) && <div className="mt-1 rounded-lg bg-indigo-50/70 px-2 py-1 text-[11px] leading-snug text-slate-600"><b>{a.beOnly || a.q1 === 0 ? "Cả lệnh (không chốt được)" : a.partDone ? `${restPct(a)}% còn lại` : `Sau khi chốt ${partPct(a)}%`}:</b> {a.tpMan ? <>chốt lời toàn bộ đặt tay ở <b>{fmtPx(a.tpMan)}</b></> : "không đặt mức chốt lời cố định"} — {a.slLock ? <>cắt lỗ <b>khoá</b> ở {fmtPx(a.sl)} (bot không tự dời)</> : <>cắt lỗ trên sàn tự dời theo {a.side === 1 ? "đáy" : "đỉnh"} 20 nến H4 sau mỗi nến đóng{a.partDone ? " (đã về hoà vốn trở lên)" : ""}</>}, giữ tới khi chạm {a.tpMan ? "chốt lời hoặc cắt lỗ" : "cắt lỗ"}.</div>}
            {a.sw3 && a.stage === "open" && <button type="button" onClick={() => setRulesPos(a.sym)} className="mt-1.5 flex w-full items-center justify-center gap-1 rounded-lg border border-indigo-100 bg-white py-1.5 text-[12px] font-bold text-indigo-600 hover:bg-indigo-50"><ListChecks size={14} />Luật lệnh: vào lệnh · dời cắt lỗ · chốt lời ›</button>}
            {isOwner && <PosClose a={a} cmd={cmd} live={st.mode === "live"} pnl={a.stage === "open" ? (total ?? u ?? null) : null} mark={livePx[a.sym]?.c || st.posPnl?.[a.sym]?.mark} onSent={(t) => { setFastUntil(Date.now() + 120000); setNote({ t: "Đã gửi lệnh đóng — bot xử lý trong vài giây." }); logBot(t); reload?.(); }} />}
            {a.stage === "open" && a.sw3 && isOwner && !posClosing(a, cmd) && <PosEdit a={a} cmd={cmd} mark={livePx[a.sym]?.c || st.posPnl?.[a.sym]?.mark} onSent={(t) => { setFastUntil(Date.now() + 120000); setNote({ t: "Đã gửi lệnh sửa — bot nhận trong vài giây." }); logBot(t); reload?.(); }} />}
            </div>}
          </div>
        ); })}</div> : <div className="py-3 text-center text-[12px] text-slate-400">Chưa có lệnh — bot đang chờ tín hiệu đạt đủ luật (trung bình vài lệnh mỗi tuần). Lệnh chờ / đang chạy sẽ hiện ngay tại đây.
          {lastT && <div className="mt-1.5 text-slate-500">Lệnh gần nhất: <b className="text-slate-700">{lastT.coin} {TF[lastT.tf] || lastT.tf}</b> {Number(lastT.side) === -1 ? "BÁN" : "MUA"} · {viReason(lastT.reason) || "đã đóng"} <b className={tone(Number(lastT.pnl))}>{fmtUsdSigned(Number(lastT.pnl))}</b> · đóng {dt(Number(lastT.exitAt))} — chi tiết ở "Lịch sử lệnh" bên dưới</div>}
        </div>}
      </Card>
      {rulesPos && (() => { const a = act.find((x) => x.sym === rulesPos); if (!a) return null; const sd = Number(a.side) === -1 ? -1 : 1, dist = a.dist > 0 ? a.dist : Math.abs(a.lim - a.sl), bp = partOf(a), u = st.posPnl?.[a.sym]?.uPnl, pnl = bp?.total ?? u ?? null;
        const t = { id: a.id, coin: a.coin, tf: a.tf, setup: "SW3", side: sd, entry: a.lim, sl: a.lim - sd * dist, curSl: a.sl, tp: a.tp, part: a.partDone ? 1 : 0, partFrac: a.partFrac, be: !!a.partDone, why3: a.why3, fill: a.limEntry ? (a.fallback ? "mkt" : "lim") : null,
          entryAt: Number(a.openedAt) || Number(a.signalAt), signalAt: Number(a.signalAt) || null, status: "open", exitAt: null, last: livePx[a.sym]?.c ?? st.posPnl?.[a.sym]?.mark, pnl, uR: pnl != null && a.riskUsd > 0 ? pnl / a.riskUsd : null, slLock: a.slLock, tpMan: a.tpMan, beOnly: a.beOnly, adopt: a.adopt, k: a.k,
          partAt: (() => { const e = (st.events || []).find((x) => (x.ev === "partial" || x.ev === "be") && x.id === a.id); const ms = e?.at ? Date.parse(String(e.at).replace(" ", "T") + "+07:00") : NaN; return Number.isFinite(ms) ? ms : null; })() }; // giờ chốt lấy từ nhật ký bot (giờ VN)
        return <TradeWhyModal t={t} live klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} onClose={() => setRulesPos(null)} />; })()}

      {(() => { // Hoạt động gần đây (như tab Demo): vào lệnh / chốt / dời cắt lỗ / đóng — đầy đủ ở "Nhật ký bot"
        const feed = (st.events || []).filter((e) => ["placed", "open", "close", "partial", "moveSl", "be", "expired", "cancel"].includes(e.ev) && e.setup !== "TEST" && !String(e.id || "").startsWith("test-")).slice(0, 8);
        if (!feed.length) return null; // 09/12: chưa có hoạt động → khỏi chiếm 1 thẻ trống (thẻ Lệnh chờ ở trên đã báo "chưa có lệnh")
        return (
          <Card className="!p-3">
            <Title icon={Activity}>Hoạt động gần đây</Title>
            {feed.length ? <div className="space-y-1">{feed.map((e, i) => { const t = typeof e.at === "number" ? (e.at > 1e9 ? e.at : null) : Date.parse(String(e.at || "").replace(" ", "T")) || null, fresh = t && Date.now() - t < 15 * 60000; return (
              <div key={i} className={`flex items-center gap-2 rounded-md px-1.5 py-1 text-[12px] ${fresh ? "bg-amber-50" : ""}`}>
                <span className="w-[74px] shrink-0 tabular-nums text-[11px] text-slate-400">{evAt(e)}</span>
                <span className="min-w-0 truncate">{e.ev === "placed" || e.ev === "open" ? <>{e.side ? side(e.side) : null} <b>{e.coin} {TF[e.tf] || ""}</b> <span className="text-slate-500">{e.ev === "open" ? "khớp lệnh" : e.sw3 && !e.limEntry ? "vào lệnh" : "đặt lệnh chờ"}{e.price != null ? ` @ ${fmtPx(e.price)}` : e.lim != null ? ` @ ${fmtPx(e.lim)}` : ""}</span></>
                  : <><span className="font-bold text-slate-600">{e.ev === "close" ? "Đóng" : EV[e.ev] || e.ev}</span> <b>{e.coin} {TF[e.tf] || ""}</b> <span className="text-slate-500">{e.ev === "close" ? viReason(e.reason) || e.why || "" : e.ev === "moveSl" && e.from != null ? `${fmtPx(e.from)} → ${fmtPx(e.to)}${e.why ? ` · ${e.why}` : ""}` : e.ev === "partial" && e.price != null ? `@ ${fmtPx(e.price)}` : e.why || ""}</span></>}</span>
                {e.ev === "close" && e.pnl != null && <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${tone(e.pnl)}`}>{fmtUsdSigned(e.pnl)}</span>}
              </div>
            ); })}</div> : <div className="text-[12px] leading-snug text-slate-500">Chưa có hoạt động — bot đang chờ tín hiệu đạt đủ luật.</div>}
          </Card>
        );
      })()}

      <LiveResults hist={hist} st={st} session={session} demoSess={demoSess} />

      {/* 09/12 (sếp: "nâng lên 10/10"): luật, danh sách mã, cài đặt bot là phần ÍT xem → xuống dưới, số tiền + lệnh lên đầu.
          Màn rộng: các mục đang gập xếp 2 cột (đỡ 4 hàng chồng); mục nào mở thì giãn đủ 2 cột cho dễ đọc/sửa. */}
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2 lg:[&>*:has(>button[aria-expanded=true])]:col-span-2">
      <RulesCard st={st} session={session} cmd={cmd} own={!!own} />
      {own && <RulesCoins own={own} cmd={cmd} st={st} canEdit={isOwner} onSaved={() => { setFastUntil(Date.now() + 120000); reload(); }} />}

      {isOwner && st.mode === "testnet" && !st.dry && <TestTradeCard st={st} cmd={cmd} online={online} stopped={stopped} onSent={reload} />}

      {isOwner && <BotSettings st={st} cmd={cmd} session={session} own={own} onSaved={() => { setFastUntil(Date.now() + 120000); reload(); }} defaultOpen={!!st.waiting} />}

      <Fold ns={NS} id="log" icon={ScrollText} title="Nhật ký bot" summary={(st.events || []).length ? `${st.events.length} mục · mới nhất ${evAt(st.events[0])} ${EV[st.events[0].ev] || st.events[0].ev || ""}` : "chưa có hoạt động"}>
        {(st.events || []).length ? <div className="divide-y divide-slate-100">{st.events.map((e, i) => (
          <div key={i} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-1.5 text-[12px]">
            <span className="w-[118px] shrink-0 tabular-nums text-[11px] text-slate-400">{typeof e.at === "number" ? (e.at > 1e9 ? dt(e.at) : "") : e.at}</span>
            <b className={e.ev === "close" ? (e.pnl >= 0 ? "text-emerald-700" : "text-rose-700") : e.ev === "error" ? "text-rose-700" : "text-slate-700"}>{e.ev === "placed" && e.sw3 && !e.limEntry ? (e.adopt ? "Vào lệnh (theo Demo)" : "Vào lệnh thị trường") : EV[e.ev] || e.ev}</b>
            {e.coin && <span className="flex items-center gap-1">{e.side ? side(e.side) : null} {e.coin} {TF[e.tf] || ""}</span>}
            {e.ev === "close" && <span className={`ml-auto font-extrabold tabular-nums ${tone(e.pnl)}`}>{fmtUsdSigned(e.pnl)}{e.R != null ? ` · ${fmtR(e.R)}` : ""}</span>}
            {e.ev === "moveSl" && e.from != null && <span className="tabular-nums text-slate-500">{fmtPx(e.from)} → {fmtPx(e.to)}</span>}
            {e.ev === "partial" && <span className="tabular-nums text-slate-500">@ {fmtPx(e.price ?? (typeof e.at === "number" && e.at < 1e9 ? e.at : null))}</span>}
            {(e.why || e.msg) && <span className="text-slate-400">{e.why || e.msg}</span>}
          </div>
        ))}</div> : <div className="py-4 text-center text-[12px] text-slate-400">Chưa có hoạt động.</div>}
      </Fold>
      </div>

      <div className="flex items-start gap-2 px-3 text-[11px] leading-snug text-slate-400 sm:px-0">
        <ShieldAlert size={13} className="mt-0.5 shrink-0" />
        <span>Không phải tư vấn đầu tư. <InfoTip label="Bot chạy thế nào">Bot chạy trên máy bàn ở nhà bằng khoá API riêng (chỉ Futures, tắt rút tiền) — app chỉ đọc trạng thái và gửi lệnh Dừng / Đóng hết / đổi cài đặt. Dừng bot không đóng vị thế đang mở (vẫn có SL/TP); “Đóng hết vị thế” mới đóng bằng giá thị trường.</InfoTip></span>
      </div>
    </div>
  );
}

// ---------- Luật bot đang chạy + phiên bản, so với phiên Demo ----------
const APP_RULES_HASH = typeof __RULES_HASH__ !== "undefined" ? __RULES_HASH__ : null;  
const RISK_KEYS = [["riskPct", "Rủi ro / lệnh", (v) => `${fmtNum(v, 2, 0)}%`], ["maxOpen", "Tối đa lệnh mở", (v) => `${v}`], ["dailyStopPct", "Dừng ngày", (v) => `-${fmtNum(v, 2, 0)}%`], ["maxLev", "Đòn bẩy tối đa", (v) => `${v}x`]];
function RulesCard({ st, session, cmd, own }) {
  const SRC = own ? "cấu hình bot" : "phiên Demo";
  const [open, setOpen] = useFoldState(NS, "rules", false);
  const sum = st.cfgSummary, v = st.version || {};
  const demo = useMemo(() => (session ? cfgOf(session) : null), [session]);
  const diffs = useMemo(() => {
    if (!sum || !demo) return [];
    const d = cfgDiff(sum, demo), set = st.settings || {};
    for (const [k, label, f] of RISK_KEYS) if (set[k] != null && Number(set[k]) !== Number(demo[k])) d.push({ key: k, label, demo: f(demo[k]), bot: f(set[k]) });
    return d;
  }, [sum, demo, st.settings]);
  // Code luật (lib/paperBot.js) trên máy bot so với bản app đang chạy; mốc dữ liệu học (tối ưu + rút kinh nghiệm) so với phiên Demo
  const codeSame = !st.rulesHash || !APP_RULES_HASH ? null : st.rulesHash === APP_RULES_HASH;
  const learnSame = !session || !st.learnFrom ? null : Math.abs(st.learnFrom - session.startAt) < 60000;
  const following = cmd?.config?.followDemo !== false;
  const allOk = !!sum && !!demo && !diffs.length && codeSame !== false && learnSame !== false && (own || (following && !session?.stoppedAt));
  const when = (t) => { if (!t) return null; const d = new Date(t); return isNaN(d) ? null : d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); };
  return (
    <Card className="!p-3" id="bot-rules">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open || !allOk} className="flex w-full items-center gap-1.5 text-left"><Title icon={ListChecks}>Luật & phiên bản bot</Title><span className={`ml-auto mb-1.5 shrink-0 text-[11.5px] font-bold ${allOk ? "text-emerald-700" : "text-amber-700"}`}>{allOk ? <>✓ Đồng bộ<span className="hidden sm:inline"> hoàn toàn với {SRC}</span></> : "⚠ Cần xem"}</span><ChevronDown size={15} className={`mb-1.5 shrink-0 text-slate-400 transition ${open || !allOk ? "rotate-180" : ""}`} /></button>
      {(open || !allOk) && <>
      {sum ? <div className="text-[12.5px] leading-snug text-slate-700"><b>Bot đang chạy luật:</b> {rulesText(sum)}</div>
        : <div className="rounded-lg bg-amber-50 p-2 text-[12px] font-bold text-amber-800">Bot trên máy bàn là bản cũ, chưa báo bộ luật đang chạy. {st.version?.source === "site" ? "Bấm Cài đặt bot → Tự cập nhật → “Cập nhật ngay”." : "Bản này chưa biết tự cập nhật từ web: tải ZIP mới MỘT LẦN (repo qws-live-bot → Code → Download ZIP), bấm go-cai-dat.bat, giải nén chép đè (giữ .env và thư mục data), bấm cai-dat-windows.bat — từ đó bot tự cập nhật, không cần token."}</div>}
      {sum && (!demo ? <div className="mt-1 text-[12px] text-slate-500">Chưa có cấu hình luật để so sánh.</div>
        : diffs.length ? (
          <div className="mt-1.5 rounded-lg bg-amber-50 p-2 text-[12px] text-amber-900 [overflow-wrap:anywhere]">
            <b>Khác {SRC} ({diffs.length}):</b>
            <ul className="mt-0.5 space-y-0.5">{diffs.map((d) => <li key={d.key}>• {d.label}: {own ? "Đã lưu" : "Demo"} <b>{d.demo}</b> · Bot đang chạy <b>{d.bot}</b></li>)}</ul>
            <div className="mt-1 text-[11px] text-amber-800/80">{own ? "Bot nhận luật mới trong ~15 giây – 5 phút; lâu hơn thì kiểm tra bot đã cập nhật bản mới chưa." : "Bot đọc lại cấu hình phiên Demo mỗi ~5 phút — vừa sửa phiên Demo thì chờ vài phút; vẫn khác thì cập nhật bot."}</div>
          </div>
        ) : <div className="mt-1 text-[12px] font-bold text-emerald-700">✓ Giống {SRC}: bộ lọc, cặp, setup, khung{st.settings ? ", rủi ro & giới hạn" : ""}</div>)}
      {sum && demo && (
        <div className="mt-1 space-y-0.5 text-[12px]">
          {codeSame === false ? <div className="font-bold text-amber-700">⏳ Code luật trên máy bot ({String(st.rulesHash).slice(0, 8)}) khác bản app ({APP_RULES_HASH.slice(0, 8)}) — bot tự cập nhật trong ≤5 phút (Cài đặt bot → Tự cập nhật → “Cập nhật ngay” để nhanh hơn).</div> : codeSame ? <div className="font-bold text-emerald-700">✓ Cùng code luật với app (mã {APP_RULES_HASH.slice(0, 8)})</div> : null}
          {learnSame === false ? <div className="font-bold text-amber-700">⏳ Bot chưa dùng đúng mốc bắt đầu ({when(session.startAt)}) — bot bản mới sẽ tự theo.</div> : learnSame ? <div className="font-bold text-emerald-700">✓ Đúng mốc bắt đầu tính tín hiệu (từ {when(session.startAt)})</div> : null}
          {!own && !following && <div className="font-bold text-amber-700">⚠ Rủi ro & giới hạn của bot đang đặt RIÊNG (không theo Demo) — bật lại trong Cài đặt bot.</div>}
          {!own && session.stoppedAt && <div className="font-bold text-amber-700">⚠ Phiên Demo đã DỪNG nhưng bot vẫn chạy — bấm “Dừng bot” nếu muốn dừng cả hai.</div>}
        </div>
      )}
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-slate-500">
        <span>Phiên bản: <b className="tabular-nums text-slate-700">{v.sha ? v.sha.slice(0, 7) : "bản tải tay"}</b>{when(v.date) ? ` · ${when(v.date)}` : ""}</span>
        <span>Nguồn: {v.source || (v.sha ? "GitHub (tự cập nhật)" : "tải tay (ZIP)")}</span>
        <span>Luật lấy từ: {st.rules || "mặc định"}</span>
        {st.rulesHash && <span>Mã luật: <span className="tabular-nums">{String(st.rulesHash).slice(0, 8)}</span></span>}
      </div>
      </>}
    </Card>
  );
}

// ---------- Kết quả lệnh thật: KPI, đường vốn, lịch sử lệnh (lọc + CSV), so sánh với Demo ----------
const isoVN = (t) => (t ? new Date(t + 7 * 3600000).toISOString().slice(0, 16).replace("T", " ") : "");
// Lệnh thử (chỉ Testnet): bot đặt 1 lệnh nhỏ sát giá → khớp → SL/TP → đóng sau 1 phút → lịch sử → thông báo; hiện từng bước từ status.test
function TestTradeCard({ st, cmd, online, stopped, onSent }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState(""), [showSteps, setShowSteps] = useState(false);
  const sentAt = Number(cmd?.testTradeAt) || 0, t = st.test && st.test.at === sentAt ? st.test : null;
  const running = !!sentAt && (!t || !t.doneAt) && Date.now() - sentAt < 20 * 60000;
  const noReply = running && !t && Date.now() - sentAt > 3 * 60000;
  const run = async () => {
    if (!(await ask("Chạy lệnh thử trên Testnet?\nBot đặt 1 lệnh LONG BTC (hoặc ETH) sát giá bằng tiền ảo, rủi ro 0,1% vốn → khớp → đặt SL/TP → giữ 1 phút → đóng → ghi lịch sử → gửi thông báo về điện thoại. Mất ~2–3 phút.", { ok: "Chạy lệnh thử" }))) return;
    setBusy(true); setErr("");
    const { error } = await mergeCmd({ testTradeAt: Date.now() }, cmd);
    setBusy(false); if (error) setErr(error.message); else onSent();
  };
  return (
    <Card className="!p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13.5px] font-extrabold text-slate-800">🧪 Lệnh thử (Testnet)</span>
        {t?.doneAt ? <Badge tone={t.ok ? "emerald" : "rose"}>{t.ok ? "Đạt — mọi bước OK" : "Có bước lỗi"}</Badge> : running ? <Badge tone="amber">Đang chạy…</Badge> : null}
        <button disabled={busy || running || !online || stopped} onClick={run} className="ml-auto flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-[12px] font-bold text-white disabled:opacity-40">{busy || running ? <Loader2 size={13} className="animate-spin" /> : <Play size={13} />} Chạy lệnh thử</button>
      </div>
      <div className="mt-1 flex items-center gap-1 text-[11.5px] text-slate-500">Kiểm tra trọn quy trình khi không ngồi ở máy <InfoTip>Bot đặt 1 lệnh LONG BTC (hoặc ETH) sát giá bằng tiền ảo → khớp → đặt SL/TP → giữ 1 phút → đóng → ghi lịch sử → gửi thông báo về điện thoại. Rủi ro 0,1% vốn, không tính vào thống kê.</InfoTip>{!online ? " · Bot đang mất liên lạc." : stopped ? " · Bot đang DỪNG — bấm Chạy lại trước." : ""}</div>
      {noReply && <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[12px] font-bold text-amber-800">Bot chưa nhận lệnh thử sau 3 phút — có thể máy bot chưa cập nhật bản mới (tự cập nhật trong ~5 phút) hoặc đang chờ khoá API.</div>}
      {t?.doneAt && !showSteps && <button onClick={() => setShowSteps(true)} className="mt-1 min-h-[28px] text-[11.5px] font-bold text-indigo-600">{t.ok ? "✓" : "✖"} Lần thử gần nhất {dt(t.doneAt)} · xem {t.steps.length} bước ▾</button>}
      {t?.steps?.length > 0 && (!t.doneAt || showSteps) && <ol className="mt-2 space-y-1">{t.steps.map((x, i) => (
        <li key={i} className={`flex gap-2 text-[12px] leading-snug ${x.ok ? "text-slate-700" : "font-bold text-rose-700"}`}><span className="w-[42px] shrink-0 tabular-nums text-[11px] text-slate-400">{new Date(x.t).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</span><span>{x.ok ? "✓" : "✖"} {x.msg}</span></li>
      ))}</ol>}
      {err && <div className="mt-2 rounded-lg bg-rose-50 p-2 text-[12px] text-rose-600">{err}</div>}
    </Card>
  );
}

function LiveResults({ hist, st, session, demoSess }) {
  const [rtab, setRtab0] = useState(() => { try { return JSON.parse(localStorage.getItem("qws_live_rtab")) || "sum"; } catch { return "sum"; } });
  const setRtab = (k) => { setRtab0(k); try { localStorage.setItem("qws_live_rtab", JSON.stringify(k)); } catch { /* bỏ qua */ } };
  const all = useMemo(() => (Array.isArray(hist?.trades) ? hist.trades : []).filter((t) => t && t.coin && t.setup !== "TEST").map((t) => normLive(t, st.mode)), [hist, st.mode]); // bỏ lệnh thử khỏi thống kê
  const modes = useMemo(() => [...new Set(["testnet", "live", ...all.map((t) => t.mode)])], [all]); // 14/11: luôn có 2 tab Testnet / Tiền thật, mỗi tab chỉ thống kê lệnh của chế độ đó
  const vnd = useUsdVnd();

  const [mode, setMode] = useState(null), [filter, setFilter] = useState("all"), [pair, setPair] = useState("all"), [showN, setShowN] = useState(30), [mon, setMon] = useState("all");
  // 07/12 (sếp): bấm 1 lệnh thật → popup chi tiết như Demo. Lý do vào lệnh lấy từ lệnh Demo CÙNG id (bot thật = cùng tín hiệu) trong kết quả Demo đã lưu ở máy (không chạy lại phiên).
  const [pick, setPick] = useState(null), [demoT, setDemoT] = useState(null);
  useEffect(() => {
    if (!pick || !demoSess || demoT || pick.why3) return undefined; // 09/12: bot bản mới tự ghi lý do vào lệnh → không cần Demo
    let off = false;
    demoFromCache(demoSess).then((c) => { if (!off) setDemoT(new Map((c?.fin?.trades || []).map((x) => [x.id, x]))); });
    return () => { off = true; };
  }, [pick, demoSess, demoT]);
  const m = mode && modes.includes(mode) ? mode : st.mode || "testnet";
  const list = useMemo(() => all.filter((t) => t.mode === m), [all, m]);
  // 13/11: lịch lãi/lỗ theo ngày đóng lệnh — theo chế độ đang chọn (không cộng tiền Testnet với tiền thật), ô tách theo setup
  const calItems = useMemo(() => list.filter((t) => t.exitAt != null && t.pnl != null).map((t) => ({ t: t.exitAt, v: t.pnl, src: t.setup, label: `${t.side === 1 ? "LONG" : "SHORT"} ${t.coin} ${TF[t.tf] || t.tf} · ${setupName(t.setup)}` })), [list]);
  const calSources = useMemo(() => [...new Set(calItems.map((x) => x.src))].map((k) => ({ k, l: setupName(k) })), [calItems]);
  const S = useMemo(() => liveSummary(list, m === st.mode ? st.lastScan?.eq : null), [list, m, st.mode, st.lastScan?.eq]);
  const coins = useMemo(() => [...new Set(list.map((t) => t.coin))].sort(), [list]);
  const streams = useMemo(() => [...new Set(list.map((t) => `${t.coin}|${t.tf}`))].sort(), [list]);
  const shown = useMemo(() => list
    .filter((t) => pair === "all" || t.coin === pair || `${t.coin}|${t.tf}` === pair)
    .filter((t) => filter === "all" || (t.r != null && outcomeOf(t) === (filter === "win" ? 1 : -1)))
    .filter((t) => mon === "all" || monthOf(t.exitAt ?? t.entryAt) === mon)
    .sort((a, b) => (b.exitAt ?? b.entryAt ?? 0) - (a.exitAt ?? a.entryAt ?? 0)), [list, pair, filter, mon]);
  const months = useMemo(() => {
    const mm = new Map();
    for (const t of list) { if (!(pair === "all" || t.coin === pair || `${t.coin}|${t.tf}` === pair) || t.exitAt == null) continue; const k = monthOf(t.exitAt), x = mm.get(k) || { k, n: 0, win: 0, loss: 0, pnl: 0 }; x.n++; const o = outcomeOf(t); if (o === 1) x.win++; else if (o === -1) x.loss++; x.pnl += t.pnl || 0; mm.set(k, x); }
    return [...mm.values()].sort((a, b) => (a.k < b.k ? 1 : -1));
  }, [list, pair]);
  const exportCsv = () => downloadCSV(`lich-su-lenh-that-${m}-${new Date().toISOString().slice(0, 10)}`, [
    ["Mở lúc", "Đóng lúc", "Cặp", "Khung", "Hướng", "Setup", "Giá vào", "Giá ra", "SL", "TP", "Khối lượng", "Rủi ro $", "R", "Lãi/lỗ $", "Kết thúc", "Chế độ", "Mã lệnh"],
    ...shown.map((t) => [isoVN(t.entryAt), isoVN(t.exitAt), t.coin, TF[t.tf] || t.tf, t.side === 1 ? "LONG" : "SHORT", setupName(t.setup), t.entry != null ? String(t.entry) : "", t.exit != null ? String(t.exit) : "", t.sl != null ? String(t.sl) : "", t.tp != null ? String(t.tp) : "", t.qty != null ? String(t.qty) : "", t.riskUsd, t.r, t.pnl, t.reason || "", MODE_L[t.mode] || t.mode, t.id]),
  ]);
  const chip = (on) => `rounded-md px-2.5 py-1.5 text-[11.5px] font-bold ${on ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-500"}`;

  const modeTabs = (
    <span className="flex gap-1 rounded-lg bg-slate-100 p-0.5">{modes.map((x) => <button key={x} onClick={() => { setMode(x); setShowN(30); setPair("all"); setMon("all"); }} className={`min-h-[28px] rounded-md px-2 py-1 text-[11px] font-bold ${x === m ? (x === "live" ? "bg-rose-600 text-white" : "bg-white text-slate-900 shadow-sm") : "text-slate-500"}`}>{MODE_L[x] || x}{x === st.mode ? " ●" : ""}</button>)}</span>
  );
  if (!list.length) return (
    <Card className="!p-3">
      <Title icon={BarChart3} right={modeTabs}>Kết quả lệnh thật</Title>
      <div className="py-5 text-center text-[12.5px] text-slate-400">
        {hist ? `Chưa có lệnh ${m === "live" ? "TIỀN THẬT" : "Testnet"} nào — thống kê, đường vốn và lịch sử lệnh ${MODE_L[m] || m} sẽ hiện khi bot đóng lệnh đầu tiên ở chế độ này.${all.length ? ` (${MODE_L[m === "live" ? "testnet" : "live"]} có ${all.length} lệnh — bấm tab bên cạnh để xem.)` : ""}` : "Bot chưa gửi lịch sử lệnh thật. Nếu bot đã có lệnh đóng mà vẫn trống → bot là bản cũ, cần cập nhật (Cài đặt bot → Tự cập nhật)."}
      </div>
    </Card>
  );
  const pf = S.pf == null ? "—" : S.pf === Infinity ? "∞" : fmtNum(S.pf, 2);
  const modeRow = <div className="mb-2 flex items-center gap-2 text-[11px] font-bold text-slate-400">Chế độ<span className="ml-auto">{modeTabs}</span></div>;
  const lastExit = list.filter((t) => t.exitAt != null).reduce((a, t) => (!a || t.exitAt > a.exitAt ? t : a), null);
  // 05/12 (giống Demo): lãi/lỗ theo NGÀY đóng lệnh (giờ VN) + thống kê theo từng cặp × khung
  const days = (() => { const m = new Map(); for (const t of list) { if (t.exitAt == null || t.pnl == null) continue; const d = new Date(t.exitAt + 7 * 3600000).toISOString().slice(0, 10); m.set(d, (m.get(d) || 0) + t.pnl); } return [...m].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([d, v]) => ({ d, v: Math.round(v * 100) / 100 })); })();
  const byPair = (() => { const m = new Map(); for (const t of list) { if (t.exitAt == null) continue; const k = `${t.coin}|${t.tf}`, x = m.get(k) || { k, coin: t.coin, tf: t.tf, n: 0, win: 0, loss: 0, R: 0, nR: 0, pnl: 0 }; x.n++; const o = outcomeOf(t); if (o === 1) x.win++; else if (o === -1) x.loss++; if (t.r != null) { x.R += t.r; x.nR++; } x.pnl += t.pnl || 0; m.set(k, x); } return [...m.values()].sort((a, b) => b.pnl - a.pnl); })();
  return (<>
    <Fold ns={NS} id="results" icon={BarChart3} title="Kết quả lệnh thật" summary={`${MODE_L[m] || m} · ${S.n} lệnh · ${fmtUsdSigned(S.total)} · thắng ${fmtPct(S.winRate, 0)}${lastExit ? ` · gần nhất ${dt(lastExit.exitAt)}` : ""}`}>
      {/* 09/12 (sếp: "làm cho thang điểm 10 hết"): 4 mục gập Kết quả / Theo cặp / Lịch / Lịch sử → 1 mục, chia tab */}
      <div role="tablist" aria-label="Kết quả lệnh thật" className="no-scrollbar mb-3 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {[["sum", "Tổng quan"], ["pairs", `Theo cặp (${byPair.length})`], ["cal", "Lịch lãi/lỗ"], ["history", `Lịch sử lệnh (${list.length})`]].map(([k, l]) => (
          <button key={k} role="tab" aria-selected={rtab === k} onClick={() => setRtab(k)} className={`min-h-[32px] shrink-0 rounded-lg px-3 text-[12.5px] font-bold ${rtab === k ? "bg-white text-indigo-600 shadow" : "text-slate-500 hover:text-slate-800"}`}>{l}</button>
        ))}
      </div>
      {rtab === "sum" && (<>
      {modeRow}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-slate-100 sm:grid-cols-4">
        <Num label="Lãi / lỗ tổng" v={fmtUsdSigned(S.total)} sub={`TB ${fmtUsdSigned(S.expUsd)}/lệnh`} t={tone(S.total)} />
        <Num label="Tỉ lệ thắng" v={fmtPct(S.winRate)} sub={`${S.wins} thắng · ${S.losses} thua · ${S.bes} hoà`} />
        <Num label={<Term k="avgR" />} v={fmtR(S.avgR)} sub="đã trừ phí" t={tone(S.avgR)} />
        <Num label={<Term k="pf" />} v={pf} sub=">1 là có lãi" t={S.pf == null ? undefined : S.pf >= 1 ? "text-emerald-600" : "text-rose-600"} />
        <Num label="Sụt vốn lớn nhất" v={S.maxDDUsd ? fmtUsd(-S.maxDDUsd) : fmtUsd(0)} sub={S.maxDDPct != null ? `${fmtPct(S.maxDDPct)} vốn (ước tính)` : "chưa rõ vốn"} t={S.maxDDPct > 20 ? "text-rose-600" : undefined} />
        <Num label="Chuỗi thua dài nhất" v={S.worstStreak} sub={`thắng liền nhiều nhất ${S.bestStreak}`} />
        <Num label="Số lệnh" v={S.n} sub={S.first ? `từ ${dt(S.first)}${S.open ? ` · ${S.open} đang mở` : ""}` : null} />
        <Num label="Thắng TB / Thua TB" v={<>{fmtR(S.avgWin)} <span className="text-slate-300">/</span> <span className="text-rose-600">{fmtR(S.avgLoss)}</span></>} sub={`lớn nhất ${fmtR(S.maxWin)}`} />
      </div>
      <div className="mt-3 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{S.base != null ? "Đường vốn (ước tính từ vốn hiện tại)" : "Lãi/lỗ cộng dồn"}</div>
      {S.curve.length >= 2 ? (
        <div className="mt-1 h-52 sm:h-60">
          <ResponsiveContainer>
            <LineChart data={S.curve} margin={{ top: 6, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#eef2f7" />
              <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={(t) => dt(t).slice(0, 5)} tick={{ fontSize: 10 }} minTickGap={30} />
              <YAxis tick={{ fontSize: 10 }} domain={["auto", "auto"]} width={62} tickFormatter={(v) => fmtUsd(v, 0)} />
              <Tooltip formatter={(v) => [fmtUsd(v), S.base != null ? "Vốn" : "Lãi/lỗ cộng dồn"]} labelFormatter={(t) => dt(t)} />
              <ReferenceLine y={S.base ?? 0} stroke="#94a3b8" strokeDasharray="4 4" />
              <Line dataKey="v" stroke={S.total >= 0 ? "#10b981" : "#f43f5e"} strokeWidth={2} dot={S.curve.length <= 40} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      ) : <div className="py-4 text-center text-[12px] text-slate-400">Cần ít nhất 1 lệnh đã đóng để vẽ đường vốn.</div>}
      {days.length > 1 && (<>
        <div className="mt-2 text-[10.5px] font-bold uppercase tracking-wide text-slate-400">Lãi/lỗ theo ngày · {days.filter((d) => d.v > 0).length}/{days.length} ngày lãi</div>
        <div className="h-24">
          <ResponsiveContainer>
            <BarChart data={days}>
              <XAxis dataKey="d" tickFormatter={(d) => d.slice(8, 10) + "/" + d.slice(5, 7)} tick={{ fontSize: 10 }} minTickGap={20} />
              <Tooltip formatter={(v) => [fmtUsdSigned(v), "Lãi/lỗ"]} labelFormatter={(d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`} />
              <ReferenceLine y={0} stroke="#cbd5e1" />
              <Bar dataKey="v" isAnimationActive={false}>{days.map((d) => <Cell key={d.d} fill={d.v >= 0 ? "#10b981" : "#f43f5e"} />)}</Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </>)}
          </>)}
      {rtab === "pairs" && (<>
      {byPair.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-[12px] tabular-nums">
            <thead><tr className="text-left text-[10.5px] font-bold uppercase tracking-wide text-slate-400"><th className="py-1.5 pr-2">Cặp</th><th className="px-2 text-right">Lệnh</th><th className="px-2 text-right">Thắng</th><th className="px-2 text-right"><Term k="avgR" /></th><th className="pl-2 text-right">Lãi / lỗ</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{byPair.map((x) => (
              <tr key={x.k}><td className="py-1.5 pr-2 font-bold text-slate-700">{x.coin} <span className="font-semibold text-slate-400">{TF[x.tf] || x.tf}</span></td><td className="px-2 text-right">{x.n}</td><td className="px-2 text-right">{x.win}/{x.win + x.loss} <span className="text-slate-400">({fmtNum(x.win + x.loss ? (x.win / (x.win + x.loss)) * 100 : 0, 0, 0)}%)</span></td><td className={`px-2 text-right font-bold ${tone(x.nR ? x.R / x.nR : null)}`}>{x.nR ? fmtR(x.R / x.nR) : "—"}</td><td className={`pl-2 text-right font-extrabold ${tone(x.pnl)}`}>{fmtUsdSigned(x.pnl)}</td></tr>
            ))}</tbody>
          </table>
          <div className="mt-1.5 text-[11px] text-slate-400">Chỉ tính lệnh đã đóng, đã trừ phí. Thắng/thua chấm theo tiền sau phí (giống Kết quả lệnh thật).</div>
        </div>
      ) : <div className="py-4 text-center text-[12px] text-slate-400">Chưa có lệnh đã đóng.</div>}
          </>)}
      {rtab === "cal" && (<>
    <PnlCalendar bare key={m} title={`Lịch lãi/lỗ · ${MODE_L[m] || m}`} items={calItems} sources={calSources} rate={vnd} note={`Tính theo ngày ĐÓNG lệnh (giờ VN), đã trừ phí.${modes.length > 1 ? " Đổi Tiền thật / Testnet ở nút phía trên." : ""} Bấm 1 ngày để xem từng lệnh.`} />
          </>)}
      {rtab === "history" && (<>
      {modeRow}
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        {[["all", "Tất cả"], ["win", "Thắng"], ["loss", "Thua"]].map(([k, l]) => <button key={k} onClick={() => { setFilter(k); setShowN(30); }} className={chip(filter === k)}>{l}</button>)}
        <span className="ml-auto text-[11px] text-slate-400">{shown.length} lệnh</span>
      </div>
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <select value={pair} onChange={(e) => { setPair(e.target.value); setShowN(30); }} className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600">
          <option value="all">Mọi cặp · mọi khung</option>
          {coins.map((c) => <option key={c} value={c}>{c} · mọi khung</option>)}
          {streams.map((s) => { const [c, tf] = s.split("|"); return <option key={s} value={s}>{c} {TF[tf] || tf}</option>; })}
        </select>
        <select value={mon} onChange={(e) => { setMon(e.target.value); setShowN(30); }} className="min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[12px] font-bold text-slate-600">
          <option value="all">Mọi tháng</option>
          {months.map((x) => <option key={x.k} value={x.k}>{monthLabel(x.k)}</option>)}
        </select>
        <button onClick={exportCsv} disabled={!shown.length} className="ml-auto rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-slate-600 disabled:opacity-40">Xuất CSV</button>
      </div>
      {months.length > 0 && (
        <div className="mb-2 flex gap-1.5 overflow-x-auto pb-0.5">{months.map((x) => (
          <button key={x.k} onClick={() => { setMon(mon === x.k ? "all" : x.k); setShowN(30); }} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-left ${mon === x.k ? "border-indigo-300 bg-indigo-50" : "border-slate-100 bg-slate-50"}`}>
            <div className="text-[10.5px] font-bold text-slate-500">{monthLabel(x.k)}</div>
            <div className="text-[12px] tabular-nums"><b className={x.n >= MONTH_TARGET ? "text-emerald-700" : "text-slate-700"}>{x.n} lệnh</b><span className="text-slate-400"> · thắng {fmtNum((x.win / x.n) * 100, 0, 0)}%</span><div className="text-[10.5px] text-slate-400">{x.win} thắng · {x.n - x.win - x.loss} hoà · {x.loss} thua</div></div>
            <div className={`text-[12px] font-extrabold tabular-nums ${tone(x.pnl)}`}>{fmtUsdSigned(x.pnl)}</div>
          </button>
        ))}</div>
      )}
      <div className="divide-y divide-slate-100">{shown.slice(0, showN).map((t, i) => (
        <button type="button" key={`${t.id || i}-${t.exitAt || ""}`} onClick={() => setPick(t)} title="Bấm để xem vì sao vào / vì sao đóng" className="block w-full px-1 py-2 text-left hover:bg-slate-50">
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap text-[12.5px] sm:gap-2">
            {side(t.side)}<b>{t.coin}</b><span className="text-slate-400">{TF[t.tf] || t.tf}</span><span className="hidden min-w-0 truncate text-slate-500 sm:inline">{setupName(t.setup)}</span>
            {t.exitAt == null && <span className="shrink-0 rounded bg-amber-100 px-1.5 text-[10.5px] font-bold text-amber-700">ĐANG MỞ</span>}
            <span className={`ml-auto shrink-0 font-extrabold tabular-nums ${oTone(t)}`}>{fmtR(t.r)}{t.r != null && outcomeOf(t) === 0 ? " · hoà" : ""}</span>
            <span className={`shrink-0 text-right sm:w-[84px] font-extrabold tabular-nums ${tone(t.pnl)}`}>{t.pnl == null ? "—" : fmtUsdSigned(t.pnl)}</span>
          </div>
          <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] tabular-nums text-slate-500">
            <span>{dt(t.entryAt)} · {fmtPx(t.entry)} → {t.exit != null ? fmtPx(t.exit) : "…"}</span>
            <span className="hidden text-rose-500 sm:inline">Cắt lỗ {fmtPx(t.sl)}</span><span className="hidden text-emerald-600 sm:inline">{t.setup === "SW3" ? `Chốt ${partPct(t)}%` : "Chốt lời"} {fmtPx(t.tp)}</span>
            {(t.reason || t.exitAt) && <span>{viReason(t.reason) || "Đóng"}{t.exitAt ? ` · ${dt(t.exitAt)}` : ""}</span>}
            {t.riskUsd != null && <span className="hidden text-slate-400 sm:inline">rủi ro {fmtUsd(t.riskUsd)}</span>}
            <span className="font-semibold text-indigo-600">vì sao vào / vì sao đóng ›</span>
          </div>
        </button>
      ))}</div>
      {pick && (() => { const d = demoT?.get(pick.id) || null; const t = { ...pick, why3: pick.why3 || d?.why3, fill: pick.fill || d?.fill, lesson: d?.lesson, sl: pick.sl0 ?? pick.sl, curSl: pick.curSl ?? pick.sl }; return (
        <TradeWhyModal t={t} live demo={d} klFrom={session?.startAt ? session.startAt - 700 * 14400000 : undefined} onClose={() => setPick(null)} />
      ); })()}
      {!shown.length && <div className="py-6 text-center text-[12px] text-slate-400">Không có lệnh nào khớp bộ lọc.</div>}
      {shown.length > showN && <button onClick={() => setShowN((n) => n + 100)} className="mt-2 flex w-full items-center justify-center gap-1 rounded-lg bg-slate-50 py-2 text-[12px] font-bold text-slate-500"><ChevronDown size={14} /> Xem thêm ({shown.length - showN})</button>}
          </>)}
    </Fold>

  </>);
}

// ---------- 09/12/2026: danh sách mã bot quét (trước sửa ở tab Demo) — thêm / bỏ mã, lưu ở command.config.rules.cfg.coins ----------
function RulesCoins({ own, cmd, st, canEdit, onSaved }) {
  const logBot = useBotLog();
  const [open, setOpen] = useFoldState(NS, "coins", false);
  const coins = useMemo(() => cfgOf(own).coins, [own]);
  const [add, setAdd] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState(null);
  const held = new Set(Object.values(st.active || {}).map((a) => a.coin));
  const run = st.cfgSummary?.coins, pend = Array.isArray(run) && (run.length !== coins.length || coins.some((c) => !run.includes(c)));
  const save = async (next, what) => {
    setBusy(true); setMsg(null);
    const { error } = await mergeCmd((cur) => { const r = cur?.config?.rules; return r?.cfg ? { config: { ...cur.config, rules: { ...r, cfg: { ...r.cfg, coins: next }, at: Date.now() } } } : {}; }, cmd);
    setBusy(false);
    if (error) return setMsg({ bad: true, t: error.message });
    logBot(what); setMsg({ t: "Đã lưu — bot áp dụng trong ~15 giây." }); onSaved?.();
  };
  const remove = async (c) => {
    if (busy || coins.length <= 1) return;
    if (!(await ask(`Bỏ ${c} khỏi danh sách bot quét?\nBot không mở lệnh mới ở ${c}.${held.has(c) ? `\nLệnh ${c} đang có vẫn được bot giữ và quản lý (cắt lỗ, dời SL) tới khi đóng.` : ""}`, { ok: "Bỏ mã", danger: true }))) return;
    save(coins.filter((x) => x !== c), `bỏ mã ${c} khỏi danh sách quét`);
  };
  const addCoin = async () => {
    const c = add.toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (!c || busy) return;
    if (coins.includes(c)) return setMsg({ bad: true, t: `${c} đã có trong danh sách.` });
    if (coins.length >= MAX_COINS) return setMsg({ bad: true, t: `Tối đa ${MAX_COINS} mã.` });
    setBusy(true); setMsg(null);
    const ok = await fetch(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${symOf(c)}`).then((r) => r.ok).catch(() => null);
    setBusy(false);
    if (ok === false) return setMsg({ bad: true, t: `Không thấy cặp ${symOf(c)} trên Binance Futures.` });
    if (!(await ask(`Thêm ${c} vào danh sách bot quét?\nBot vào lệnh ${c} khi có tín hiệu đủ luật, rủi ro như các mã khác.`, { ok: "Thêm mã" }))) return;
    setAdd(""); save([...coins, c], `thêm mã ${c} vào danh sách quét`);
  };
  return (
    <Card className="!p-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-1.5 text-left"><Title icon={Table2}>Sửa danh sách mã bot quét ({coins.length})</Title>{pend && <span className="mb-1.5 ml-auto shrink-0 text-[11.5px] font-bold text-amber-700">⏳ bot chưa nhận</span>}<ChevronDown size={15} className={`mb-1.5 shrink-0 text-slate-400 transition ${pend ? "" : "ml-auto"} ${open ? "rotate-180" : ""}`} /></button>
      {open && <>
        <div className="flex flex-wrap gap-1.5">{coins.map((c) => (
          <span key={c} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-bold tabular-nums ${held.has(c) ? "bg-amber-50 text-amber-800 ring-1 ring-amber-200" : "bg-slate-100 text-slate-700"}`}>
            {c}{canEdit && coins.length > 1 && <button onClick={() => remove(c)} disabled={busy} aria-label={`Bỏ ${c}`} className="-mr-0.5 grid h-5 w-5 place-items-center rounded text-slate-400 hover:bg-rose-100 hover:text-rose-600 disabled:opacity-40"><X size={12} /></button>}
          </span>
        ))}</div>
        {canEdit && <div className="mt-2 flex gap-2">
          <input value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addCoin(); }} placeholder="Thêm mã, vd SUI" maxLength={16} className="w-full min-w-0 rounded-lg border border-slate-200 px-2.5 py-2 text-sm uppercase" />
          <button onClick={addCoin} disabled={busy || !add.trim()} className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-[12.5px] font-bold text-white disabled:opacity-40">{busy ? <Loader2 size={13} className="animate-spin" /> : <Plus size={13} />} Thêm</button>
        </div>}
        {msg && <div className={`mt-2 rounded-lg p-2 text-[12px] font-bold ${msg.bad ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.t}</div>}
        <div className="mt-1.5 text-[11px] leading-snug text-slate-400">Luật vào/ra lệnh giữ nguyên (B+). Mã viền vàng = bot đang có lệnh. Bỏ mã không đóng lệnh đang có. Rủi ro & giới hạn sửa ở “Cài đặt bot”.</div>
      </>}
    </Card>
  );
}

// ---------- Cài đặt bot ngay trong app: chế độ, rủi ro, vốn + khoá API (mã hoá bằng khoá CÔNG KHAI của máy bot) ----------
const b64ToBytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));
const bytesToB64 = (u) => { let s = ""; new Uint8Array(u).forEach((x) => { s += String.fromCharCode(x); }); return btoa(s); };
async function encryptFor(pubB64, text) {
  const pk = await crypto.subtle.importKey("spki", b64ToBytes(pubB64), { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  return bytesToB64(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pk, new TextEncoder().encode(text)));
}
const LOCK = ["riskPct", "maxOpen", "dailyStopPct", "maxLev"];
function BotSettings({ st, cmd, session, own, onSaved, defaultOpen }) {
  const logBot = useBotLog();
  const demo = useMemo(() => (session ? cfgOf(session) : null), [session]);
  const ownC = useMemo(() => (own ? cfgOf(own) : null), [own]);
  // 09/12: có cấu hình riêng (command.config.rules) → rủi ro & giới hạn sửa thẳng ở đây, lưu vào rules.cfg (bot đọc từ đó)
  const c0 = { mode: st.mode || "testnet", riskPct: 2, capitalCap: 0, maxOpen: 3, dailyStopPct: 6, maxLev: 20, notify: true, followDemo: true, ...(st.settings || {}), ...(cmd?.config || {}), ...(ownC ? Object.fromEntries(LOCK.map((key) => [key, ownC[key]])) : {}) };
  delete c0.rules;
  const [saved0, setSaved0] = useFoldState(NS, "settings", false), [force, setForce] = useState(!!defaultOpen);
  const open = saved0 || force, setOpen = (fn) => { const n = fn(open); if (!n) setForce(false); setSaved0(n); };
  const [f, setF] = useState(c0), [k, setK] = useState({ key: "", secret: "" }), [confirm, setConfirm] = useState(""), [msg, setMsg] = useState(null), [saving, setSaving] = useState(false);
  // 02/12: form chỉ khởi tạo 1 lần → cấu hình mới hơn (máy khác / bot ghi) bị form cũ đè. Giờ: chưa sửa gì thì tự nạp lại; lưu chỉ gửi trường THẬT SỰ đổi.
  const base = useRef(c0);
  const c0Key = JSON.stringify(c0);
  const dirty = Object.keys(f).some((key) => String(f[key] ?? "") !== String(base.current[key] ?? ""));
  useEffect(() => { if (!dirty) { const n = JSON.parse(c0Key); base.current = n; setF(n); } }, [c0Key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (defaultOpen) setForce(true); }, [defaultOpen]);
  const live = f.mode === "live", saved = cmd?.keys?.[f.mode], stale = saved && saved.pubFp && st.pubFp && saved.pubFp !== st.pubFp;
  const inp = "w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm";
  const follow = !own && f.followDemo !== false && !!demo; // (bản cũ) rủi ro & giới hạn lấy theo phiên Demo
  const num = (key, label, step, suffix, hint) => (
    <label className="block text-[12px]"><span className="mb-1 block font-semibold text-slate-500">{label}</span>
      <div className="flex items-center gap-1"><input type="number" inputMode="decimal" step={step} disabled={follow && LOCK.includes(key)} value={follow && LOCK.includes(key) ? demo[key] : f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} className={`${inp} disabled:bg-slate-50 disabled:text-slate-500`} />{suffix && <span className="text-slate-400">{suffix}</span>}</div>
      {hint && <span className="mt-0.5 block text-[10.5px] text-slate-400">{hint}</span>}
    </label>
  );
  const save = async () => {
    setMsg(null);
    const src = follow ? demo : f;
    const v = { mode: f.mode, followDemo: f.followDemo !== false, riskPct: Number(src.riskPct), capitalCap: Number(f.capitalCap) || 0, maxOpen: Math.round(Number(src.maxOpen)), dailyStopPct: Number(src.dailyStopPct), maxLev: Math.round(Number(src.maxLev)), followOpen: f.followOpen === true, notify: f.notify !== false, notifyPending: f.notifyPending !== false, notifyWeak: f.notifyWeak !== false };
    if (!(v.riskPct > 0 && v.riskPct <= 5)) return setMsg({ bad: true, t: "Rủi ro mỗi lệnh phải trong khoảng 0,1–5%" });
    if (!(v.maxOpen >= 1 && v.maxOpen <= 15)) return setMsg({ bad: true, t: "Tối đa lệnh mở: 1–15" }); // 02/12: sếp chốt bot thật tối đa 15 lệnh (bot tự kẹp 1–20)
    if (!(v.dailyStopPct >= 0 && v.dailyStopPct <= 20)) return setMsg({ bad: true, t: "Dừng ngày: 0–20% (0 = không dừng ngày)" });
    if (!(v.maxLev >= 1 && v.maxLev <= 125)) return setMsg({ bad: true, t: "Đòn bẩy tối đa: 1–125x" }); // 14/11: cho như Demo (100x) — bot tự hạ đòn bẩy trên sàn từng lệnh để giá thanh lý luôn xa hơn SL
    const hasNewKey = k.key.trim() && k.secret.trim();
    if ((k.key.trim() || k.secret.trim()) && !hasNewKey) return setMsg({ bad: true, t: "Cần điền đủ cả API Key và Secret Key" });
    const envKey = st.keySrc === ".env" && st.mode === f.mode; // bot đang chạy bằng khoá trong .env của máy bot
    if (!hasNewKey && (!saved || stale) && !envKey) return setMsg({ bad: true, t: `Chưa có khoá API ${live ? "THẬT" : "Testnet"} — dán API Key + Secret Key rồi lưu` });
    if (!st.pubKey) return setMsg({ bad: true, t: st.at ? "Bot trên máy bàn là bản cũ — tải bản mới (Download ZIP, chép đè) rồi thử lại" : "Chưa nhận được tín hiệu từ máy chạy bot — bật bot trên máy bàn trước (khoá được mã hoá bằng khoá công khai của máy bot)" });
    // Chỉ gửi trường đổi so với lúc mở form (không đè cấu hình mới hơn do nơi khác ghi)
    const b = base.current, bsrc = !own && b.followDemo !== false && demo ? demo : b;
    const vb = { mode: b.mode, followDemo: b.followDemo !== false, riskPct: Number(bsrc.riskPct), capitalCap: Number(b.capitalCap) || 0, maxOpen: Math.round(Number(bsrc.maxOpen)), dailyStopPct: Number(bsrc.dailyStopPct), maxLev: Math.round(Number(bsrc.maxLev)), followOpen: b.followOpen === true, notify: b.notify !== false, notifyPending: b.notifyPending !== false, notifyWeak: b.notifyWeak !== false };
    const patch = Object.fromEntries(Object.entries(v).filter(([key, x]) => x !== vb[key] || cmd?.config?.[key] === undefined));
    if (!Object.keys(patch).length && !hasNewKey) return setMsg({ t: "Không có gì thay đổi." });
    if (live && cmd?.config?.mode === "live") {
      const LBL = { riskPct: ["Rủi ro/lệnh", "%"], maxOpen: ["Tối đa lệnh mở", ""], dailyStopPct: ["Dừng ngày", "%"], maxLev: ["Đòn bẩy tối đa", "x"], capitalCap: ["Vốn tính lệnh", "$"] };
      const ov = (key) => (ownC && LOCK.includes(key) ? ownC[key] : cmd.config[key]);
      const L = Object.keys(LBL).filter((key) => key in patch && Number(ov(key)) !== Number(v[key])).map((key) => `• ${LBL[key][0]}: ${ov(key) ?? "—"}${LBL[key][1]} → ${v[key]}${LBL[key][1]}`);
      if ("followDemo" in patch && (cmd.config.followDemo !== false) !== v.followDemo) L.push(`• ${v.followDemo ? "Bật" : "Tắt"} theo phiên Demo`);
      if (L.length && !(await ask(`Đổi cài đặt bot TIỀN THẬT?\n${L.join("\n")}\nÁp dụng cho lệnh mới trong ~15 giây.`, { ok: "Đổi cài đặt", danger: true }))) return;
    }
    if (live && cmd?.config?.mode !== "live") {
      if (confirm.trim().toUpperCase() !== "TIỀN THẬT" && confirm.trim().toUpperCase() !== "TIEN THAT") return setMsg({ bad: true, t: 'Gõ đúng chữ "TIỀN THẬT" vào ô xác nhận để bật chế độ tiền thật' });
      if (!(await ask(`Bật chạy TIỀN THẬT?\nBot sẽ đặt lệnh THẬT trên Binance: rủi ro ${v.riskPct}%/lệnh, vốn tính lệnh tối đa ${v.capitalCap ? v.capitalCap + "$" : "toàn bộ ví Futures"}, tối đa ${v.maxOpen} lệnh, dừng ngày -${v.dailyStopPct}%.\nKết quả quá khứ/testnet không đảm bảo lợi nhuận.`, { ok: "Bật tiền thật", danger: true }))) return;
    }
    setSaving(true);
    try {
      const newKey = hasNewKey ? { key: await encryptFor(st.pubKey, k.key.trim()), secret: await encryptFor(st.pubKey, k.secret.trim()), last4: k.key.trim().slice(-4), pubFp: st.pubFp, savedAt: Date.now() } : null;
      const ruleChg = ownC && LOCK.some((key) => Number(v[key]) !== Number(ownC[key]));
      const { error } = await mergeCmd((cur) => ({
        config: { ...(cur.config || {}), ...patch, liveConfirmedAt: live ? cur.config?.liveConfirmedAt || Date.now() : null,
          ...(ruleChg && cur.config?.rules?.cfg ? { rules: { ...cur.config.rules, cfg: { ...cur.config.rules.cfg, ...Object.fromEntries(LOCK.map((key) => [key, v[key]])) }, at: Date.now() } } : {}) },
        keys: newKey ? { ...(cur.keys || {}), [f.mode]: newKey } : { ...(cur.keys || {}) },
      }), cmd);
      if (error) throw error;
      // Nhật ký: chỉ ghi phần THẬT SỰ đổi so với cài đặt cũ
      const old = { ...(cmd?.config || {}), ...(ownC ? Object.fromEntries(LOCK.map((key) => [key, ownC[key]])) : {}) }, L = [];
      if ((old.followOpen !== false) !== v.followOpen) L.push(`vào giữa chừng tín hiệu đang chạy: ${v.followOpen ? "bật" : "tắt (chỉ vào điểm đẹp)"}`);
      if (old.mode !== v.mode) L.push(`chế độ ${old.mode === "live" ? "TIỀN THẬT" : old.mode ? "Testnet" : "—"} → ${v.mode === "live" ? "TIỀN THẬT" : "Testnet"}`);
      for (const [key, lbl, suf] of [["riskPct", "rủi ro", "%"], ["maxOpen", "tối đa lệnh", ""], ["dailyStopPct", "dừng ngày", "%"], ["maxLev", "đòn bẩy", "x"], ["capitalCap", "vốn tính lệnh", "$"]]) if (old[key] != null && Number(old[key]) !== Number(v[key])) L.push(`${lbl} ${old[key]}${suf} → ${v[key]}${suf}`);
      if (old.followDemo !== undefined && old.followDemo !== v.followDemo) L.push(v.followDemo ? "bật theo Demo" : "tắt theo Demo");
      for (const [key, lbl] of [["notify", "thông báo"], ["notifyPending", "báo đặt lệnh chờ"], ["notifyWeak", "báo cặp âm 30 ngày"]]) if (old[key] !== undefined && (old[key] !== false) !== (v[key] !== false)) L.push(`${v[key] !== false ? "bật" : "tắt"} ${lbl}`);
      if (newKey) L.push(`đổi khoá API ${live ? "THẬT" : "Testnet"} (…${newKey.last4})`);
      if (L.length) logBot(L.join(" · "));
      setK({ key: "", secret: "" }); setConfirm(""); base.current = { ...b, ...f };
      setMsg({ t: `Đã lưu. Bot áp dụng trong ~15 giây${cmd?.config?.mode && cmd.config.mode !== f.mode ? " (đổi chế độ → bot tự khởi động lại)" : ""}.` });
      onSaved?.();
    } catch (e) { setMsg({ bad: true, t: e.message || String(e) }); }
    setSaving(false);
  };
  const removeKey = async () => {
    if (!(await ask(`Xoá khoá API ${live ? "THẬT" : "Testnet"} đã lưu?\nBot sẽ ngừng giao dịch ở chế độ này cho tới khi nhập khoá mới. Lệnh đang mở trên sàn vẫn giữ SL/TP.`, { ok: "Xoá khoá", danger: true }))) return;
    const { error } = await mergeCmd((cur) => { const keys = { ...(cur.keys || {}) }; delete keys[f.mode]; return { keys }; }, cmd);
    setMsg(error ? { bad: true, t: error.message } : { t: "Đã xoá khoá." }); if (!error) logBot(`xoá khoá API ${live ? "THẬT" : "Testnet"}`); onSaved?.();
  };
  return (
    <Card className="!p-3">
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-left text-[13.5px] font-extrabold text-slate-800"><Settings2 size={16} className="shrink-0 text-indigo-500" /> <span className="shrink-0 whitespace-nowrap">Cài đặt bot</span><span className="ml-1 min-w-0 truncate text-[11.5px] font-semibold text-slate-400">{(cmd?.config?.mode || st.mode) === "live" ? "Tiền thật" : "Testnet"} · rủi ro {fmtNum(c0.riskPct, 2, 0)}%{Object.keys(st.cfgSummary?.riskBySetup || {}).length ? ` (${Object.entries(st.cfgSummary?.riskBySetup).map(([k, x]) => `${k} ${fmtNum(Math.min(x, c0.riskPct), 2, 0)}%`).join(", ")})` : ""} · {cmd?.keys?.[c0.mode] ? `khoá …${cmd.keys[c0.mode].last4}` : st.keySrc === ".env" && st.mode === c0.mode ? "đang dùng khoá trong máy bot (.env)" : "chưa có khoá"}{c0.notify === false ? " · tắt thông báo" : ""}</span><ChevronDown size={16} className={`ml-auto shrink-0 text-slate-400 transition ${open ? "rotate-180" : ""}`} /></button>
      {open && (
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {[["testnet", "Testnet (tiền ảo)"], ["live", "Tiền thật"]].map(([m, l]) => <button key={m} onClick={() => { setF({ ...f, mode: m }); setMsg(null); }} className={`rounded-lg py-2 text-[13px] font-bold ${f.mode === m ? (m === "live" ? "bg-rose-600 text-white" : "bg-white text-slate-900 shadow-sm") : "text-slate-500"}`}>{l}</button>)}
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-slate-700"><KeyRound size={14} /> Khoá API {live ? "Binance THẬT" : "Binance Testnet"}</div>
            <div className="mt-0.5 text-[11.5px] text-slate-500">{live ? "Tạo ở Binance → API Management: CHỈ bật Futures, TẮT rút tiền, khoá theo IP máy bàn." : "Tạo ở testnet.binancefuture.com → API Key."} Khoá được <b>mã hoá ngay trên máy này</b> bằng khoá công khai của máy bot — app và Supabase không đọc lại được. Chế độ vị thế trên sàn: <b>Một chiều</b>.</div>
            {saved && !stale && <div className="mt-2 flex items-center gap-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[12px] text-emerald-800">Đã lưu khoá …{saved.last4} · {new Date(saved.savedAt).toLocaleDateString("vi-VN")}<button onClick={removeKey} className="ml-auto font-bold text-rose-600">Xoá khoá</button></div>}
            {!saved && st.keySrc === ".env" && st.mode === f.mode && <div className="mt-2 rounded-lg bg-sky-50 px-2.5 py-1.5 text-[12px] text-sky-800">Bot đang chạy bằng khoá {live ? "THẬT" : "Testnet"} trong file <b>.env</b> trên máy bot — không cần nhập ở đây. Dán khoá mới bên dưới nếu muốn đổi (khoá trong app được ưu tiên).</div>}
            {stale && <div className="mt-2 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[12px] font-bold text-amber-800">Khoá đã lưu được mã hoá cho máy bot cũ (máy đã cài lại) — dán lại khoá bên dưới.</div>}
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <input type="password" autoComplete="off" placeholder={saved && !stale ? "API Key mới (để trống = giữ khoá cũ)" : "API Key"} value={k.key} onChange={(e) => setK({ ...k, key: e.target.value })} className={inp} />
              <input type="password" autoComplete="off" placeholder={saved && !stale ? "Secret Key mới" : "Secret Key"} value={k.secret} onChange={(e) => setK({ ...k, secret: e.target.value })} className={inp} />
            </div>
          </div>
          <UpdateBox st={st} cmd={cmd} onSaved={onSaved} />
          {!own && <label className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50/50 p-2.5 text-[12px] text-emerald-900"><input type="checkbox" className="mt-0.5" checked={f.followDemo !== false} onChange={(e) => setF({ ...f, followDemo: e.target.checked })} /><span><b>Rủi ro & giới hạn theo phiên{"\u00a0"}Demo{"\u00a0"}(đồng{"\u00a0"}bộ)</b> — rủi ro/lệnh, số lệnh mở, dừng ngày, đòn bẩy lấy đúng như Demo{demo ? ` (${fmtNum(demo.riskPct, 2, 0)}% · ${demo.maxOpen} lệnh · dừng ngày ${fmtNum(demo.dailyStopPct, 2, 0)}% · ${demo.maxLev}x)` : ""}; sửa ở Demo là bot theo. Bỏ chọn để đặt riêng cho bot (khi đó Demo và bot sẽ KHÁC nhau).</span></label>}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {num("riskPct", "Rủi ro / lệnh", 0.25, "%", live ? "tháng đầu nên 1%" : null)}
            {num("capitalCap", "Vốn tính lệnh", 50, "$", f.capitalCap > 0 ? `mỗi lệnh thua ≈ ${fmtUsd((Number(f.capitalCap) * Number((follow ? demo.riskPct : f.riskPct) || 0)) / 100)}` : "0 = theo tiền trong ví Futures")}
            {num("maxOpen", "Tối đa lệnh mở", 1)}
            {num("dailyStopPct", "Dừng ngày khi lỗ", 0.5, "%")}
            {num("maxLev", "Đòn bẩy tối đa", 1, "x", "trần khối lượng; sàn tự hạ để thanh lý xa hơn SL")}
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex items-center gap-2 text-[12.5px] font-extrabold text-slate-700"><input id="bot-follow-open" type="checkbox" checked={f.followOpen === true} onChange={(e) => setF({ ...f, followOpen: e.target.checked })} /> Vào giữa chừng tín hiệu đang chạy</label>
            <div className="mt-0.5 text-[11.5px] text-slate-500">Bỏ tick (khuyên dùng): bot chỉ vào khi có tín hiệu MỚI ở điểm vào đẹp. Tick: lúc bật bot / bot vừa chạy lại, tín hiệu nào theo luật đang "giữ lệnh" mà bot chưa có sẽ được vào theo bằng giá thị trường — rủi ro $ vẫn đúng mức nhưng vào giữa chừng nên tỉ lệ lời/lỗ kém hơn.</div>
          </div>
          <div className="rounded-xl border border-slate-200 p-3">
            <label className="flex items-center gap-2 text-[12.5px] font-extrabold text-slate-700"><input type="checkbox" checked={f.notify !== false} onChange={(e) => setF({ ...f, notify: e.target.checked })} /><BellRing size={14} className="text-indigo-500" /> Gửi thông báo về điện thoại</label>
            <div className="mt-0.5 text-[11.5px] text-slate-500">Bot báo khi đặt / khớp / đóng lệnh, chạm dừng ngày hoặc gặp lỗi — gửi tới mọi máy đã bật thông báo đẩy của app. Lưu cùng cài đặt bên dưới.</div>
            {f.notify !== false && <label className="mt-1.5 flex items-center gap-2 text-[12px] font-semibold text-slate-600"><input type="checkbox" checked={f.notifyPending !== false} onChange={(e) => setF({ ...f, notifyPending: e.target.checked })} /> Báo cả lúc <b>đặt lệnh chờ</b> (bỏ tick nếu chỉ muốn báo khi khớp / đóng)</label>}
            {f.notify !== false && <label className="mt-1 flex items-center gap-2 text-[12px] font-semibold text-slate-600"><input type="checkbox" checked={f.notifyWeak !== false} onChange={(e) => setF({ ...f, notifyWeak: e.target.checked })} /> Báo khi 1 cặp × khung <b>âm 30 ngày</b> (≥ 10 lệnh, tối đa 1 lần/tuần — chỉ báo, không tự tắt)</label>}
            {f.notify !== false && <PushHint />}
            {f.notify !== false && st.push?.at && <PushLast p={st.push} />}
          </div>
          {live && cmd?.config?.mode !== "live" && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-[12px] text-rose-800">
              <b>Bật TIỀN THẬT:</b> bot sẽ đặt lệnh thật bằng tiền trong ví Futures. Khuyên: tháng đầu vốn 100–200$ (ô “Vốn tính lệnh tối đa”).
              <input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder='Gõ "TIỀN THẬT" để xác nhận' className="mt-2 w-full rounded-lg border border-rose-200 bg-white px-2.5 py-2 text-sm" />
            </div>
          )}
          {msg && <div className={`rounded-lg p-2 text-[12.5px] font-bold ${msg.bad ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.t}</div>}
          <button disabled={saving} onClick={save} className={`w-full rounded-xl py-2.5 text-sm font-bold text-white disabled:opacity-50 ${live ? "bg-rose-600" : "bg-indigo-600"}`}>{saving ? "Đang lưu…" : live ? "Lưu & chạy TIỀN THẬT" : "Lưu & chạy Testnet"}</button>
        </div>
      )}
    </Card>
  );
}

// Tự cập nhật bot từ GitHub: token CHỈ ĐỌC (mã hoá như khoá API) + phiên bản đang chạy + nút "Cập nhật ngay"
function UpdateBox({ st, cmd, onSaved }) {
  const [tok, setTok] = useState(""), [msg, setMsg] = useState(null), [busy, setBusy] = useState(false);
  const v = st.version || {}, g = cmd?.keys?.github, stale = g && g.pubFp && st.pubFp && g.pubFp !== st.pubFp;
  const write = async (data, ok) => {
    setBusy(true);
    const { error } = await mergeCmd(data, cmd);
    setBusy(false); setMsg(error ? { bad: true, t: error.message } : { t: ok }); if (!error) onSaved?.();
  };
  const saveTok = async () => {
    const t = tok.trim();
    if (!/^(github_pat_|ghp_)/.test(t)) return setMsg({ bad: true, t: "Token GitHub thường bắt đầu bằng github_pat_ — kiểm tra lại" });
    if (!st.pubKey) return setMsg({ bad: true, t: st.at ? "Bot trên máy bàn là bản cũ — tải bản mới 1 lần (Download ZIP, chép đè)" : "Chưa nhận được tín hiệu từ máy chạy bot — bật bot trên máy bàn trước" });
    const github = { token: await encryptFor(st.pubKey, t), last4: t.slice(-4), pubFp: st.pubFp, savedAt: Date.now() };
    await write((cur) => ({ keys: { ...(cur.keys || {}), github } }), "Đã lưu token — bot kiểm tra bản mới trong ~1 phút.");
    setTok("");
  };
  const ago2 = (t) => (t ? new Date(t).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—");
  const behind = v.latest?.sha && v.sha && v.latest.sha !== v.sha;
  return (
    <div className="rounded-xl border border-slate-200 p-3">
      <div className="flex items-center gap-1.5 text-[12.5px] font-extrabold text-slate-700"><RefreshCw size={14} /> Tự cập nhật bot</div>
      <div className="mt-1 text-[11.5px] text-slate-500">Mỗi khi luật/bot được cải tiến, máy bàn tự tải bản mới (5 phút/lần), kiểm tra rồi tự chạy lại; bản mới lỗi → tự quay về bản cũ.</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
        <span>Đang chạy: <b className="tabular-nums">{v.sha ? v.sha.slice(0, 7) : "bản tải tay"}</b>{v.date ? ` (${ago2(v.date)})` : ""}</span>
        {behind && <span className="font-bold text-amber-700">Có bản mới {v.latest.sha.slice(0, 7)}</span>}
        {v.lastCheck ? <span className="text-slate-400">kiểm tra lúc {ago2(v.lastCheck)}</span> : null}
        {v.error && <span className="text-rose-600">{v.error}</span>}
        <button disabled={busy || !g} onClick={() => write({ updateNow: Date.now() }, "Đã gửi lệnh — bot kiểm tra ngay (~15 giây).")} className="ml-auto rounded-lg border border-slate-200 px-2.5 py-1.5 text-[12px] font-bold text-slate-600 disabled:opacity-40">Cập nhật ngay</button>
      </div>
      {g && !stale ? <div className="mt-2 text-[12px] text-emerald-700">Đã lưu token GitHub …{g.last4}</div>
        : <details className="mt-2 space-y-1.5">
          <summary className="cursor-pointer text-[12px] font-semibold text-emerald-700">✓ Tự cập nhật từ trang app — KHÔNG cần token · (tuỳ chọn) thêm token GitHub làm nguồn dự phòng</summary>
          <div className="mt-1.5 text-[11.5px] text-slate-500">{stale ? <b className="text-amber-700">Token được mã hoá cho máy bot cũ — dán lại. </b> : null}Tạo token: GitHub → Settings → Developer settings → <b>Fine-grained tokens</b> → Generate: Repository access = <b>Only qws-live-bot</b>, Permissions → <b>Contents: Read-only</b>.</div>
          <div className="flex gap-2"><input type="password" autoComplete="off" placeholder="github_pat_…" value={tok} onChange={(e) => setTok(e.target.value)} className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm" /><button disabled={busy || !tok.trim()} onClick={saveTok} className="shrink-0 rounded-lg bg-indigo-600 px-3 py-2 text-[12.5px] font-bold text-white disabled:opacity-40">Lưu</button></div>
        </details>}
      {msg && <div className={`mt-2 rounded-lg p-2 text-[12px] font-bold ${msg.bad ? "bg-rose-50 text-rose-700" : "bg-emerald-50 text-emerald-700"}`}>{msg.t}</div>}
    </div>
  );
}


// Máy đang xem chưa bật thông báo đẩy → gợi ý + nút bật ngay (dùng chung đăng ký Web Push của app)
// Lần gửi thông báo gần nhất của bot → từng thiết bị nhận hay lỗi (23/10)
const PUSH_HOST = { "web.push.apple.com": "iPhone / iPad", "fcm.googleapis.com": "Chrome / Android", "updates.push.services.mozilla.com": "Firefox" };
function PushLast({ p }) {
  const res = Array.isArray(p.results) ? p.results : null;
  return (
    <div className="mt-1.5 rounded-lg bg-slate-50 px-2 py-1.5 text-[11.5px] leading-snug text-slate-600">
      Thông báo gần nhất {dt(p.at)}{p.title ? <> · “{p.title}”</> : null}:{" "}
      {!p.ok ? <b className="text-rose-600">gửi lỗi ({p.status})</b>
        : res ? (res.length ? res.map((r, i) => <span key={i} className={`mr-2 font-bold ${r.ok ? "text-emerald-600" : "text-rose-600"}`}>{PUSH_HOST[r.host] || r.host} {r.ok ? "✓ đã giao" : `✗ lỗi ${r.code ?? ""}`}</span>) : <b className="text-amber-700">chưa có thiết bị nào bật thông báo</b>)
        : <b className="text-emerald-600">đã gửi</b>}
      {res?.some((r) => r.ok && r.host === "web.push.apple.com") && <div className="mt-0.5 text-[11px] text-slate-400">Apple đã nhận tin. Nếu iPhone không hiện: Cài đặt iPhone → Thông báo → Quang Workspace → bật Cho phép + Màn hình khoá; tắt Tập trung / Ngủ cho app này.</div>}
    </div>
  );
}

function PushHint() {
  const { user } = useAuth();
  const [s, setS] = useState("checking"), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!pushSupported()) { if (alive) setS("unsupported"); return; }
      if (permission() === "denied") { if (alive) setS("denied"); return; }
      // serviceWorker.ready có thể treo nếu chưa đăng ký SW → giới hạn 4 giây
      const sub = await Promise.race([isSubscribed().catch(() => false), new Promise((r) => setTimeout(() => r(false), 4000))]);
      if (alive) setS(sub ? "on" : "off");
    })();
    return () => { alive = false; };
  }, []);
  const enable = async () => {
    if (!user) return;
    setBusy(true); setMsg("");
    try { await enablePush(user.id); setS("on"); } catch (e) { setMsg(e.message || String(e)); if (permission() === "denied") setS("denied"); }
    setBusy(false);
  };
  if (s === "checking") return null;
  if (s === "on") return <div className="mt-2 text-[11.5px] font-bold text-emerald-700">✓ Máy này đã bật thông báo đẩy.</div>;
  return (
    <div className="mt-2 rounded-lg bg-amber-50 p-2 text-[12px] text-amber-900">
      {s === "unsupported" ? <>Trình duyệt này không nhận được thông báo đẩy. Trên iPhone: mở app bằng Safari → Chia sẻ → <b>Thêm vào MH chính</b>, mở app từ biểu tượng đó rồi bật lại ở đây.</>
        : s === "denied" ? <>Máy này đã <b>chặn thông báo</b> của app — mở cài đặt trình duyệt / cài đặt thông báo của điện thoại, cho phép lại rồi tải lại trang.</>
        : <div className="flex flex-wrap items-center gap-2"><span className="min-w-0 flex-1">Máy này <b>chưa bật thông báo đẩy</b> — sẽ không nhận tin từ bot trên máy này.</span><button disabled={busy || !user} onClick={enable} className="shrink-0 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-50">{busy ? "Đang bật…" : "Bật thông báo trên máy này"}</button></div>}
      {msg && <div className="mt-1 font-bold text-rose-700">{msg}</div>}
    </div>
  );
}

// 06/12 sếp: "bổ sung tính năng đóng vị thế từng lệnh trên bot". Ghi command.manual[id] = { at, close: true } → bot đóng MARKET đúng khối lượng
// trên sàn (hoặc huỷ lệnh chờ), dọn SL/TP, ghi lịch sử "Đóng tay từ app"; kết quả ở status.manDone[id] (lệnh đã đóng thì biến khỏi danh sách).
// Bot bỏ qua lệnh gửi > 10 phút; sàn từ chối thì giữ nguyên SL/TP.
const posClosing = (a, cmd) => { const m = cmd?.manual?.[a.id]; return !!(m?.close && Number(m.at) > (a.manualAt || 0) && Date.now() - Number(m.at) < 10 * 60000); };
function PosClose({ a, cmd, live, pnl, mark, onSent }) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const isOpen = a.stage === "open", wait = posClosing(a, cmd), m = cmd?.manual?.[a.id];
  const ack = !wait && m?.close && a.manAck?.close && a.manAck.at === Number(m.at) ? a.manAck : null; // còn trong danh sách = bot không đóng được
  const qty = a.filledQty || a.qty || 0, R = pnl != null && a.riskUsd > 0 ? pnl / a.riskUsd : null;
  const go = async () => {
    const msg = isOpen
      ? `Đóng lệnh ${a.coin} (${a.side === 1 ? "MUA" : "BÁN"}) ngay?\nBot đóng ${fmtQty(qty)} ${a.coin} bằng giá THỊ TRƯỜNG${mark ? ` (~${fmtPx(mark)})` : ""} rồi huỷ cắt lỗ / chốt lời của lệnh này.${pnl != null ? `\nĐang ${pnl >= 0 ? "lãi" : "lỗ"} ~${fmtUsd(Math.abs(pnl))}${R != null ? ` (${fmtR(R)})` : ""} — số chốt thật theo giá lúc khớp, có thể trượt giá.` : ""}\nCác lệnh khác giữ nguyên, bot vẫn chạy.${live ? "\n⚠ TIỀN THẬT." : ""}`
      : `Huỷ lệnh chờ ${a.coin} (${a.side === 1 ? "MUA" : "BÁN"}) @ ${fmtPx(a.lim)}?\nBot huỷ lệnh chờ vào trên sàn (nếu đã khớp một phần thì đóng luôn phần đó). Bot vẫn chạy với tín hiệu mới.`;
    if (!(await ask(msg, { ok: isOpen ? "Đóng lệnh" : "Huỷ lệnh chờ", danger: true }))) return;
    setBusy(true); setErr("");
    const at = Date.now();
    const { error } = await mergeCmd((base) => ({ manual: { ...Object.fromEntries(Object.entries(base.manual || {}).filter(([, v]) => at - Number(v?.at || 0) < 7 * 86400000)), [a.id]: { close: true, at, sym: a.sym, mark: mark || null } } }), cmd);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onSent?.(isOpen ? `Đóng tay ${a.coin}${pnl != null ? ` (đang ${fmtUsdSigned(pnl)})` : ""}` : `Huỷ lệnh chờ ${a.coin}`);
  };
  return (
    <div className="mt-1.5">
      {wait && <div className="mb-1 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2 py-1 text-[11.5px] text-amber-700"><Loader2 size={12} className="animate-spin" /> Đã gửi lệnh {isOpen ? "đóng" : "huỷ"} — chờ bot xử lý trên sàn (vài giây; máy bot tắt quá 10 phút thì bot bỏ qua)…</div>}
      {ack && <div className={`mb-1 rounded-lg px-2 py-1 text-[11.5px] leading-snug ${ack.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}><b>{ack.ok ? "✓" : "✖ Bot chưa đóng được:"}</b> {ack.msg}</div>}
      {err && <div className="mb-1 rounded-lg bg-rose-50 px-2 py-1 text-[11.5px] font-semibold text-rose-700">{err}</div>}
      {!wait && <button type="button" onClick={go} disabled={busy} className="flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50">{busy ? <Loader2 size={12} className="animate-spin" /> : <XOctagon size={13} />}{isOpen ? "Đóng lệnh này" : "Huỷ lệnh chờ"}</button>}
    </div>
  );
}

// 06/12 sếp duyệt: sửa SL / chốt 20% / chốt lời toàn bộ / khoá SL ngay trên app. Ghi command.manual[id] → bot kiểm an toàn rồi đặt lại trên sàn,
// trả kết quả qua status.active[sym].manAck. App kiểm trước bằng đúng hàm của bot (lib/botManual.js) để báo lỗi ngay.
function PosEdit({ a, cmd, mark, onSent }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  const canTp1 = !a.partDone && a.q1 > 0;
  const init = () => ({ sl: a.sl != null ? fmtPx(a.sl) : "", tp1: canTp1 ? fmtPx(a.tp) : "", tp: a.tpMan ? fmtPx(a.tpMan) : "", lock: !!a.slLock }); // điền sẵn kiểu Việt (56.437,4)
  const [f, setF] = useState(init);
  const sent0 = cmd?.manual?.[a.id], sent = sent0?.close ? null : sent0, waiting = sent && Number(sent.at) > (a.manualAt || 0) && Date.now() - Number(sent.at) < 180000;
  const ack = a.manAck && sent && a.manAck.at === Number(sent.at) ? a.manAck : null;
  const ref = mark || a.lim; // số mơ hồ (50.000) → chọn cách đọc gần giá hiện tại
  const pv = (v) => parsePx(v, ref), slP = pv(f.sl), tp1P = pv(f.tp1), tpP = pv(f.tp);
  const bad = [[slP, "Cắt lỗ"], [canTp1 ? tp1P : null, `Mức chốt ${partPct(a)}%`], [tpP, "Chốt lời toàn bộ"]].filter(([v]) => Number.isNaN(v)).map(([, l]) => `${l}: không đọc được số (gõ kiểu 52.000 hoặc 52000,5)`);
  const num = (v) => (v == null || Number.isNaN(v) ? null : v);
  const m = {};
  const sl = num(slP), tp1 = num(tp1P), tp = num(tpP);
  if (sl != null && sl !== a.sl) m.sl = sl;
  if (canTp1 && tp1 != null && tp1 !== a.tp) m.tp1 = tp1;
  if ((tp ?? 0) !== (a.tpMan || 0)) m.tp = tp ?? 0;
  if (f.lock !== !!a.slLock) m.lock = f.lock;
  const chk0 = Object.keys(m).length ? checkManual(a, m, mark || 0) : null;
  const chk = bad.length ? { ok: false, errs: [...bad, ...(chk0?.errs || [])] } : chk0;
  const reads = (raw, v) => (v != null && !Number.isNaN(v) && String(raw).trim() && fmtPx(v) !== String(raw).trim() ? <span className="mt-0.5 block font-semibold text-slate-500">app đọc là <b className="text-slate-800">{fmtPx(v)}</b></span> : null);
  const gain = mark > 0 ? (a.lim - mark) * a.side * -1 : 0; // giá đã đi có lợi bao nhiêu (>0 = đang lãi)
  const pre = (p) => fmtPx(p);
  const presets = [["Hoà vốn", a.lim], a.dist > 0 && gain > a.dist * 1.05 ? ["Khoá 1R", a.lim + a.side * a.dist] : null, gain > 0 ? ["Khoá ½ lãi", a.lim + (mark - a.lim) / 2] : null].filter(Boolean);
  const qty = a.filledQty || a.qty || 0, atSl = sl != null && qty ? (sl - a.lim) * a.side * qty : null;
  const send = async () => {
    if (!chk?.ok) return;
    const L = [];
    if (m.sl != null) L.push(`Cắt lỗ ${fmtPx(a.sl)} → ${fmtPx(m.sl)} (${Math.abs(atSl) < 0.005 ? "chạm thì hoà vốn" : `chạm thì ${atSl >= 0 ? "lãi" : "lỗ"} ~${fmtUsd(Math.abs(atSl))}`})`);
    if (m.tp1 != null) L.push(`Mức chốt ${partPct(a)}% ${fmtPx(a.tp)} → ${fmtPx(m.tp1)}`);
    if (m.tp != null) L.push(m.tp ? `Chốt lời TOÀN BỘ khi giá tới ${fmtPx(m.tp)}` : "Bỏ chốt lời đặt tay");
    if (m.lock != null) L.push(m.lock ? "Khoá SL — bot KHÔNG tự dời theo đỉnh/đáy 20 nến nữa" : "Mở khoá — bot tự dời SL theo 20 nến như cũ");
    if (!(await ask(`Sửa lệnh ${a.coin} (${a.side === 1 ? "MUA" : "BÁN"}) trên sàn?\n${L.join("\n")}\nBot nhận trong vài giây, kiểm tra lại rồi mới đặt trên Binance.`, { ok: "Gửi cho bot" }))) return;
    setBusy(true); setErr("");
    const at = Date.now();
    const { error } = await mergeCmd((base) => ({ manual: { ...Object.fromEntries(Object.entries(base.manual || {}).filter(([, v]) => at - Number(v?.at || 0) < 7 * 86400000)), [a.id]: { ...m, at, sym: a.sym, mark } } }), cmd);
    setBusy(false);
    if (error) { setErr(error.message); return; }
    setOpen(false); onSent?.(`Sửa ${a.coin}: ${L.join(" · ")}`);
  };
  const inp = "w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[13px] font-bold tabular-nums text-slate-800 focus:border-indigo-400 focus:outline-none";
  return (
    <div className="mt-1.5">
      {(waiting || ack) && <div className={`mb-1 rounded-lg px-2 py-1 text-[11.5px] leading-snug ${waiting ? "bg-amber-50 text-amber-700" : ack.ok ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
        {waiting ? <span className="flex items-center gap-1.5"><Loader2 size={12} className="animate-spin" /> Đã gửi lệnh sửa — chờ bot xác nhận…</span> : <><b>{ack.ok ? "✓ Bot đã sửa trên sàn:" : "✖ Bot không sửa:"}</b> {ack.msg}</>}
      </div>}
      {(a.slMan || a.tpMan || a.slLock) && <div className="mb-1 flex flex-wrap gap-1.5 text-[11px] font-bold">{a.slMan && <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">✍ Cắt lỗ đặt tay</span>}{a.tpMan && <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-emerald-700">✍ Chốt lời toàn bộ {fmtPx(a.tpMan)}</span>}{a.slLock && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-700">🔒 Khoá SL — bot không tự dời</span>}</div>}
      {!open ? <button type="button" onClick={() => { setF(init()); setErr(""); setOpen(true); }} disabled={!!waiting} className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-[12px] font-bold text-indigo-600 hover:bg-indigo-50 disabled:opacity-50">✍ Sửa cắt lỗ / chốt lời</button> : (
        <div className="rounded-xl border border-indigo-200 bg-white p-2.5">
          <div className="mb-2 text-[11.5px] text-slate-500">Giá hiện tại <b className="tabular-nums text-slate-800">{mark ? fmtPx(mark) : "—"}</b> · lệnh {a.side === 1 ? "MUA: cắt lỗ phải DƯỚI giá, chốt lời TRÊN giá" : "BÁN: cắt lỗ phải TRÊN giá, chốt lời DƯỚI giá"}</div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="text-[11px] font-bold text-rose-600">Cắt lỗ<input inputMode="decimal" value={f.sl} onChange={(e) => setF({ ...f, sl: e.target.value })} className={inp} />
              {presets.length > 0 && <span className="mt-1 flex flex-wrap gap-1">{presets.map(([l, p]) => <button key={l} type="button" onClick={(e) => { e.preventDefault(); setF({ ...f, sl: pre(p) }); }} className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[10.5px] font-bold text-slate-600 hover:bg-slate-50">{l}</button>)}</span>}
              {reads(f.sl, slP)}
              {atSl != null && (Math.abs(atSl) < 0.005 ? <span className="mt-0.5 block font-semibold text-slate-500">chạm thì hoà vốn (chỉ mất phí)</span> : <span className={`mt-0.5 block font-semibold ${atSl >= 0 ? "text-emerald-600" : "text-rose-500"}`}>chạm thì {atSl >= 0 ? "lãi" : "lỗ"} ~{fmtUsd(Math.abs(atSl))}{a.riskUsd > 0 ? ` (${fmtR(atSl / a.riskUsd)})` : ""}</span>)}</label>
            {canTp1 && <label className="text-[11px] font-bold text-emerald-600">Mức chốt {partPct(a)}%<input inputMode="decimal" value={f.tp1} onChange={(e) => setF({ ...f, tp1: e.target.value })} className={inp} />{reads(f.tp1, tp1P)}</label>}
            <label className="text-[11px] font-bold text-teal-600">Chốt lời toàn bộ <span className="font-semibold text-slate-400">(trống = không đặt)</span><input inputMode="decimal" value={f.tp} placeholder="để trống" onChange={(e) => setF({ ...f, tp: e.target.value })} className={inp} />{reads(f.tp, tpP)}
              {tp != null && qty > 0 && <span className="mt-0.5 block font-semibold text-emerald-600">tới đó lãi ~{fmtUsd(Math.abs((tp - a.lim) * a.side * qty))}{a.riskUsd > 0 ? ` (${fmtR(((tp - a.lim) * a.side * qty) / a.riskUsd)})` : ""}</span>}</label>
          </div>
          <label className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-slate-600"><input type="checkbox" checked={f.lock} onChange={(e) => setF({ ...f, lock: e.target.checked })} className="h-4 w-4 accent-indigo-600" />Khoá cắt lỗ — bot không tự dời theo {a.side === 1 ? "đáy" : "đỉnh"} 20 nến H4 nữa</label>
          <div className="mt-1.5 text-[10.5px] leading-snug text-slate-400">Giới hạn an toàn: cắt lỗ cách giá ≥ 0,1% và nếu chạm lỗ không quá 2 lần rủi ro ban đầu ({fmtUsd(2 * (a.riskUsd || 0))}). Không khoá thì bot vẫn tự dời cắt lỗ chặt hơn sau mỗi nến H4.</div>
          {chk && !chk.ok && <div className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[11.5px] font-semibold text-rose-700">{chk.errs.join(" · ")}</div>}
          {err && <div className="mt-1.5 rounded-lg bg-rose-50 px-2 py-1 text-[11.5px] font-semibold text-rose-700">{err}</div>}
          <div className="mt-2 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="rounded-lg px-3 py-1.5 text-[12px] font-bold text-slate-500 hover:bg-slate-100">Huỷ</button>
            <button type="button" onClick={send} disabled={busy || !chk?.ok} className="flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[12px] font-bold text-white disabled:opacity-40">{busy && <Loader2 size={12} className="animate-spin" />}{chk ? "Gửi cho bot" : "Chưa thay đổi gì"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
