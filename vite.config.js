import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'node:fs'
import crypto from 'node:crypto'

// Mã luật = 12 ký tự đầu sha256 của src/lib/paperBot.js — bot thật (lib/paperBot.js chép y hệt) báo cùng mã → app biết code luật 2 bên có khớp không
const RULES_HASH = crypto.createHash('sha256').update(fs.readFileSync(new URL('./src/lib/paperBot.js', import.meta.url))).digest('hex').slice(0, 12)

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    // 17/12: nạp trước phông chữ (đủ 5 độ đậm 400–800, latin + vietnamese). Đo lần mở đầu tiên (4G chậm, CPU chậm 4 lần):
    // phông chỉ bắt đầu tải lúc 3,7 giây vì trình duyệt chỉ biết cần chúng sau khi vẽ chữ → khai báo ngay trong HTML để tải song song với mã.
    name: 'preload-fonts',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const files = Object.keys(ctx.bundle || {}).filter((f) => /be-vietnam-pro-(latin|vietnamese)-(400|500|600|700|800)-normal[^/]*\.woff2$/.test(f))
        if (!files.length) return html
        const tags = files.map((f) => `<link rel="preload" as="font" type="font/woff2" crossorigin href="/${f}">`).join('\n    ')
        return html.replace('</head>', `    ${tags}\n  </head>`)
      },
    },
  }],
  define: { __RULES_HASH__: JSON.stringify(RULES_HASH) },
  server: { port: 5190, host: true },
  // 01/11: tách thư viện ít đổi (React, router, Supabase) ra file riêng → mỗi lần cập nhật app, máy chỉ tải lại phần code app
  // Kiểm thử tự động (01/11): npm test — chạy trước mỗi lần deploy (GitHub Actions), lỗi là không lên app
  test: { environment: 'jsdom', setupFiles: ['./tests/setup.js'], include: ['tests/**/*.test.{js,jsx}'], testTimeout: 20000 },
  build: { rollupOptions: { output: { manualChunks: { react: ['react', 'react-dom', 'react-router-dom'], supabase: ['@supabase/supabase-js'] } } } },
})
