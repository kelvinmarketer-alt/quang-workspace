import { useEffect, useMemo, useRef } from "react";
import { marked } from "marked";
import DOMPurify from "dompurify";
import { supabase } from "../lib/supabase.js";
import { at } from "../lib/base.js";

// Ảnh/file nhân viên đưa lên kho riêng: ![tên](office-file://<owner>/…) → đổi sang link ký tạm thời khi hiển thị.
const OF = "office-file://";
const esc = (s) => String(s || "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

marked.use({
  breaks: true,
  gfm: true,
  renderer: {
    image({ href, text }) {
      if (href?.startsWith(OF)) return `<img data-office-path="${esc(href.slice(OF.length))}" alt="${esc(text)}" class="office-img" />`;
      return false;
    },
    link({ href, tokens }) {
      if (href?.startsWith(OF) && /\.(mp3|wav|m4a|ogg)$/i.test(href)) return `<audio data-office-path="${esc(href.slice(OF.length))}" controls preload="none" class="office-audio"></audio>`;
      if (href?.startsWith(OF) && /\.(mp4|mov|webm|m4v)$/i.test(href)) return `<video data-office-path="${esc(href.slice(OF.length))}" controls playsinline preload="metadata" class="office-video"></video>`;
      // File trong kho → trang xem /xem (tab mới, hiển thị trực tiếp: HTML, Excel, Word, PDF…)
      if (href?.startsWith(OF)) return `<a href="${at("/xem")}?f=${encodeURIComponent(href.slice(OF.length))}" target="_blank" rel="noopener">📎 ${this.parser.parseInline(tokens)}</a>`;
      // Link ngoài (Google Drive/Sheet/Doc, web…) → luôn mở tab mới
      if (/^https?:\/\//i.test(href || "")) return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${this.parser.parseInline(tokens)}</a>`;
      return false;
    },
  },
});

export default function Md({ text, className = "" }) {
  const ref = useRef(null);
  const html = useMemo(() => DOMPurify.sanitize(marked.parse(text || ""), { ADD_ATTR: ["target", "controls", "playsinline", "preload"], ADD_TAGS: ["video", "audio"] }), [text]);

  // Bảng trên điện thoại: ô số / ô ngắn (không phải cột đầu) không bẻ dòng — tránh "9,54 / triệu", "Tháng / 10"; bảng rộng thì tự cuộn ngang
  useEffect(() => { ref.current?.querySelectorAll("td:not(:first-child), th:not(:first-child)").forEach((c) => { if (c.textContent.trim().length <= 14) c.classList.add("nw"); }); }, [html]);

  useEffect(() => {
    const els = [...(ref.current?.querySelectorAll("[data-office-path]") || [])];
    if (!els.length) return;
    let alive = true;
    supabase.storage.from("office-files").createSignedUrls(els.map((e) => e.dataset.officePath), 3600).then(({ data }) => {
      if (!alive) return;
      (data || []).forEach((d, i) => {
        const el = els[i];
        if (!d?.signedUrl || !el) return;
        if (el.tagName === "IMG") { el.src = d.signedUrl; el.onclick = () => window.open(d.signedUrl, "_blank"); }
        else el.src = d.signedUrl; // video / audio
      });
    });
    return () => { alive = false; };
  }, [html]);

  return <div ref={ref} className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}
