import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  define: { 'import.meta.env.VITE_LOCAL_API': JSON.stringify(command === 'serve' ? '/api' : (process.env.VITE_LOCAL_API || '')) },
  server: { proxy: { '/api': `http://127.0.0.1:${process.env.TRIPSPLIT_API_PORT || 8787}` }, fs: { allow: ['..'] } },
  build: { chunkSizeWarningLimit: 600 },
}))
