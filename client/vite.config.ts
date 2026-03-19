import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/admin',
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/feed.xml': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
      '/feed.html': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
