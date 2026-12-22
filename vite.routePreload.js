// 22/12/2026 (tốc độ mở lần đầu): trước đây mã của trang đang mở chỉ được xin SAU KHI mã chung tải + chạy xong (đo 4G chậm: xin ở giây 2,4 · xong giây 3,9).
// Nay index.html ghi sẵn danh sách → trình duyệt xin song song ngay từ đầu, ưu tiên thấp để mã chung vẫn về trước.
import { PATH_PAGE, PAGE_FILES, PATH_EXTRA } from "./src/lib/routePaths.js";

const closure = (byName, start, seen = new Set()) => {
  const c = byName[start];
  if (!c || seen.has(start)) return seen;
  seen.add(start);
  c.imports.forEach((i) => closure(byName, i, seen));
  return seen;
};

// bundle (rollup) → { files: [đường dẫn], routes: { đoạn đầu URL: [số thứ tự file] } }
export function preloadMap(bundle) {
  const chunks = Object.values(bundle).filter((c) => c.type === "chunk");
  const byName = Object.fromEntries(chunks.map((c) => [c.fileName, c]));
  const entry = chunks.find((c) => c.isEntry);
  const first = entry ? closure(byName, entry.fileName) : new Set(); // đã có sẵn trong index.html
  const find = (src) => chunks.find((c) => (c.moduleIds || []).some((id) => id.replace(/\\/g, "/").endsWith(`/src/${src}`)));
  const files = [];
  const routes = {};
  for (const [seg, page] of Object.entries(PATH_PAGE)) {
    const need = new Set();
    for (const src of [...PAGE_FILES[page], ...(PATH_EXTRA[seg] || [])]) {
      const c = find(src);
      if (!c) throw new Error(`routePreload: không thấy chunk của src/${src}`);
      closure(byName, c.fileName, need);
    }
    routes[seg] = [...need].filter((f) => !first.has(f)).map((f) => {
      const i = files.indexOf("/" + f);
      return i >= 0 ? i : files.push("/" + f) - 1;
    });
  }
  return { files, routes };
}

// Chỉ tải sẵn khi máy đã đăng nhập (chưa đăng nhập thì chỉ cần trang đăng nhập); link chia sẻ /xem/ không có trong bảng
export const preloadScript = ({ files, routes }) =>
  `(function(){try{if(!Object.keys(localStorage).some(function(k){return/^sb-.+-auth-token/.test(k)}))return;var F=${JSON.stringify(files)},R=${JSON.stringify(routes)},s=location.pathname.split("/")[1]||"";if(!Object.prototype.hasOwnProperty.call(R,s))return;R[s].forEach(function(i){var l=document.createElement("link");l.rel="modulepreload";l.crossOrigin="";l.setAttribute("fetchpriority","low");l.href=F[i];document.head.appendChild(l)})}catch(_){}})()`;

// 22/12: file CSS chính đứng CUỐI body (sau vòng chờ viết sẵn) → chữ "Đang mở…" hiện ngay khi HTML về, không đợi CSS tải xong.
// Mã app (type=module) vẫn chạy sau khi CSS đã về nên không có cảnh giao diện trơn.
export function cssAfterShell(html) {
  const links = [];
  const rest = html.replace(/[ \t]*<link rel="stylesheet"[^>]*href="\/assets\/[^"]+\.css"[^>]*>\n?/g, (m) => { links.push(m.trim()); return ""; });
  return links.length ? rest.replace("</body>", () => `  ${links.join("\n    ")}\n  </body>`) : html;
}

export default function routePreload() {
  return {
    name: "qws-route-preload",
    apply: "build",
    // 22/12: danh sách file của bản đang chạy — app mở lâu đọc để tải sẵn bản mới (src/lib/preloadNew.js)
    generateBundle(_, bundle) {
      this.emitFile({ type: "asset", fileName: "asset-list.json", source: JSON.stringify(Object.keys(bundle).filter((f) => /^assets\/.+\.(js|css)$/.test(f)).map((f) => "/" + f)) });
    },
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        // Phải đứng TRƯỚC file CSS: script thường đặt sau CSS sẽ phải đợi CSS tải xong mới chạy
        const mark = '<link rel="manifest"';
        if (!ctx.bundle) return html;
        if (!html.includes(mark)) throw new Error("routePreload: index.html không còn thẻ manifest để chèn trước");
        return cssAfterShell(html).replace(mark, () => `<script>${preloadScript(preloadMap(ctx.bundle))}</script>\n    ${mark}`);
      },
    },
  };
}
