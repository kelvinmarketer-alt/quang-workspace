import { useState } from "react";
import { Plug, Facebook, KeyRound, ShieldCheck } from "lucide-react";
import { Link, Navigate } from "react-router-dom";
import { ACCESS } from "../lib/data.jsx";
import PermsTab from "../components/PermsTab.jsx";
import SystemsTab from "../components/SystemsTab.jsx";
import ScrollRow from "../components/ScrollRow.jsx";
import { PageHeader, PAGE_NARROW } from "../components/ui.jsx";
import BrandConnections from "../components/BrandConnections.jsx";
import { FacebookTab, GoogleTab, PancakeTab, YouTubeTab, ZaloTab } from "../components/conn/ChannelTabs.jsx";
import { NudgeSwitch, PrimaryHost, SourceSwitches, StatusPanel, useSourcesOff } from "../components/conn/StatusTabs.jsx";
import { AppsTab, SecretsTab } from "../components/conn/SecretsTab.jsx";

// 3 mục (sếp chốt 01/11/2026): kênh từng job nằm trong job; "Tổng quan" chỉ còn phần chung; phần kỹ thuật cất vào "Nâng cao". Link cũ (#facebook, #khoa…) vẫn mở đúng mục.
const ADVANCED = [["tong", "Tình trạng"], ["facebook", "Facebook"], ["google", "Google"], ["youtube", "YouTube"], ["pancake", "Pancake"], ["zalo", "Nhóm Zalo"], ["he-thong", "App, web, bot"], ["app", "Dữ liệu app riêng"], ["quyen", "Quyền nhân viên AI"]]; // "Cổng khách (cũ)" bỏ 09/11/2026: 0 tài khoản khách; bài báo cáo gửi khách chuyển sang Báo cáo thương hiệu
const TOP = [["thuong-hieu", "Tổng quan", Plug], ["khoa", "Tài khoản", KeyRound], ["tong", "Nâng cao", ShieldCheck]];
const isAdv = (k) => ADVANCED.some(([x]) => x === k);

export default function Connections({ demo }) {
  const [tab, setTab] = useState(() => { const k = location.hash.slice(1); return k === "thuong-hieu" || k === "khoa" || isAdv(k) ? k : "thuong-hieu"; });
  const [off, setSource, sourcesReady] = useSourcesOff();
  const go = (k) => { setTab(k); history.replaceState(null, "", `#${k}`); window.scrollTo({ top: 0 }); };
  if (location.hash === "#nhan-su") return <Navigate to="/tien-do?tab=quyen" replace />; // link cũ: Nhân viên dự án đã thành mục Nhân sự
  if (ACCESS.role !== "owner") return <div className="card p-6 text-sm text-slate-500">Chỉ chủ tài khoản quản lý kết nối.</div>;
  const top = isAdv(tab) ? "tong" : tab;
  return (
    <div className={`${PAGE_NARROW} space-y-4`}>
      <PageHeader icon={Plug} title="Kết nối" desc="Kênh của từng job quản lý ngay trong job. Ở đây chỉ còn việc cần xử lý, kênh chưa có chủ và tài khoản dùng chung.">
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 sm:w-fit" role="tablist" aria-label="Mục kết nối">
          {TOP.map(([k, label, Icon]) => (
            <button key={k} role="tab" aria-selected={top === k} onClick={() => go(k)} className={`flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2 text-[13px] font-semibold sm:flex-none sm:px-3 md:min-h-[38px] ${top === k ? "bg-white text-indigo-600 shadow-sm" : "text-slate-600 hover:text-slate-900"}`}><Icon size={15} className="hidden shrink-0 min-[420px]:block" />{label}</button>
          ))}
        </div>
        {top === "tong" && <ScrollRow active={tab} className="gap-1.5" fade="from-transparent via-transparent">
          {ADVANCED.map(([k, label]) => <button key={k} data-active={tab === k} onClick={() => go(k)} className={`min-h-[44px] md:min-h-[38px] shrink-0 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium ${tab === k ? "bg-indigo-50 font-semibold text-indigo-600" : "text-slate-600 ring-1 ring-slate-200 hover:ring-indigo-300"}`}>{label}</button>)}
        </ScrollRow>}
      </PageHeader>
      {tab === "thuong-hieu" ? <BrandConnections off={off} goTab={go} demo={demo} /> : tab === "tong" ? <>
        <StatusPanel off={off} />
        <details className="card group p-0"><summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-slate-700">Máy chạy và nhắc việc treo<span className="ml-auto text-xs font-medium text-indigo-600 group-open:hidden">Xem</span></summary><div className="space-y-3 border-t border-slate-100 p-3"><PrimaryHost /><NudgeSwitch /></div></details>
        <details className="card group p-0"><summary className="flex min-h-[48px] cursor-pointer list-none items-center gap-2 px-4 text-sm font-semibold text-slate-700">Bật, tắt lấy dữ liệu từng nguồn<span className="ml-auto text-xs font-medium text-indigo-600 group-open:hidden">Xem</span></summary><div className="border-t border-slate-100 p-3"><SourceSwitches off={off} onChange={setSource} ready={sourcesReady} /></div></details>
      </> : tab === "zalo" ? <ZaloTab /> : tab === "facebook" ? <FacebookTab /> : tab === "google" ? <GoogleTab /> : tab === "youtube" ? <YouTubeTab /> : tab === "khoa" ? <SecretsTab /> : tab === "quyen" ? <PermsTab /> : tab === "he-thong" ? <SystemsTab /> : tab === "app" ? <AppsTab /> : <PancakeTab />}
    </div>
  );
}

