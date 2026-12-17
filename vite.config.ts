import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      '/vps': {
        target: 'https://api.lunatika.com.br',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/vps/, ''),
      },
    },
  },
})
