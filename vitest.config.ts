import { configDefaults, defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./vitest.setup.ts'],
    css: true,
    // backend/ and mobile/ have their own runners, environments and dependencies
    // (backend/vitest.config.ts, mobile jest). Collecting them here ran backend suites in
    // jsdom without the backend's env/node_modules, which fails CI's frontend job.
    exclude: [...configDefaults.exclude, 'backend/**', 'mobile/**', 'dist/**', 'dist-journey/**', 'e2e/**'],
  },
  resolve: {
    alias: {
      '@': resolve(__dirname, './'),
      // Same Next.js compatibility shims as vite.config.ts (Vite is the only runtime).
      'next/navigation': resolve(__dirname, './src/lib/next-navigation.tsx'),
      'next/link': resolve(__dirname, './src/lib/next-link.tsx'),
      'next/dynamic': resolve(__dirname, './src/lib/next-dynamic.tsx'),
    },
  },
})
