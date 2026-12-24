// 25/12/2026 (sếp: "app càng ngày càng chậm"): trước đây sửa 1 chữ là 179/228 file đổi tên (mỗi file ghi cứng tên có mã băm của file nó gọi
// → file kia đổi thì nó cũng đổi theo), nên sau mỗi lần cập nhật điện thoại phải tải lại gần hết app (~950 KB).
// Nay các file gọi nhau bằng TÊN CỐ ĐỊNH (assets/s.Ten.js); bảng <script type="importmap"> trong index.html đổi tên đó ra file thật có mã băm.
// → sửa file nào chỉ file đó (và index.html) đổi. Máy quá cũ không hiểu importmap (iPhone trước iOS 16.4) → dùng file nối s.Ten.js.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const sha = (s, n = 8) => crypto.createHash("sha256").update(s).digest("base64url").slice(0, n);
const NAME = /[\w.$~-]+-[\w-]{8}\.(?:js|css)/g;
const strip = (f) => f.replace(/-[\w-]{8}\.(js|css)$/, ".$1");

// files: { "index-abc.js": { code, id, exports } } (tên trong thư mục assets) → { out: {tên mới: mã}, rename: {tên cũ: tên mới}, imports, shims }
export function stabilize(files) {
  const names = Object.keys(files), count = {};
  const low = (f) => strip(f).toLowerCase(); // Resources.js và resources.js: ổ đĩa Mac coi là 1 file
  names.forEach((f) => { count[low(f)] = (count[low(f)] || 0) + 1; });
  const stable = {}; // tên cũ → tên cố định
  for (const f of names) {
    const b = strip(f), ext = path.extname(b);
    stable[f] = `s.${count[low(f)] > 1 ? `${b.slice(0, -ext.length)}.${sha(files[f].id || "", 5)}${ext}` : b}`; // trùng tên → thêm dấu riêng theo đường dẫn mã nguồn
  }
  if (new Set(Object.values(stable).map((x) => x.toLowerCase())).size !== names.length) throw new Error("stableChunks: 2 file trùng tên cố định");
  const out = {}, rename = {}, imports = {}, shims = {};
  for (const f of names) {
    const js = f.endsWith(".js");
    const code = js ? files[f].code.replace(NAME, (m) => stable[m] || m) : files[f].code;
    const to = js ? `${strip(f).slice(0, -3)}-${sha(code)}.js` : f; // file CSS: mã băm sẵn theo nội dung
    rename[f] = to; out[to] = code; imports[`/assets/${stable[f]}`] = `/assets/${to}`;
    if (js) shims[stable[f]] = `export*from"./${to}";${(files[f].exports || []).includes("default") ? `export{default}from"./${to}";` : ""}`;
  }
  return { out, rename, imports, shims };
}

// Hàm tải sẵn của Vite: đổi tên cố định → tên thật trước khi tải (importmap không áp cho thẻ <link>)
const HELPER = /("modulepreload",[\w$]+=function\(([\w$]+)\)\{return)"\/"\+\2\}/;
export const patchHelper = (code) => code.replace(HELPER, (_, head, v) => `${head}(window.__qwsMap||{})["/"+${v}]||"/"+${v}}`);

export const mapTags = (imports) =>
  `<script type="importmap">${JSON.stringify({ imports })}</script>\n    <script>window.__qwsMap=JSON.parse(document.querySelector('script[type="importmap"]').textContent).imports</script>`;

export default function stableChunks() {
  return {
    name: "qws-stable-chunks",
    apply: "build",
    enforce: "post",
    writeBundle: {
      order: "post",
      sequential: true,
      handler({ dir }, bundle) {
        const A = path.join(dir, "assets"), files = {};
        let patched = 0;
        for (const [f, c] of Object.entries(bundle)) {
          if (!/^assets\/[^/]+\.(js|css)$/.test(f)) continue;
          const b = path.basename(f);
          let code = fs.readFileSync(path.join(A, b), "utf8");
          if (HELPER.test(code)) { code = patchHelper(code); patched++; }
          files[b] = { code, exports: c.exports, id: path.relative(process.cwd(), String(c.facadeModuleId || c.moduleIds?.at(-1) || b).replace(/\0/g, "")) };
        }
        if (patched !== 1) throw new Error(`stableChunks: phải có đúng 1 hàm tải sẵn của Vite, thấy ${patched}`);
        const { out, rename, imports, shims } = stabilize(files);
        for (const f of Object.keys(files)) if (!out[f]) fs.unlinkSync(path.join(A, f));
        for (const [f, code] of Object.entries({ ...out, ...shims })) fs.writeFileSync(path.join(A, f), code);
        const fix = (s) => s.replace(NAME, (m) => rename[m] || m);
        const html = path.join(dir, "index.html"), src = fix(fs.readFileSync(html, "utf8")), mark = '<meta name="viewport"';
        // importmap phải đứng trước mọi file mã / thẻ tải sẵn, nếu không trình duyệt bỏ qua
        if (!src.includes(mark) || /modulepreload|type="module"/.test(src.slice(0, src.indexOf(mark)))) throw new Error("stableChunks: không chèn được importmap lên đầu index.html");
        fs.writeFileSync(html, src.replace(mark, () => `${mapTags(imports)}\n    ${mark}`));
        const list = path.join(dir, "asset-list.json");
        fs.writeFileSync(list, fix(fs.readFileSync(list, "utf8")));
      },
    },
  };
}
