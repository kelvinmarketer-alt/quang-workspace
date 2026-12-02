// BẢN GỘP TỰ SINH từ supabase/functions/qws-health-remind (scripts/bundle-functions.sh) — đừng sửa tay

// supabase/functions/qws-health-remind/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/qws-health-remind/logic.js
var VN = 7 * 36e5;
var dayKeyOf = (ms) => new Date(ms + VN).toISOString().slice(0, 10);
var minOfDay = (ms) => {
  const d = new Date(ms + VN);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};
var dowOf = (ms) => new Date(ms + VN).getUTCDay();
var hmToMin = (s, dflt = 0) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || ""));
  return m ? Math.min(1439, Number(m[1]) * 60 + Number(m[2])) : dflt;
};
var minToHm = (m) => `${String(Math.floor((m % 1440 + 1440) % 1440 / 60)).padStart(2, "0")}:${String((m % 1440 + 1440) % 1440 % 60).padStart(2, "0")}`;
var n = (v) => Number(v) || 0;
var DEFAULT_CFG = {
  profile: null,
  // { sex: "m"|"f", birthYear, heightCm, weightKg, activity, goal }
  water: { goalMl: 0, glassMl: 250, remind: { on: true, from: "08:00", to: "21:00", every: 90 } },
  // goalMl 0 = tự tính theo cân nặng
  gym: { remind: { on: true, time: "18:00" } },
  fast: { on: false, start: "12:00", hours: 8, remind: true },
  weigh: { remind: false, time: "07:00" },
  weekly: { on: true },
  plan: { routines: [], week: {} },
  // week: { "1": routineId, … } theo thứ (0 = CN)
  foods: [],
  // món tự thêm
  favs: []
  // bữa quen
};
function withDefaults(cfg) {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  const d = DEFAULT_CFG;
  return {
    ...d,
    ...c,
    water: { ...d.water, ...c.water || {}, remind: { ...d.water.remind, ...c.water?.remind || {} } },
    gym: { ...d.gym, ...c.gym || {}, remind: { ...d.gym.remind, ...c.gym?.remind || {} } },
    fast: { ...d.fast, ...c.fast || {} },
    weigh: { ...d.weigh, ...c.weigh || {} },
    weekly: { ...d.weekly, ...c.weekly || {} },
    plan: { ...c.plan || {}, routines: Array.isArray(c.plan?.routines) ? c.plan.routines : [], week: c.plan?.week && typeof c.plan.week === "object" ? c.plan.week : {} },
    // giữ thêm level / levelAt của lộ trình (máy chủ không dùng)
    foods: Array.isArray(c.foods) ? c.foods : [],
    favs: Array.isArray(c.favs) ? c.favs : []
  };
}
var waterTotal = (day) => (day?.water || []).reduce((s, w) => s + n(w.ml), 0);
var lastDrinkAt = (day) => (day?.water || []).reduce((m, w) => Math.max(m, n(w.t)), 0);
function waterGoal(cfg, day) {
  const c = withDefaults(cfg);
  const base = n(c.water.goalMl) > 0 ? n(c.water.goalMl) : c.profile?.weightKg ? Math.round(n(c.profile.weightKg) * 35 / 50) * 50 : 2e3;
  return base + (day?.gym?.ex?.length ? 500 : 0);
}
function mealTotals(day) {
  const t = { kcal: 0, p: 0, c: 0, f: 0 };
  for (const m of day?.meals || []) {
    const q = m.q == null ? 1 : n(m.q);
    t.kcal += n(m.kcal) * q;
    t.p += n(m.p) * q;
    t.c += n(m.c) * q;
    t.f += n(m.f) * q;
  }
  return { kcal: Math.round(t.kcal), p: Math.round(t.p), c: Math.round(t.c), f: Math.round(t.f) };
}
function weekStats(cfg, days, keys, prevKeys = []) {
  const avg = (ks) => {
    const v = ks.map((k) => n(days[k]?.weight)).filter((x) => x > 0);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  let waterDays = 0, workouts = 0, kcalSum = 0, kcalDays = 0, pSum = 0;
  for (const k of keys) {
    const d = days[k];
    if (!d) continue;
    if (waterTotal(d) >= waterGoal(cfg, d)) waterDays++;
    if (d.gym?.ex?.some((e) => (e.sets || []).length)) workouts++;
    const t = mealTotals(d);
    if (t.kcal > 0) {
      kcalSum += t.kcal;
      pSum += t.p;
      kcalDays++;
    }
  }
  const wNow = avg(keys), wPrev = avg(prevKeys);
  return { waterDays, workouts, kcalDays, avgKcal: kcalDays ? Math.round(kcalSum / kcalDays) : null, avgP: kcalDays ? Math.round(pSum / kcalDays) : null, weight: wNow, weightDelta: wNow != null && wPrev != null ? wNow - wPrev : null };
}
var vn1 = (v) => (Math.round(v * 10) / 10).toString().replace(".", ",");
function weekText(st, plannedPerWeek = 0) {
  const parts = [`N\u01B0\u1EDBc: ${st.waterDays}/7 ng\xE0y \u0111\u1EE7`, `T\u1EADp: ${st.workouts}${plannedPerWeek ? "/" + plannedPerWeek : ""} bu\u1ED5i`];
  if (st.avgKcal != null) parts.push(`\u0102n TB ${st.avgKcal} kcal, ${st.avgP} g \u0111\u1EA1m`);
  if (st.weightDelta != null) parts.push(`C\xE2n TB ${st.weightDelta > 0 ? "+" : ""}${vn1(st.weightDelta)} kg`);
  else if (st.weight != null) parts.push(`C\xE2n TB ${vn1(st.weight)} kg`);
  return parts.join(" \xB7 ");
}
var WINDOW = 60;
function dueReminders({ cfg: raw, rs: rs0, day, nowMs, week }) {
  const cfg = withDefaults(raw), rs = { ...rs0 || {} }, sends = [];
  const today = dayKeyOf(nowMs), now = minOfDay(nowMs), dow = dowOf(nowMs);
  const inWin = (t) => now >= t && now < t + WINDOW;
  const wr = cfg.water.remind;
  if (wr.on) {
    const from = hmToMin(wr.from, 480), to = hmToMin(wr.to, 1260), every = Math.max(30, n(wr.every) || 90);
    const total = waterTotal(day), goal = waterGoal(cfg, day);
    if (now >= from && now <= to && total < goal) {
      const dayStart = nowMs - now * 6e4;
      const lastNudge = n(rs.waterAt) >= dayStart ? n(rs.waterAt) : 0;
      const anchor = Math.max(lastDrinkAt(day), lastNudge) || dayStart + (from - every) * 6e4;
      if (nowMs - anchor >= every * 6e4 - 6e4) {
        const glass = n(cfg.water.glassMl) || 250;
        sends.push({ title: "\u{1F4A7} U\u1ED1ng n\u01B0\u1EDBc n\xE0o", body: `\u0110\xE3 u\u1ED1ng ${total}/${goal} ml. U\u1ED1ng xong b\u1EA5m v\xE0o \u0111\xE2y \u0111\u1EC3 ghi 1 ly ${glass} ml.`, url: `/suc-khoe?uong=${glass}`, tag: "sk-nuoc" });
        rs.waterAt = nowMs;
      }
    }
  }
  const rid = cfg.plan.week[String(dow)];
  const routine = rid && cfg.plan.routines.find((r) => r.id === rid);
  if (cfg.gym.remind.on && routine && rs.gym !== today && !day?.gym?.ex?.length && inWin(hmToMin(cfg.gym.remind.time, 1080))) {
    sends.push({ title: "\u{1F3CB}\uFE0F T\u1EDBi gi\u1EDD t\u1EADp", body: `H\xF4m nay: ${routine.name} (${(routine.ex || []).length} b\xE0i). B\u1EA5m \u0111\u1EC3 m\u1EDF bu\u1ED5i t\u1EADp.`, url: "/suc-khoe?tab=gym", tag: "sk-tap" });
    rs.gym = today;
  }
  if (cfg.fast.on && cfg.fast.remind) {
    const start = hmToMin(cfg.fast.start, 720), hours = Math.min(23, Math.max(1, n(cfg.fast.hours) || 8)), end = (start + hours * 60) % 1440;
    if (rs.fastOpen !== today && inWin(start)) {
      sends.push({ title: "\u{1F37D}\uFE0F B\u1EAFt \u0111\u1EA7u gi\u1EDD \u0103n", body: `Gi\u1EDD \u0103n k\xE9o d\xE0i ${hours} ti\u1EBFng, t\u1EDBi ${minToHm(end)}.`, url: "/suc-khoe?tab=an", tag: "sk-nhin" });
      rs.fastOpen = today;
    }
    if (rs.fastClose !== today && inWin(end)) {
      sends.push({ title: "\u23F3 H\u1EBFt gi\u1EDD \u0103n", body: `B\u1EAFt \u0111\u1EA7u nh\u1ECBn ${24 - hours} ti\u1EBFng, t\u1EDBi ${minToHm(start)}. N\u01B0\u1EDBc l\u1ECDc, tr\xE0, c\xE0 ph\xEA \u0111en v\u1EABn u\u1ED1ng \u0111\u01B0\u1EE3c.`, url: "/suc-khoe?tab=an", tag: "sk-nhin" });
      rs.fastClose = today;
    }
  }
  if (cfg.weigh.remind && rs.weigh !== today && !n(day?.weight) && inWin(hmToMin(cfg.weigh.time, 420))) {
    sends.push({ title: "\u2696\uFE0F C\xE2n bu\u1ED5i s\xE1ng", body: "C\xE2n l\xFAc m\u1EDBi ng\u1EE7 d\u1EADy, sau khi \u0111i v\u1EC7 sinh, r\u1ED3i nh\u1EADp s\u1ED1 v\xE0o app.", url: "/suc-khoe?can=1", tag: "sk-can" });
    rs.weigh = today;
  }
  if (cfg.weekly.on && dow === 0 && rs.weekly !== today && inWin(1200) && week) {
    const st = weekStats(cfg, week.days, week.keys, week.prevKeys);
    sends.push({ title: "\u{1F4CA} T\u1ED5ng k\u1EBFt tu\u1EA7n s\u1EE9c kho\u1EBB", body: weekText(st, Object.keys(cfg.plan.week).length), url: "/suc-khoe", tag: "sk-tuan" });
    rs.weekly = today;
  }
  return { sends, rs };
}
function needsWeek(cfg, rs, nowMs) {
  const c = withDefaults(cfg), now = minOfDay(nowMs);
  return c.weekly.on && dowOf(nowMs) === 0 && (rs || {}).weekly !== dayKeyOf(nowMs) && now >= 1200 && now < 1200 + WINDOW;
}
function anyRemind(cfg) {
  const c = withDefaults(cfg);
  return !!(c.water.remind.on || c.gym.remind.on || c.fast.on && c.fast.remind || c.weigh.remind || c.weekly.on);
}

// supabase/functions/qws-health-remind/index.ts
var wp = null;
async function webpush() {
  if (!wp) {
    const m = (await import("npm:web-push@3.6.7")).default;
    m.setVapidDetails("mailto:maiconglong1020@gmail.com", Deno.env.get("VAPID_PUBLIC"), Deno.env.get("VAPID_PRIVATE"));
    wp = m;
  }
  return wp;
}
var supa = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
var DAY = 864e5;
Deno.serve(async () => {
  const nowMs = Date.now(), today = dayKeyOf(nowMs);
  const { data: rows, error } = await supa.from("qws_health").select("user_id, k, data").in("k", ["cfg", "rs", "d:" + today]);
  if (error) return json({ error: error.message }, 500);
  const users = /* @__PURE__ */ new Map();
  for (const r of rows || []) {
    const u = users.get(r.user_id) || {};
    if (r.k === "cfg") u.cfg = r.data;
    else if (r.k === "rs") u.rs = r.data;
    else u.day = r.data;
    users.set(r.user_id, u);
  }
  let sent = 0, removed = 0;
  const out = [];
  for (const [uid, u] of users) {
    if (!u.cfg || !anyRemind(u.cfg)) continue;
    let week;
    if (needsWeek(u.cfg, u.rs, nowMs)) {
      const keys = [...Array(7)].map((_, i) => dayKeyOf(nowMs - i * DAY)), prevKeys = [...Array(7)].map((_, i) => dayKeyOf(nowMs - (i + 7) * DAY));
      const { data: wk } = await supa.from("qws_health").select("k, data").eq("user_id", uid).in("k", [...keys, ...prevKeys].map((k) => "d:" + k));
      week = { days: Object.fromEntries((wk || []).map((r) => [r.k.slice(2), r.data])), keys, prevKeys };
    }
    const { sends, rs } = dueReminders({ cfg: u.cfg, rs: u.rs, day: u.day, nowMs, week });
    if (!sends.length) continue;
    await supa.from("qws_health").upsert({ user_id: uid, k: "rs", data: rs, updated_at: new Date(nowMs).toISOString() });
    const { data: subs } = await supa.from("qws_push_subs").select("endpoint, sub").eq("user_id", uid);
    const mine = (subs || []).filter((r) => r.sub?.app !== "office");
    const push = mine.length ? await webpush() : null;
    for (const s of sends) {
      const payload = JSON.stringify(s);
      await Promise.all(mine.map(async (r) => {
        try {
          await push.sendNotification(r.sub, payload, { TTL: 3600, urgency: "high" });
          sent++;
        } catch (e) {
          const code = e?.statusCode;
          if (code === 404 || code === 410) {
            await supa.from("qws_push_subs").delete().eq("endpoint", r.endpoint);
            removed++;
          }
        }
      }));
    }
    out.push({ user: uid.slice(0, 8), tags: sends.map((s) => s.tag) });
  }
  return json({ at: today, users: users.size, sent, removed, out });
});
