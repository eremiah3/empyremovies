import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'path'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  build: {
    sourcemap: false,
    // Use default minifier (rolldown handles this in Vite 8)
    minify: true,
    target: 'es2023',
    cssMinify: true,
    rollupOptions: {
      output: {
        manualChunks(id: string) {
          if (id.includes('node_modules/react') || id.includes('node_modules/react-dom') || id.includes('node_modules/react-router-dom')) {
            return 'vendor';
          }
          if (id.includes('node_modules/firebase')) {
            return 'firebase';
          }
          if (id.includes('node_modules/zustand')) {
            return 'state';
          }
        },
      },
    },
    chunkSizeWarningLimit: 600,
  },
  server: {
    warmup: {
      clientFiles: ['./src/app/**/*', './src/features/home/**/*', './src/features/auth/**/*'],
    },
  },
  optimizeDeps: {
    include: [
      'firebase/app',
      'firebase/auth',
      'firebase/firestore',
      'zustand',
      'zustand/middleware',
      'react-router-dom',
    ],
  },
})