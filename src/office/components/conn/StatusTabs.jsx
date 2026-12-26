import { useEffect, useState } from "react";
import { Plug, Activity } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { savePrefs, pruneIgnored } from "../../lib/data.jsx";
import { timeAgo } from "../../lib/meta.js";
import { Skeleton } from "../ui.jsx";
import { humanErr } from "../../lib/human.js";
import { useLoad, must } from "../../lib/useLoad.js";
import { ask, toast, toastErr } from "../dialog.jsx";
import { HEALTH_NAME, HEALTH_FIX, healthSource, healthIgnored, healthRemovable, healthStale, dropAiRows } from "../../lib/healthText.js";
import { LoadErr, Switch, chk } from "./shared.jsx";

// ---------- tình trạng mọi kết nối (bảng office_health: máy chạy, Zalo, FABI, Facebook, lưu GitHub…) ----------
// ---------- BẬT / TẮT LẤY DỮ LIỆU từng nguồn (office_settings.prefs.sources_off) — runner, NV và bộ nghe Zalo đều tôn trọng ----------
export const SOURCES = [
  ["zalo", "Nhóm Zalo", "Bộ nghe ngừng ghi tin nhóm"], ["facebook", "Facebook", "Fanpage + quảng cáo Facebook"], ["gads", "Google Ads", "Số chi phí, click, chuyển đổi"],
  ["google", "Search Console + GA4", "Số web từ Google"], ["youtube", "YouTube", "Theo dõi video mới, số kênh"], ["pancake", "Pancake", "Tin nhắn page"],
  ["sapo", "Sapo", "Doanh thu Busansan"], ["partner", "Grab / ShopeeFood", "Đơn app giao hàng (chỉ xem)"], ["fabi", "FABI", "Doanh thu Phi Trường"], ["clients", "Cổng khách hàng", "Cập nhật số cho khách xem"],
  ["gmail", "Gmail (thư nháp)", "Văn phòng soạn nháp, anh bấm Gửi"],
]; // Google Maps (gbp) đã bỏ khỏi danh sách 11/11/2026: sếp báo không dùng được → máy chạy mặc định không lấy (bật lại: prefs.gbp_on)
export function SourceSwitches({ off, onChange, ready }) {
  // App riêng sếp thêm (tab App riêng) cũng bật/tắt được ở đây — khoá "app:<MÃ>"
  const [apps, setApps] = useState([]);
  useEffect(() => { supabase.from("office_apps").select("code,name,brand").order("code").then(({ data }) => setApps(data || [])); }, []);
  const all = [...SOURCES, ...apps.map((a) => [`app:${a.code}`, a.name, `App riêng${a.brand ? ` · ${a.brand}` : ""}`])];
  return (
    <div className="card p-4">
      <div className="mb-1 flex items-center gap-2 text-sm font-extrabold text-slate-700"><Plug size={16} className="text-indigo-500" />Bật / tắt lấy dữ liệu</div>
      <p className="mb-3 text-xs text-slate-500">Tắt nguồn nào → văn phòng ngừng lấy dữ liệu nguồn đó (nhân viên AI không dùng, không báo lỗi nguồn đó). Số đã lấy trước đó vẫn giữ. Áp dụng trong ~2 phút.</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {all.map(([k, label, hint]) => {
          const on = !off.has(k);
          return (
            <div key={k} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${on ? "bg-slate-50" : "bg-slate-100 opacity-70"}`}>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-bold text-slate-800">{label}</div><div className="truncate text-xs text-slate-400">{on ? hint : "Đã tắt"}</div></div>
              <Switch label={`Bật nguồn ${label}`} on={on} disabled={!ready} onClick={() => onChange(k, !on)} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
export function useSourcesOff() {
  const [off, setOff] = useState(new Set());
  const [ready, setReady] = useState(false); // chưa đọc xong danh sách đã tắt → khoá công tắc, tránh ghi đè mất nguồn đã tắt
  useEffect(() => { supabase.from("office_settings").select("prefs").maybeSingle().then(({ data, error }) => { if (error) return toast(`Không tải được danh sách nguồn: ${error.message}`, "err"); setOff(new Set(data?.prefs?.sources_off || [])); setReady(true); }); }, []);
  const change = async (k, on) => {
    if (!ready) return;
    const apply = (s, turnOn) => { const n = new Set(s); turnOn ? n.delete(k) : n.add(k); return n; };
    setOff((s) => apply(s, on));
    // savePrefs đọc prefs mới nhất rồi chỉ đổi sources_off (QWS cũng ghi prefs — không đè các cài đặt khác; đọc lỗi thì dừng)
    try {
      let fresh;
      await savePrefs((p) => { fresh = apply(p.sources_off || [], on); return { sources_off: [...fresh] }; });
      setOff(fresh);
    } catch (e) { toastErr(e); setOff((s) => apply(s, !on)); } // công tắc trả về trạng thái cũ
  };
  return [off, change, ready];
}

// Nhắc việc treo (runner/nudge.mjs): chờ duyệt / lỗi / kẹt → nhắc 1h, 3h, 5h rồi mỗi 5h, chỉ 7h–22h. Tắt = prefs.nudge === false
export function NudgeSwitch() {
  const [on, setOn] = useState(null);
  useEffect(() => { supabase.from("office_settings").select("prefs").maybeSingle().then(({ data, error }) => !error && setOn(data?.prefs?.nudge !== false)); }, []);
  const flip = async () => {
    const v = !on; setOn(v);
    try { await savePrefs(() => ({ nudge: v })); toast(v ? "Đã bật nhắc việc treo" : "Đã tắt nhắc việc treo"); } catch (e) { setOn(!v); toast(`Không lưu được: ${e.message}`, "err"); }
  };
  return (
    <div className="card flex items-center gap-3 p-4">
      <div className="min-w-0 flex-1">
        <div className="text-sm font-extrabold text-slate-700">⏰ Nhắc việc treo</div>
        <p className="text-xs text-slate-500">Việc chờ duyệt, lỗi hoặc kẹt chưa xử lý → nhắc sau 1 giờ, 3 giờ, 5 giờ rồi mỗi 5 giờ, gộp 1 thông báo. Chỉ nhắc 7h–22h. Hoãn từng việc: mở việc → Tạm hoãn.</p>
      </div>
      <Switch label="Bật nhắc việc treo" on={!!on} disabled={on === null} onClick={flip} />
    </div>
  );
}

// Máy chính: nhận mọi việc; máy khác chỉ dự phòng (nhận việc khi máy chính tắt > 10 phút hoặc việc cần khả năng riêng)
export function PrimaryHost() {
  const [hosts, setHosts] = useState([]), [cur, setCur] = useState("");
  useEffect(() => {
    Promise.all([supabase.from("office_health").select("key,updated_at,detail").like("key", "runner:%"), supabase.from("office_settings").select("prefs").maybeSingle()]).then(([h, st]) => {
      setHosts((h.data || []).map((r) => ({ host: r.key.slice(7), alive: Date.now() - new Date(r.updated_at) < 10 * 60_000, caps: r.detail?.caps || [] })));
      setCur(st.data?.prefs?.primary_host || "");
    });
  }, []);
  const set = async (host) => {
    const old = cur; setCur(host);
    try { await savePrefs(() => ({ primary_host: host })); toast(`Máy chính: ${host} ✓`); } catch (e) { setCur(old); toastErr(e); }
  };
  if (!hosts.length) return null;
  return (
    <div className="card p-4">
      <div className="mb-1 text-sm font-extrabold text-slate-700">🖥 Máy chính</div>
      <p className="mb-2 text-xs text-slate-500">Máy chính nhận mọi việc. Máy còn lại chỉ dự phòng: tự nhận việc khi máy chính tắt quá 10 phút, hoặc việc cần thứ chỉ máy đó có (vd khoá OpenAI).</p>
      <div className="flex flex-wrap gap-2">
        {hosts.map((h) => (
          <button key={h.host} onClick={() => set(h.host)} className={`rounded-xl px-3 py-2 text-left text-sm ${cur === h.host ? "bg-indigo-600 text-white" : "bg-slate-50 text-slate-700 ring-1 ring-slate-200"}`}>
            <div className="font-bold">{cur === h.host ? "★ " : ""}{h.host}</div>
            <div className={`text-xs ${cur === h.host ? "text-indigo-100" : "text-slate-400"}`}>{h.alive ? "đang bật" : "đang tắt"}{h.caps.length ? ` · ${h.caps.join(", ")}` : ""}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

export function StatusPanel({ off = new Set() }) {
  const { data, error: loadErr, reload: load } = useLoad(async () => {
    const [h, st] = await Promise.all([supabase.from("office_health").select("key,ok,detail,updated_at,alerted_at").order("key"), supabase.from("office_settings").select("prefs").maybeSingle()]);
    pruneIgnored(must(h), new Set(must(st)?.prefs?.conn_ignored || []));
    return { rows: dropAiRows(must(h), must(st)?.prefs?.ai_off).filter((r) => r.key !== "digest" && r.key !== "project-digest" && r.key !== "nudge"), ignored: new Set(must(st)?.prefs?.conn_ignored || []) };
  }, { every: 60_000 });
  if (!data) return loadErr ? <LoadErr error={loadErr} retry={load} /> : <Skeleton rows={3} />;
  const skipped = data.rows.filter((r) => healthIgnored(r, data.ignored)), rows = data.rows.filter((r) => !skipped.includes(r));
  const remove = async (r) => {
    if (!(await ask(`Gỡ "${HEALTH_NAME(r.key)}" khỏi danh sách tình trạng? Tài khoản đã lưu giữ nguyên. Nếu nhân viên AI dùng lại nguồn này và lỗi, dòng này sẽ hiện lại.`, { danger: true, ok: "Gỡ" }))) return;
    chk(await supabase.from("office_health").delete().eq("key", r.key), `Đã gỡ ${HEALTH_NAME(r.key)}`); load();
  };
  const unskip = async (r) => {
    try { await savePrefs((p) => ({ conn_ignored: (p.conn_ignored || []).filter((k) => k !== `h:${r.key}`) })); load(); } catch (e) { toastErr(e); }
  };
  const stale = (r) => healthStale(r);
  // Lỗi lên đầu; Maps đang chờ Google duyệt là "đang chờ" chứ không phải lỗi; dòng lưu GitHub của từng máy gom thành 1 dòng (trước ~5 dòng lặp)
  const git = rows.filter((r) => r.key.startsWith("git:")), main = rows.filter((r) => !r.key.startsWith("git:") && r.key !== "gbp"); // Google Maps đã tắt hẳn 11/11/2026 → không hiện dòng tình trạng
  const lvl = (r) => (off.has(healthSource(r.key)) ? 3 : !r.ok || stale(r) ? 0 : 2);
  const list = [...main].sort((a, b) => lvl(a) - lvl(b) || HEALTH_NAME(a.key).localeCompare(HEALTH_NAME(b.key)));
  const gitBad = git.filter((r) => !r.ok);
  return (
    <div className="card p-4">
      {loadErr && <div className="mb-2"><LoadErr error={loadErr} retry={load} stale /></div>}
      <div className="mb-2 flex items-center gap-2 text-sm font-extrabold text-slate-700"><Activity size={16} className="text-indigo-500" />Tình trạng kết nối
        <span className="ml-auto text-[12px] font-semibold text-slate-400">{list.filter((r) => lvl(r) === 0).length} lỗi · {list.filter((r) => lvl(r) === 2).length} chạy tốt</span></div>
      <div className="grid gap-2 sm:grid-cols-2">
        {list.map((r) => {
          const base = r.key.split(":")[0], l = lvl(r);
          return (
            <div key={r.key} className={`rounded-xl px-3 py-2 text-xs ${l === 0 ? "bg-rose-50 text-rose-700" : l === 1 ? "bg-amber-50 text-amber-800" : l === 3 ? "bg-slate-100 text-slate-400" : "bg-slate-50 text-slate-600"}`}>
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1 font-bold">{l === 3 ? "⏸" : l === 0 ? "🔴" : l === 1 ? "⏳" : "🟢"} {HEALTH_NAME(r.key)}{l === 3 && " · đã tắt"}{l === 1 && " · đang chờ duyệt"}</div>
                {l === 0 && healthRemovable(r.key) && <button onClick={() => remove(r)} title={`Gỡ ${HEALTH_NAME(r.key)}`} className="-my-1 min-h-[44px] shrink-0 rounded-lg px-2.5 font-bold underline-offset-2 hover:underline md:min-h-[36px]">Gỡ</button>}
              </div>
              <div className="opacity-80">{(base === "runner" ? `bản ${r.detail?.version || "?"}` : l === 0 ? humanErr(r.detail?.msg || "") : r.detail?.msg) || ""} · {timeAgo(r.updated_at)}{/^\d\d-/.test(r.detail?.by || "") ? " · nhân viên AI tự ghi, không phải máy tự kiểm" : ""}</div>
              {l === 0 && HEALTH_FIX[base] && <div className="mt-1 font-semibold">→ {HEALTH_FIX[base]}</div>}
            </div>
          );
        })}
        {git.length > 0 && <div className={`rounded-xl px-3 py-2 text-xs ${gitBad.length ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-600"}`}>
          <div className="font-bold">{gitBad.length ? "🔴" : "🟢"} Lưu kết quả lên GitHub · {git.length} máy</div>
          <div className="opacity-80">{gitBad.length ? gitBad.map((r) => `${r.key.slice(4)}: ${humanErr(r.detail?.msg || "lỗi")}`).join(" · ") : `gần nhất ${timeAgo(git.map((r) => r.updated_at).sort().at(-1))}`}</div>
        </div>}
      </div>
      {skipped.length > 0 && <details className="mt-2 text-xs text-slate-500">
        <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold md:min-h-[36px]">Đã bỏ qua {skipped.length} kết nối</summary>
        <div className="divide-y divide-slate-100">
          {skipped.map((r) => (
            <div key={r.key} className="flex items-center gap-2 py-1">
              <span className="min-w-0 flex-1 truncate" title={HEALTH_NAME(r.key)}>{HEALTH_NAME(r.key)}</span>
              {data.ignored.has(`h:${r.key}`) && <button onClick={() => unskip(r)} className="min-h-[44px] rounded-lg px-2.5 font-semibold text-indigo-600 md:min-h-[36px]">Theo dõi lại</button>}
              {healthRemovable(r.key) && <button onClick={() => remove(r)} className="min-h-[44px] rounded-lg px-2.5 font-semibold text-slate-500 hover:text-rose-600 md:min-h-[36px]">Gỡ</button>}
            </div>
          ))}
        </div>
      </details>}
    </div>
  );
}

