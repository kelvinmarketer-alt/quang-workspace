// BẢN GỘP TỰ SINH từ supabase/functions/qws-event-remind (scripts/bundle-functions.sh) — đừng sửa tay

// supabase/functions/qws-event-remind/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// src/lib/lunar.js
var PI = Math.PI;
function jdFromDate(dd, mm, yy) {
  const a = Math.floor((14 - mm) / 12);
  const y = yy + 4800 - a;
  const m = mm + 12 * a - 3;
  let jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045;
  if (jd < 2299161) {
    jd = dd + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
  }
  return jd;
}
function jdToDate(jd) {
  let a, b, c;
  if (jd > 2299160) {
    a = jd + 32044;
    b = Math.floor((4 * a + 3) / 146097);
    c = a - Math.floor(b * 146097 / 4);
  } else {
    b = 0;
    c = jd + 32082;
  }
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor(1461 * d / 4);
  const m = Math.floor((5 * e + 2) / 153);
  const day = e - Math.floor((153 * m + 2) / 5) + 1;
  const month = m + 3 - 12 * Math.floor(m / 10);
  const year = b * 100 + d - 4800 + Math.floor(m / 10);
  return [day, month, year];
}
function newMoon(k) {
  const T = k / 1236.85;
  const T2 = T * T;
  const T3 = T2 * T;
  const dr = PI / 180;
  let Jd1 = 241502075933e-5 + 29.53058868 * k + 1178e-7 * T2 - 155e-9 * T3;
  Jd1 += 33e-5 * Math.sin((166.56 + 132.87 * T - 9173e-6 * T2) * dr);
  const M = 359.2242 + 29.10535608 * k - 333e-7 * T2 - 347e-8 * T3;
  const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 1236e-8 * T3;
  const F = 21.2964 + 390.67050646 * k - 16528e-7 * T2 - 239e-8 * T3;
  let C1 = (0.1734 - 393e-6 * T) * Math.sin(M * dr) + 21e-4 * Math.sin(2 * dr * M);
  C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
  C1 = C1 - 4e-4 * Math.sin(dr * 3 * Mpr);
  C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 51e-4 * Math.sin(dr * (M + Mpr));
  C1 = C1 - 74e-4 * Math.sin(dr * (M - Mpr)) + 4e-4 * Math.sin(dr * (2 * F + M));
  C1 = C1 - 4e-4 * Math.sin(dr * (2 * F - M)) - 6e-4 * Math.sin(dr * (2 * F + Mpr));
  C1 = C1 + 1e-3 * Math.sin(dr * (2 * F - Mpr)) + 5e-4 * Math.sin(dr * (2 * Mpr + M));
  let deltat;
  if (T < -11) {
    deltat = 1e-3 + 839e-6 * T + 2261e-7 * T2 - 845e-8 * T3 - 81e-9 * T * T3;
  } else {
    deltat = -278e-6 + 265e-6 * T + 262e-6 * T2;
  }
  return Jd1 + C1 - deltat;
}
function sunLongitude(jdn) {
  const T = (jdn - 2451545) / 36525;
  const T2 = T * T;
  const dr = PI / 180;
  const M = 357.5291 + 35999.0503 * T - 1559e-7 * T2 - 48e-8 * T * T2;
  const L0 = 280.46645 + 36000.76983 * T + 3032e-7 * T2;
  let DL = (1.9146 - 4817e-6 * T - 14e-6 * T2) * Math.sin(dr * M);
  DL += (0.019993 - 101e-6 * T) * Math.sin(dr * 2 * M) + 29e-5 * Math.sin(dr * 3 * M);
  let L = L0 + DL;
  L = L * dr;
  L = L - PI * 2 * Math.floor(L / (PI * 2));
  return L;
}
function getSunLongitude(dayNumber, timeZone) {
  return Math.floor(sunLongitude(dayNumber - 0.5 - timeZone / 24) / PI * 6);
}
function getNewMoonDay(k, timeZone) {
  return Math.floor(newMoon(k) + 0.5 + timeZone / 24);
}
function getLunarMonth11(yy, timeZone) {
  const off = jdFromDate(31, 12, yy) - 2415021;
  const k = Math.floor(off / 29.530588853);
  let nm = getNewMoonDay(k, timeZone);
  const sunLong = getSunLongitude(nm, timeZone);
  if (sunLong >= 9) nm = getNewMoonDay(k - 1, timeZone);
  return nm;
}
function getLeapMonthOffset(a11, timeZone) {
  const k = Math.floor((a11 - 2415021076998695e-9) / 29.530588853 + 0.5);
  let last;
  let i = 1;
  let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  do {
    last = arc;
    i++;
    arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
  } while (arc !== last && i < 14);
  return i - 1;
}
function solarToLunar(dd, mm, yy, timeZone = 7) {
  const dayNumber = jdFromDate(dd, mm, yy);
  const k = Math.floor((dayNumber - 2415021076998695e-9) / 29.530588853);
  let monthStart = getNewMoonDay(k + 1, timeZone);
  if (monthStart > dayNumber) monthStart = getNewMoonDay(k, timeZone);
  let a11 = getLunarMonth11(yy, timeZone);
  let b11 = a11;
  let lunarYear;
  if (a11 >= monthStart) {
    lunarYear = yy;
    a11 = getLunarMonth11(yy - 1, timeZone);
  } else {
    lunarYear = yy + 1;
    b11 = getLunarMonth11(yy + 1, timeZone);
  }
  const lunarDay = dayNumber - monthStart + 1;
  const diff = Math.floor((monthStart - a11) / 29);
  let lunarLeap = 0;
  let lunarMonth = diff + 11;
  if (b11 - a11 > 365) {
    const leapMonthDiff = getLeapMonthOffset(a11, timeZone);
    if (diff >= leapMonthDiff) {
      lunarMonth = diff + 10;
      if (diff === leapMonthDiff) lunarLeap = 1;
    }
  }
  if (lunarMonth > 12) lunarMonth = lunarMonth - 12;
  if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
  return { day: lunarDay, month: lunarMonth, year: lunarYear, leap: lunarLeap };
}
function lunarToSolar(lunarDay, lunarMonth, lunarYear, lunarLeap = 0, timeZone = 7) {
  const [d, m, y] = jdToDate(lunarMonthStartJd(lunarMonth, lunarYear, lunarLeap, timeZone) + lunarDay - 1);
  return new Date(y, m - 1, d);
}
function lunarMonthStartJd(lunarMonth, lunarYear, lunarLeap = 0, timeZone = 7) {
  let a11, b11;
  if (lunarMonth < 11) {
    a11 = getLunarMonth11(lunarYear - 1, timeZone);
    b11 = getLunarMonth11(lunarYear, timeZone);
  } else {
    a11 = getLunarMonth11(lunarYear, timeZone);
    b11 = getLunarMonth11(lunarYear + 1, timeZone);
  }
  const k = Math.floor(0.5 + (a11 - 2415021076998695e-9) / 29.530588853);
  let off = lunarMonth - 11;
  if (off < 0) off += 12;
  if (b11 - a11 > 365) {
    const leapOff = getLeapMonthOffset(a11, timeZone);
    let leapMonth = leapOff - 2;
    if (leapMonth < 0) leapMonth += 12;
    if (lunarLeap !== 0 && lunarMonth !== leapMonth) off += 1;
    else if (off >= leapOff) off += 1;
  }
  return getNewMoonDay(k + off, timeZone);
}
function lunarMonthLength(lunarMonth, lunarYear, lunarLeap = 0, timeZone = 7) {
  const start = lunarMonthStartJd(lunarMonth, lunarYear, lunarLeap, timeZone);
  const [d, m, y] = jdToDate(start + 29);
  return solarToLunar(d, m, y, timeZone).day === 1 ? 29 : 30;
}
function lunarToSolarClamped(lunarDay, lunarMonth, lunarYear, lunarLeap = 0, timeZone = 7) {
  const day = lunarDay >= 30 ? Math.min(lunarDay, lunarMonthLength(lunarMonth, lunarYear, lunarLeap, timeZone)) : lunarDay;
  return lunarToSolar(day, lunarMonth, lunarYear, lunarLeap, timeZone);
}

// src/lib/events.js
var lunarToSolar2 = lunarToSolarClamped;
var SOLAR_HOLIDAYS = [
  { d: 1, m: 1, name: "Tết Dương lịch" },
  { d: 14, m: 2, name: "Valentine" },
  { d: 8, m: 3, name: "Quốc tế Phụ nữ" },
  { d: 30, m: 4, name: "Giải phóng miền Nam" },
  { d: 1, m: 5, name: "Quốc tế Lao động" },
  { d: 1, m: 6, name: "Quốc tế Thiếu nhi" },
  { d: 27, m: 7, name: "Thương binh Liệt sĩ" },
  { d: 2, m: 9, name: "Quốc khánh" },
  { d: 20, m: 10, name: "Phụ nữ Việt Nam" },
  { d: 20, m: 11, name: "Nhà giáo Việt Nam" },
  { d: 25, m: 12, name: "Giáng sinh" }
];
var LUNAR_HOLIDAYS = [
  { ld: 1, lm: 1, name: "Tết Nguyên Đán" },
  { ld: 2, lm: 1, name: "Mùng 2 Tết" },
  { ld: 3, lm: 1, name: "Mùng 3 Tết" },
  { ld: 15, lm: 1, name: "Tết Nguyên Tiêu" },
  { ld: 3, lm: 3, name: "Tết Hàn thực" },
  { ld: 10, lm: 3, name: "Giỗ Tổ Hùng Vương" },
  { ld: 15, lm: 4, name: "Phật Đản" },
  { ld: 5, lm: 5, name: "Tết Đoan Ngọ" },
  { ld: 15, lm: 7, name: "Vu Lan" },
  { ld: 15, lm: 8, name: "Tết Trung Thu" },
  { ld: 23, lm: 12, name: "Ông Công Ông Táo" }
];
var DOW_VN = ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"];
function iso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
function dayOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}
function solarDate(y, m0, d) {
  const last = new Date(y, m0 + 1, 0).getDate();
  return new Date(y, m0, Math.min(Math.max(1, d), last));
}
function parseRemind(s) {
  if (Array.isArray(s)) return s;
  if (s == null || s === "") return [7, 3, 1, 0];
  return String(s).split(/[,;\s]+/).map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
}
function normEvent(f) {
  const n = (v) => Number(v) || 0;
  if (f.calendar) {
    return {
      ...f,
      day: n(f.day),
      month: n(f.month),
      repeat: f.repeat || "year",
      baseYear: f.baseYear ? n(f.baseYear) : null,
      remindBefore: parseRemind(f.remindBefore),
      category: f.category || "giỗ"
    };
  }
  if (f.lunarDay && f.lunarMonth)
    return { ...f, calendar: "am", day: n(f.lunarDay), month: n(f.lunarMonth), repeat: "year", category: f.type === "birthday" ? "sinh nhật" : "giỗ", remindBefore: [7, 3, 1, 0], baseYear: null };
  if (f.solarDay && f.solarMonth)
    return { ...f, calendar: "duong", day: n(f.solarDay), month: n(f.solarMonth), repeat: "year", category: f.type === "birthday" ? "sinh nhật" : "giỗ", remindBefore: [7, 3, 1, 0], baseYear: null };
  return { ...f, calendar: "am", day: n(f.day), month: n(f.month), repeat: "year", category: "giỗ", remindBefore: [7, 3, 1, 0], baseYear: null };
}
function startDate(ev) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ev?.start || ""));
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
}
function occurrencesInRange(ev, from, to) {
  const out = [];
  const ok = (dt) => dt && dt >= from && dt <= to;
  if (ev.repeat === "2week") {
    const s = startDate(ev);
    if (!s) return out;
    const skip = Math.max(0, Math.ceil(Math.round((dayOnly(from) - s) / 864e5) / 14));
    for (let k = skip; ; k++) {
      const dt = new Date(s.getFullYear(), s.getMonth(), s.getDate() + 14 * k);
      if (dt > to) break;
      if (ok(dt)) out.push(dt);
    }
  } else if (ev.repeat === "month") {
    if (ev.calendar === "duong") {
      let cur = new Date(from.getFullYear(), from.getMonth(), 1);
      while (cur <= to) {
        const dt = solarDate(cur.getFullYear(), cur.getMonth(), ev.day);
        if (ok(dt)) out.push(dt);
        cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
      }
    } else {
      let cur = new Date(from);
      while (cur <= to) {
        const l = solarToLunar(cur.getDate(), cur.getMonth() + 1, cur.getFullYear());
        const next = new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + 1);
        const lastOfLunarMonth = ev.day > l.day && l.day >= 29 && solarToLunar(next.getDate(), next.getMonth() + 1, next.getFullYear()).day === 1;
        if (l.day === ev.day || lastOfLunarMonth) out.push(new Date(cur));
        cur = next;
      }
    }
  } else if (ev.repeat === "once") {
    const y = ev.baseYear || from.getFullYear();
    const dt = ev.calendar === "am" ? lunarToSolar2(ev.day, ev.month, y) : solarDate(y, ev.month - 1, ev.day);
    if (ok(dt)) out.push(dt);
  } else {
    const months = ev.repeat === "quarter" ? [0, 3, 6, 9].map((k) => (ev.month - 1) % 3 + 1 + k) : [ev.month];
    for (let y = from.getFullYear() - 1; y <= to.getFullYear() + 1; y++) {
      for (const m of months) {
        const dt = ev.calendar === "am" ? lunarToSolar2(ev.day, m, y) : solarDate(y, m - 1, ev.day);
        if (ok(dt)) out.push(dt);
      }
    }
  }
  return out;
}
function builtinEvents() {
  const out = [];
  for (const h of SOLAR_HOLIDAYS) out.push({ title: h.name, category: "lễ", calendar: "duong", day: h.d, month: h.m, repeat: "year", remindBefore: [1, 0], builtin: true, kind: "holiday" });
  for (const h of LUNAR_HOLIDAYS) out.push({ title: h.name, category: "lễ", calendar: "am", day: h.ld, month: h.lm, repeat: "year", remindBefore: [3, 1, 0], builtin: true, kind: "lunar-holiday" });
  out.push({ title: "Mùng 1", category: "lễ", calendar: "am", day: 1, month: 0, repeat: "month", remindBefore: [1, 0], builtin: true, kind: "lunar-phase" });
  out.push({ title: "Rằm", category: "lễ", calendar: "am", day: 15, month: 0, repeat: "month", remindBefore: [1, 0], builtin: true, kind: "lunar-phase" });
  return out;
}
function kindOf(ev) {
  if (ev.builtin) return ev.kind;
  if (ev.category === "sinh nhật") return "birthday";
  if (ev.category === "kỷ niệm") return "anniversary";
  if (ev.category === "khác") return "reminder";
  if (ev.category === "lễ") return ev.calendar === "am" ? "lunar-holiday" : "holiday";
  return "family";
}
function upcomingEvents(familyEvents = [], fromDate = /* @__PURE__ */ new Date(), days = 90) {
  const start = dayOnly(fromDate);
  const to = new Date(start.getTime() + days * 864e5);
  const lookback = new Date(start.getTime() - 370 * 864e5);
  const all = [...builtinEvents(), ...familyEvents.map(normEvent)];
  const rows = [];
  for (const ev of all) {
    let occ;
    if (ev.repeat === "once") {
      const y = ev.baseYear || start.getFullYear();
      occ = dayOnly(ev.calendar === "am" ? lunarToSolar2(ev.day, ev.month, y) : solarDate(y, ev.month - 1, ev.day));
      if (occ > to || occ < lookback) continue;
    } else {
      occ = occurrencesInRange(ev, start, to).map(dayOnly).sort((a, b) => a - b)[0];
      if (!occ) continue;
    }
    const done = ev.done === true || ev.repeat === "once" && occ < start;
    const l = solarToLunar(occ.getDate(), occ.getMonth() + 1, occ.getFullYear());
    const daysUntil = Math.round((occ - start) / 864e5);
    const remind = ev.remindBefore || (ev.builtin ? [1, 0] : [7, 3, 1, 0]);
    rows.push({
      id: ev.id || `${ev.title}-${ev.day}-${ev.month}`,
      date: iso(occ),
      dow: DOW_VN[occ.getDay()],
      title: ev.title,
      category: ev.category || "giỗ",
      calendar: ev.calendar,
      repeat: ev.repeat || "year",
      solar: `${occ.getDate()}/${occ.getMonth() + 1}`,
      lunar: `${l.day}/${l.month}${l.leap ? " nhuận" : ""}`,
      daysUntil,
      done,
      manualDone: ev.done === true,
      years: ev.baseYear && !["once", "quarter", "2week"].includes(ev.repeat) ? occ.getFullYear() - ev.baseYear : null,
      note: ev.note || "",
      remindBefore: remind,
      willRemind: !done && remind.includes(daysUntil),
      kind: kindOf(ev),
      builtin: !!ev.builtin
    });
  }
  return rows.sort(
    (a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0) || (a.done ? b.daysUntil - a.daysUntil : a.daysUntil - b.daysUntil) || a.date.localeCompare(b.date)
  );
}

// supabase/functions/qws-event-remind/logic.js
var VN = 7 * 36e5;
var dayKeyOf = (ms) => new Date(ms + VN).toISOString().slice(0, 10);
var hourOf = (ms) => new Date(ms + VN).getUTCHours();
var inSendHours = (ms) => hourOf(ms) >= 8 && hourOf(ms) < 21;
var dmy = (iso2) => `${iso2.slice(8, 10)}/${iso2.slice(5, 7)}/${iso2.slice(0, 4)}`;
function dueEventPushes(family, day) {
  const [y, m, d] = day.split("-").map(Number);
  return upcomingEvents(Array.isArray(family) ? family : [], new Date(y, m - 1, d), 400).filter((r) => !r.builtin && r.category === "khác" && r.willRemind).map((r) => ({
    title: `${r.daysUntil === 0 ? "Hôm nay" : `Còn ${r.daysUntil} ngày`}: ${r.title}`,
    body: [`Hạn ${dmy(r.date)}`, r.note].filter(Boolean).join(" · "),
    url: "/lich",
    tag: `nhac-${r.id}`
  }));
}

// supabase/functions/qws-event-remind/index.ts
var supa = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"));
var json = (b, status = 200) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json" } });
Deno.serve(async (req) => {
  const now = Date.now();
  const thu = new URL(req.url).searchParams.get("thu") || "";
  const dry = /^\d{4}-\d{2}-\d{2}$/.test(thu);
  const day = dry ? thu : dayKeyOf(now);
  if (!dry) {
    const { data: ok } = await supa.rpc("qws_ads_check_cron_key", { k: req.headers.get("x-cron-key") || "" });
    if (!ok) return json({ error: "Không có quyền" }, 401);
  }
  if (!dry && !inSendHours(now)) return json({ day, skipped: "ngoài giờ gửi" });
  const { data: rows, error } = await supa.from("qws_workspaces").select("user_id, family:data->family");
  if (error) return json({ error: error.message }, 500);
  let due = 0, sent = 0, failed = 0, removed = 0, already = 0;
  for (const w of rows || []) {
    const list = dueEventPushes(w.family, day);
    due += list.length;
    if (dry || !list.length) continue;
    const { data: subs } = await supa.from("qws_push_subs").select("endpoint, sub").eq("user_id", w.user_id);
    const mine = (subs || []).filter((r) => r.sub?.app !== "office");
    if (!mine.length) continue;
    const mark = await supa.from("qws_health").insert({ user_id: w.user_id, k: "nhac:" + day, data: { n: list.length }, updated_at: new Date(now).toISOString() });
    if (mark.error) {
      if (mark.error.code === "23505") already++;
      else failed++;
      continue;
    }
    webpush.setVapidDetails("mailto:maiconglong1020@gmail.com", Deno.env.get("VAPID_PUBLIC"), Deno.env.get("VAPID_PRIVATE"));
    const before = sent;
    for (const msg of list) {
      await Promise.all(mine.map(async (r) => {
        try {
          await webpush.sendNotification(r.sub, JSON.stringify(msg), { TTL: 86400, urgency: "high" });
          sent++;
        } catch (e) {
          const code = e?.statusCode;
          if (code === 404 || code === 410) {
            await supa.from("qws_push_subs").delete().eq("endpoint", r.endpoint);
            removed++;
          } else failed++;
        }
      }));
    }
    if (sent === before) await supa.from("qws_health").delete().eq("user_id", w.user_id).eq("k", "nhac:" + day);
  }
  return json({ day, dry, due, sent, failed, removed, already });
});
