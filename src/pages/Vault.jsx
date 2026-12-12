import { useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, X, Trash2, Pencil, Copy, Check, Eye, EyeOff, Search,
  KeyRound, CreditCard, Landmark, Lock, ShieldAlert, ExternalLink,
  Sparkles, ImagePlus, Loader2, Settings as SettingsIcon, LockKeyhole, Unlock,
} from "lucide-react";
import { Card } from "../components/ui.jsx";
import { useData } from "../lib/store.jsx";
import { aiReadVault, imageToDataUrl } from "../lib/ai.js";
import { usePasteImages } from "../lib/paste.js";
import { ask, guardClose, markDirty } from "../components/ConfirmDialog.jsx";

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm";

// Định nghĩa 3 loại + các trường (key, nhãn, có ẩn/bí mật?)
const TYPES = {
  app: {
    label: "Ứng dụng", icon: KeyRound, tone: "indigo", emoji: "🔑",
    grad: "from-indigo-500 to-indigo-600",
    fields: [
      ["username", "Tài khoản / Email", false],
      ["password", "Mật khẩu", true],
      ["url", "Link đăng nhập", false],
      ["twofa", "Mã 2FA / Khôi phục", true],
    ],
  },
  card: {
    label: "Thẻ", icon: CreditCard, tone: "violet", emoji: "💳",
    grad: "from-indigo-500 to-indigo-600",
    fields: [
      ["holder", "Chủ thẻ", false],
      ["number", "Số thẻ", true],
      ["expiry", "Hết hạn (MM/YY)", false],
      ["cvv", "CVV", true],
      ["bank", "Ngân hàng phát hành", false],
    ],
  },
  bank: {
    label: "Thanh toán", icon: Landmark, tone: "emerald", emoji: "🏦",
    grad: "from-indigo-500 to-indigo-600",
    fields: [
      ["holder", "Chủ tài khoản", false],
      ["number", "Số tài khoản", false],
      ["bank", "Ngân hàng / Ví", false],
      ["branch", "Chi nhánh", false],
    ],
  },
};
const TYPE_KEYS = Object.keys(TYPES);

const maskVal = (v) => (v ? "•".repeat(Math.min(String(v).length, 12)) : "");
const tail = (v) => { const s = String(v || "").replace(/\s/g, ""); return s.length > 4 ? "•••• " + s.slice(-4) : s; };

// 12/12: thẻ / TK thanh toán đang gắn để trả tiền ở đâu (nền tảng + tài khoản/kênh) — đổi thẻ, khoá thẻ, hết hạn thì biết phải sửa những chỗ nào
export const USE_TYPES = ["card", "bank"];
export const PLACE_SUGGEST = ["Facebook Ads", "Google Ads", "TikTok Ads", "Zalo Ads", "Shopee", "Lazada", "TikTok Shop", "ChatGPT", "Claude", "Gemini", "Canva", "CapCut", "ElevenLabs", "Google Workspace", "Google One", "YouTube Premium", "Apple / iCloud", "Netflix", "Spotify", "Cloudflare", "Supabase", "GitHub", "Hosting / tên miền", "Grab", "Be", "Momo"];
export const usesOf = (item) => (Array.isArray(item?.uses) ? item.uses.filter((u) => (u?.place || "").trim()) : []);
export const usesText = (item) => usesOf(item).map((u) => (u.detail ? `${u.place} (${u.detail})` : u.place)).join(", ");

// Ghép văn bản để copy 1 mục — 01/11: KHÔNG kèm trường bí mật (mật khẩu, 2FA, số thẻ, CVV); copy từng trường ở phần mở rộng
// 03/12: phím Esc đóng popup — form đã gõ dở thì hỏi trước (giống bấm ra ngoài), không mất nội dung vì lỡ tay
export function useEscGuard(rootRef, onClose) {
  const cb = useRef(onClose); cb.current = onClose;
  const asking = useRef(false);
  useEffect(() => {
    const k = async (e) => {
      // đang có hộp hỏi xác nhận (ConfirmHost, lớp z-[100]) → Esc thuộc về hộp đó, không đóng form
      if (e.key !== "Escape" || asking.current || document.querySelector('div.z-\\[100\\][role="dialog"]')) return;
      const dirty = rootRef.current?.dataset?.dirty;
      if (!dirty) { cb.current?.(); return; }
      asking.current = true;
      const ok = await ask("Bỏ nội dung đang nhập?\nNhững gì bạn vừa nhập trong form này sẽ mất.", { ok: "Bỏ nội dung", danger: true });
      asking.current = false;
      if (ok) cb.current?.();
    };
    document.addEventListener("keydown", k);
    return () => document.removeEventListener("keydown", k);
  }, [rootRef]);
}

function itemToText(item) {
  const t = TYPES[item.type] || TYPES.app;
  const lines = [`${t.emoji} ${item.title || t.label}`];
  for (const [k, lbl, secret] of t.fields) if (item[k]) lines.push(`${lbl}: ${secret ? (k === "number" ? tail(item[k]) : "(ẩn)") : item[k]}`);
  if (usesOf(item).length) lines.push(`Đang dùng ở: ${usesText(item)}`);
  if (item.note) lines.push(`Ghi chú: ${item.note}`);
  return lines.join("\n");
}

// Ô nhập trường bí mật: ẩn như mật khẩu + nút 👁
function SecretInput({ secret, className, ...p }) {
  const [show, setShow] = useState(false);
  if (!secret) return <input {...p} className={className} />;
  return (
    <span className="relative block">
      <input {...p} type={show ? "text" : "password"} className={`${className} pr-9`} />
      <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Ẩn" : "Hiện"} className="absolute right-1 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 hover:text-slate-700">{show ? <EyeOff size={14} /> : <Eye size={14} />}</button>
    </span>
  );
}

// secret=true: 30 giây sau tự xoá khỏi bộ nhớ tạm (không để mật khẩu / CVV nằm mãi trong clipboard)
let clearT = null;
async function copy(text, secret = false) {
  if (secret) { clearTimeout(clearT); clearT = setTimeout(() => { navigator.clipboard?.writeText?.("").catch(() => {}); }, 30000); }
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch {}
  try {
    const ta = document.createElement("textarea");
    ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.focus(); ta.select();
    const ok = document.execCommand("copy"); document.body.removeChild(ta); return ok;
  } catch { return false; }
}

// 1 dòng trường trong phần mở rộng: nhãn + giá trị (ẩn nếu bí mật) + nút hiện + nút copy
function FieldRow({ label, value, secret }) {
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(false);
  const isUrl = /^https?:\/\//i.test(value || "");
  const doCopy = async () => { if (await copy(value, secret)) { setDone(true); setTimeout(() => setDone(false), 1200); } };
  return (
    <div className="flex items-center gap-2 border-t border-slate-50 py-2">
      <div className="w-24 shrink-0 text-[11px] font-semibold text-slate-400 sm:w-28">{label}</div>
      <div className="min-w-0 flex-1 truncate font-mono text-[13px] text-slate-700">
        {secret && !show ? maskVal(value) : (
          isUrl
            ? <a href={value} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-indigo-600 hover:underline">{value}<ExternalLink size={11} /></a>
            : value
        )}
      </div>
      {secret && (
        <button onClick={() => setShow((v) => !v)} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" title={show ? "Ẩn" : "Hiện"}>
          {show ? <EyeOff size={14} /> : <Eye size={14} />}
        </button>
      )}
      <button onClick={doCopy} className={`shrink-0 rounded-lg p-1.5 ${done ? "text-emerald-600" : "text-slate-400 hover:bg-slate-100"}`} title="Copy">
        {done ? <Check size={14} /> : <Copy size={14} />}
      </button>
    </div>
  );
}

function VaultCard({ item, canW, onEdit, onDelete }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const t = TYPES[item.type] || TYPES.app;
  const uses = usesOf(item);
  const sub =
    item.type === "app" ? (item.username || item.url || "")
    : item.type === "card" ? [item.bank, tail(item.number)].filter(Boolean).join(" · ")
    : [item.bank, item.number].filter(Boolean).join(" · ");
  const copyAll = async (e) => { e.stopPropagation(); if (await copy(itemToText(item))) { setCopied(true); setTimeout(() => setCopied(false), 1400); } };
  return (
    <Card className="!p-0 overflow-hidden">
      {/* 11/11: khung bấm mở là div (trong có nút Copy — nút lồng nút là HTML sai) */}
      <div role="button" tabIndex={0} aria-expanded={open} onClick={() => setOpen((v) => !v)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen((v) => !v); } }} className="flex w-full cursor-pointer items-center gap-3 p-3 text-left">
        <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${t.grad} text-white`}>
          <t.icon size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-extrabold text-slate-800">{item.title || t.label}</div>
          {sub && <div className="truncate text-[11px] text-slate-400">{sub}</div>}
          {USE_TYPES.includes(item.type) && (uses.length ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {uses.slice(0, 3).map((u, i) => <span key={i} className="rounded-md bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">{u.place}</span>)}
              {uses.length > 3 && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">+{uses.length - 3}</span>}
            </div>
          ) : <div className="mt-0.5 text-[10px] font-semibold text-amber-600">Chưa ghi đang dùng ở đâu</div>)}
        </div>
        <button onClick={copyAll} className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${copied ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600 hover:bg-indigo-100 hover:text-indigo-700"}`} title="Copy thông tin (không gồm mật khẩu, CVV, số thẻ đầy đủ) — copy từng trường ở phần mở rộng">
          <span className="inline-flex items-center gap-1">{copied ? <Check size={12} /> : <Copy size={12} />}{copied ? "Đã copy" : "Copy"}</span>
        </button>
      </div>
      {open && (
        <div className="border-t border-slate-100 bg-slate-50/50 px-3 pb-3">
          {t.fields.filter(([k]) => item[k]).map(([k, lbl, secret]) => (
            <FieldRow key={k} label={lbl} value={item[k]} secret={secret} />
          ))}
          {uses.length > 0 && (
            <div className="border-t border-slate-50 py-2">
              <div className="mb-1.5 text-[11px] font-semibold text-slate-400">Đang dùng để thanh toán ở {uses.length} nơi</div>
              <ul className="space-y-1">
                {uses.map((u, i) => (
                  <li key={i} className="flex items-baseline gap-2 text-[13px]"><span className="font-bold text-slate-700">{u.place}</span>{u.detail && <span className="min-w-0 truncate text-slate-500">{u.detail}</span>}</li>
                ))}
              </ul>
            </div>
          )}
          {item.note && <FieldRow label="Ghi chú" value={item.note} secret={false} />}
          <div className="mt-2 flex items-center gap-2">
            <button onClick={copyAll} className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 py-2 text-[12px] font-bold text-white hover:bg-slate-700">
              {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Đã copy" : "Copy tất cả để gửi"}
            </button>
            {canW && (
              <>
                <button aria-label="Sửa" title="Sửa" onClick={() => onEdit(item)} className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:text-indigo-600"><Pencil size={14} /></button>
                <button aria-label="Xoá" title="Xoá" onClick={async () => { if (await ask(`Xoá "${item.title || t.label}"?\nMọi trường của mục này (tài khoản, mật khẩu, số thẻ…) sẽ mất — không khôi phục được. Nên copy ra chỗ khác trước nếu còn cần.`, { ok: "Xoá mục", danger: true })) onDelete(item.id); }} className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:text-rose-600"><Trash2 size={14} /></button>
              </>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

// Thêm HÀNG LOẠT: nhiều dòng trong 1 lần, lưu 1 phát
function VaultBatchModal({ startType = "app", onClose, onSave }) {
  const blank = (type) => ({ _k: Math.random().toString(36).slice(2, 8), type, title: "", note: "" });
  const [rows, setRows] = useState([blank(startType)]);
  const setRow = (k, patch) => setRows((rs) => rs.map((r) => (r._k === k ? { ...r, ...patch } : r)));
  const addRow = () => setRows((rs) => [...rs, blank(rs[rs.length - 1]?.type || "app")]);
  const delRow = (k) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r._k !== k) : rs));
  const valid = rows.filter((r) => (r.title || "").trim());
  const save = () => { if (valid.length) { onSave(valid.map(({ _k, ...r }) => ({ ...r, title: r.title.trim() }))); onClose(); } };
  const root = useRef(null); useEscGuard(root, onClose);
  return (
    <div ref={root} className="fixed inset-0 z-[60] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label="Thêm hàng loạt" className="relative flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="text-lg font-extrabold">Thêm hàng loạt</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {rows.map((r, idx) => {
            const t = TYPES[r.type] || TYPES.app;
            return (
              <div key={r._k} className="rounded-xl border border-slate-200 p-3">
                <div className="mb-2 flex items-center gap-1.5">
                  {TYPE_KEYS.map((k) => {
                    const Ty = TYPES[k]; const on = r.type === k;
                    return (
                      <button key={k} onClick={() => setRow(r._k, { type: k })} className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold ${on ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}>
                        <Ty.icon size={12} /> {Ty.label}
                      </button>
                    );
                  })}
                  <span className="ml-auto text-[11px] font-bold text-slate-300">#{idx + 1}</span>
                  {rows.length > 1 && <button aria-label="Xoá" title="Xoá" onClick={() => delRow(r._k)} className="rounded-lg p-1 text-slate-300 hover:text-rose-600"><Trash2 size={14} /></button>}
                </div>
                <input value={r.title} onChange={(e) => setRow(r._k, { title: e.target.value })} className={`${inputCls} mb-2 font-semibold`} placeholder={r.type === "app" ? "Tên gọi * (Facebook, Gmail…)" : r.type === "card" ? "Tên gọi * (Visa Techcombank…)" : "Tên gọi * (Vietcombank, Momo…)"} />
                <div className="grid grid-cols-2 gap-2">
                  {t.fields.map(([k, lbl, secret]) => (
                    <SecretInput key={k} secret={secret} value={r[k] || ""} onChange={(e) => setRow(r._k, { [k]: e.target.value })} className={inputCls} placeholder={lbl} autoComplete="off" />
                  ))}
                </div>
                <input value={r.note || ""} onChange={(e) => setRow(r._k, { note: e.target.value })} className={`${inputCls} mt-2`} placeholder="Ghi chú (tuỳ chọn)" />
              </div>
            );
          })}
          <button onClick={addRow} className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-slate-200 py-2.5 text-sm font-bold text-slate-500 hover:border-indigo-300 hover:text-indigo-600"><Plus size={15} /> Thêm dòng</button>
        </div>
        <div className="border-t border-slate-100 p-4">
          <button onClick={save} disabled={!valid.length} className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-lg disabled:opacity-40">Lưu tất cả ({valid.length})</button>
        </div>
      </div>
    </div>
  );
}

// Modal AI: đọc ẢNH (danh sách tài khoản/thẻ) → tự bóc + điền + thêm hàng loạt
function VaultAiModal({ onClose, onAdd }) {
  const { settings } = useData();
  const hasKey = settings.aiReady ?? !!(settings.openaiKey || "").trim();
  const fileRef = useRef(null);
  const [img, setImg] = useState(null);
  const [note, setNote] = useState("");
  const [drag, setDrag] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [items, setItems] = useState(null);
  const handleFiles = async (files) => { const f = files && files[0]; if (!f || !f.type?.startsWith("image/")) return; try { setImg(await imageToDataUrl(f, 1600, 0.85)); setErr(""); } catch { setErr("Không đọc được ảnh."); } };
  const pick = async (e) => { await handleFiles(e.target.files); e.target.value = ""; };
  usePasteImages(handleFiles);
  const analyze = async () => {
    // 01/11: ảnh có thể chứa số thẻ / mật khẩu → báo rõ trước khi gửi cho AI bên ngoài
    if (img && !(await ask("Gửi ảnh cho AI (OpenAI) đọc?\nẢnh có số thẻ, CVV hay mật khẩu sẽ đi qua máy chủ OpenAI. Nên che CVV / mật khẩu trước, hoặc nhập tay.", { ok: "Vẫn gửi" }))) return;
    setErr(""); setItems(null); setLoading(true);
    try {
      const r = await aiReadVault({ imageDataUrl: img, text: note, apiKey: settings.openaiKey, model: "gpt-4o" });
      if (!r.items?.length) setErr("AI không đọc được tài khoản nào. Thử ảnh rõ hơn hoặc đổi model gpt-4o.");
      setItems(r.items || []);
    } catch (e) { setErr(e.message || "Lỗi không xác định"); }
    setLoading(false);
  };
  const setItem = (i, patch) => setItems((it) => it.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const removeItem = (i) => setItems((it) => it.filter((_, j) => j !== i));
  const add = () => { if (items && items.length) { onAdd(items); onClose(); } };
  const root = useRef(null); useEscGuard(root, onClose);
  return (
    <div ref={root} className="fixed inset-0 z-[60] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/50 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label="Thêm bằng AI (đọc ảnh)" className="relative flex max-h-[92vh] w-full max-w-lg flex-col rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-100 p-4">
          <h3 className="flex items-center gap-2 text-lg font-extrabold"><Sparkles size={18} className="text-indigo-500" /> Thêm bằng AI (đọc ảnh)</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {!hasKey && <div className="flex items-center gap-2 rounded-xl bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-700"><SettingsIcon size={15} className="shrink-0" /> Chưa có API key OpenAI — vào <b>Cài đặt</b> để nhập trước.</div>}
          <button
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => { e.preventDefault(); setDrag(false); handleFiles(e.dataTransfer.files); }}
            className={`flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed py-6 text-sm font-bold ${drag ? "border-indigo-400 bg-indigo-50" : "border-slate-200 text-slate-500 hover:border-indigo-300 hover:bg-indigo-50/40"}`}>
            <span className="flex items-center gap-2"><ImagePlus size={18} /> {img ? "Đổi ảnh khác" : "Chọn ảnh (bảng tài khoản / mật khẩu / thẻ)"}</span>
            <span className="text-[11px] font-medium text-slate-400">hoặc <b>dán ảnh (Ctrl/Cmd+V)</b> · kéo-thả ảnh vào đây</span>
          </button>
          <input ref={fileRef} type="file" accept="image/*" onChange={pick} className="hidden" />
          {img && (
            <div className="relative inline-block">
              <img src={img} alt="preview" className="max-h-44 rounded-xl border border-slate-200" />
              <button aria-label="Đóng" title="Đóng" onClick={() => setImg(null)} className="absolute -right-2 -top-2 grid h-6 w-6 place-items-center rounded-full bg-rose-500 text-white"><X size={14} /></button>
            </div>
          )}
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm" placeholder="Ghi chú cho AI (tuỳ chọn)…" />
          <button onClick={analyze} disabled={loading || !hasKey || !img} className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white shadow-lg disabled:opacity-40">
            {loading ? <><Loader2 size={16} className="animate-spin" /> Đang đọc ảnh…</> : <><Sparkles size={16} /> Đọc ảnh bằng AI</>}
          </button>
          <div className="text-center text-[11px] text-slate-400">Tự dùng AI mạnh (gpt-4o) để đọc chuẩn — vẫn nên <b>kiểm tra lại mật khẩu/số thẻ</b> trước khi lưu.</div>
          {err && <div className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-600">{err}</div>}
          {items && items.length > 0 && (
            <div className="rounded-xl border border-slate-100 p-2">
              <div className="mb-1 px-1 text-[11px] font-bold uppercase text-slate-400">AI bóc được ({items.length}) — sửa/bỏ trước khi thêm</div>
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {items.map((r, i) => { const t = TYPES[r.type] || TYPES.app; const cell = "w-full rounded-lg border border-slate-200 px-2 py-1 text-[13px] outline-none focus:border-indigo-400"; return (
                  <div key={i} className="space-y-1.5 rounded-lg border border-slate-100 bg-slate-50/50 p-2">
                    <div className="flex items-center gap-1.5">
                      {TYPE_KEYS.map((k) => { const Ty = TYPES[k]; const on = r.type === k; return (
                        <button key={k} onClick={() => setItem(i, { type: k })} className={`flex items-center gap-1 rounded-lg px-1.5 py-1 text-[11px] font-bold ${on ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-500"}`}><Ty.icon size={12} /> {Ty.label}</button>
                      ); })}
                      <button aria-label="Xoá" title="Xoá" onClick={() => removeItem(i)} className="ml-auto shrink-0 rounded-lg p-1 text-slate-300 hover:text-rose-600"><Trash2 size={15} /></button>
                    </div>
                    <input value={r.title || ""} onChange={(e) => setItem(i, { title: e.target.value })} placeholder="Tên gọi" className={`${cell} font-semibold`} />
                    <div className="grid grid-cols-2 gap-1.5">
                      {t.fields.map(([k, lbl, secret]) => (
                        <SecretInput key={k} secret={secret} value={r[k] || ""} onChange={(e) => setItem(i, { [k]: e.target.value })} placeholder={lbl} className={cell} autoComplete="off" />
                      ))}
                    </div>
                    <input value={r.note || ""} onChange={(e) => setItem(i, { note: e.target.value })} placeholder="Ghi chú" className={cell} />
                  </div>
                ); })}
              </div>
            </div>
          )}
        </div>
        <div className="border-t border-slate-100 p-4">
          <button onClick={add} disabled={!items || !items.length} className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-white hover:bg-emerald-600 disabled:opacity-40"><Check size={16} /> Thêm {items?.length || 0} vào app</button>
        </div>
      </div>
    </div>
  );
}

// Danh sách "Đang dùng ở": mỗi dòng = nền tảng (gợi ý sẵn, gõ tự do được) + tài khoản / kênh cụ thể
function UsesEditor({ value, onChange }) {
  const rows = Array.isArray(value) ? value : [];
  const upd = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="mb-3 text-sm">
      <span className="mb-1 block font-semibold text-slate-600">Đang dùng để thanh toán ở</span>
      <span className="mb-2 block text-[11px] text-slate-400">VD: Facebook Ads — TKQC VĐG 1. Đổi hoặc khoá thẻ thì biết phải sửa những chỗ nào.</span>
      <datalist id="vault-place-list">{PLACE_SUGGEST.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input id={`vault-use-place-${i}`} list="vault-place-list" value={r.place || ""} onChange={(e) => upd(i, { place: e.target.value })} placeholder="Nền tảng" className={`${inputCls} min-w-0 flex-1`} />
            <input id={`vault-use-detail-${i}`} value={r.detail || ""} onChange={(e) => upd(i, { detail: e.target.value })} placeholder="Tài khoản / kênh" className={`${inputCls} min-w-0 flex-1`} />
            <button type="button" aria-label="Bỏ dòng này" title="Bỏ dòng này" onClick={() => onChange(rows.filter((_, j) => j !== i))} className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><X size={15} /></button>
          </div>
        ))}
      </div>
      <button type="button" onClick={() => onChange([...rows, { place: "", detail: "" }])} className="mt-2 inline-flex items-center gap-1 rounded-lg border border-dashed border-indigo-300 px-2.5 py-1.5 text-[12px] font-bold text-indigo-600 hover:bg-indigo-50"><Plus size={13} /> Thêm nơi đang dùng</button>
    </div>
  );
}

function VaultModal({ initial, onClose, onSave }) {
  const [f, setF] = useState({ type: "app", title: "", note: "", ...initial });
  const t = TYPES[f.type] || TYPES.app;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    if (!(f.title || "").trim()) return;
    const uses = (f.uses || []).map((u) => ({ place: (u.place || "").trim(), detail: (u.detail || "").trim() })).filter((u) => u.place);
    onSave({ ...f, title: f.title.trim(), uses }); onClose();
  };
  const root = useRef(null); useEscGuard(root, onClose);
  return (
    <div ref={root} className="fixed inset-0 z-[60] grid place-items-center p-4" onInputCapture={markDirty}>
      <div className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={guardClose(onClose)} />
      <div role="dialog" aria-modal="true" aria-label={initial?.id ? "Sửa mục" : "Thêm mục"} className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-extrabold">{initial?.id ? "Sửa mục" : "Thêm mục"}</h3>
          <button aria-label="Đóng" title="Đóng" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"><X size={18} /></button>
        </div>
        {/* Chọn loại */}
        <div className="mb-4 grid grid-cols-3 gap-2">
          {TYPE_KEYS.map((k) => {
            const Ty = TYPES[k]; const on = f.type === k;
            return (
              <button key={k} onClick={() => setF({ ...f, type: k })} className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-[12px] font-bold ${on ? "border-indigo-500 bg-indigo-50 text-indigo-700" : "border-slate-200 text-slate-500"}`}>
                <Ty.icon size={16} /> {Ty.label}
              </button>
            );
          })}
        </div>
        <label className="mb-3 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Tên gọi *</span><input value={f.title} onChange={set("title")} autoFocus className={inputCls} placeholder={f.type === "app" ? "Facebook, Gmail…" : f.type === "card" ? "Visa Techcombank…" : "Vietcombank, Momo…"} /></label>
        {t.fields.map(([k, lbl, secret]) => (
          <label key={k} className="mb-3 block text-sm">
            <span className="mb-1 block font-semibold text-slate-600">{lbl}</span>
            <SecretInput secret={secret} value={f[k] || ""} onChange={set(k)} className={inputCls} autoComplete={secret ? "new-password" : "off"} />
          </label>
        ))}
        {USE_TYPES.includes(f.type) && <UsesEditor value={f.uses} onChange={(uses) => setF({ ...f, uses })} />}
        <label className="mb-4 block text-sm"><span className="mb-1 block font-semibold text-slate-600">Ghi chú</span><textarea value={f.note || ""} onChange={set("note")} rows={2} className={inputCls} /></label>
        <button onClick={save} className={`w-full rounded-xl bg-gradient-to-r ${t.grad} py-2.5 text-sm font-bold text-white shadow-lg`}>Lưu</button>
      </div>
    </div>
  );
}

/* ---- TỰ KHOÁ khi không dùng (11/11) ----
   Không chạm / gõ / cuộn trên trang N phút (mặc định 5), hoặc ẩn tab quá N phút → khoá lại.
   Có PIN → khoá thật (phải nhập lại PIN). Chưa có khoá PIN (chế độ máy, không lên mây) → ẩn mọi giá trị đang hiện + làm mờ danh sách tới khi bấm "Mở khoá". */
const IDLE_KEY = "qws_vault_idle_min";
const IDLE_OPTIONS = [1, 3, 5, 10, 15, 30];
const loadIdle = () => { try { const n = Number(localStorage.getItem(IDLE_KEY)); return IDLE_OPTIONS.includes(n) ? n : 5; } catch { return 5; } };
function useIdleLock(enabled, minutes, onLock) {
  const last = useRef(Date.now());
  const hiddenAt = useRef(0);
  const cb = useRef(onLock);
  cb.current = onLock;
  useEffect(() => {
    if (!enabled) return undefined;
    last.current = Date.now();
    const limit = minutes * 60000;
    const bump = () => { last.current = Date.now(); };
    const check = () => { if (Date.now() - last.current >= limit) cb.current(); };
    const onVis = () => {
      if (document.visibilityState === "hidden") { hiddenAt.current = Date.now(); return; }
      if (hiddenAt.current && Date.now() - hiddenAt.current >= limit) { hiddenAt.current = 0; cb.current(); return; }
      hiddenAt.current = 0; check();
    };
    const evs = ["pointerdown", "keydown", "wheel", "touchstart", "scroll", "input"];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true, capture: true }));
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(check, 10000);
    return () => { evs.forEach((e) => window.removeEventListener(e, bump, { capture: true })); document.removeEventListener("visibilitychange", onVis); clearInterval(t); };
  }, [enabled, minutes]);
}

function IdleSelect({ value, onChange }) {
  return (
    <label className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-500">
      <LockKeyhole size={13} className="shrink-0 text-slate-400" /> Tự khoá sau
      <select aria-label="Tự khoá sau" value={value} onChange={(e) => onChange(Number(e.target.value))} className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[12px] font-bold text-slate-700">
        {IDLE_OPTIONS.map((n) => <option key={n} value={n}>{n} phút</option>)}
      </select>
      không dùng
    </label>
  );
}

/* ---- KHOÁ PIN: màn mở khoá + thanh quản lý PIN ---- */
// 02/12: nhập sai nhiều lần → chờ tăng dần (3 lần sai: 30 giây, rồi gấp đôi mỗi lần, tối đa 15 phút) — chống dò PIN
const FAIL_KEY = "qws_pin_fail";
const readFail = () => { try { const v = JSON.parse(localStorage.getItem(FAIL_KEY) || "null"); return v && typeof v.n === "number" ? v : { n: 0, until: 0 }; } catch { return { n: 0, until: 0 }; } };
const writeFail = (v) => { try { if (v) localStorage.setItem(FAIL_KEY, JSON.stringify(v)); else localStorage.removeItem(FAIL_KEY); } catch { /* chế độ riêng tư */ } };
export const pinWaitMs = (n) => (n < 3 ? 0 : Math.min(15 * 60_000, 30_000 * 2 ** (n - 3)));
function PinUnlock({ onUnlock }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const fail = readFail();
  const wait = Math.max(0, fail.until - now);
  useEffect(() => { if (!wait) return undefined; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [wait > 0]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = async (e) => {
    e?.preventDefault();
    if (!pin || readFail().until > Date.now()) return;
    setBusy(true); setErr("");
    const ok = await onUnlock(pin);
    setBusy(false);
    if (ok) { writeFail(null); return; }
    const n = readFail().n + 1;
    writeFail({ n, until: Date.now() + pinWaitMs(n) });
    setNow(Date.now());
    setErr(n >= 3 ? `Sai mã PIN (${n} lần) — chờ một lúc rồi thử lại` : "Sai mã PIN"); setPin("");
  };
  return (
    <Card>
      <form onSubmit={go} className="mx-auto max-w-xs py-10 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-indigo-600 text-white"><LockKeyhole size={26} /></div>
        <div className="mt-3 text-base font-extrabold text-slate-800">Kho Tài khoản & Thẻ đang khoá</div>
        <div className="mt-1 text-xs text-slate-400">Nhập mã PIN để mở. Tự khoá lại khi không dùng hoặc rời app quá {loadIdle()} phút.</div>
        <input id="vault-pin" autoFocus type="password" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="Mã PIN" className="mt-4 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-center text-lg tracking-[0.4em]" />
        {err && <div className="mt-2 text-sm font-bold text-rose-600">{err}</div>}
        {wait > 0 && <div className="mt-1 text-xs font-bold text-amber-600">Thử lại sau {Math.ceil(wait / 1000)} giây</div>}
        <button disabled={busy || !pin || wait > 0} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white disabled:opacity-40">{busy ? <Loader2 size={15} className="animate-spin" /> : <Unlock size={15} />} Mở khoá</button>
      </form>
    </Card>
  );
}

function PinBar({ hasPin, setVaultPin, lockVault }) {
  const [mode, setMode] = useState(hasPin ? null : "set"); // "set" | null — chưa có PIN thì mở sẵn ô đặt PIN
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [msg, setMsg] = useState("");
  const save = async () => {
    if (p1.length < 6) { setMsg("PIN tối thiểu 6 ký tự (dùng được cả chữ và số)"); return; } // 02/12: trước 4 số — dễ dò
    if (p1 !== p2) { setMsg("2 lần nhập không khớp"); return; }
    const ok = await setVaultPin(p1);
    setMsg(ok ? "✓ Đã khoá bằng PIN" : "Không đặt được PIN");
    if (ok) { setMode(null); setP1(""); setP2(""); }
  };
  return (
    <div className={`rounded-2xl border p-3 text-[12px] ${hasPin ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <LockKeyhole size={16} className="shrink-0" />
        <span className="flex-1 font-semibold">{hasPin ? "Đã mã hoá bằng PIN — kể cả máy chủ cũng không đọc được." : "BẮT BUỘC đặt PIN trước khi dùng kho (01/11): số thẻ, CVV, mật khẩu sẽ được mã hoá ngay trên máy, máy chủ và bản sao lưu không đọc được."}</span>
        {hasPin ? (<>
          <button onClick={lockVault} className="rounded-lg bg-white px-2.5 py-1 font-bold text-slate-600 shadow-sm hover:text-indigo-600">Khoá ngay</button>
          <button onClick={() => setMode(mode ? null : "set")} className="rounded-lg bg-white px-2.5 py-1 font-bold text-slate-600 shadow-sm hover:text-indigo-600">Đổi PIN</button>
          {/* 01/11: PIN bắt buộc — không còn nút bỏ khoá */}
        </>) : (
          <button onClick={() => setMode(mode ? null : "set")} className="rounded-lg bg-indigo-600 px-3 py-1 font-bold text-white hover:bg-indigo-700">Đặt PIN</button>
        )}
      </div>
      {mode === "set" && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input id="vault-pin-new" type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} placeholder="PIN mới (≥ 6 ký tự)" className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700" />
          <input id="vault-pin-new2" type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} placeholder="Nhập lại" className="w-36 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700" />
          <button onClick={save} className="rounded-lg bg-slate-800 px-3 py-1.5 text-sm font-bold text-white">Lưu PIN</button>
          <span className="w-full text-[11px] font-semibold text-rose-600">⚠️ Quên PIN = KHÔNG khôi phục được kho này. Hãy ghi nhớ kỹ.</span>
        </div>
      )}
      {msg && <div className="mt-1 font-bold">{msg}</div>}
    </div>
  );
}

export default function Vault() {
  const { vault = [], addVaultItem, addVaultItems, updateVaultItem, deleteVaultItem, isOwner, ownerId, vaultLocked, vaultHasPin, vaultPrivate, unlockVault, setVaultPin, lockVault, resources = [], updateResource, addResource, customerList = [], setToast } = useData();
  // 11/11 sếp chốt: tài khoản của dự án/khách để ở Tài nguyên từng dự án, KHÔNG để ở Tài khoản & Thẻ (chỉ đồ cá nhân).
  // Bỏ nút "Chuyển về đây"; các mục đã chuyển trước đó (ghi chú "Chuyển từ Tài nguyên") tự trả mật khẩu về đúng tài nguyên rồi xoá khỏi đây.
  const movedBack = useRef(false);
  useEffect(() => {
    if (movedBack.current || !isOwner || vaultLocked || (vaultPrivate && !vaultHasPin) || !updateResource || !addResource) return;
    const moved = vault.filter((v) => /Chuyển từ Tài nguyên/.test(v.note || ""));
    if (!moved.length) return;
    movedBack.current = true;
    const res = [...resources];
    const norm = (s) => (s || "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
    for (const v of moved) {
      const note = (v.note || "").replace(/\s*·?\s*Chuyển từ Tài nguyên/, "").trim();
      const cust = customerList.find((c) => c.name && (v.title || "").endsWith(" · " + c.name));
      const title = cust ? v.title.slice(0, -(" · " + cust.name).length) : v.title;
      const cands = res.filter((r) => !(r.password || "").trim() && norm(r.username) === norm(v.username) && (!cust || !r.customerId || r.customerId === cust.id));
      const hit = cands.find((r) => (r.title || "") === title && norm(r.url) === norm(v.url)) || cands.find((r) => (r.title || "") === title) || (cands.length === 1 ? cands[0] : null);
      if (hit) { updateResource(hit.id, { password: v.password || "" }); hit.password = v.password || "x"; }
      else addResource({ title, url: v.url || "", username: v.username || "", password: v.password || "", customerId: cust?.id || "", note });
      deleteVaultItem(v.id);
    }
    setTimeout(() => setToast?.({ text: `Đã trả ${moved.length} tài khoản dự án về Tài nguyên`, at: Date.now() }), 80);
  }, [isOwner, vaultLocked, vaultPrivate, vaultHasPin, vault, resources, customerList]); // eslint-disable-line react-hooks/exhaustive-deps
  const canW = isOwner || !ownerId; // ghi = chủ (store đã chặn owner-only)
  const [tab, setTab] = useState("all");
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null); // sửa 1 mục
  const [batch, setBatch] = useState(false); // thêm hàng loạt
  const [aiOpen, setAiOpen] = useState(false); // thêm bằng AI đọc ảnh
  // 11/11: tự khoá khi không dùng
  const [idleMin, setIdleMin0] = useState(loadIdle);
  const setIdleMin = (n) => { setIdleMin0(n); try { localStorage.setItem(IDLE_KEY, String(n)); } catch { /* chế độ riêng tư */ } };
  const [softLocked, setSoftLocked] = useState(false); // chưa có PIN → khoá mềm: ẩn giá trị + làm mờ
  const [lockEpoch, setLockEpoch] = useState(0); // đổi → dựng lại thẻ → mọi ô 👁 đang mở về ẩn
  const pinLock = !!vaultPrivate && !!vaultHasPin;
  const blocked = !!ownerId && !isOwner;
  const doLock = () => {
    setModal(null); setBatch(false); setAiOpen(false); setLockEpoch((e) => e + 1);
    if (pinLock) lockVault(); else setSoftLocked(true);
  };
  useIdleLock(!blocked && !vaultLocked && !softLocked && vault.length > 0, idleMin, doLock);

  const counts = useMemo(() => {
    const c = { all: vault.length, app: 0, card: 0, bank: 0 };
    for (const v of vault) c[v.type] = (c[v.type] || 0) + 1;
    return c;
  }, [vault]);

  const list = useMemo(() => {
    const lq = q.trim().toLowerCase();
    // Tìm theo tên / tài khoản / ngân hàng / ghi chú — không dò trong mật khẩu, CVV, số thẻ (01/11)
    const text = (v) => [v.title, v.username, v.url, v.holder, v.bank, v.branch, v.note, v.type === "bank" ? v.number : "", usesText(v)].join(" ").toLowerCase();
    return vault.filter((v) => (tab === "all" || v.type === tab) && (!lq || text(v).includes(lq)));
  }, [vault, tab, q]);

  // Chưa resolve chủ → chờ; đã resolve mà KHÔNG phải chủ → khoá (bảo mật)
  if (ownerId && !isOwner) {
    return (
      <Card>
        <div className="py-12 text-center">
          <Lock size={28} className="mx-auto text-slate-300" />
          <div className="mt-2 text-sm font-bold text-slate-600">Chỉ chủ workspace mới xem được kho tài khoản</div>
          <div className="mt-1 text-xs text-slate-400">Đây là dữ liệu nhạy cảm (mật khẩu, thẻ, tài khoản).</div>
        </div>
      </Card>
    );
  }

  if (vaultLocked) return <PinUnlock onUnlock={unlockVault} />;

  const TABS = [["all", "Tất cả"], ["app", "Ứng dụng"], ["card", "Thẻ"], ["bank", "Thanh toán"]];

  return (
    <div className="bento space-y-4 p-3 sm:p-5">
      {/* Cảnh báo bảo mật */}
      <div className="flex items-start gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-[12px] text-amber-700">
        <ShieldAlert size={16} className="mt-0.5 shrink-0 text-amber-500" />
        <span>Dữ liệu nhạy cảm — <b>chỉ tài khoản của bạn</b> thấy được. Bấm 👁 để hiện mục ẩn, <b>Copy</b> để gửi cho người khác. Tránh chia sẻ quyền chủ cho người lạ.</span>
      </div>

      {vaultPrivate && <PinBar hasPin={vaultHasPin} setVaultPin={setVaultPin} lockVault={lockVault} />}
      {/* 01/11: chưa đặt PIN → khoá cả kho (không xem / thêm được) cho tới khi đặt xong */}
      {vaultPrivate && !vaultHasPin ? <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500">Đặt PIN ở trên để mở kho. Các mục đang có sẽ được mã hoá ngay khi lưu PIN.</div> : <>

      {/* Nút THÊM đặt trên đầu (giống các mục khác) */}
      {canW && (
        <div className="flex gap-2">
          <button onClick={() => setModal({ type: tab === "all" ? "app" : tab })} className="flex flex-[1.3] items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white">
            <Plus size={15} /> Thêm
          </button>
          <button onClick={() => setBatch(true)} className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-200 bg-white py-2.5 text-sm font-bold text-slate-600 hover:bg-slate-50">
            <Plus size={15} /> Hàng loạt
          </button>
          <button onClick={() => setAiOpen(true)} className="flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 text-sm font-bold text-indigo-600 hover:bg-indigo-100">
            <Sparkles size={15} /> AI<span className="hidden sm:inline"> đọc ảnh</span>
          </button>
        </div>
      )}

      {/* Tabs loại */}
      <div className="grid grid-cols-4 gap-1.5">
        {TABS.map(([k, lbl]) => (
          <button key={k} onClick={() => setTab(k)} className={`rounded-xl py-2 text-[12px] font-bold transition ${tab === k ? "bg-indigo-600 text-white shadow" : "bg-white text-slate-500 hover:text-slate-800"}`}>
            {lbl}<span className="ml-1 opacity-70">{counts[k] || 0}</span>
          </button>
        ))}
      </div>

      {/* Tìm kiếm */}
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <Search size={16} className="text-slate-400" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm theo tên, tài khoản, ngân hàng, nơi dùng thẻ (Facebook Ads…)" className="w-full text-sm text-slate-700 outline-none placeholder:text-slate-400" />
        {q && <button aria-label="Đóng" title="Đóng" onClick={() => setQ("")} className="text-slate-400 hover:text-slate-600"><X size={15} /></button>}
      </div>

      <div className="flex flex-wrap items-center gap-2 px-1">
        <IdleSelect value={idleMin} onChange={setIdleMin} />
        {!pinLock && !softLocked && vault.length > 0 && <button type="button" onClick={doLock} className="ml-auto rounded-lg bg-white px-2.5 py-1 text-[12px] font-bold text-slate-600 shadow-sm hover:text-indigo-600">Ẩn hết ngay</button>}
      </div>

      {/* Danh sách */}
      {list.length === 0 ? (
        <Card>
          <div className="py-12 text-center">
            <KeyRound size={28} className="mx-auto text-slate-300" />
            <div className="mt-2 text-sm font-bold text-slate-600">{vault.length === 0 ? "Chưa có mục nào" : "Không tìm thấy"}</div>
            <div className="mt-1 text-xs text-slate-400">{vault.length === 0 ? "Lưu tài khoản app, thẻ, tài khoản ngân hàng để copy & gửi nhanh." : `Không có mục nào khớp${q ? ` “${q}”` : ""}${tab !== "all" ? " trong loại đang chọn" : ""}.`}</div>
            {vault.length > 0 && (q || tab !== "all") && <button type="button" onClick={() => { setQ(""); setTab("all"); }} className="mt-3 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50">Xoá bộ lọc, xem tất cả</button>}
            {vault.length === 0 && canW && <button type="button" onClick={() => setModal({ type: tab === "all" ? "app" : tab })} className="mt-3 rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700">Thêm mục đầu tiên</button>}
          </div>
        </Card>
      ) : (
        <div className="space-y-2">
          {softLocked ? (
            <div className="relative min-h-[220px]">
              <div aria-hidden="true" className="pointer-events-none select-none space-y-2 blur-sm">
                {list.slice(0, 4).map((item) => <VaultCard key={item.id} item={{ id: item.id, type: item.type, title: item.title }} canW={false} onEdit={() => {}} onDelete={() => {}} />)}
              </div>
              <div className="absolute inset-0 grid place-items-center p-3">
                <div className="w-full max-w-xs rounded-2xl bg-white p-4 text-center shadow-xl ring-1 ring-slate-100">
                  <LockKeyhole size={22} className="mx-auto text-indigo-500" />
                  <div className="mt-1.5 text-sm font-extrabold text-slate-800">Đã tự khoá do không dùng</div>
                  <div className="mt-0.5 text-[11.5px] text-slate-400">Các giá trị đang hiện đã được ẩn lại.</div>
                  <button type="button" onClick={() => setSoftLocked(false)} className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2.5 text-sm font-bold text-white"><Unlock size={15} /> Mở khoá</button>
                </div>
              </div>
            </div>
          ) : list.map((item) => (
            <VaultCard key={item.id + ":" + lockEpoch} item={item} canW={canW} onEdit={setModal} onDelete={deleteVaultItem} />
          ))}
        </div>
      )}
      </>}

      {modal && <VaultModal initial={modal} onClose={() => setModal(null)} onSave={(data) => (modal.id ? updateVaultItem(modal.id, data) : addVaultItem(data))} />}
      {batch && <VaultBatchModal startType={tab === "all" ? "app" : tab} onClose={() => setBatch(false)} onSave={addVaultItems} />}
      {aiOpen && <VaultAiModal onClose={() => setAiOpen(false)} onAdd={addVaultItems} />}
    </div>
  );
}
