import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // reachable from other devices on the local network
    proxy: {
      '/ws': { target: 'ws://localhost:3001', ws: true },
      '/activity': 'http://localhost:3001', // solo games' analytics
    },
  },
});
