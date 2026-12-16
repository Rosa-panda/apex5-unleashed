import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // 将 React 和 matter-js 分成独立依赖块；App.tsx 的页面按需加载。
  // 用函数式 manualChunks 而非对象字面量：本仓库 rollup 类型下对象字面量会命中
  // ManualChunksFunction 分支导致 `tsc -b` 报 TS2769。
  build: {
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          const p = id.replace(/\\/g, '/')
          if (p.includes('/node_modules/matter-js/')) return 'matter'
          if (/\/(node_modules\/)?(react|react-dom|scheduler)\//.test(p) ||
              p.endsWith('/node_modules/react/index.js')) return 'react'
          return undefined
        },
      },
    },
  },
  server: {
    proxy: {
      '/api': 'http://127.0.0.1:18765',
      '/ws': { target: 'ws://127.0.0.1:18765', ws: true },
    },
  },
})
