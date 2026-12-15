import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/vps': {
        target: 'http://184.174.34.144:8001',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/vps/, ''),
      },
    },
  },
})
