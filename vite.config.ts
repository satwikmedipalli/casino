import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  optimizeDeps: { entries: ['index.html'] }, // not the copies inside app/
  server: {
    host: true,
    proxy: { '/ws': { target: 'ws://localhost:3001', ws: true } },
  },
});
