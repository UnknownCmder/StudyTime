import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  build: {
    outDir: 'dist',
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: ['studytime.coder.re.kr', 'studytimemanager.kro.kr'],
    proxy: {
      '/api': process.env.API_PROXY_TARGET || 'http://localhost:8080',
    },
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: ['studytime.coder.re.kr', 'studytimemanager.kro.kr'],
    proxy: {
      '/api': process.env.API_PROXY_TARGET || 'http://localhost:8080',
    },
  },
})
