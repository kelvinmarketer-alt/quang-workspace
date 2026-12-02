import { useEffect, useRef } from "react";
import { useData } from "../lib/store.jsx";
import { useAuth } from "../lib/auth.jsx";
import { icalGet, icalSave, buildIcs } from "../lib/ical.js";

// Chạy nền (không hiện gì): khi chủ ĐÃ bật link lịch, mỗi lần dữ liệu đổi (việc, sự kiện, đợt thu, khách) → tạo lại lịch và lưu lên máy chủ.
// Điện thoại đăng ký link sẽ tự lấy bản mới theo chu kỳ của Apple / Google. Chỉ chủ. Gửi chậm 4 giây sau thay đổi cuối và bỏ qua nếu nội dung không đổi.
const HK = "qws-swr:ics:";
const hashOf = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return `${t.length}.${(h >>> 0).toString(36)}`; };

export default function IcalSync() {
  const { tasks, family, projects, customerList, isOwner } = useData();
  const { user } = useAuth();
  const feed = useRef(undefined); // undefined = chưa tải; null = chưa bật link; { options } = đã bật
  const last = useRef("");
  const timer = useRef(null);
  const latest = useRef({});
  latest.current = { tasks, family, projects, customerList };
  const uid = user?.id;

  const push = async () => {
    if (!feed.current || !uid) return;
    const { tasks: t, family: f, projects: p, customerList: c } = latest.current;
    const { ics } = buildIcs({ tasks: t, family: f, projects: p, customers: c, opts: feed.current.options });
    const h = hashOf(ics);
    if (h === last.current) return;
    // 03/12: lỗi mạng không làm văng lỗi ngầm (unhandled rejection); lần dữ liệu đổi sau tự gửi lại
    const r = await Promise.resolve(icalSave(uid, { ics })).catch(() => ({ error: true }));
    if (!r?.error) { last.current = h; try { localStorage.setItem(HK + uid, h); } catch { /* bỏ qua */ } }
  };
  // 01/12: mở app không gửi lại cả lịch nếu nội dung y hệt lần gửi trước (nhớ dấu vân tay trong máy); đổi tuỳ chọn → buộc gửi lại
  const load = async (force) => {
    const r = await Promise.resolve(icalGet()).catch(() => ({ error: true }));
    if (r?.error && !r.data) return; // chưa đọc được → giữ "chưa tải", không coi là đã tắt link
    feed.current = r.data ? { options: r.data.options || {} } : null;
    let prev = ""; if (!force) { try { prev = localStorage.getItem(HK + uid) || ""; } catch { /* bỏ qua */ } }
    last.current = prev;
    if (feed.current) push();
  };

  useEffect(() => {
    if (!isOwner || !uid) return undefined;
    load(false);
    const onRefresh = () => load(true);
    window.addEventListener("qws-ical-refresh", onRefresh);
    return () => window.removeEventListener("qws-ical-refresh", onRefresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, uid]);

  useEffect(() => {
    if (!isOwner || !feed.current) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(push, 4000);
    return () => clearTimeout(timer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, family, projects, customerList]);

  return null;
}
